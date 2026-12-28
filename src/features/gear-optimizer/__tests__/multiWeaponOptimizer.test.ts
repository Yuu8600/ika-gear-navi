import { describe, expect, it } from 'vitest';
import { NORMAL_ABILITY_IDS } from '../../../data';
import type {
  CompleteMultiWeaponEntry,
  GearSlot,
  MultiWeaponEntry,
  NormalAbilityId,
} from '../../../types/gear';
import {
  createDefaultMultiWeaponEntries,
  createMultiWeaponEntryFromPreset,
  detectNearMissOverlaps,
  getMissingMultiWeaponSummary,
  multiWeaponToFreeGearItems,
  multiWeaponToPhysicalPlans,
  optimizeMultiWeaponBuild,
} from '../multiWeaponOptimizer';

const SLOTS: readonly GearSlot[] = ['head', 'clothing', 'shoes'];

function countWeaponReqSubs(
  entry: CompleteMultiWeaponEntry,
): Record<NormalAbilityId, number> {
  const counts = Object.fromEntries(
    NORMAL_ABILITY_IDS.map((id) => [id, 0]),
  ) as Record<NormalAbilityId, number>;
  for (const slot of SLOTS) {
    for (const s of entry.slots[slot].subs) {
      counts[s.abilityId]++;
    }
  }
  return counts;
}

