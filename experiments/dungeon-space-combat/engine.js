export const ROOM = Object.freeze({ width: 320, height: 360, padding: 24 });
export const PLAYER = Object.freeze({ maxHp: 30, speed: 76, attack: 6, reach: 46, interval: 0.72 });
export const CHASER = Object.freeze({ maxHp: 20, speed: 28, attack: 4, reach: 25, interval: 1.05 });

export function createCombat(seed = 1) {
  return {
    seed,
    phase: 'ready',
    elapsed: 0,
    player: { x: 160, y: 278, hp: PLAYER.maxHp, cooldown: 0, attacks: 0, damage: 0 },
    enemy: { x: 160, y: 92, hp: CHASER.maxHp, cooldown: 0.45, attacks: 0, damage: 0 },
    log: '你进入了石径房间。追猎兽正在靠近。',
  };
}

export function startCombat(state) {
  if (state.phase !== 'ready') return false;
  state.phase = 'running';
  state.log = '冒险开始：角色将自主探索并战斗。';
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

function tick(state, dt) {
  const { player, enemy } = state;
  state.elapsed += dt;
  player.cooldown = Math.max(0, player.cooldown - dt);
  enemy.cooldown = Math.max(0, enemy.cooldown - dt);

  const distance = Math.hypot(enemy.x - player.x, enemy.y - player.y);
  if (distance > PLAYER.reach) {
    moveToward(player, enemy, PLAYER.speed, dt);
  } else if (player.cooldown === 0) {
    enemy.hp = Math.max(0, enemy.hp - PLAYER.attack);
    player.cooldown = PLAYER.interval;
    player.attacks += 1;
    player.damage += PLAYER.attack;
    state.log = '短剑命中追猎兽。';
  }

  const afterMoveDistance = Math.hypot(enemy.x - player.x, enemy.y - player.y);
  if (enemy.hp > 0 && afterMoveDistance > CHASER.reach) {
    moveToward(enemy, player, CHASER.speed, dt);
  } else if (enemy.hp > 0 && enemy.cooldown === 0) {
    player.hp = Math.max(0, player.hp - CHASER.attack);
    enemy.cooldown = CHASER.interval;
    enemy.attacks += 1;
    enemy.damage += CHASER.attack;
    state.log = '追猎兽近身扑击，角色受到伤害。';
  }

  for (const actor of [player, enemy]) {
    actor.x = Math.max(ROOM.padding, Math.min(ROOM.width - ROOM.padding, actor.x));
    actor.y = Math.max(ROOM.padding, Math.min(ROOM.height - ROOM.padding, actor.y));
  }

  if (enemy.hp === 0) {
    state.phase = 'won';
    state.log = '追猎兽已被击败。普通战斗结束，角色可以继续探索。';
  } else if (player.hp === 0) {
    state.phase = 'lost';
    state.log = '角色倒下了。此次遭遇失败。';
  }
}

export function advanceCombat(state, deltaSeconds) {
  if (state.phase !== 'running') return false;
  const safeDelta = Math.max(0, Math.min(0.1, Number(deltaSeconds) || 0));
  const steps = Math.max(1, Math.ceil(safeDelta / (1 / 60)));
  const dt = safeDelta / steps;
  for (let i = 0; i < steps && state.phase === 'running'; i += 1) tick(state, dt);
  return true;
}
