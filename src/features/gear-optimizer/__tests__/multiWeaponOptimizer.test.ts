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
  evaluateMultiWeaponPlanComparison,
  getMissingMultiWeaponSummary,
  multiWeaponToFreeGearItems,
  multiWeaponToPhysicalPlans,
  optimizeMultiWeaponBuild,
  rankPhysicalGearsForCrafting,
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

  it('6. Lv.1（通常メインの部位スワップ）：クロス配置の通常メインが0GP無劣化で兼用化され、専用メインや所持済メインは動かないこと', () => {
    const mk = (
      id: string,
      label: string,
      headMain: CompleteMultiWeaponEntry['slots']['head']['main'],
      clothMain: CompleteMultiWeaponEntry['slots']['clothing']['main'],
      headOwned: boolean,
      clothOwned: boolean,
    ): CompleteMultiWeaponEntry => ({
      id,
      label,
      slots: {
        head: {
          main: headMain,
          mainOwned: headOwned,
          subs: [
            { abilityId: 'ink_resistance_up', owned: false },
            { abilityId: 'quick_super_jump', owned: false },
            { abilityId: 'sub_resistance_up', owned: false },
          ],
        },
        clothing: {
          main: clothMain,
          mainOwned: clothOwned,
          subs: [
            { abilityId: 'special_charge_up', owned: false },
            { abilityId: 'special_saver', owned: false },
            { abilityId: 'ink_recovery_up', owned: false },
          ],
        },
        shoes: {
          main: 'stealth_jump',
          mainOwned: true,
          subs: [
            { abilityId: 'intensify_action', owned: false },
            { abilityId: 'sub_power_up', owned: false },
            { abilityId: 'quick_respawn', owned: false },
          ],
        },
      },
    });

    // A: 頭=イカ速 / 服=ヒト速, B: 頭=ヒト速 / 服=イカ速（どちらも未所持通常メイン）
    const wA = mk('mw-a', 'ブキA', 'swim_speed_up', 'run_speed_up', false, false);
    const wB = mk('mw-b', 'ブキB', 'run_speed_up', 'swim_speed_up', false, false);

    const res = optimizeMultiWeaponBuild([wA, wB])!;
    // Lv.1 スワップにより頭・服・足の3部位すべてが一致し、6ギア → 3ギアへ圧縮される
    expect(res.totalPhysicalGearCount).toBe(3);
    expect(res.savedGearCount).toBe(3);
    expect(res.appliedAdjustments.some((a) => a.level === 'lv1_slot_swap')).toBe(true);
    expect(res.appliedAdjustments.every((a) => a.rejectable === false)).toBe(true);

    // 所持済メイン（mainOwned: true）がある場合は移動しないこと
    const wAOwned = mk('mw-a', 'ブキA', 'swim_speed_up', 'run_speed_up', true, true);
    const wBOwned = mk('mw-b', 'ブキB', 'run_speed_up', 'swim_speed_up', true, true);
    const resOwned = optimizeMultiWeaponBuild([wAOwned, wBOwned])!;
    expect(resOwned.appliedAdjustments).toHaveLength(0);
    // クツ(ステジャ)のみ兼用で 6 → 5ギア
    expect(resOwned.totalPhysicalGearCount).toBe(5);
  });

  it('7. Lv.2（メイン1.0⇔サブ0.3の等価スワップ）：ギア数・かけらが削減され、サブ総数9枠と部位制約が保たれること', () => {
    // ブキA: アタマ=イカ速(未所持) / フク=スペ増(所持) / クツ=ステジャ(所持), サブにインク効率メイン×3なし
    // ブキB: アタマ=メイン効率(未所持) / フク=スペ増(所持) / クツ=ステジャ(所持), サブにイカ速×3あり
    const wA: CompleteMultiWeaponEntry = {
      id: 'mw-a',
      label: 'ブキA',
      slots: {
        head: {
          main: 'swim_speed_up',
          mainOwned: false,
          subs: [
            { abilityId: 'ink_saver_main', owned: false },
            { abilityId: 'ink_saver_main', owned: false },
            { abilityId: 'ink_saver_main', owned: false },
          ],
        },
        clothing: {
          main: 'special_charge_up',
          mainOwned: true,
          subs: [
            { abilityId: 'ink_resistance_up', owned: false },
            { abilityId: 'quick_super_jump', owned: false },
            { abilityId: 'sub_resistance_up', owned: false },
          ],
        },
        shoes: {
          main: 'stealth_jump',
          mainOwned: true,
          subs: [
            { abilityId: 'special_saver', owned: false },
            { abilityId: 'ink_recovery_up', owned: false },
            { abilityId: 'sub_power_up', owned: false },
          ],
        },
      },
    };
    const wB: CompleteMultiWeaponEntry = {
      id: 'mw-b',
      label: 'ブキB',
      slots: {
        head: {
          main: 'ink_saver_main',
          mainOwned: false,
          subs: [
            { abilityId: 'swim_speed_up', owned: false },
            { abilityId: 'swim_speed_up', owned: false },
            { abilityId: 'swim_speed_up', owned: false },
          ],
        },
        clothing: {
          main: 'special_charge_up',
          mainOwned: true,
          subs: [
            { abilityId: 'ink_resistance_up', owned: false },
            { abilityId: 'quick_super_jump', owned: false },
            { abilityId: 'sub_resistance_up', owned: false },
          ],
        },
        shoes: {
          main: 'stealth_jump',
          mainOwned: true,
          subs: [
            { abilityId: 'special_saver', owned: false },
            { abilityId: 'ink_recovery_up', owned: false },
            { abilityId: 'sub_power_up', owned: false },
          ],
        },
      },
    };

    const cmp = evaluateMultiWeaponPlanComparison([wA, wB])!;
    expect(cmp.hasMeaningfulFlexibleGain).toBe(true);
    expect(
      cmp.flexibleResult.appliedAdjustments.some(
        (a) => a.level === 'lv2_main_sub_swap',
      ),
    ).toBe(true);
    expect(cmp.flexibleResult.totalPhysicalGearCount).toBeLessThan(
      cmp.strictResult.totalPhysicalGearCount,
    );
    expect(cmp.flexibleResult.totalChunksNeededSum).toBeLessThan(
      cmp.strictResult.totalChunksNeededSum,
    );
    // 各ブキ3部位＝サブ9枠が維持されていること
    for (const w of cmp.flexibleResult.weapons) {
      const assigned = cmp.flexibleResult.physicalGears.filter((g) =>
        g.usedByWeaponIds.includes(w.id),
      );
      expect(assigned).toHaveLength(3);
      expect(assigned.reduce((s, g) => s + g.subs.length, 0)).toBe(9);
    }
  });

  it('8. Lv.3（コア保護・最大2枠/ブキ・コスパ足切り）＆ 個別却下（rejectedAdjustmentIds）＆ 初回サンプル節約差の検証', () => {
    // 初回デフォルトサンプル（スプラシューター＋.52ガロン）で hasMeaningfulFlexibleGain === true
    const defaults = createDefaultMultiWeaponEntries();
    const cmp = evaluateMultiWeaponPlanComparison(defaults)!;

    expect(cmp.strictResult.totalPhysicalGearCount).toBe(4);
    expect(cmp.flexibleResult.totalPhysicalGearCount).toBe(3);
    expect(cmp.flexibleSavedGearsVsStrict).toBe(1);
    expect(cmp.flexibleSavedChunksVsStrict).toBeGreaterThanOrEqual(30);
    expect(cmp.hasMeaningfulFlexibleGain).toBe(true);

    const lv3Adjs = cmp.flexibleResult.appliedAdjustments.filter(
      (a) => a.level === 'lv3_sub_align',
    );
    expect(lv3Adjs).toHaveLength(1);
    // スプラシューターの1枠パワー（special_saver）が寄せられ、.52ガロンのコア（intensify_action: 4）は保護される
    expect(lv3Adjs[0].weaponId).toBe(defaults[0].id);
    expect(lv3Adjs[0].fromAbility).toBe('special_saver');
    expect(lv3Adjs[0].toAbility).toBe('intensify_action');

    // 個別却下：その変更IDを却下すると strict と同等の4ギアに戻り、rejectedAdjustments に保持される
    const rejectedCmp = evaluateMultiWeaponPlanComparison(defaults, undefined, [
      lv3Adjs[0].id,
    ])!;
    expect(rejectedCmp.flexibleResult.totalPhysicalGearCount).toBe(4);
    expect(rejectedCmp.rejectedAdjustments).toHaveLength(1);
    expect(rejectedCmp.rejectedAdjustments[0].id).toBe(lv3Adjs[0].id);

    // コア保護テスト：全サブが count >= 2 のコアパワーだけで構成された2ブキでは Lv.3 が発火しない
    const coreOnlyA: CompleteMultiWeaponEntry = {
      id: 'core-a',
      label: 'コアA',
      slots: {
        head: {
          main: 'comeback',
          mainOwned: true,
          subs: [
            { abilityId: 'swim_speed_up', owned: false },
            { abilityId: 'swim_speed_up', owned: false },
            { abilityId: 'intensify_action', owned: false },
          ],
        },
        clothing: {
          main: 'ninja_squid',
          mainOwned: true,
          subs: [
            { abilityId: 'intensify_action', owned: false },
            { abilityId: 'quick_respawn', owned: false },
            { abilityId: 'quick_respawn', owned: false },
          ],
        },
        shoes: {
          main: 'stealth_jump',
          mainOwned: true,
          subs: [
            { abilityId: 'special_saver', owned: false },
            { abilityId: 'special_saver', owned: false },
            { abilityId: 'quick_respawn', owned: false },
          ],
        },
      },
    };
    const coreOnlyB: CompleteMultiWeaponEntry = {
      id: 'core-b',
      label: 'コアB',
      slots: {
        head: {
          main: 'comeback',
          mainOwned: true,
          subs: [
            { abilityId: 'swim_speed_up', owned: false },
            { abilityId: 'swim_speed_up', owned: false },
            { abilityId: 'run_speed_up', owned: false },
          ],
        },
        clothing: {
          main: 'thermal_ink',
          mainOwned: true,
          subs: [
            { abilityId: 'run_speed_up', owned: false },
            { abilityId: 'ink_saver_main', owned: false },
            { abilityId: 'ink_saver_main', owned: false },
          ],
        },
        shoes: {
          main: 'drop_roller',
          mainOwned: true,
          subs: [
            { abilityId: 'ink_saver_sub', owned: false },
            { abilityId: 'ink_saver_sub', owned: false },
            { abilityId: 'run_speed_up', owned: false },
          ],
        },
      },
    };
    const coreCmp = evaluateMultiWeaponPlanComparison([coreOnlyA, coreOnlyB])!;
    expect(
      coreCmp.flexibleResult.appliedAdjustments.filter(
        (a) => a.level === 'lv3_sub_align',
      ),
    ).toHaveLength(0);
  });

  it('9. 着手順ロードマップ（rankPhysicalGearsForCrafting）：兼用ブキ数・今すぐ作れる・コスト順で並び、practiceTip が生成されること', () => {
    const entries = [
      createMultiWeaponEntryFromPreset('splattershot', 'mw-1'),
      createMultiWeaponEntryFromPreset('52_gal', 'mw-2'),
      createMultiWeaponEntryFromPreset('splattershot_jr', 'mw-3'),
    ];
    const cmp = evaluateMultiWeaponPlanComparison(entries)!;
    const roadmap = rankPhysicalGearsForCrafting(
      cmp.flexibleResult.physicalGears,
      { swim_speed_up: 100, intensify_action: 100, ink_resistance_up: 100, quick_super_jump: 100, sub_resistance_up: 100, ink_saver_sub: 100, ink_recovery_up: 100, special_charge_up: 100 },
    );

    expect(roadmap).toHaveLength(cmp.flexibleResult.physicalGears.length);
    expect(roadmap[0].stepNumber).toBe(1);
    const firstGear = cmp.flexibleResult.physicalGears.find(
      (g) => g.id === roadmap[0].gearId,
    )!;
    expect(firstGear.isShared).toBe(true);
    expect(roadmap[0].priorityBadge).toContain('最優先');
    expect(roadmap[0].canCraftNowWithInventory).toBe(true);
    expect(roadmap.some((s) => s.practiceTip !== null && s.practiceTip.includes('ドリンク'))).toBe(
      true,
    );
  });
});
