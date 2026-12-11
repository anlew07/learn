import {
  advanceCombat,
  createCombat,
  pauseCombat,
  resumeCombat,
  startCombat,
  ENEMY_TYPES,
  BLESSING_TYPES,
  ELITE_REWARDS,
} from './engine.js';

export const DUNGEON_DIFFICULTIES = Object.freeze({
  normal: Object.freeze({ name: '普通冒险', healthMultipliers: Object.freeze([1, 1, 1]), carryHealth: false }),
  danger: Object.freeze({ name: '险境挑战', healthMultipliers: Object.freeze([2.5, 1.25, 2.75]), carryHealth: true }),
});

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
    description: '裂牙兽会追近扑咬，也会预警后扑向锁定落点',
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

function offerBlessings(seed, roomIndex) {
  const choices = Object.keys(BLESSING_TYPES);
  let value = (seed ^ (roomIndex * 0x9e3779b9)) >>> 0;
  for (let i = choices.length - 1; i > 0; i -= 1) {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    const j = value % (i + 1);
    [choices[i], choices[j]] = [choices[j], choices[i]];
  }
  return choices.slice(0, 2);
}

function createRoomCombat(seed, roomIndex, weaponKind, blessings, awakenings, difficulty) {
  const room = DUNGEON_ROOMS[roomIndex];
  const combat = createCombat(seed + roomIndex * 101, room.enemyKind, weaponKind, blessings, awakenings);
  combat.enemy.maxHp = Math.round(combat.enemy.maxHp * DUNGEON_DIFFICULTIES[difficulty].healthMultipliers[roomIndex]);
  combat.enemy.hp = combat.enemy.maxHp;
  combat.enemy.x = room.x;
  combat.enemy.y = room.y;
  combat.log = `进入${room.name}。遭遇：${room.enemyLabel}。`;
  return combat;
}

export function createDungeonRun(seed = 1, weaponKind = 'shortblade', startingAwakenings = [], difficulty = 'normal') {
  if (!Object.hasOwn(DUNGEON_DIFFICULTIES, difficulty)) throw new Error('Unknown dungeon difficulty');
  return {
    difficulty,
    seed,
    phase: 'ready',
    roomIndex: 0,
    transitionElapsed: 0,
    weaponKind,
    blessings: [],
    awakenings: [...startingAwakenings],
    availableBlessings: [],
    availableRewards: [],
    roomResults: [],
    combat: createRoomCombat(seed, 0, weaponKind, [], startingAwakenings, difficulty),
    log: '沿着石径进入地牢。角色会自主探索并处理遭遇。',
  };
}

function recordRoomResult(run) {
  if (run.roomResults.some(result => result.roomIndex === run.roomIndex)) return;
  const room = DUNGEON_ROOMS[run.roomIndex];
  const combat = run.combat;
  run.roomResults.push({
    roomIndex: run.roomIndex,
    roomName: room.name,
    enemyName: ENEMY_TYPES[combat.enemy.kind].name,
    result: combat.phase,
    seconds: Number(combat.elapsed.toFixed(2)),
    damageDealt: combat.player.damage,
    damageTaken: combat.enemy.damage,
    attacks: combat.player.attacks,
    dodgeAttempts: combat.player.dodges,
    remainingHp: combat.player.hp,
  });
}

export function summarizeDungeonRun(run) {
  const rooms = (run.roomResults ?? []).map(room => ({ ...room }));
  return {
    roomsCleared: rooms.filter(room => room.result === 'won').length,
    roomsTotal: DUNGEON_ROOMS.length,
    damageDealt: rooms.reduce((sum, room) => sum + room.damageDealt, 0),
    damageTaken: rooms.reduce((sum, room) => sum + room.damageTaken, 0),
    attacks: rooms.reduce((sum, room) => sum + room.attacks, 0),
    dodgeAttempts: rooms.reduce((sum, room) => sum + room.dodgeAttempts, 0),
    elapsedSeconds: Number(rooms.reduce((sum, room) => sum + room.seconds, 0).toFixed(1)),
    blessings: [...run.blessings],
    awakenings: [...run.awakenings],
    rooms,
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
  run.log = run.combat.log;
  return true;
}

function enterNextRoom(run) {
  const previousHp = run.combat.player.hp;
  run.roomIndex += 1;
  run.combat = createRoomCombat(run.seed, run.roomIndex, run.weaponKind, run.blessings, run.awakenings, run.difficulty);
  if (DUNGEON_DIFFICULTIES[run.difficulty].carryHealth) run.combat.player.hp = previousHp;
  startCombat(run.combat);
  run.phase = 'running';
  run.log = `选择生效。进入${DUNGEON_ROOMS[run.roomIndex].name}。`;
}

export function chooseDungeonBlessing(run, blessingId) {
  if (run.phase !== 'choice' || !run.availableBlessings.includes(blessingId)) return false;
  run.blessings.push(blessingId);
  run.availableBlessings = [];
  enterNextRoom(run);
  return true;
}

export function chooseEliteReward(run, rewardId) {
  if (run.phase !== 'reward' || !run.availableRewards.includes(rewardId)) return false;
  run.awakenings.push(rewardId);
  run.availableRewards = [];
  run.phase = 'won';
  run.log = `精英奖励已获得：${ELITE_REWARDS[rewardId].name}。本次地牢探索完成。`;
  return true;
}

export function advanceDungeonRun(run, deltaSeconds) {
  if (run.phase !== 'running') return false;
  const delta = Math.max(0, Math.min(0.1, Number(deltaSeconds) || 0));

  if (run.combat.phase === 'running') {
    if (!advanceCombat(run.combat, delta)) return false;
    run.log = run.combat.log;
    if (run.combat.phase === 'won' || run.combat.phase === 'lost') recordRoomResult(run);
    if (run.combat.phase === 'lost') {
      run.phase = 'lost';
      run.log = '冒险者倒下了。本次探索结束。';
    } else if (run.combat.phase === 'won' && run.roomIndex === DUNGEON_ROOMS.length - 1) {
      run.phase = 'reward';
      run.availableRewards = Object.keys(ELITE_REWARDS).filter(id => !run.awakenings.includes(id));
      if (run.availableRewards.length === 0) {
        run.phase = 'won';
        run.log = '石甲督军倒下了。所有精英刻印均已收集，本次探索完成。';
      } else {
        run.log = '石甲督军倒下了。选择一枚精英刻印，下一次冒险即可生效。';
      }
    } else if (run.combat.phase === 'won') {
      run.phase = 'choice';
      run.availableBlessings = offerBlessings(run.seed, run.roomIndex);
      run.log = '房间已清理。选择一项祝福，再进入下一间房。';
    }
    return true;
  }

  if (run.combat.phase === 'won') return false;

  if (run.combat.phase === 'lost') {
    run.phase = 'lost';
    run.log = '冒险者倒下了。本次探索结束。';
    return true;
  }

  return false;
}
