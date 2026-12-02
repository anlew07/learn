/** Experimental battle values. No official simulation or save economy changes. */
export const SORTIE = Object.freeze({
  width: 320,
  height: 448,
  durationSeconds: 75,
  ticksPerSecond: 60,
  player: Object.freeze({ x: 160, y: 224, radius: 11, hp: 8, speed: 95, hurtSeconds: 1 }),
  weapon: Object.freeze({ cooldownSeconds: 0.7, range: 128, speed: 220, damage: 1, lifetimeSeconds: 1 }),
  forge: Object.freeze({ cost: 6, maxLevel: 1, damageBonus: 1 }),
  hostileProjectile: Object.freeze({ speed: 125, ttlSeconds: 4 }),
  rewards: Object.freeze({
    defeatedPerShard: 3, pickupRadius: 28, shardsPerStone: 3, maxShardStones: 2,
    baseStonesOnWin: 3, experienceOnWin: 2, progressOnWin: 2,
  }),
  skills: Object.freeze({
    choiceSeconds: 25, options: Object.freeze(["thunder", "rune"]),
    thunderCooldownSeconds: 4, thunderRange: 136, thunderTargets: 1, thunderTargetsByLevel: Object.freeze({ 1: 1, 2: 2 }), thunderChainRadius: 84, thunderDamage: 1,
    runeRechargeSeconds: 25, runeChargesByLevel: Object.freeze({ 1: 1, 2: 2 }),
  }),
  enemies: Object.freeze({
    wolf: Object.freeze({ name: "裂纹妖狼", hp: 2, speed: 38, radius: 11 }),
    shade: Object.freeze({ name: "游离妖影", hp: 1, speed: 54, radius: 9 }),
  }),
  waves: Object.freeze([
    Object.freeze({ start: 0, count: 6, duration: 25, kinds: ["wolf"] }),
    Object.freeze({ start: 25, count: 8, duration: 25, kinds: ["wolf", "shade"] }),
    Object.freeze({ start: 50, count: 10, duration: 25, kinds: ["wolf", "shade"] }),
  ]),
  mission: Object.freeze({
    options: Object.freeze(["safe", "salvage"]),
    rewardStones: 2,
    appearsAtSeconds: 10,
    expiresAtSeconds: 65,
    x: 258, y: 92,
    collectRadius: 26,
    collectSeconds: 1,
    guardTriggerRadius: 102,
  }),
});

/** Missing snapshots use legacy Lv1; present snapshots must be complete. */
export function isValidSortieSkillLevels(levels) {
  return levels === undefined || (levels !== null && typeof levels === "object" &&
    !Array.isArray(levels) && Object.keys(levels).length === SORTIE.skills.options.length &&
    SORTIE.skills.options.every((id) => Object.hasOwn(levels, id) &&
      Number.isInteger(levels[id]) && levels[id] >= 1 && levels[id] <= 2));
}
