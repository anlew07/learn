import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import * as engine from './engine.js';
import { DUNGEON_ROOMS } from './run.js';

const MAX_STEPS = 18_000;
const STEP = 1 / 60;
const ORDINARY_ROOMS = DUNGEON_ROOMS.filter(room => room.enemyKind !== 'brute');

export function pressurePositions() {
  const points = [];
  for (const x of [24, 92, 160, 228, 296]) {
    for (const y of [24, 92, 160, 228, 296, 336]) {
      if (Math.hypot(x - 160, y - 278) >= 36) points.push({ x, y });
    }
  }
  return points;
}

function simulate(room, weapon, blessing, point, implementation) {
  const { createCombat, startCombat, advanceCombat, ENEMY_TYPES } = implementation;
  const combat = createCombat(1, room.enemyKind, weapon, blessing ? [blessing] : []);
  combat.enemy.x = point.x;
  combat.enemy.y = point.y;
  startCombat(combat);
  let windups = 0;
  let meleeOutOfRange = 0;
  let invalidLungeTargets = 0;
  for (let step = 0; step < MAX_STEPS && combat.phase === 'running'; step += 1) {
    const winding = combat.enemy.windup > 0;
    advanceCombat(combat, STEP);
    if (!winding && combat.enemy.windup > 0) {
      windups += 1;
      const distance = Math.hypot(
        combat.player.x - combat.enemy.x,
        combat.player.y - combat.enemy.y,
      );
      const type = ENEMY_TYPES[room.enemyKind];
      if (combat.enemy.lunge) {
        const travel = Math.hypot(combat.enemy.targetX - combat.enemy.x, combat.enemy.targetY - combat.enemy.y);
        if (travel > type.lungeDistance + 1e-9) invalidLungeTargets += 1;
      } else if (type.attackMode === 'melee' && distance > type.reach + 1e-9) {
        meleeOutOfRange += 1;
      }
    }
  }
  if (!['won', 'lost'].includes(combat.phase)) throw new Error('Unresolved ordinary encounter');
  return {
    enemy: room.enemyKind,
    weapon,
    blessing: blessing ?? 'none',
    x: point.x,
    y: point.y,
    result: combat.phase,
    hp: combat.player.hp,
    seconds: combat.elapsed,
    windups,
    attacks: combat.enemy.attacks,
    hits: combat.enemy.hits,
    damageTaken: combat.enemy.damage,
    dodges: combat.player.dodges,
    meleeOutOfRange,
    invalidLungeTargets,
    lunges: combat.enemy.lunges ?? 0,
    lungeHits: combat.enemy.lungeHits ?? 0,
    minDistance: combat.player.minDistance,
  };
}

export function ordinaryPressureMatrix({ layout = 'grid', implementation = engine } = {}) {
  if (!['grid', 'fixed'].includes(layout)) throw new Error('Unknown layout');
  return ORDINARY_ROOMS.flatMap(room => {
    const points = layout === 'fixed' ? [{ x: room.x, y: room.y }] : pressurePositions();
    // First room has no blessing; second may have one, or a diagnostic bare loadout.
    const blessings = room.enemyKind === 'spitter'
      ? [null]
      : [null, ...Object.keys(implementation.BLESSING_TYPES)];
    return Object.keys(implementation.WEAPON_TYPES).flatMap(weapon =>
      blessings.flatMap(blessing => points.map(point => simulate(room, weapon, blessing, point, implementation))),
    );
  });
}

export function summarizePressure(rows) {
  return ORDINARY_ROOMS.flatMap(room =>
    Object.keys(engine.WEAPON_TYPES).map(weapon => {
      const cases = rows.filter(row => row.enemy === room.enemyKind && row.weapon === weapon);
      return {
        enemy: room.enemyKind,
        weapon,
        cases: cases.length,
        hurt: cases.filter(row => row.damageTaken > 0).length,
        losses: cases.filter(row => row.result === 'lost').length,
        attackCases: cases.filter(row => row.attacks > 0).length,
        dodgeCases: cases.filter(row => row.dodges > 0).length,
        outOfRangeWindups: cases.reduce((sum, row) => sum + row.meleeOutOfRange, 0),
        lungeCases: cases.filter(row => row.lunges > 0).length,
        lunges: cases.reduce((sum, row) => sum + row.lunges, 0),
        lungeHits: cases.reduce((sum, row) => sum + row.lungeHits, 0),
        invalidLungeTargets: cases.reduce((sum, row) => sum + row.invalidLungeTargets, 0),
        minHp: Math.min(...cases.map(row => row.hp)),
      };
    }),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  for (const layout of ['fixed', 'grid']) {
    console.log('Ordinary encounter pressure: ' + layout + ' (deterministic, not statistical win rate)');
    console.table(summarizePressure(ordinaryPressureMatrix({ layout })));
  }
}
