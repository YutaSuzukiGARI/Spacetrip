import { Quaternion, Vector3 } from 'three';
import type { GameEvent } from '../sim/events';
import type { Ship } from '../sim/entities';
import { resolveTarget } from '../sim/targeting';
import type { World } from '../sim/world';
import type { BattleView } from '../render/view';
import type { InputManager } from './input';

const _p = new Vector3();
const _q = new Vector3();
const _fwd = new Vector3();
const _v = new Vector3();
const _cam = new Vector3();
const _iq = new Quaternion();

interface Popup {
  pos: Vector3;
  text: string;
  color: string;
  size: number;
  t: number;
  life: number;
}

interface DamageArc {
  from: Vector3;
  t: number;
  shield: boolean;
}

const RETICLE_DIST = 800;

/**
 * 2D の重ね描き：照準・敵の枠・弱点マーク・ロックオン・画面外の矢印・被弾方向・スコア表示・レーダー。
 * three.js の上に Canvas 2D で描く（文字や線がくっきり見えるように）。
 */
export class Overlay {
  private ctx: CanvasRenderingContext2D;
  private radarCtx: CanvasRenderingContext2D;
  private w = 1;
  private h = 1;
  private dpr = 1;
  private popups: Popup[] = [];
  private arcs: DamageArc[] = [];
  private lockFlash = new Map<number, number>();
  private time = 0;
  private unsub: (() => void) | null = null;
  private hitMarker = 0;
  /** 照準が閉じる動き（0〜1） */
  private lockAnim = 0;
  /** スマホの操作（仮想スティック）を表示するか */
  touchUI = false;
  private killMarker = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    private radar: HTMLCanvasElement,
  ) {
    this.ctx = canvas.getContext('2d')!;
    this.radarCtx = radar.getContext('2d')!;
  }

  resize(w: number, h: number, dpr: number): void {
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    const rs = this.radar.clientWidth || 180;
    this.radar.width = Math.round(rs * dpr);
    this.radar.height = Math.round(rs * dpr);
  }

  attach(world: World): void {
    this.unsub?.();
    this.popups.length = 0;
    this.arcs.length = 0;
    this.lockFlash.clear();
    this.unsub = world.events.onAny((e) => this.onEvent(e));
  }

  detach(): void {
    this.unsub?.();
    this.unsub = null;
    this.clear();
  }

  clear(): void {
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  private onEvent(e: GameEvent): void {
    switch (e.type) {
      case 'kill':
        if (e.kind === 'missile') {
          this.popup(e.pos, `+${e.score}`, '#ffd27a', 16, 0.8);
        } else {
          const big = e.size === 'L' || e.size === 'BOSS';
          this.popup(e.pos, `+${e.score.toLocaleString()}`, big ? '#fff36a' : '#ffffff', big ? 34 : 22, big ? 1.6 : 1.0);
        }
        this.killMarker = 0.35;
        break;
      case 'subsystemDestroyed':
        this.popup(e.pos, `+${e.score.toLocaleString()}`, '#7affd8', 26, 1.4);
        this.killMarker = 0.3;
        break;
      case 'hit':
        if (e.targetTeam === 'enemy') {
          this.hitMarker = 0.12;
        }
        break;
      case 'playerHit':
        this.arcs.push({ from: e.from.clone(), t: 0, shield: e.shield });
        if (this.arcs.length > 6) this.arcs.shift();
        break;
      case 'lock':
        this.lockFlash.set(e.targetId, 0.3);
        break;
      default:
        break;
    }
  }

  private popup(pos: Vector3, text: string, color: string, size: number, life: number, yOff = 0): void {
    this.popups.push({ pos: pos.clone(), text, color, size, t: -yOff / 100, life });
    if (this.popups.length > 24) this.popups.shift();
  }

  /** 3D の点を画面へ。z > 1 はカメラの後ろ */
  private toScreen(view: BattleView, p: Vector3, out: Vector3): boolean {
    view.project(p, out);
    const behind = out.z > 1;
    out.x = (out.x * 0.5 + 0.5) * this.w;
    out.y = (-out.y * 0.5 + 0.5) * this.h;
    return !behind && out.x > -40 && out.x < this.w + 40 && out.y > -40 && out.y < this.h + 40;
  }

  draw(world: World, view: BattleView, input: InputManager, dt: number): void {
    this.time += dt;
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    this.hitMarker = Math.max(0, this.hitMarker - dt);
    this.killMarker = Math.max(0, this.killMarker - dt);

    const p = world.player;
    const pt = view.renderTransform(p.id);
    const alive = p.alive && !!pt;
    const cam = view.camera;
    cam.getWorldPosition(_cam);

    if (alive) {
      this.drawEnemies(world, view);
      this.drawTarget(world, view);
      this.drawLocks(world, view);
      this.drawReticle(world, view, pt!.pos, pt!.quat);
      if (input.cursor.visible && input.lastDevice === 'mouse' && input.enabled) this.drawCursor(input.cursor.x, input.cursor.y);
    }
    this.drawArcs(world, view, dt);
    this.drawPopups(view, dt);
    if (input.enabled && (this.touchUI || input.isTouch)) this.drawStick(input);
    this.drawRadar(world);
  }

  /** 仮想スティック：指を置いた場所に出る。置いていないときは左下にうっすら案内 */
  private drawStick(input: InputManager): void {
    const ctx = this.ctx;
    const st = input.touchStickState;
    const r = input.stickRadius;
    const active = st.id !== null;
    const home = input.stickHome();
    const rect = this.canvas.getBoundingClientRect();
    const ox = (active ? st.ox : home.x) - rect.left;
    const oy = (active ? st.oy : home.y) - rect.top;
    ctx.save();
    ctx.globalAlpha = active ? 0.9 : 0.35;
    ctx.strokeStyle = 'rgba(160, 240, 255, 0.7)';
    ctx.fillStyle = 'rgba(20, 40, 70, 0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ox, oy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // 4 方向の矢印：「押したほうへ曲がる」ことを形で見せる
    ctx.fillStyle = 'rgba(160, 240, 255, 0.8)';
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const d = r * 0.78;
      ctx.beginPath();
      ctx.moveTo(ox + c * (d + 9), oy + s * (d + 9));
      ctx.lineTo(ox + c * d - s * 8, oy + s * d + c * 8);
      ctx.lineTo(ox + c * d + s * 8, oy + s * d - c * 8);
      ctx.closePath();
      ctx.fill();
    }
    // つまみは指の位置だけに動く（勝手には動かさない）。円の外を押しているときはふちに
    let kx = active ? st.x - rect.left : ox;
    let ky = active ? st.y - rect.top : oy;
    const kd = Math.hypot(kx - ox, ky - oy);
    if (kd > r) {
      kx = ox + ((kx - ox) / kd) * r;
      ky = oy + ((ky - oy) / kd) * r;
    }
    ctx.fillStyle = active ? 'rgba(56, 232, 255, 0.75)' : 'rgba(160, 240, 255, 0.4)';
    ctx.shadowColor = '#38e8ff';
    ctx.shadowBlur = active ? 14 : 0;
    ctx.beginPath();
    ctx.arc(kx, ky, r * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // ───────────── 照準 ─────────────

  private drawReticle(world: World, view: BattleView, pos: Vector3, quat: Quaternion): void {
    const ctx = this.ctx;
    _fwd.set(0, 0, 1).applyQuaternion(quat);
    _p.copy(pos).addScaledVector(_fwd, RETICLE_DIST);
    if (!this.toScreen(view, _p, _q)) return;
    const x = _q.x;
    const y = _q.y;
    const w = world.weapons;
    const hit = this.hitMarker > 0;
    // リピーター：ねらいが付くと照準が金色になって閉じる（いま撃てば当たる合図）
    const locked = w.overheated <= 0 && w.aimLock(world) !== null;
    this.lockAnim += ((locked ? 1 : 0) - this.lockAnim) * 0.35;
    const color = w.overheated > 0 ? '#ff5a4a' : locked ? '#ffd84a' : '#bff6ff';

    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.shadowColor = locked ? '#ffb02a' : '#38e8ff';
    ctx.shadowBlur = 8;
    const r = 16;
    const gap = r - this.lockAnim * 7;
    // 十字の切れ目
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 2);
      ctx.beginPath();
      ctx.moveTo(gap, 0);
      ctx.lineTo(gap + 9, 0);
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 2, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();

    // 武器ごとのリング（熱・チャージ）
    let ring = 0;
    let ringColor = '#38e8ff';
    if (w.primary.kind === 'repeater') {
      ring = w.heat;
      ringColor = w.overheated > 0 ? '#ff4a3a' : w.heat > 0.75 ? '#ffa23a' : '#38e8ff';
    } else if (w.primary.kind === 'beam') {
      ring = w.chargeRatio;
      ringColor = ring >= 1 ? '#ffffff' : ring >= w.primary.minCharge / w.primary.fullCharge ? '#ffd84a' : '#38e8ff';
    }
    if (ring > 0.01) {
      ctx.beginPath();
      ctx.lineWidth = 3;
      ctx.strokeStyle = ringColor;
      ctx.shadowColor = ringColor;
      ctx.arc(0, 0, r + 14, -Math.PI / 2, -Math.PI / 2 + ring * Math.PI * 2);
      ctx.stroke();
      if (w.primary.kind === 'beam' && ring >= 1) {
        const pulse = 0.5 + 0.5 * Math.sin(this.time * 20);
        ctx.globalAlpha = 0.4 + pulse * 0.6;
        ctx.beginPath();
        ctx.arc(0, 0, r + 20 + pulse * 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
    // ヒットマーカー（当たると × が出る）
    if (hit || this.killMarker > 0) {
      const k = this.killMarker > 0;
      ctx.strokeStyle = k ? '#ff5a4a' : '#ffffff';
      ctx.shadowColor = k ? '#ff2a2a' : '#ffffff';
      ctx.lineWidth = k ? 3 : 2;
      const a = k ? 10 + (0.35 - this.killMarker) * 30 : 7;
      for (let i = 0; i < 4; i++) {
        ctx.save();
        ctx.rotate(Math.PI / 4 + (i * Math.PI) / 2);
        ctx.beginPath();
        ctx.moveTo(a, 0);
        ctx.lineTo(a + 7, 0);
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  private drawCursor(x: number, y: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = 'rgba(160, 240, 255, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.stroke();
    // 画面中央から操縦カーソルへの線（どっちへ曲がっているか分かるように）
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = 'rgba(160, 240, 255, 0.18)';
    ctx.beginPath();
    ctx.moveTo(this.w / 2, this.h / 2);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.restore();
  }

  // ───────────── 敵 ─────────────

  private drawEnemies(world: World, view: BattleView): void {
    const ctx = this.ctx;
    const p = world.player;
    const cur = world.currentTarget;
    let offscreen = 0;
    for (const s of world.ships) {
      if (s.team !== 'enemy' || !s.targetable) continue;
      const isCur = cur?.shipId === s.id;
      const pos = view.renderTransform(s.id)?.pos ?? s.pos;
      const dist = pos.distanceTo(p.pos);
      const onScreen = this.toScreen(view, pos, _q);
      if (!onScreen) {
        // 画面外：ボス・現在の目標・近くの敵だけ矢印を出す
        const important = s.kind === 'dreadnought' || s.kind === 'frigate' || isCur || (s.kind === 'missile' && dist < 900);
        if ((important || dist < 700) && offscreen < 8) {
          offscreen++;
          this.drawArrow(view, pos, s.kind === 'missile' ? '#ffb03a' : s.kind === 'dreadnought' ? '#ff3a6a' : '#ff6a5a', isCur || s.kind === 'dreadnought');
        }
        continue;
      }
      const big = s.kind === 'frigate' || s.kind === 'dreadnought';
      if (big) {
        this.drawSubsystems(world, view, s);
        continue;
      }
      // 小型の敵：距離で大きさが変わる枠
      const size = Math.max(9, Math.min(46, (s.radius * 900) / Math.max(dist, 1)));
      const color = s.kind === 'missile' ? '#ffb03a' : '#ff5a4a';
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.globalAlpha = Math.max(0.35, 1 - dist / 2600);
      if (s.kind === 'missile') {
        ctx.beginPath();
        ctx.moveTo(_q.x, _q.y - size);
        ctx.lineTo(_q.x + size, _q.y);
        ctx.lineTo(_q.x, _q.y + size);
        ctx.lineTo(_q.x - size, _q.y);
        ctx.closePath();
        ctx.stroke();
      } else {
        this.corners(_q.x, _q.y, size, size * 0.35);
      }
      if (s.stun > 0) {
        // しびれ中：青い点線の輪がまわる
        ctx.strokeStyle = '#9fd8ff';
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 5]);
        ctx.lineDashOffset = -this.time * 30;
        ctx.beginPath();
        ctx.arc(_q.x, _q.y, size * 1.35, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }
  }

  /** 戦艦の弱点（部位）に印。今ねらうべきところは強く光らせる */
  private drawSubsystems(world: World, view: BattleView, s: Ship): void {
    const ctx = this.ctx;
    const boss = world.boss;
    const phase = boss && boss.ship === s ? boss.phase : 0;
    const t = view.renderTransform(s.id);
    for (const sub of s.subsystems) {
      if (!sub.active) continue;
      const type = sub.def.type;
      // 描画位置（補間された船体から計算しなおす）
      if (t) {
        _iq.copy(s.quat).invert();
        _v.copy(sub.worldPos).sub(s.pos).applyQuaternion(_iq).applyQuaternion(t.quat).add(t.pos);
      } else {
        _v.copy(sub.worldPos);
      }
      if (!this.toScreen(view, _v, _q)) continue;
      const shielded = sub.def.protectedByShield && s.shieldBlocks;
      const weak =
        !shielded &&
        ((phase === 1 && type === 'generator') || (phase === 3 && type === 'core') || (phase === 0 && type !== 'turret') || (phase === 2 && type === 'cannon'));
      const size = type === 'turret' ? 7 : type === 'core' ? 16 : 12;
      const color = shielded ? '#6a8cff' : weak ? '#fff36a' : type === 'turret' ? '#ff7a5a' : '#ffb84a';
      ctx.save();
      ctx.translate(_q.x, _q.y);
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = weak ? 2.4 : 1.4;
      ctx.globalAlpha = shielded ? 0.45 : type === 'turret' ? 0.7 : 1;
      if (weak) {
        const pulse = 1 + 0.25 * Math.sin(this.time * 8);
        ctx.shadowColor = color;
        ctx.shadowBlur = 10;
        ctx.rotate(this.time * 1.5);
        ctx.strokeRect(-size * pulse, -size * pulse, size * 2 * pulse, size * 2 * pulse);
        ctx.rotate(-this.time * 1.5);
        // 文字のかわりに、ソナーのように広がる輪で「ここ！」と知らせる
        const k = (this.time * 1.2) % 1;
        ctx.globalAlpha = (1 - k) * 0.8;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, size * (1.2 + k * 2.6), 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = shielded ? 0.45 : 1;
      } else {
        ctx.beginPath();
        ctx.moveTo(0, -size);
        ctx.lineTo(size, 0);
        ctx.lineTo(0, size);
        ctx.lineTo(-size, 0);
        ctx.closePath();
        ctx.stroke();
      }
      // HP の弧
      const hp = sub.hp / sub.hpMax;
      if (type !== 'turret' || hp < 1) {
        ctx.globalAlpha = 1;
        ctx.shadowBlur = 0;
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(0,0,0,0.5)';
        ctx.beginPath();
        ctx.arc(0, 0, size + 7, -Math.PI / 2, Math.PI * 1.5);
        ctx.stroke();
        ctx.strokeStyle = color;
        ctx.beginPath();
        ctx.arc(0, 0, size + 7, -Math.PI / 2, -Math.PI / 2 + hp * Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawTarget(world: World, view: BattleView): void {
    const ref = world.currentTarget;
    if (!ref || !resolveTarget(world, ref, _p)) return;
    const s = world.shipById.get(ref.shipId)!;
    const t = view.renderTransform(s.id);
    if (t && ref.sub < 0) _p.copy(t.pos);
    else if (t && ref.sub >= 0) {
      _iq.copy(s.quat).invert();
      _p.sub(s.pos).applyQuaternion(_iq).applyQuaternion(t.quat).add(t.pos);
    }
    const dist = _p.distanceTo(world.player.pos);
    if (!this.toScreen(view, _p, _q)) return;
    const ctx = this.ctx;
    const sub = ref.sub >= 0 ? s.subsystems[ref.sub] : null;
    const r = sub ? 22 : Math.max(18, Math.min(90, (s.radius * 1000) / Math.max(dist, 1)));
    const x = _q.x;
    const y = _q.y;

    ctx.save();
    ctx.strokeStyle = '#ffe14a';
    ctx.shadowColor = '#ffb000';
    ctx.shadowBlur = 8;
    ctx.lineWidth = 2.2;
    const spin = (this.time * 0.8) % (Math.PI * 2);
    ctx.translate(x, y);
    ctx.rotate(spin);
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(r + 4, -6);
      ctx.lineTo(r + 12, 0);
      ctx.lineTo(r + 4, 6);
      ctx.stroke();
    }
    ctx.rotate(-spin);
    ctx.shadowBlur = 0;

    // 名前・距離・HP
    const hp = sub ? sub.hp / sub.hpMax : s.hull / s.hullMax;
    const shield = !sub && s.shieldMax > 0 ? s.shield / s.shieldMax : 0;
    const bw = 84;
    const by = r + 18;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(-bw / 2, by, bw, 6);
    ctx.fillStyle = hp > 0.5 ? '#ffe14a' : hp > 0.25 ? '#ff9a3a' : '#ff4a3a';
    ctx.fillRect(-bw / 2, by, bw * hp, 6);
    if (shield > 0) {
      ctx.fillStyle = '#5ad8ff';
      ctx.fillRect(-bw / 2, by - 4, bw * shield, 3);
    }
    ctx.textAlign = 'center';
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255, 246, 200, 0.75)';
    ctx.fillText(`${Math.round(dist)} m`, 0, -r - 16);
    ctx.restore();

    // 未来位置の目印（ここを撃てば当たる）
    const w = world.weapons;
    if (w.primary.kind === 'repeater' || w.primary.kind === 'scatter') {
      if (world.leadFor(ref, w.primary.speed, _v) && this.toScreen(view, _v, _q)) {
        if (Math.hypot(_q.x - x, _q.y - y) > 6) {
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 225, 74, 0.5)';
          ctx.setLineDash([3, 4]);
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(_q.x, _q.y);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.strokeStyle = '#ffe14a';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(_q.x, _q.y, 6, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }
    }
  }

  private drawLocks(world: World, view: BattleView): void {
    const w = world.weapons;
    if (w.primary.kind !== 'missile' || !w.locks.length) return;
    const ctx = this.ctx;
    const counts = new Map<string, number>();
    for (const ref of w.locks) {
      if (!resolveTarget(world, ref, _p)) continue;
      if (!this.toScreen(view, _p, _q)) continue;
      const key = `${ref.shipId}:${ref.sub}`;
      const n = counts.get(key) ?? 0;
      counts.set(key, n + 1);
      const flash = this.lockFlash.get(ref.shipId) ?? 0;
      const r = 20 + n * 7 + flash * 30;
      ctx.save();
      ctx.translate(_q.x, _q.y);
      ctx.rotate(-this.time * 3 + n);
      ctx.strokeStyle = '#ff3a3a';
      ctx.shadowColor = '#ff0000';
      ctx.shadowBlur = 8;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r * 0.866, r * 0.5);
      ctx.lineTo(-r * 0.866, r * 0.5);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }
    for (const [k, v] of this.lockFlash) {
      const nv = v - 1 / 60;
      if (nv <= 0) this.lockFlash.delete(k);
      else this.lockFlash.set(k, nv);
    }
  }

  // ───────────── 画面外の矢印・被弾方向 ─────────────

  /** カメラから見た方向を画面端の矢印にする */
  private drawArrow(view: BattleView, pos: Vector3, color: string, strong: boolean): void {
    const cam = view.camera;
    _v.copy(pos).applyMatrix4(cam.matrixWorldInverse); // カメラ座標（-Z が前）
    let ax = _v.x;
    let ay = -_v.y;
    if (Math.abs(ax) < 1e-3 && Math.abs(ay) < 1e-3) ay = 1;
    const len = Math.hypot(ax, ay);
    ax /= len;
    ay /= len;
    const cx = this.w / 2;
    const cy = this.h / 2;
    const margin = 46;
    const sx = (cx - margin) / Math.max(Math.abs(ax), 1e-3);
    const sy = (cy - margin) / Math.max(Math.abs(ay), 1e-3);
    const s = Math.min(sx, sy);
    const x = cx + ax * s;
    const y = cy + ay * s;
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(ay, ax));
    ctx.fillStyle = color;
    ctx.globalAlpha = strong ? 0.95 : 0.6;
    if (strong) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 10;
    }
    const k = strong ? 1.3 : 1;
    ctx.beginPath();
    ctx.moveTo(12 * k, 0);
    ctx.lineTo(-6 * k, -8 * k);
    ctx.lineTo(-2 * k, 0);
    ctx.lineTo(-6 * k, 8 * k);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawArcs(world: World, view: BattleView, dt: number): void {
    const ctx = this.ctx;
    const cam = view.camera;
    const cx = this.w / 2;
    const cy = this.h / 2;
    const rad = Math.min(this.w, this.h) * 0.36;
    for (let i = this.arcs.length - 1; i >= 0; i--) {
      const a = this.arcs[i];
      a.t += dt;
      if (a.t > 1.1) {
        this.arcs.splice(i, 1);
        continue;
      }
      // 当てた相手の方向（自機基準）をカメラ座標で
      _v.copy(a.from).applyMatrix4(cam.matrixWorldInverse);
      _p.copy(world.player.pos).applyMatrix4(cam.matrixWorldInverse);
      _v.sub(_p);
      const ang = Math.atan2(-_v.y, _v.x);
      const alpha = 1 - a.t / 1.1;
      ctx.save();
      ctx.strokeStyle = a.shield ? `rgba(90, 200, 255, ${alpha})` : `rgba(255, 60, 40, ${alpha})`;
      ctx.shadowColor = a.shield ? '#5ac8ff' : '#ff2a1a';
      ctx.shadowBlur = 14;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, ang - 0.28, ang + 0.28);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawPopups(view: BattleView, dt: number): void {
    const ctx = this.ctx;
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pp = this.popups[i];
      pp.t += dt;
      if (pp.t >= pp.life) {
        this.popups.splice(i, 1);
        continue;
      }
      if (pp.t < 0) continue;
      if (!this.toScreen(view, pp.pos, _q)) continue;
      const k = pp.t / pp.life;
      const scale = k < 0.12 ? 0.6 + (k / 0.12) * 0.6 : 1.2 - Math.min(0.2, (k - 0.12) * 0.5);
      ctx.save();
      ctx.globalAlpha = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      ctx.translate(_q.x, _q.y - 52 - pp.t * 40);
      ctx.scale(scale, scale);
      ctx.font = `900 ${pp.size}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
      ctx.strokeText(pp.text, 0, 0);
      ctx.fillStyle = pp.color;
      ctx.shadowColor = pp.color;
      ctx.shadowBlur = 12;
      ctx.fillText(pp.text, 0, 0);
      ctx.restore();
    }
  }

  private corners(x: number, y: number, s: number, l: number): void {
    const ctx = this.ctx;
    ctx.beginPath();
    for (const [dx, dy] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      const cx = x + dx * s;
      const cy = y + dy * s;
      ctx.moveTo(cx, cy - dy * l);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx - dx * l, cy);
    }
    ctx.stroke();
  }

  // ───────────── レーダー ─────────────

  private drawRadar(world: World): void {
    const ctx = this.radarCtx;
    const S = this.radar.width;
    const c = S / 2;
    const R = c - 6 * this.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, S, S);
    const p = world.player;
    const range = 3200;

    // 背景
    ctx.fillStyle = 'rgba(4, 18, 32, 0.65)';
    ctx.beginPath();
    ctx.arc(c, c, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 232, 255, 0.35)';
    ctx.lineWidth = 1 * this.dpr;
    for (const k of [1, 0.66, 0.33]) {
      ctx.beginPath();
      ctx.arc(c, c, R * k, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(c, c - R);
    ctx.lineTo(c, c + R);
    ctx.moveTo(c - R, c);
    ctx.lineTo(c + R, c);
    ctx.stroke();
    // 回る走査線
    const sweep = (this.time * 1.8) % (Math.PI * 2);
    const grad = ctx.createConicGradient(sweep - Math.PI / 2, c, c);
    grad.addColorStop(0, 'rgba(56, 232, 255, 0.22)');
    grad.addColorStop(0.12, 'rgba(56, 232, 255, 0)');
    grad.addColorStop(1, 'rgba(56, 232, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(c, c, R, 0, Math.PI * 2);
    ctx.fill();

    // 自機の向き（水平面）を上にする
    _fwd.set(0, 0, 1).applyQuaternion(p.quat);
    const yaw = Math.atan2(_fwd.x, _fwd.z);
    const cos = Math.cos(-yaw);
    const sin = Math.sin(-yaw);
    const toRadar = (pos: Vector3): { x: number; y: number; h: number; d: number } => {
      const dx = pos.x - p.pos.x;
      const dz = pos.z - p.pos.z;
      // 右は -X（自機の右）なので左右を反転
      const rx = -(dx * cos - dz * sin);
      const rz = dx * sin + dz * cos;
      const d = Math.hypot(rx, rz);
      let k = R / range;
      let x = rx * k;
      let y = rz * k;
      const m = Math.hypot(x, y);
      if (m > R - 3 * this.dpr) {
        k = (R - 3 * this.dpr) / m;
        x *= k;
        y *= k;
      }
      return { x: c + x, y: c - y, h: pos.y - p.pos.y, d };
    };

    // 戦域の端
    const arena = world.mission.arenaRadius;
    _v.set(0, p.pos.y, 0);
    const center = toRadar(_v);
    ctx.strokeStyle = 'rgba(255, 90, 70, 0.5)';
    ctx.setLineDash([4 * this.dpr, 4 * this.dpr]);
    ctx.beginPath();
    ctx.save();
    ctx.beginPath();
    ctx.arc(c, c, R, 0, Math.PI * 2);
    ctx.clip();
    ctx.beginPath();
    ctx.arc(center.x, center.y, (arena * R) / range, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    ctx.setLineDash([]);

    for (const pk of world.pickups) {
      const r = toRadar(pk.pos);
      ctx.fillStyle = '#5cff8a';
      ctx.fillRect(r.x - 2 * this.dpr, r.y - 2 * this.dpr, 4 * this.dpr, 4 * this.dpr);
    }
    const cur = world.currentTarget?.shipId;
    for (const s of world.ships) {
      if (s.team !== 'enemy' || !s.alive) continue;
      const r = toRadar(s.pos);
      const big = s.kind === 'frigate' || s.kind === 'dreadnought';
      const size = (s.kind === 'dreadnought' ? 7 : big ? 5 : s.kind === 'missile' ? 1.6 : 2.6) * this.dpr;
      ctx.fillStyle = s.kind === 'missile' ? '#ffb03a' : s.kind === 'dreadnought' ? '#ff3a6a' : '#ff5a4a';
      // 上下の差は形で（上：▲ 下：▼ 同じくらい：●）
      ctx.beginPath();
      if (!big && Math.abs(r.h) > 250) {
        const up = r.h > 0 ? -1 : 1;
        ctx.moveTo(r.x, r.y + up * size * 1.4);
        ctx.lineTo(r.x + size * 1.2, r.y - up * size);
        ctx.lineTo(r.x - size * 1.2, r.y - up * size);
        ctx.closePath();
      } else if (big) {
        ctx.rect(r.x - size, r.y - size * 0.6, size * 2, size * 1.2);
      } else {
        ctx.arc(r.x, r.y, size, 0, Math.PI * 2);
      }
      ctx.fill();
      if (s.id === cur) {
        ctx.strokeStyle = '#ffe14a';
        ctx.lineWidth = 1.5 * this.dpr;
        ctx.beginPath();
        ctx.arc(r.x, r.y, size + 4 * this.dpr, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    // 自機
    ctx.fillStyle = '#bff6ff';
    ctx.beginPath();
    ctx.moveTo(c, c - 7 * this.dpr);
    ctx.lineTo(c + 5 * this.dpr, c + 5 * this.dpr);
    ctx.lineTo(c, c + 2 * this.dpr);
    ctx.lineTo(c - 5 * this.dpr, c + 5 * this.dpr);
    ctx.closePath();
    ctx.fill();
  }
}
