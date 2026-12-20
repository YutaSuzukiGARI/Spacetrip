import { Euler, Quaternion, Vector3 } from 'three';
import { ENEMIES, type EnemyWeaponDef } from '../data/enemies';
import { angleBetween, clamp, forwardOf, leadPoint, randomInCone, rotateTowards, upOf } from '../core/mathx';
import type { CapitalAI, FighterAI, GunboatAI, MissileAI, Ship, Subsystem } from './entities';
import type { World } from './world';

const _fwd = new Vector3();
const _up = new Vector3();
const _to = new Vector3();
const _desired = new Vector3();
const _lead = new Vector3();
const _avoid = new Vector3();
const _tmp = new Vector3();
const _dir = new Vector3();
const _normal = new Vector3();
const _q = new Quaternion();
const _e = new Euler();

export function makeAI(world: World, ship: Ship): void {
  switch (ship.kind) {
    case 'fighter':
      ship.ai = { type: 'fighter', state: 'attack', timer: 0, breakDir: new Vector3(), cooldown: world.rng.range(0.5, 1.5), burst: 0, seed: world.rng.next() };
      break;
    case 'gunboat':
      ship.ai = { type: 'gunboat', cooldown: world.rng.range(1, 2), orbitSign: world.rng.sign() };
      break;
    case 'frigate':
      ship.ai = { type: 'capital', fireRateMul: 1, hangarsActive: true, hangarInterval: 14, hangarMax: 4 };
      break;
    case 'dreadnought':
      ship.ai = { type: 'capital', fireRateMul: 1, hangarsActive: false, hangarInterval: 14, hangarMax: 2 };
      break;
    case 'missile':
      ship.ai = { type: 'missile', life: 10 };
      break;
    default:
      ship.ai = null;
  }
}

export function updateAI(world: World, ship: Ship, dt: number): void {
  const ai = ship.ai;
  if (!ai || !ship.alive) return;
  if (ship.stun > 0) {
    ship.stun -= dt;
    // しびれてクルクル回りながら流される
    ship.angVel.set(0.6, 0.9, 2.5);
    ship.quat.multiply(_q.setFromEuler(_e.set(0.6 * dt, 0.9 * dt, 2.5 * dt))).normalize();
    ship.vel.multiplyScalar(1 - 0.8 * dt);
    return;
  }
  switch (ai.type) {
    case 'fighter':
      return fighter(world, ship, ai, dt);
    case 'gunboat':
      return gunboat(world, ship, ai, dt);
    case 'capital':
      return capital(world, ship, ai, dt);
    case 'missile':
      return missile(world, ship, ai, dt);
  }
}


/** 戦艦の船体をよける力（近いほど強い） */
function avoidCapitals(world: World, ship: Ship, out: Vector3): Vector3 {
  out.set(0, 0, 0);
  for (const c of world.ships) {
    if (!c.layout || !c.alive || c === ship) continue;
    _tmp.subVectors(ship.pos, c.pos);
    const d = _tmp.length();
    const margin = c.radius * 0.75 + 120;
    if (d < margin) out.addScaledVector(_tmp.normalize(), (margin - d) / margin * 3);
  }
  return out;
}

/** 戦闘機どうしの間隔 */
function separation(world: World, ship: Ship, out: Vector3): Vector3 {
  for (const o of world.ships) {
    if (o === ship || o.kind !== 'fighter' || !o.alive) continue;
    _tmp.subVectors(ship.pos, o.pos);
    const d2 = _tmp.lengthSq();
    if (d2 < 70 * 70 && d2 > 1) out.addScaledVector(_tmp, 1 / d2 * 35);
  }
  return out;
}