describe('複数ブキ兼用・被り可視化エンジン (multiWeaponOptimizer)', () => {
  it('1. 2ブキ（スプラシューター＋.52ガロン）で物理ギア数が6→4に削減され、各ブキの要求メイン＋サブ9枠が1枠も劣化しないこと', () => {
    const entries = createDefaultMultiWeaponEntries();
    const result = optimizeMultiWeaponBuild(entries);

    expect(result).not.toBeNull();
    expect(result!.individualGearCount).toBe(6);
    expect(result!.totalPhysicalGearCount).toBe(4);
    expect(result!.savedGearCount).toBe(2);
    expect(result!.sharedGearCount).toBe(2);
    expect(result!.totalChunksNeededSum).toBeLessThan(result!.individualRawChunksSum);
    expect(result!.totalChunksNeededSum).toBeLessThan(
      result!.individualOptimizedChunksSum,
    );

    // 不変条件: 各ブキが着用する3部位のメインと合計9サブが元構成と完全一致すること
    for (const weapon of entries) {
      const assigned = result!.physicalGears.filter((g) =>
        g.usedByWeaponIds.includes(weapon.id),
      );
      expect(assigned).toHaveLength(3);

      const slotsCovered = new Set(assigned.map((g) => g.slot));
      expect(slotsCovered.size).toBe(3);

      for (const gear of assigned) {
        expect(gear.main).toBe(weapon.slots[gear.slot].main);
      }

      const actualSubs = Object.fromEntries(
        NORMAL_ABILITY_IDS.map((id) => [id, 0]),
      ) as Record<NormalAbilityId, number>;
      for (const gear of assigned) {
        for (const s of gear.subs) {
          actualSubs[s]++;
        }
      }
      expect(actualSubs).toEqual(countWeaponReqSubs(weapon));
    }
  });

  it('2. 3ブキ・4ブキ構成でも高速（250ms未満）に完了し、個別作成よりギア数とかけらコストを削減できること', () => {
    const threeWeapons = [
      createMultiWeaponEntryFromPreset('splattershot', 'mw-1'),
      createMultiWeaponEntryFromPreset('52_gal', 'mw-2'),
      createMultiWeaponEntryFromPreset('splash_o_matic', 'mw-3'),
    ];
    const t0 = performance.now();
    const res3 = optimizeMultiWeaponBuild(threeWeapons);
    const dt3 = performance.now() - t0;

    expect(res3).not.toBeNull();
    expect(dt3).toBeLessThan(200);
    expect(res3!.savedGearCount).toBeGreaterThanOrEqual(2);
    expect(res3!.totalChunksNeededSum).toBeLessThan(res3!.individualOptimizedChunksSum);

    const fourWeapons = [
      ...threeWeapons,
      createMultiWeaponEntryFromPreset('52_gal_deco', 'mw-4'),
    ];
    const t1 = performance.now();
    const res4 = optimizeMultiWeaponBuild(fourWeapons);
    const dt4 = performance.now() - t1;

    expect(res4).not.toBeNull();
    expect(dt4).toBeLessThan(250);
    expect(res4!.individualGearCount).toBe(12);
    expect(res4!.totalPhysicalGearCount).toBeLessThan(12);
    expect(res4!.totalChunksNeededSum).toBeLessThan(res4!.individualOptimizedChunksSum);

    // 4ブキすべてで要求サブマルチセットが完全一致する不変条件
    for (const w of fourWeapons) {
      const assigned = res4!.physicalGears.filter((g) =>
        g.usedByWeaponIds.includes(w.id),
      );
      expect(assigned).toHaveLength(3);
      const actualSubs = Object.fromEntries(
        NORMAL_ABILITY_IDS.map((id) => [id, 0]),
      ) as Record<NormalAbilityId, number>;
      for (const g of assigned) {
        for (const s of g.subs) actualSubs[s]++;
      }
      expect(actualSubs).toEqual(countWeaponReqSubs(w));
    }
  });

  it('3. 共通サブが2枠だけで完全兼用できない同メインペアに対し nearMissHints が「あと1枠で統合可能」を検出すること', () => {
    const w1: CompleteMultiWeaponEntry = {
      id: 'mw-1',
      label: 'テストA',
      slots: {
        head: {
          main: 'comeback',
          mainOwned: true,
          subs: [
            { abilityId: 'ink_resistance_up', owned: false },
            { abilityId: 'quick_super_jump', owned: false },
            { abilityId: 'special_saver', owned: false },
          ],
        },
        clothing: {
          main: 'ninja_squid',
          mainOwned: true,
          subs: [
            { abilityId: 'swim_speed_up', owned: false },
            { abilityId: 'swim_speed_up', owned: false },
            { abilityId: 'swim_speed_up', owned: false },
          ],
        },
        shoes: {
          main: 'drop_roller',
          mainOwned: true,
          subs: [
            { abilityId: 'quick_respawn', owned: false },
            { abilityId: 'quick_respawn', owned: false },
            { abilityId: 'quick_respawn', owned: false },
          ],
        },
      },
    };
    const w2: CompleteMultiWeaponEntry = {
      id: 'mw-2',
      label: 'テストB',
      slots: {
        head: {
          main: 'comeback',
          mainOwned: true,
          subs: [
            { abilityId: 'ink_resistance_up', owned: false },
            { abilityId: 'quick_super_jump', owned: false },
            { abilityId: 'sub_resistance_up', owned: false },
          ],
        },
        clothing: {
          main: 'thermal_ink',
          mainOwned: true,
          subs: [
            { abilityId: 'run_speed_up', owned: false },
            { abilityId: 'run_speed_up', owned: false },
            { abilityId: 'run_speed_up', owned: false },
          ],
        },
        shoes: {
          main: 'object_shredder',
          mainOwned: true,
          subs: [
            { abilityId: 'ink_saver_main', owned: false },
            { abilityId: 'ink_saver_main', owned: false },
            { abilityId: 'ink_saver_main', owned: false },
          ],
        },
      },
    };

    const result = optimizeMultiWeaponBuild([w1, w2]);
    expect(result).not.toBeNull();
    // 共通サブが2枠のみ（安全靴・スパ短）のため共有ギアは0
    expect(result!.sharedGearCount).toBe(0);

    // ニアミス検出：アタマ(カムバ)で一致1〜2枠のヒントが検出される
    const hints = detectNearMissOverlaps(result!.physicalGears);
    expect(hints.length).toBeGreaterThanOrEqual(1);
    const headHint = hints.find((h) => h.slot === 'head' && h.main === 'comeback');
    expect(headHint).toBeDefined();
    expect(headHint!.diffNeededCount).toBeLessThanOrEqual(2);
    expect(headHint!.estimatedSavedChunks).toBeGreaterThan(0);
    expect(headHint!.diffPairs.length).toBe(headHint!.diffNeededCount);
  });

  it('4. 1ブキのみ、または未設定枠（null）がある場合は null を返し、未設定サマリーが正確であること', () => {
    const [first, second] = createDefaultMultiWeaponEntries();
    expect(optimizeMultiWeaponBuild([first])).toBeNull();
    expect(optimizeMultiWeaponBuild([])).toBeNull();

    const incomplete: MultiWeaponEntry = {
      ...second,
      slots: {
        ...second.slots,
        head: {
          main: null,
          mainOwned: false,
          subs: [
            { abilityId: null, owned: false },
            { abilityId: 'swim_speed_up', owned: false },
            { abilityId: 'swim_speed_up', owned: false },
          ],
        },
      },
    };
    expect(optimizeMultiWeaponBuild([first, incomplete])).toBeNull();

    const summary = getMissingMultiWeaponSummary([first, incomplete]);
    expect(summary.totalMissingSlots).toBe(2);
    expect(summary.missingEntries).toHaveLength(1);
    expect(summary.missingEntries[0].id).toBe(incomplete.id);
    expect(summary.missingEntries[0].missingSlots).toEqual(['head']);
  });

  it('5. multiWeaponToPhysicalPlans と multiWeaponToFreeGearItems の変換が正確であること', () => {
    const entries = createDefaultMultiWeaponEntries();
    entries[0].slots.shoes.mainOwned = false;
    entries[1].slots.shoes.mainOwned = false;

    const result = optimizeMultiWeaponBuild(entries)!;
    const plans = multiWeaponToPhysicalPlans(result);
    expect(plans).toHaveLength(result.physicalGears.length);

    const shoesPlan = plans.find((p) => p.slot === 'shoes');
    expect(shoesPlan).toBeDefined();
    expect(shoesPlan!.needsMain).toBe(true);
    expect(shoesPlan!.mainChunkCost).toBe(45);

    const freeItems = multiWeaponToFreeGearItems(result);
    expect(freeItems).toHaveLength(result.physicalGears.length);
    expect(freeItems.every((f) => f.created === false)).toBe(true);
    expect(freeItems.some((f) => f.label.startsWith('兼用('))).toBe(true);
  });
});
