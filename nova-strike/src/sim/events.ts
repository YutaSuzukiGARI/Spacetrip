import type { Vector3 } from 'three';
import type { DamageType, EnemyKind, SizeClass, SubsystemType } from '../data/types';

export type Team = 'player' | 'enemy';
export type ShipKind = 'player' | EnemyKind;
export type FireWeapon = 'repeater' | 'scatter' | 'beamTap' | 'missile' | 'torpedo' | 'swarm' | 'enemyBolt' | 'enemyOrb' | 'enemyMissile';

/** sim が流すイベント。Vector3 は sim 側で複製済み（受け取った側で保持してよい） */
export type GameEvent =
  | { type: 'fire'; weapon: FireWeapon; pos: Vector3; dir: Vector3; team: Team; ownerId: number; color: number }
  | {
      type: 'hit';
      pos: Vector3;
      targetId: number;
      targetTeam: Team;
      shield: boolean;
      damage: number;
      blocked: boolean;
      subsystem: boolean;
      damageType: DamageType;
    }
  | { type: 'kill'; id: number; kind: ShipKind; pos: Vector3; vel: Vector3; size: SizeClass; score: number; combo: number; radius: number }
  | { type: 'subsystemDestroyed'; shipId: number; index: number; subType: SubsystemType; pos: Vector3; score: number; combo: number }
  | { type: 'playerHit'; damage: number; shield: boolean; from: Vector3 }
  | { type: 'playerDown'; pos: Vector3 }
  | { type: 'chargeStart' }
  | { type: 'chargeCancel' }
  | { type: 'beamStart'; beamId: number; team: Team; charge: number }
  | { type: 'beamEnd'; beamId: number; team: Team }
  | { type: 'lock'; targetId: number; count: number }
  | { type: 'missileVolley'; count: number }
  | { type: 'emp'; pos: Vector3; radius: number }
  | { type: 'explosion'; pos: Vector3; radius: number; size: SizeClass }
  | { type: 'overheat' }
  | { type: 'dodge'; dir: number }
  | { type: 'bump'; pos: Vector3 }
  | { type: 'pickup'; kind: 'repair'; pos: Vector3 }
  | { type: 'wave'; index: number; label: string; message: string }
  | { type: 'warpIn'; id: number; pos: Vector3; size: SizeClass }
  | { type: 'bossWarning' }
  | { type: 'bossArrive'; id: number; pos: Vector3 }
  | { type: 'bossPhase'; phase: number }
  | { type: 'bossCannonCharge' }
  | { type: 'bossCannonFire' }
  | { type: 'bossMissiles'; count: number }
  | { type: 'bossDying'; pos: Vector3 }
  | { type: 'bossChain'; pos: Vector3; size: SizeClass }
  | { type: 'bossBreak'; id: number }
  | { type: 'shieldBlocked'; pos: Vector3 }
  | { type: 'outOfBounds'; active: boolean }
  | { type: 'missionComplete' }
  | { type: 'missionFailed' };
