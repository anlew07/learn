import {
  advanceCombat,
  createCombat,
  pauseCombat,
  resumeCombat,
  startCombat,
  ENEMY_TYPES,
} from './engine.js';

export const DUNGEON_ROOMS = Object.freeze([
  Object.freeze({
    id: 'stone-path',
    name: '石径',
    enemyKind: 'spitter',
    enemyLabel: ENEMY_TYPES.spitter.name,
    description: '腐雾虫会拉开距离，锁定地面后喷吐',
    x: 160,
    y: 92,
  }),
  Object.freeze({
    id: 'moss-hall',
    name: '苔痕回廊',
    enemyKind: 'chaser',
    enemyLabel: ENEMY_TYPES.chaser.name,
    description: '裂牙兽会持续追近，并在近身后发动扑咬',
    x: 248,
    y: 104,
  }),
  Object.freeze({
    id: 'broken-sanctum',
    name: '断誓祭厅',
    enemyKind: 'brute',
    enemyLabel: ENEMY_TYPES.brute.name,
    description: '石甲督军会蓄力发动大范围重击',
    x: 160,
    y: 92,
  }),
]);

const ROOM_TRANSITION_SECONDS = 0.85;

function createRoomCombat(seed, roomIndex, weaponKind) {
  const room = DUNGEON_ROOMS[roomIndex];
  const combat = createCombat(seed + roomIndex * 101, room.enemyKind, weaponKind);
  combat.enemy.x = room.x;
  combat.enemy.y = room.y;
  combat.log = `进入${room.name}。遭遇：${room.enemyLabel}。`;
  return combat;
}

export function createDungeonRun(seed = 1, weaponKind = 'shortblade') {
  return {
    seed,
    phase: 'ready',
    roomIndex: 0,
    transitionElapsed: 0,
    weaponKind,\n    combat: createRoomCombat(seed, 0, weaponKind),
    log: '沿着石径进入地牢。角色会自主探索并处理遭遇。',
  };
}

export function startDungeonRun(run) {
  if (run.phase !== 'ready') return false;
  run.phase = 'running';
  startCombat(run.combat);
  run.log = run.combat.log;
  return true;
}

export function pauseDungeonRun(run) {
  if (run.phase !== 'running') return false;
  if (run.combat.phase === 'running') pauseCombat(run.combat);
  run.phase = 'paused';
  run.log = '探索已暂停。暂停期间不会战斗、移动或切换房间。';
  return true;
}

export function resumeDungeonRun(run) {
  if (run.phase !== 'paused') return false;
  if (run.combat.phase === 'paused') resumeCombat(run.combat);
  run.phase = 'running';
  run.log = '继续探索。';
  return true;
}

function enterNextRoom(run) {
  run.roomIndex += 1;
  run.transitionElapsed = 0;
  run.combat = createRoomCombat(run.seed, run.roomIndex, run.weaponKind);
  startCombat(run.combat);
  run.log = `穿过通道，进入${DUNGEON_ROOMS[run.roomIndex].name}。`;
}

export function advanceDungeonRun(run, deltaSeconds) {
  if (run.phase !== 'running') return false;
  const delta = Math.max(0, Math.min(0.1, Number(deltaSeconds) || 0));

  if (run.combat.phase === 'running') {
    advanceCombat(run.combat, delta);
    run.log = run.combat.log;
    if (run.combat.phase === 'won' && run.roomIndex === DUNGEON_ROOMS.length - 1) {
      run.phase = 'won';
      run.log = '地牢前段已清理完成。你穿过了全部房间。';
    }
    return true;
  }

  if (run.combat.phase === 'won') {
    run.transitionElapsed += delta;
    if (run.transitionElapsed >= ROOM_TRANSITION_SECONDS) enterNextRoom(run);
    return true;
  }

  if (run.combat.phase === 'lost') {
    run.phase = 'lost';
    run.log = '冒险者倒下了。本次探索结束。';
    return true;
  }

  return false;
}
