export const ROOM = Object.freeze({ width: 320, height: 360, padding: 24 });
export const PLAYER = Object.freeze({ maxHp: 30, speed: 76 });
export const BLESSING_TYPES = Object.freeze({
  keen_edge: Object.freeze({ id: 'keen_edge', name: '锋刃祝福', description: '每次命中伤害 +1', damage: 1, reach: 0, intervalMultiplier: 1 }),
  long_stride: Object.freeze({ id: 'long_stride', name: '远征祝福', description: '攻击距离 +14', damage: 0, reach: 14, intervalMultiplier: 1 }),
  quick_hands: Object.freeze({ id: 'quick_hands', name: '迅捷祝福', description: '攻击间隔缩短 12%', damage: 0, reach: 0, intervalMultiplier: 0.88 }),
});
export const BLESSING_COMBOS = Object.freeze({
  keen_edge_quick_hands: Object.freeze({
    id: 'keen_edge_quick_hands',
    blessings: Object.freeze(['keen_edge', 'quick_hands']),
    name: '锋速连斩',
    description: '每第 3 次命中额外造成 2 点伤害',
    bonusEvery: 3,
    bonusDamage: 2,
  }),
  keen_edge_armor_break: Object.freeze({
    id: 'keen_edge_armor_break',
    blessings: Object.freeze(['keen_edge']),
    awakenings: Object.freeze(['armor_break']),
    name: '碎甲连斩',
    description: '每第 3 次命中额外造成 2 点伤害',
    bonusEvery: 3,
    bonusDamage: 2,
  }),
});

export const ELITE_REWARDS = Object.freeze({
  armor_break: Object.freeze({
    id: 'armor_break', name: '破甲刻印', description: '所有武器命中伤害 +1',
    damage: 1, intervalMultiplier: 1,
  }),
  wind_step: Object.freeze({
    id: 'wind_step', name: '疾风刻印', description: '攻击间隔额外缩短 10%',
    damage: 0, intervalMultiplier: 0.9,
  }),
});

export const WEAPON_TYPES = Object.freeze({
  shortblade: Object.freeze({
    id: 'shortblade', name: '旅人短剑', role: '均衡近战',
    damage: 6, reach: 46, preferredRange: 0, interval: 0.72, color: '#e0c17f',
  }),
  spear: Object.freeze({
    id: 'spear', name: '巡林长枪', role: '长距离突刺',
    damage: 6, reach: 72, preferredRange: 56, interval: 0.92, color: '#8fb8a0',
  }),
  staff: Object.freeze({
    id: 'staff', name: '星纹法杖', role: '远程法术',
    damage: 4, reach: 104, preferredRange: 84, interval: 0.78, color: '#9e9bd4',
  }),
});

function getWeaponType(kind) {
  const weapon = WEAPON_TYPES[kind];
  if (!weapon) throw new Error(`Unknown weapon kind: ${kind}`);
  return weapon;
}

export const ENEMY_TYPES = Object.freeze({
  spitter: Object.freeze({
    id: 'spitter',
    attackMode: 'targeted',
    name: '腐雾虫',
    role: '远程牵制',
    maxHp: 24,
    speed: 26,
    attack: 5,
    interval: 1.55,
    windup: 0.78,
    reach: 23,
    preferredRange: 112,
    rangeTolerance: 18,
    dodgeSpeed: 95,
    color: '#78945d',
  }),
  chaser: Object.freeze({
    id: 'chaser',
    attackMode: 'melee',
    name: '裂牙兽',
    role: '近战追猎',
    maxHp: 28,
    speed: 43,
    lungeDistance: 72,
    lungeMinRange: 55,
    lungeDuration: 0.18,
    attack: 4,
    interval: 1.15,
    windup: 0.58,
    reach: 31,
    preferredRange: 0,
    rangeTolerance: 0,
    dodgeSpeed: 95,
    color: '#b77a57',
  }),
  brute: Object.freeze({
    id: 'brute',
    attackMode: 'targeted',
    name: '石甲督军',
    role: '精英范围重击',
    maxHp: 42,
    speed: 22,
    attack: 8,
    interval: 2.0,
    windup: 0.92,
    reach: 42,
    engageRange: 128,
    impactReach: 54,
    dodgeWindow: 0.45,
    preferredRange: 0,
    rangeTolerance: 0,
    dodgeSpeed: 130,
    color: '#9a83b8',
  }),
});

