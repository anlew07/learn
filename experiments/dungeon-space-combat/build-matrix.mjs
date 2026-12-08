import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import {
  advanceCombat,
  createCombat,
  ENEMY_TYPES,
  WEAPON_TYPES,
  startCombat,
} from './engine.js';

const MAX_STEPS = 18_000;
const STEP_SECONDS = 1 / 60;

export const DUNGEON_BUILDS = Object.freeze([
  Object.freeze({ id: 'baseline', name: '基础构筑', blessings: Object.freeze([]), awakenings: Object.freeze([]) }),
  Object.freeze({ id: 'keen-edge', name: '锋刃', blessings: Object.freeze(['keen_edge']), awakenings: Object.freeze([]) }),
  Object.freeze({ id: 'quick-hands', name: '迅捷', blessings: Object.freeze(['quick_hands']), awakenings: Object.freeze([]) }),
  Object.freeze({ id: 'keen-quick', name: '锋速连斩', blessings: Object.freeze(['keen_edge', 'quick_hands']), awakenings: Object.freeze([]) }),
  Object.freeze({ id: 'armor-shatter', name: '破甲·碎甲连斩', blessings: Object.freeze(['keen_edge']), awakenings: Object.freeze(['armor_break']) }),
  Object.freeze({ id: 'wind-tempo', name: '疾风迅捷', blessings: Object.freeze(['quick_hands']), awakenings: Object.freeze(['wind_step']) }),
]);

export function simulateBuild(weaponKind, enemyKind, build) {
  const combat = createCombat(1, enemyKind, weaponKind, [...build.blessings], [...build.awakenings]);
  startCombat(combat);

  for (let step = 0; step < MAX_STEPS && combat.phase === 'running'; step += 1) {
    advanceCombat(combat, STEP_SECONDS);
  }

  if (!['won', 'lost'].includes(combat.phase)) {
    throw new Error(`Build simulation did not resolve: ${weaponKind} / ${enemyKind} / ${build.id}`);
  }

  return Object.freeze({
    weapon: weaponKind,
    enemy: enemyKind,
    build: build.id,
    result: combat.phase,
    hpRemaining: combat.player.hp,
    elapsedSeconds: Number(combat.elapsed.toFixed(2)),
    attacks: combat.player.attacks,
    damageDealt: combat.player.damage,
    damageTaken: combat.enemy.damage,
    dodgeAttempts: combat.player.dodges,
    averageDistance: Number((combat.player.distanceTotal / combat.player.distanceSamples).toFixed(1)),
  });
}

export function buildLoadoutMatrix() {
  return Object.keys(WEAPON_TYPES).flatMap(weapon =>
    Object.keys(ENEMY_TYPES).flatMap(enemy =>
      DUNGEON_BUILDS.map(build => simulateBuild(weapon, enemy, build)),
    ),
  );
}

function printReport() {
  const rows = buildLoadoutMatrix();
  console.log('Weapon × enemy × build matrix (deterministic rules, no random trials)');
  console.table(rows);
  console.log(`Compared ${rows.length} matchups. Seed is an identifier only; these are deterministic comparisons, not statistical win rates.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  printReport();
}
