import { BLESSING_COMBOS, ENEMY_TYPES } from './engine.js';

const MAX_EFFECTS = 24;
const point = actor => ({ x: actor.x, y: actor.y });

function snapshot(combat) {
  const { player, enemy } = combat;
  return {
    player: { ...point(player), hp: player.hp, attacks: player.attacks, dodges: player.dodges },
    enemy: {
      ...point(enemy), hp: enemy.hp, attacks: enemy.attacks, hits: enemy.hits, enraged: enemy.enraged,
      windingLunge: Boolean(enemy.lunge && enemy.windup > 0 && enemy.hp > 0),
      lunges: enemy.lunges ?? 0,
      lungeHits: enemy.lungeHits ?? 0,
    },
  };
}

export function createCombatFeedback() {
  return { combat: null, previous: null, effects: [], lungeCue: null };
}

// Observe once per authoritative simulation tick; never mutate combat.
export function observeCombatFeedback(feedback, combat) {
  const next = snapshot(combat);
  if (feedback.combat !== combat) {
    feedback.combat = combat;
    feedback.previous = next;
    feedback.effects = [];
    feedback.lungeCue = null;
    return;
  }
  const previous = feedback.previous;
  const { player, enemy } = combat;
  const at = combat.elapsed;
  const effects = feedback.effects.filter(effect => at - effect.at < effect.duration);
  const add = (kind, duration, details) => effects.push({ kind, at, duration, ...details });

  // A resolved lunge and a windup cancelled by defeat are different facts.
  // Keep the latest fact through the room-choice pause, not a wall-clock toast.
  if (enemy.kind === 'chaser') {
    if (next.enemy.lunges > previous.enemy.lunges) {
      feedback.lungeCue = {
        kind: next.enemy.lungeHits > previous.enemy.lungeHits ? 'hit' : 'miss',
        hpLoss: Math.max(0, previous.player.hp - next.player.hp),
        at,
      };
    } else if (previous.enemy.windingLunge && next.enemy.hp === 0
      && next.player.attacks > previous.player.attacks && combat.phase === 'won') {
      feedback.lungeCue = { kind: 'stopped', hpLoss: 0, at };
    } else if (next.enemy.windingLunge && !previous.enemy.windingLunge) {
      feedback.lungeCue = { kind: 'warning', hpLoss: 0, at };
    }
  }

  if (next.player.attacks > previous.player.attacks) {
    const combos = Object.values(BLESSING_COMBOS).filter(combo =>
      combo.blessings.every(id => player.blessings.includes(id))
      && (combo.awakenings ?? []).every(id => player.awakenings.includes(id))
      && player.attacks % combo.bonusEvery === 0,
    );
    add('attack', 0.48, {
      from: point(previous.player),
      to: point(previous.enemy),
      weapon: player.weapon,
      amount: Math.max(0, previous.enemy.hp - enemy.hp),
      combos: combos.map(combo => combo.name),
    });
  }
  if (next.enemy.attacks > previous.enemy.attacks) {
    const type = ENEMY_TYPES[enemy.kind];
    const center = type.attackMode === 'melee'
      ? point(enemy) : { x: enemy.targetX, y: enemy.targetY };
    add('impact', 0.50, {
      center,
      target: point(player),
      radius: type.impactReach ?? type.reach,
      amount: Math.max(0, previous.player.hp - player.hp),
      hit: enemy.hits > previous.enemy.hits,
    });
  }
  if (next.player.dodges > previous.player.dodges) {
    add('dodge', 0.30, { from: point(previous.player), to: point(player) });
  }
  if (next.enemy.enraged && !previous.enemy.enraged && enemy.hp > 0) {
    add('rage', 0.65, { center: point(enemy) });
  }
  feedback.previous = next;
  feedback.effects = effects.slice(-MAX_EFFECTS);
}