export function getCombatBuildStats(player) {
  const weapon = getWeaponType(player.weapon);
  const blessingBonuses = player.blessings.reduce((sum, id) => {
    const blessing = BLESSING_TYPES[id];
    sum.damage += blessing.damage;
    sum.reach += blessing.reach;
    sum.intervalMultiplier *= blessing.intervalMultiplier;
    return sum;
  }, { damage: 0, reach: 0, intervalMultiplier: 1 });
  const awakeningBonuses = player.awakenings.reduce((sum, id) => {
    const reward = ELITE_REWARDS[id];
    sum.damage += reward.damage;
    sum.intervalMultiplier *= reward.intervalMultiplier;
    return sum;
  }, { damage: 0, intervalMultiplier: 1 });
  const activeCombos = Object.values(BLESSING_COMBOS).filter(combo =>
    combo.blessings.every(id => player.blessings.includes(id))
    && (combo.awakenings ?? []).every(id => player.awakenings.includes(id)),
  );
  const nextHitCombos = activeCombos.filter(combo =>
    (player.attacks + 1) % combo.bonusEvery === 0,
  );
  const damage = weapon.damage + blessingBonuses.damage + awakeningBonuses.damage;
  const comboDamage = nextHitCombos.reduce((sum, combo) => sum + combo.bonusDamage, 0);

  return {
    damage,
    nextHitDamage: damage + comboDamage,
    reach: weapon.reach + blessingBonuses.reach,
    interval: weapon.interval * blessingBonuses.intervalMultiplier * awakeningBonuses.intervalMultiplier,
    combos: activeCombos.map(combo => ({ id: combo.id, name: combo.name, description: combo.description })),
    nextHitCombos: nextHitCombos.map(combo => ({ id: combo.id, name: combo.name, description: combo.description })),
  };
}

function getEnemyType(kind) {
  const type = ENEMY_TYPES[kind];
  if (!type) throw new Error(`Unknown enemy kind: ${kind}`);
  return type;
}

export function createCombat(seed = 1, enemyKind = 'spitter', weaponKind = 'shortblade', blessings = [], awakenings = []) {
  const type = getEnemyType(enemyKind);
  const weapon = getWeaponType(weaponKind);
  for (const id of blessings) if (!BLESSING_TYPES[id]) throw new Error(`Unknown blessing: ${id}`);
  for (const id of awakenings) if (!ELITE_REWARDS[id]) throw new Error(`Unknown elite reward: ${id}`);
  return {
    seed,
    phase: 'ready',
    elapsed: 0,
    player: {
      x: 160, y: 278, hp: PLAYER.maxHp, cooldown: 0, weapon: weapon.id, blessings: [...blessings], awakenings: [...awakenings],
      attacks: 0, damage: 0, dodges: 0,
      distanceTotal: 0, distanceSamples: 0, minDistance: Number.POSITIVE_INFINITY,
    },
    enemy: {
      kind: type.id,
      enraged: false,
      x: 160, y: 92, hp: type.maxHp, maxHp: type.maxHp,
      cooldown: 0.55, windup: 0, windupElapsed: 0, dodgeAttempted: false, dodgeDirection: null, targetX: 160, targetY: 278,
      attacks: 0, damage: 0, hits: 0, lunge: null, lungeAttempts: 0, lunges: 0, lungeHits: 0,
    },
    log: `你进入了房间。遭遇：${type.name}（${type.role}）。`,
  };
}

export function startCombat(state) {
  if (state.phase !== 'ready') return false;
  state.phase = 'running';
  state.log = '冒险开始：角色会自主接敌、攻击，并尝试躲避预警。';
  return true;
}

export function pauseCombat(state) {
  if (state.phase !== 'running') return false;
  state.phase = 'paused';
  state.log = '冒险已暂停。前台时间不会继续推进。';
  return true;
}

export function resumeCombat(state) {
  if (state.phase !== 'paused') return false;
  state.phase = 'running';
  state.log = '继续冒险。';
  return true;
}

function clampActor(actor) {
  actor.x = Math.max(ROOM.padding, Math.min(ROOM.width - ROOM.padding, actor.x));
  actor.y = Math.max(ROOM.padding, Math.min(ROOM.height - ROOM.padding, actor.y));
}

function moveToward(actor, target, speed, dt) {
  const dx = target.x - actor.x;
  const dy = target.y - actor.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 0.001) return distance;
  const travel = Math.min(distance, speed * dt);
  actor.x += (dx / distance) * travel;
  actor.y += (dy / distance) * travel;
  return distance;
}

