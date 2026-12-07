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

export function simulateMatchup(weaponKind, enemyKind) {
  const combat = createCombat(1, enemyKind, weaponKind);
  startCombat(combat);

  for (let step = 0; step < MAX_STEPS && combat.phase === 'running'; step += 1) {
    advanceCombat(combat, STEP_SECONDS);
  }

  if (!['won', 'lost'].includes(combat.phase)) {
    throw new Error(`Matchup did not resolve: ${weaponKind} vs ${enemyKind}`);
  }

  return Object.freeze({
    weapon: weaponKind,
    enemy: enemyKind,
    result: combat.phase,
    hpRemaining: combat.player.hp,
    elapsedSeconds: Number(combat.elapsed.toFixed(2)),
    attacks: combat.player.attacks,
    damageDealt: combat.player.damage,
    hitsTaken: combat.enemy.hits,
    damageTaken: combat.enemy.damage,
    dodgeAttempts: combat.player.dodges,\n    averageDistance: Number((combat.player.distanceTotal / combat.player.distanceSamples).toFixed(1)),\n    minimumDistance: Number(combat.player.minDistance.toFixed(1)),
  });
}

export function buildMatchupMatrix() {
  return Object.keys(WEAPON_TYPES).flatMap(weapon =>
    Object.keys(ENEMY_TYPES).map(enemy => simulateMatchup(weapon, enemy)),
  );
}

function printReport() {
  const rows = buildMatchupMatrix();
  console.log('Weapon × enemy matchup matrix (weapon spacing AI, no blessings)');
  console.table(rows);
  console.log(
    'Note: seed is currently an identifier only; combat uses deterministic rules, not randomized trials. Distances are average/minimum player-enemy spacing in pixels.',
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  printReport();
}