function fighter(world: World, ship: Ship, ai: FighterAI, dt: number): void {
  const def = ship.def!;
  const player = world.player;
  forwardOf(ship.quat, _fwd);
  upOf(ship.quat, _up);
  _to.subVectors(player.pos, ship.pos);
  const dist = _to.length();
  const w = def.weapon!;
  let speed = def.speed;
  ai.timer -= dt;

  if (!player.alive) {
    ai.state = 'break';
    ai.timer = 5;
  }

  if (ai.state === 'attack') {
    leadPoint(ship.pos, ship.vel, player.pos, player.vel, w.speed, _lead);
    _desired.subVectors(_lead, ship.pos).normalize();
    // ゆらゆらと的をしぼらせない動き
    const t = world.time * (1.3 + ai.seed) + ai.seed * 10;
    _desired.addScaledVector(_up, Math.sin(t) * 0.12).normalize();
    if (dist > 900) speed *= 1.6;
    if (dist < 170 || ai.timer < -9) {
      ai.state = 'break';
      ai.timer = world.rng.range(1.6, 2.8);
      // プレイヤーの横をすり抜けて離れる
      ai.breakDir
        .copy(_fwd)
        .addScaledVector(randomInCone(_fwd, Math.PI * 0.5, world.rng.next(), world.rng.next(), _tmp), 0.9)
        .normalize();
    }
    // 射撃
    ai.cooldown -= dt;
    const aimErr = angleBetween(_fwd, _desired);
    if (player.alive && ai.cooldown <= 0 && aimErr < w.fireCone && dist < w.range) {
      fireEnemyBolt(world, ship, ship.pos, _desired, w);
      ai.burst++;
      const rate = w.rate * world.difficulty.enemyFireRate;
      ai.cooldown = ai.burst % 3 === 0 ? 1.2 + world.rng.next() * 0.8 : 1 / rate;
    }
  } else {
    _desired.copy(ai.breakDir);
    speed *= 1.25;
    if (ai.timer <= 0) {
      ai.state = 'attack';
      ai.timer = 0;
    }
  }

  separation(world, ship, _desired);
  _desired.add(avoidCapitals(world, ship, _avoid)).normalize();
  // 戦域の外へ行きすぎない
  _tmp.subVectors(world.arenaCenter, ship.pos);
  const out = _tmp.length() - world.mission.arenaRadius;
  if (out > 0) _desired.addScaledVector(_tmp.normalize(), clamp(out / 500, 0, 2)).normalize();

  const before = _fwd.clone();
  rotateTowards(ship.quat, _desired, _up, def.turn * dt);
  forwardOf(ship.quat, _fwd);
  // 旋回の向きに合わせて傾ける（見た目）
  const turnAmt = before.cross(_fwd).dot(_up);
  ship.bank = clamp(ship.bank * 0.9 - turnAmt * 40, -1.1, 1.1);
  ship.speed += (speed - ship.speed) * Math.min(1, 2 * dt);
  ship.vel.copy(_fwd).multiplyScalar(ship.speed);
}

function gunboat(world: World, ship: Ship, ai: GunboatAI, dt: number): void {
  const def = ship.def!;
  const player = world.player;
  forwardOf(ship.quat, _fwd);
  _to.subVectors(player.pos, ship.pos);
  const dist = _to.length();
  _to.normalize();
  if (dist > 950) _desired.copy(_to);
  else if (dist < 450) _desired.copy(_to).negate();
  else {
    // プレイヤーのまわりを回る
    _desired.crossVectors(_to, _up.set(0, 1, 0)).multiplyScalar(ai.orbitSign).addScaledVector(_to, 0.3).normalize();
  }
  _desired.add(avoidCapitals(world, ship, _avoid)).normalize();
  rotateTowards(ship.quat, _desired, _up.set(0, 1, 0), def.turn * dt);
  forwardOf(ship.quat, _fwd);
  ship.speed = def.speed;
  ship.vel.copy(_fwd).multiplyScalar(ship.speed);

  const w = def.weapon!;
  ai.cooldown -= dt;
  if (player.alive && ai.cooldown <= 0 && dist < w.range) {
    leadPoint(ship.pos, ship.vel, player.pos, player.vel, w.speed, _lead);
    _dir.subVectors(_lead, ship.pos).normalize();
    // 砲艦の砲は回転砲塔（前方の半球なら撃てる）
    if (_dir.dot(_fwd) > -0.2) {
      fireEnemyBolt(world, ship, ship.pos, _dir, w);
      ai.cooldown = 1 / (w.rate * world.difficulty.enemyFireRate);
    }
  }
}

function capital(world: World, ship: Ship, ai: CapitalAI, dt: number): void {
  const def = ship.def!;
  forwardOf(ship.quat, _fwd);
  // 戦域の中心付近を保つように、ゆっくり向きを変える
  _tmp.subVectors(world.arenaCenter, ship.pos);
  if (_tmp.length() > world.mission.arenaRadius * 0.45) {
    rotateTowards(ship.quat, _tmp.normalize(), _up.set(0, 1, 0), def.turn * dt);
    forwardOf(ship.quat, _fwd);
  }
  ship.speed = ship.dying ? ship.speed * (1 - 0.3 * dt) : def.speed;
  ship.vel.copy(_fwd).multiplyScalar(ship.speed);
  if (ship.dying) return;

  for (const sub of ship.subsystems) {
    if (!sub.active) continue;
    if (sub.def.type === 'turret' && sub.def.weapon) turret(world, ship, sub, sub.def.weapon, ai.fireRateMul, dt);
    else if (sub.def.type === 'hangar' && ai.hangarsActive) hangar(world, ship, sub, ai, dt);
  }
}