function moveAway(actor, target, speed, dt) {
  const dx = actor.x - target.x;
  const dy = actor.y - target.y;
  const distance = Math.hypot(dx, dy) || 1;
  const travel = Math.min(distance, speed * dt);
  actor.x += (dx / distance) * travel;
  actor.y += (dy / distance) * travel;
}

function dodgeTelegraph(player, enemy, type, dt) {
  const dx = enemy.targetX - player.x;
  const dy = enemy.targetY - player.y;
  const distance = Math.hypot(dx, dy);
  if (distance > (type.impactReach ?? type.reach) + 8) return false;

  if (!enemy.dodgeDirection) {
    let axisX = dx;
    let axisY = dy;
    let axisLength = distance;
    if (axisLength < 0.001) {
      axisX = player.x - enemy.x;
      axisY = player.y - enemy.y;
      axisLength = Math.hypot(axisX, axisY) || 1;
    }
    const side = enemy.attacks % 2 === 0 ? 1 : -1;
    enemy.dodgeDirection = { x: (-axisY / axisLength) * side, y: (axisX / axisLength) * side };
  }

  const travel = Math.min(type.dodgeSpeed * dt, 8);
  player.x += enemy.dodgeDirection.x * travel;
  player.y += enemy.dodgeDirection.y * travel;
  clampActor(player);
  return true;
}
function resolveEnemyAttack(state, type) {
  const { player, enemy } = state;
  enemy.attacks += 1;
  if (enemy.lunge) enemy.lunges += 1;
  const impactX = type.attackMode === 'melee' ? enemy.x : enemy.targetX;
  const impactY = type.attackMode === 'melee' ? enemy.y : enemy.targetY;
  const distance = Math.hypot(player.x - impactX, player.y - impactY);
  const impactReach = type.impactReach ?? type.reach;
  const attackDamage = type.attack + (enemy.enraged ? 1 : 0);
  if (distance <= impactReach) {
    player.hp = Math.max(0, player.hp - attackDamage);
    enemy.hits += 1;
    if (enemy.lunge) enemy.lungeHits += 1;
    enemy.damage += attackDamage;
    state.log = `${type.name}命中！冒险者受到 ${attackDamage} 点伤害。`;
  } else {
    state.log = `${type.name}的攻击落空，冒险者躲开了危险。`;
  }
  enemy.cooldown = type.interval * (enemy.enraged ? 0.8 : 1);
  enemy.dodgeDirection = null;
  enemy.lunge = null;
}

