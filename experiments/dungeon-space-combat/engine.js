export const ROOM = Object.freeze({ width: 320, height: 360, padding: 24 });
export const PLAYER = Object.freeze({ maxHp: 30, speed: 76, attack: 6, reach: 46, interval: 0.72 });
export const CHASER = Object.freeze({ maxHp: 20, speed: 28, attack: 4, reach: 25, interval: 1.05 });
export const SPITTER = Object.freeze({
  maxHp: 24,
  attack: 5,
  preferredRange: 112,
  rangeTolerance: 18,
  windup: 0.78,
  cooldown: 1.55,
  blastRadius: 23,
});

export function createCombat(seed = 1) {
  return {
    seed,
    phase: 'ready',
    elapsed: 0,
    player: {
      x: 160, y: 278, hp: PLAYER.maxHp, cooldown: 0,
      attacks: 0, damage: 0, dodges: 0,
    },
    enemy: {
      kind: 'spitter', x: 160, y: 92, hp: SPITTER.maxHp,
      cooldown: 0.55, windup: 0, targetX: 160, targetY: 278,
      attacks: 0, damage: 0, hits: 0,
    },
    log: '你进入了石径房间。腐雾虫正在寻找喷吐角度。',
  };
}

export function startCombat(state) {
  if (state.phase !== 'ready') return false;
  state.phase = 'running';
  state.log = '冒险开始：角色将自主接近、攻击并躲避预警。';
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

function dodgeTelegraph(player, enemy, dt) {
  let dx = enemy.targetX - player.x;
  let dy = enemy.targetY - player.y;
  let distance = Math.hypot(dx, dy);
  const blastReach = SPITTER.blastRadius + 8;
  if (distance > blastReach) return false;

  // If the marker is centered exactly under the player, sidestep perpendicular
  // to the enemy-to-player line instead of producing a zero-length movement.
  if (distance < 0.001) {
    dx = player.x - enemy.x;
    dy = player.y - enemy.y;
    distance = Math.hypot(dx, dy) || 1;
  }

  // A deterministic perpendicular sidestep: no RNG, teleporting or perfect immunity.
  const side = ((Math.floor(player.x + player.y) + enemy.attacks) % 2 === 0) ? 1 : -1;
  const direction = { x: -dy / distance * side, y: dx / distance * side };
  const travel = Math.min(PLAYER.speed * 1.25 * dt, 8);
  player.x += direction.x * travel;
  player.y += direction.y * travel;
  clampActor(player);
  return true;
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
    state.log = '短剑命中腐雾虫。';
  }

  if (enemy.hp > 0) {
    const currentDistance = Math.hypot(enemy.x - player.x, enemy.y - player.y);
    if (enemy.windup > 0) {
      if (dodgeTelegraph(player, enemy, dt) && enemy.windup === SPITTER.windup) {
        player.dodges += 1;
        state.log = '腐雾虫锁定地面喷吐，角色正在侧身躲避！';
      }
      enemy.windup = Math.max(0, enemy.windup - dt);
      if (enemy.windup === 0) {
        enemy.attacks += 1;
        const blastDistance = Math.hypot(player.x - enemy.targetX, player.y - enemy.targetY);
        if (blastDistance <= SPITTER.blastRadius) {
          player.hp = Math.max(0, player.hp - SPITTER.attack);
          enemy.hits += 1;
          enemy.damage += SPITTER.attack;
          state.log = '腐雾落地爆开，角色受到毒雾伤害。';
        } else {
          state.log = '腐雾喷吐落空！角色成功躲开了危险区域。';
        }
        enemy.cooldown = SPITTER.cooldown;
      }
    } else if (enemy.cooldown === 0) {
      enemy.targetX = player.x;
      enemy.targetY = player.y;
      enemy.windup = SPITTER.windup;
      state.log = '腐雾虫开始蓄力，地面危险区域已显现！';
    } else if (currentDistance < SPITTER.preferredRange - SPITTER.rangeTolerance) {
      moveAway(enemy, player, 35, dt);
    } else if (currentDistance > SPITTER.preferredRange + SPITTER.rangeTolerance) {
      moveToward(enemy, player, 26, dt);
    }
  }

  clampActor(player);
  clampActor(enemy);

  if (enemy.hp === 0) {
    state.phase = 'won';
    state.log = '腐雾虫已被击败。你成功穿过了第一道危险。';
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