/** 砲塔の旋回の速さ（rad/s）。速く飛ぶ相手には追いつけない */
export const TURRET_TRACK = 0.85;

function turret(world: World, ship: Ship, sub: Subsystem, w: EnemyWeaponDef, rateMul: number, dt: number): void {
  const player = world.player;
  sub.cooldown -= dt;
  _to.subVectors(player.pos, sub.worldPos);
  const dist = _to.length();
  // 砲身（ローカル）を未来位置へ、限られた速さで回す
  leadPoint(sub.worldPos, ship.vel, player.pos, player.vel, w.speed, _lead);
  _dir.subVectors(_lead, sub.worldPos).normalize().applyQuaternion(ship.invQuat);
  const ang = sub.aim.angleTo(_dir);
  if (ang > 1e-4) sub.aim.lerp(_dir, Math.min(1, (TURRET_TRACK * dt) / ang)).normalize();
  if (!player.alive || dist > w.range || sub.cooldown > 0) return;
  _normal.copy(sub.normal).applyQuaternion(ship.quat);
  if (_to.dot(_normal) / dist < -0.12) return; // 船体の向こう側は撃てない
  if (ang > 0.1) return; // まだ向いていない
  _dir.copy(sub.aim).applyQuaternion(ship.quat);
  fireEnemyBolt(world, ship, sub.worldPos, _dir, w);
  sub.cooldown = (1 / (w.rate * rateMul * world.difficulty.enemyFireRate)) * (0.8 + world.rng.next() * 0.4);
}

function hangar(world: World, ship: Ship, sub: Subsystem, ai: CapitalAI, dt: number): void {
  // 出した戦闘機のうち生きている数
  for (let i = sub.spawned.length - 1; i >= 0; i--) {
    const f = world.shipById.get(sub.spawned[i]);
    if (!f || !f.alive) sub.spawned.splice(i, 1);
  }
  sub.spawnTimer += dt;
  if (sub.spawnTimer < ai.hangarInterval || sub.spawned.length >= ai.hangarMax) return;
  sub.spawnTimer = 0;
  _normal.copy(sub.normal).applyQuaternion(ship.quat);
  forwardOf(ship.quat, _fwd);
  for (let i = 0; i < 2; i++) {
    _tmp.copy(sub.worldPos).addScaledVector(_normal, sub.def.radius + 10 + i * 18);
    _dir.copy(_normal).addScaledVector(_fwd, 0.6).normalize();
    const f = world.spawnEnemy('fighter', _tmp, _dir);
    f.speed = 120;
    sub.spawned.push(f.id);
  }
}

function missile(world: World, ship: Ship, ai: MissileAI, dt: number): void {
  const def = ENEMIES.missile;
  const player = world.player;
  ai.life -= dt;
  if (ai.life <= 0 || !player.alive) {
    world.destroyQuietly(ship);
    return;
  }
  forwardOf(ship.quat, _fwd);
  _to.subVectors(player.pos, ship.pos);
  const dist = _to.length();
  if (dist < player.radius + 6) {
    world.missileImpact(ship, 10 * world.difficulty.enemyDamage);
    return;
  }
  rotateTowards(ship.quat, _to.normalize(), _up.set(0, 1, 0), def.turn * dt);
  forwardOf(ship.quat, _fwd);
  ship.speed = Math.min(250, ship.speed + 40 * dt);
  ship.vel.copy(_fwd).multiplyScalar(ship.speed);
}

export function fireEnemyBolt(world: World, ship: Ship, from: Vector3, dir: Vector3, w: EnemyWeaponDef): void {
  const d = randomInCone(dir, w.inaccuracy * world.difficulty.enemySpread, world.rng.next(), world.rng.next(), _tmp);
  const p = world.spawnProjectile('enemy', ship.id, w.bolt === 'orb' ? 'orb' : 'bolt', from, d.clone().multiplyScalar(w.speed).add(ship.vel));
  p.life = w.range / w.speed + 0.3;
  p.damage = w.damage * world.difficulty.enemyDamage;
  p.damageType = w.damageType;
  p.color = w.color;
  p.radius = w.bolt === 'orb' ? 3.5 : 1.5;
  world.emit({ type: 'fire', weapon: w.bolt === 'orb' ? 'enemyOrb' : 'enemyBolt', pos: from.clone(), dir: d.clone(), team: 'enemy', ownerId: ship.id, color: w.color });
}