function tick(state, dt) {
  const { player, enemy } = state;
  const type = getEnemyType(enemy.kind);
  const weapon = getWeaponType(player.weapon);
  const buildStats = getCombatBuildStats(player);
  const comboBonus = buildStats.nextHitDamage - buildStats.damage;
  const comboNames = buildStats.nextHitCombos.map(combo => combo.name).join('、');
  const attackDamage = buildStats.nextHitDamage;
  const attackReach = buildStats.reach;
  const attackInterval = buildStats.interval;
  state.elapsed += dt;
  player.cooldown = Math.max(0, player.cooldown - dt);
  enemy.cooldown = Math.max(0, enemy.cooldown - dt);

  const distance = Math.hypot(enemy.x - player.x, enemy.y - player.y);
  if (player.cooldown === 0 && distance <= attackReach) {
    const damageApplied = Math.min(attackDamage, enemy.hp);
    enemy.hp = Math.max(0, enemy.hp - attackDamage);
    const enteredEnrage = enemy.kind === 'brute' && !enemy.enraged && enemy.hp <= enemy.maxHp * 0.5;
    if (enteredEnrage) enemy.enraged = true;
    player.cooldown = attackInterval;
    player.attacks += 1;
    player.damage += damageApplied;
    const attackLog = comboBonus > 0
      ? `${comboNames}触发！${weapon.name}造成 ${attackDamage} 点伤害。`
      : `${weapon.name}命中${type.name}，造成 ${attackDamage} 点伤害。`;
    state.log = enteredEnrage
      ? `石甲督军的护甲崩裂，进入狂怒阶段！攻击更猛烈了。${comboBonus > 0 ? ` ${comboNames}触发！` : ''}`
      : attackLog;
  } else if (weapon.preferredRange > 0 && distance < weapon.preferredRange) {
    // Long-reach loadouts try to recover their spacing instead of face-tanking.
    // Retreat speed is intentionally below approach speed; telegraphed dodges remain separate.
    moveAway(player, enemy, PLAYER.speed * 0.84, dt);
  } else if (distance > attackReach) {
    moveToward(player, enemy, PLAYER.speed, dt);
  }

  if (enemy.hp > 0) {
    const currentDistance = Math.hypot(enemy.x - player.x, enemy.y - player.y);
    // Melee windup must start within the actual impact radius.
    const engageRange = type.engageRange ?? (enemy.kind === 'spitter' ? type.preferredRange + type.rangeTolerance : type.reach);
    const approachRange = type.attackMode === 'melee' ? type.reach : type.reach + 10;
    // Stationary bites and locked, bounded lunges are distinct attacks.
    const canLunge = type.lungeDistance && currentDistance >= type.lungeMinRange && currentDistance <= type.lungeDistance + type.reach;
    if (enemy.windup > 0) {
      const dodgeWindow = type.dodgeWindow ?? type.windup;
      if (enemy.windupElapsed < dodgeWindow && dodgeTelegraph(player, enemy, type, dt)) {
        if (!enemy.dodgeAttempted) {
          player.dodges += 1;
          enemy.dodgeAttempted = true;
          state.log = `${type.name}正在蓄力，角色尝试侧身躲避！`;
        }
      }
      enemy.windupElapsed += dt;
      enemy.windup = Math.max(0, enemy.windup - dt);
      if (enemy.lunge) {
        // Remain still through the warning, then interpolate to the locked landing point.
        const progress = Math.max(0, 1 - enemy.windup / type.lungeDuration);
        enemy.x = enemy.lunge.x + (enemy.targetX - enemy.lunge.x) * progress;
        enemy.y = enemy.lunge.y + (enemy.targetY - enemy.lunge.y) * progress;
      }
      if (enemy.windup === 0) resolveEnemyAttack(state, type);
    } else if (enemy.cooldown === 0 && (currentDistance <= engageRange || canLunge)) {
      enemy.targetX = type.attackMode === 'melee' ? enemy.x : player.x;
      enemy.targetY = type.attackMode === 'melee' ? enemy.y : player.y;
      if (canLunge) {
        enemy.lungeAttempts += 1;
        enemy.lunge = { x: enemy.x, y: enemy.y };
        const fraction = Math.min(1, type.lungeDistance / currentDistance);
        const destination = { x: enemy.x + (player.x - enemy.x) * fraction, y: enemy.y + (player.y - enemy.y) * fraction };
        clampActor(destination);
        enemy.targetX = destination.x;
        enemy.targetY = destination.y;
      }
      enemy.windup = type.windup;
      enemy.windupElapsed = 0;
      enemy.dodgeAttempted = false;
      enemy.dodgeDirection = null;
      state.log = enemy.lunge
        ? `${type.name}锁定落点，准备扑击！`
        : `${type.name}开始蓄力！危险范围已经显现。`;
    } else if (enemy.kind === 'spitter') {
      if (currentDistance < type.preferredRange - type.rangeTolerance) {
        moveAway(enemy, player, 35, dt);
      } else if (currentDistance > type.preferredRange + type.rangeTolerance) {
        moveToward(enemy, player, type.speed, dt);
      }
    } else if (currentDistance > approachRange) {
      moveToward(enemy, player, type.speed * (enemy.enraged ? 1.25 : 1), dt);
    }
  }

  clampActor(player);
  clampActor(enemy);
  const finalDistance = Math.hypot(enemy.x - player.x, enemy.y - player.y);
  player.distanceTotal += finalDistance;
  player.distanceSamples += 1;
  player.minDistance = Math.min(player.minDistance, finalDistance);

  if (enemy.hp === 0) {
    if (enemy.lunge) {
      enemy.lunge = null;
      enemy.windup = 0;
    }
    state.phase = 'won';
    state.log = `${type.name}已被击败。你成功清理了这次遭遇。`;
  } else if (player.hp === 0) {
    state.phase = 'lost';
    state.log = '角色倒下了。此次遭遇失败。';
  }
}

export function advanceCombat(state, deltaSeconds) {
  if (state.phase !== 'running') return false;
  const safeDelta = Math.max(0, Math.min(0.1, Number(deltaSeconds) || 0));
  if (safeDelta === 0) return false;
  const steps = Math.ceil(safeDelta / (1 / 60));
  const dt = safeDelta / steps;
  for (let i = 0; i < steps && state.phase === 'running'; i += 1) tick(state, dt);
  return true;
}
