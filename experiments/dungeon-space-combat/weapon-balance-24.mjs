import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { ELITE_REWARDS, WEAPON_TYPES } from './engine.js';
import {
  advanceDungeonSession, beginNextDungeonSessionRun,
  chooseDungeonSessionBlessing, chooseDungeonSessionEliteReward,
  createDungeonSession, startDungeonSession,
} from './session.js';

const STEP = 1 / 60;
const MAX_ROOM_STEPS = 18_000;
const CHOICE_INDEXES = [0, 1];

function requireTransition(result, message) {
  if (!result) throw new Error(message);
}

function advanceToRoomBoundary(session) {
  const run = session.run;
  for (let step = 0; step < MAX_ROOM_STEPS && run.phase === 'running'; step += 1) {
    requireTransition(advanceDungeonSession(session, STEP), 'Room did not advance');
  }
  if (run.phase === 'running') throw new Error('Room exceeded the simulation step limit');
}

export function simulateWeaponBalance(seedCount = 40) {
  if (!Number.isInteger(seedCount) || seedCount < 1) throw new Error('Invalid seed count');
  const rows = [];
  for (let seed = 1; seed <= seedCount; seed += 1) {
    for (const weapon of Object.keys(WEAPON_TYPES)) {
      for (const firstChoice of CHOICE_INDEXES) {
        for (const secondChoice of CHOICE_INDEXES) {
          for (const firstReward of Object.keys(ELITE_REWARDS)) {
            const session = createDungeonSession(seed, weapon);
            requireTransition(startDungeonSession(session), 'Cannot start dungeon session');
            const rooms = [];
            while (session.phase === 'active') {
              const run = session.run;
              for (let roomIndex = 0; roomIndex < 3; roomIndex += 1) {
                advanceToRoomBoundary(session);
                const combat = run.combat;
                rooms.push({
                  runNumber: session.runNumber,
                  roomIndex: run.roomIndex,
                  enemy: combat.enemy.kind,
                  result: combat.phase,
                  seconds: combat.elapsed,
                  damageDealt: combat.player.damage,
                  damageTaken: combat.enemy.damage,
                  enemyAttacks: combat.enemy.attacks,
                  enemyHits: combat.enemy.hits,
                  lungeAttempts: combat.enemy.lungeAttempts,
                  lungeHits: combat.enemy.lungeHits,
                  lungeAvoided: combat.enemy.lunges - combat.enemy.lungeHits,
                  lungeMisses: combat.enemy.lunges - combat.enemy.lungeHits,
                  lungeInterrupted: combat.phase === 'won' ? combat.enemy.lungeAttempts - combat.enemy.lunges : 0,
                  lungeUnresolved: combat.phase !== 'won' ? combat.enemy.lungeAttempts - combat.enemy.lunges : 0,
                  hpRemaining: combat.player.hp,
                  playerAttacks: combat.player.attacks,
                  dodgeAttempts: combat.player.dodges,
                  blessings: [...run.blessings],
                  awakenings: [...run.awakenings],
                });
                if (run.phase === 'choice') {
                  const index = roomIndex === 0 ? firstChoice : secondChoice;
                  requireTransition(
                    chooseDungeonSessionBlessing(session, run.availableBlessings[index]),
                    'Cannot select offered blessing',
                  );
                } else if (run.phase === 'reward') {
                  const reward = run.availableRewards.includes(firstReward)
                    ? firstReward : run.availableRewards[0];
                  requireTransition(
                    chooseDungeonSessionEliteReward(session, reward),
                    'Cannot select elite reward',
                  );
                } else break;
              }
              if (session.phase === 'between-runs') {
                requireTransition(beginNextDungeonSessionRun(session), 'Cannot begin next run');
              } else break;
            }
            if (!['complete', 'failed'].includes(session.phase)) {
              throw new Error('Session did not reach a terminal state');
            }
            rows.push({
              key: [seed, firstChoice, secondChoice, firstReward].join('|'),
              seed, weapon, firstChoice, secondChoice, firstReward,
              outcome: session.phase, rooms,
            });
          }
        }
      }
    }
  }
  return rows;
}

function sessionMetrics(session) {
  return {
    seconds: session.rooms.reduce((sum, room) => sum + room.seconds, 0),
    damageDealt: session.rooms.reduce((sum, room) => sum + room.damageDealt, 0),
    damageTaken: session.rooms.reduce((sum, room) => sum + room.damageTaken, 0),
    enemyAttacks: session.rooms.reduce((sum, room) => sum + room.enemyAttacks, 0),
    enemyHits: session.rooms.reduce((sum, room) => sum + room.enemyHits, 0),
    lungeAttempts: session.rooms.reduce((sum, room) => sum + room.lungeAttempts, 0),
    lungeHits: session.rooms.reduce((sum, room) => sum + room.lungeHits, 0),
    lungeAvoided: session.rooms.reduce((sum, room) => sum + room.lungeAvoided, 0),
    minHp: Math.min(...session.rooms.map(room => room.hpRemaining)),
  };
}

