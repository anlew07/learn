import { describe, expect, it } from 'vitest';
import { WEAPON_TYPES } from '../experiments/dungeon-space-combat/engine.js';
import {
  compareWeaponBalance,
  simulateWeaponBalance,
  summarizeWeaponBalance,
} from '../experiments/dungeon-space-combat/weapon-balance-24.mjs';

describe('three-run weapon role balance', () => {
  it('keeps shortblade, spear and staff in distinct damage/range/speed roles', () => {
    expect(WEAPON_TYPES.shortblade.damage).toBe(WEAPON_TYPES.spear.damage);
    expect(WEAPON_TYPES.spear.damage).toBeGreaterThan(WEAPON_TYPES.staff.damage);
    expect(WEAPON_TYPES.shortblade.interval).toBeLessThan(WEAPON_TYPES.spear.interval);
    expect(WEAPON_TYPES.spear.reach).toBeGreaterThan(WEAPON_TYPES.shortblade.reach);
    expect(WEAPON_TYPES.staff.reach).toBeGreaterThan(WEAPON_TYPES.spear.reach);
  });


  it('ranks completion and deeper progress ahead of shorter failed sessions', () => {
    const room = { seconds: 1, damageTaken: 0, hpRemaining: 0 };
    const rows = [
      { key: 'paired', weapon: 'shortblade', outcome: 'failed', rooms: [room] },
      { key: 'paired', weapon: 'spear', outcome: 'failed', rooms: [room, room] },
      {
        key: 'paired', weapon: 'staff', outcome: 'complete',
        rooms: Array.from({ length: 9 }, () => ({ seconds: 10, damageTaken: 2, hpRemaining: 1 })),
      },
    ];
    const pairs = compareWeaponBalance(rows);
    expect(pairs).toHaveLength(3);
    for (const pair of pairs) {
      expect(pair.firstDominates).toBe(0);
      expect(pair.secondDominates).toBe(1);
      expect(pair.tradeoffs).toBe(0);
    }
  });

  it('does not let staff dominate spear across paired three-run sessions', () => {
    const rows = simulateWeaponBalance(8);
    expect(rows).toHaveLength(192);
    expect(rows.every(row => row.outcome === 'complete')).toBe(true);
    for (const row of rows) {
      expect(row.rooms).toHaveLength(9);
      for (const room of row.rooms) {
        expect(room.enemyHits).toBeLessThanOrEqual(room.enemyAttacks);
        expect(room.lungeHits).toBeLessThanOrEqual(room.lungeAttempts);
        expect(room.lungeAvoided).toBe(room.lungeMisses);
        expect(room.lungeAttempts).toBe(room.lungeHits + room.lungeMisses + room.lungeInterrupted + room.lungeUnresolved);
        expect(room.lungeUnresolved).toBe(0);
        expect(room.lungeInterrupted).toBeGreaterThanOrEqual(0);
        expect(room.lungeMisses).toBeGreaterThanOrEqual(0);
        expect(room.damageDealt).toBeGreaterThanOrEqual(0);
        expect(room.damageDealt).toBeLessThanOrEqual(room.enemy === 'spitter' ? 24 : room.enemy === 'chaser' ? 28 : 42);
      }
    }
    const summary = summarizeWeaponBalance(rows);
    const shortblade = summary.find(row => row.weapon === 'shortblade');
    const spear = summary.find(row => row.weapon === 'spear');
    const staff = summary.find(row => row.weapon === 'staff');
    expect(shortblade.sessions).toBe(64);
    expect(spear.sessions).toBe(64);
    expect(staff.sessions).toBe(64);
    expect(shortblade.avgRoomSeconds).toBeLessThan(spear.avgRoomSeconds);
    expect(spear.avgRoomSeconds).toBeLessThan(staff.avgRoomSeconds);
    expect(shortblade.avgDamageTaken).toBeGreaterThan(spear.avgDamageTaken);
    expect(spear.avgDamageTaken).toBeGreaterThan(staff.avgDamageTaken);
    const pairs = compareWeaponBalance(rows);
    const spearVsStaff = pairs.find(row => row.firstWeapon === 'spear' && row.secondWeapon === 'staff');
    const shortbladeVsSpear = pairs.find(row => row.firstWeapon === 'shortblade' && row.secondWeapon === 'spear');
    expect(spearVsStaff.secondDominates).toBe(0);
    expect(spearVsStaff.firstDominates).toBeGreaterThan(0);
    expect(spearVsStaff.tradeoffs).toBeGreaterThan(0);
    expect(shortbladeVsSpear.firstDominates).toBeGreaterThan(0);
    expect(shortbladeVsSpear.tradeoffs).toBeGreaterThan(0);
  });
});
