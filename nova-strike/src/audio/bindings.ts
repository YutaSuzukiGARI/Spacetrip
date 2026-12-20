import type { GameEvent } from '../sim/events';
import type { World } from '../sim/world';
import type { Sfx } from './sfx';

/** sim のイベントを効果音につなぐ。戻り値で購読をやめる */
export function bindSfx(world: World, sfx: Sfx): () => void {
  const dist = (p: { distanceTo(v: unknown): number }) => p.distanceTo(world.player.pos);
  return world.events.onAny((e: GameEvent) => {
    switch (e.type) {
      case 'fire':
        if (e.team === 'player') {
          if (e.weapon === 'repeater') sfx.repeater();
          else if (e.weapon === 'scatter') sfx.scatter();
          else if (e.weapon === 'beamTap') sfx.tap();
          else if (e.weapon === 'torpedo') sfx.torpedo();
          else if (e.weapon === 'missile' || e.weapon === 'swarm') sfx.missile();
        } else {
          sfx.enemyShot(dist(e.pos));
        }
        break;
      case 'hit':
        if (e.targetTeam === 'enemy') {
          if (e.blocked) sfx.blocked();
          else sfx.hit(e.shield);
        }
        break;
      case 'kill':
        sfx.explosion(e.size, dist(e.pos));
        break;
      case 'subsystemDestroyed':
        sfx.explosion('M', dist(e.pos));
        break;
      case 'bossChain':
        sfx.explosion(e.size, dist(e.pos));
        break;
      case 'bossBreak':
        sfx.explosion('BOSS', 0);
        break;
      case 'playerHit':
        sfx.playerHit(e.shield);
        break;
      case 'playerDown':
        sfx.stopAll();
        sfx.explosion('L', 0);
        break;
      case 'chargeStart':
        sfx.chargeStart();
        break;
      case 'chargeCancel':
        sfx.chargeStop();
        break;
      case 'beamStart':
        if (e.team === 'player') {
          sfx.chargeStop();
          sfx.beamStart(e.charge);
        } else {
          sfx.bigBeam();
        }
        break;
      case 'beamEnd':
        if (e.team === 'player') sfx.beamStop();
        break;
      case 'lock':
        sfx.lock(e.count);
        break;
      case 'emp':
        sfx.emp();
        break;
      case 'overheat':
        sfx.overheat();
        break;
      case 'dodge':
        sfx.dodge();
        break;
      case 'bump':
        sfx.playerHit(true);
        break;
      case 'pickup':
        sfx.pickup();
        break;
      case 'warpIn':
        sfx.warp(e.size === 'L', dist(e.pos));
        break;
      case 'bossWarning':
        sfx.alarm();
        sfx.setMusic(2);
        break;
      case 'bossCannonCharge':
        sfx.cannonCharge();
        break;
      case 'missionComplete':
        sfx.setMusic(0);
        sfx.fanfare(true);
        break;
      case 'missionFailed':
        sfx.setMusic(0);
        sfx.fanfare(false);
        break;
      default:
        break;
    }
  });
}
