import { describe, expect, it } from 'vitest';
import { advanceCombat, createCombat, startCombat } from '../experiments/dungeon-space-combat/engine.js';

describe('elite brute phase transition', () => {
  it('enters enrage once its health reaches half and increases pressure without hiding the tell', () => {
    const combat = createCombat(41, 'brute', 'shortblade');
    combat.enemy.hp = combat.enemy.maxHp / 2;
    combat.enemy.cooldown = 999;
    combat.player.x = combat.enemy.x;
    combat.player.y = combat.enemy.y + 40;
    startCombat(combat);

    advanceCombat(combat, 1 / 60);

    expect(combat.enemy.enraged).toBe(true);
    expect(combat.log).toContain('进入狂怒阶段');
    expect(combat.enemy.hp).toBe(15);

    // The phase keeps the original telegraph duration, but the next impact is stronger.
    combat.enemy.windup = 1 / 60;
    combat.enemy.targetX = combat.player.x;
    combat.enemy.targetY = combat.player.y;
    const hpBeforeImpact = combat.player.hp;
    advanceCombat(combat, 1 / 60);

    expect(combat.player.hp).toBe(hpBeforeImpact - 9);
    expect(combat.enemy.cooldown).toBeCloseTo(1.6, 5);
  });

  it('does not enrage ordinary enemies or trigger repeatedly', () => {
    const ordinary = createCombat(41, 'chaser', 'shortblade');
    ordinary.enemy.hp = ordinary.enemy.maxHp / 2;
    ordinary.enemy.cooldown = 999;
    ordinary.player.x = ordinary.enemy.x;
    ordinary.player.y = ordinary.enemy.y + 40;
    startCombat(ordinary);
    advanceCombat(ordinary, 1 / 60);
    expect(ordinary.enemy.enraged).toBe(false);

    const elite = createCombat(42, 'brute', 'shortblade');
    elite.enemy.hp = elite.enemy.maxHp / 2;
    elite.enemy.cooldown = 999;
    elite.player.x = elite.enemy.x;
    elite.player.y = elite.enemy.y + 40;
    startCombat(elite);
    advanceCombat(elite, 1 / 60);
    const firstLog = elite.log;
    elite.player.cooldown = 0;
    advanceCombat(elite, 1 / 60);
    expect(elite.enemy.enraged).toBe(true);
    expect(elite.log).not.toContain('进入狂怒阶段');
    expect(firstLog).toContain('进入狂怒阶段');
  });
  it('applies the movement-speed bonus to the elite, not other enemy roles', () => {
    const normal = createCombat(51, 'brute', 'shortblade');
    const enraged = createCombat(51, 'brute', 'shortblade');
    normal.player.cooldown = 999;
    enraged.player.cooldown = 999;
    normal.enemy.cooldown = 999;
    enraged.enemy.cooldown = 999;
    enraged.enemy.enraged = true;
    const startDistance = Math.hypot(normal.enemy.x - normal.player.x, normal.enemy.y - normal.player.y);
    startCombat(normal);
    startCombat(enraged);
    advanceCombat(normal, 0.1);
    advanceCombat(enraged, 0.1);
    const normalTravel = startDistance - Math.hypot(normal.enemy.x - normal.player.x, normal.enemy.y - normal.player.y);
    const enragedTravel = startDistance - Math.hypot(enraged.enemy.x - enraged.player.x, enraged.enemy.y - enraged.player.y);
    expect(enragedTravel).toBeGreaterThan(normalTravel);
  });

});