function dominates(first, second) {
  return first.seconds <= second.seconds
    && first.damageTaken <= second.damageTaken
    && first.minHp >= second.minHp
    && (first.seconds < second.seconds
      || first.damageTaken < second.damageTaken
      || first.minHp > second.minHp);
}

export function summarizeWeaponBalance(rows) {
  return Object.keys(WEAPON_TYPES).map(weapon => {
    const sessions = rows.filter(row => row.weapon === weapon);
    const rooms = sessions.flatMap(session => session.rooms);
    return {
      weapon,
      sessions: sessions.length,
      completed: sessions.filter(session => session.outcome === 'complete').length,
      avgRoomSeconds: Number((rooms.reduce((sum, room) => sum + room.seconds, 0) / rooms.length).toFixed(2)),
      avgDamageDealt: Number((rooms.reduce((sum, room) => sum + room.damageDealt, 0) / rooms.length).toFixed(2)),
      avgDamageTaken: Number((rooms.reduce((sum, room) => sum + room.damageTaken, 0) / rooms.length).toFixed(2)),
      avgEnemyAttacks: Number((rooms.reduce((sum, room) => sum + room.enemyAttacks, 0) / rooms.length).toFixed(3)),
      avgLungeAttempts: Number((rooms.reduce((sum, room) => sum + room.lungeAttempts, 0) / rooms.length).toFixed(3)),
      avgLungeHits: Number((rooms.reduce((sum, room) => sum + room.lungeHits, 0) / rooms.length).toFixed(3)),
      avgLungeAvoided: Number((rooms.reduce((sum, room) => sum + room.lungeAvoided, 0) / rooms.length).toFixed(3)),
      avgEnemyHits: Number((rooms.reduce((sum, room) => sum + room.enemyHits, 0) / rooms.length).toFixed(3)),
      avgLungeMisses: Number((rooms.reduce((sum, room) => sum + room.lungeMisses, 0) / rooms.length).toFixed(3)),
      avgLungeInterrupted: Number((rooms.reduce((sum, room) => sum + room.lungeInterrupted, 0) / rooms.length).toFixed(3)),
      minHp: Math.min(...rooms.map(room => room.hpRemaining)),
    };
  });
}

export function compareWeaponBalance(rows) {
  const weapons = Object.keys(WEAPON_TYPES);
  const results = [];
  for (let i = 0; i < weapons.length; i += 1) {
    for (let j = i + 1; j < weapons.length; j += 1) {
      const firstWeapon = weapons[i], secondWeapon = weapons[j];
      const firstRows = rows.filter(row => row.weapon === firstWeapon);
      const secondByKey = new Map(rows.filter(row => row.weapon === secondWeapon).map(row => [row.key, row]));
      let firstDominates = 0, secondDominates = 0, tradeoffs = 0;
      for (const first of firstRows) {
        const second = secondByKey.get(first.key);
        if (!second) throw new Error('Missing paired weapon session: ' + first.key);
        const a = sessionMetrics(first), b = sessionMetrics(second);
        if (first.outcome !== second.outcome) {
          if (first.outcome === 'complete') firstDominates += 1;
          else if (second.outcome === 'complete') secondDominates += 1;
          else throw new Error('Unknown paired session outcome');
        } else if (first.outcome === 'failed' && first.rooms.length !== second.rooms.length) {
          if (first.rooms.length > second.rooms.length) firstDominates += 1;
          else secondDominates += 1;
        } else if (dominates(a, b)) firstDominates += 1;
        else if (dominates(b, a)) secondDominates += 1;
        else tradeoffs += 1;
      }
      results.push({ firstWeapon, secondWeapon, pairedSessions: firstRows.length, firstDominates, secondDominates, tradeoffs });
    }
  }
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const seedArgument = process.argv.find(argument => argument.startsWith('--seeds='));
  const seedCount = seedArgument ? Number(seedArgument.slice('--seeds='.length)) : 40;
  const rows = simulateWeaponBalance(seedCount);
  console.log('Weapon role matrix: ' + rows.length + ' paired full-session scenarios');
  console.table(summarizeWeaponBalance(rows));
  console.table(compareWeaponBalance(rows));
  console.log('Seeds alter blessing offers, not enemy randomness; deterministic rule coverage, not statistical win rates.');
}
