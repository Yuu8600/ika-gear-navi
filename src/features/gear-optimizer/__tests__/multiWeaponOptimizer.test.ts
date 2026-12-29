import { describe, expect, it } from 'vitest';
import { NORMAL_ABILITY_IDS } from '../../../data';
import type {
  CompleteMultiWeaponEntry,
  GearSlot,
  MultiWeaponEntry,
  NormalAbilityId,
  OwnedGearCandidate,
} from '../../../types/gear';
import {
  createDefaultMultiWeaponEntries,
  createEmptyMultiWeaponEntry,
  createMultiWeaponEntryFromPreset,
  detectNearMissOverlaps,
  evaluateMultiWeaponPlanComparison,
  evaluateOwnedGearOverwriteCost,
  getMissingMultiWeaponSummary,
  multiWeaponToPhysicalPlans,
  optimizeMultiWeaponBuild,
  overrideFromNearMissCandidate,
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

  it('4. 0ブキ、または未設定枠（null）がある場合は null を返し、未設定サマリーが正確であること', () => {
    const [first, second] = createDefaultMultiWeaponEntries();
    expect(optimizeMultiWeaponBuild([])).toBeNull();
    // 1ブキは正常に最適化される
    expect(optimizeMultiWeaponBuild([first])).not.toBeNull();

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

    // 空の構成ファクトリは頭・服・足の全12枠が空欄(null)であること
    const emptyEntry = createEmptyMultiWeaponEntry('mw-empty');
    expect(optimizeMultiWeaponBuild([emptyEntry])).toBeNull();
    const emptySummary = getMissingMultiWeaponSummary([emptyEntry]);
    expect(emptySummary.totalMissingSlots).toBe(12);
    expect(emptySummary.missingEntries[0].missingSlots).toEqual([
      'head',
      'clothing',
      'shoes',
    ]);
  });

  it('5. multiWeaponToPhysicalPlans のゲソタウン照合用変換が正確であること', () => {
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

    // 個別却下：Tier 1 を却下すると、残存ありの Tier 2（.52ガロン アク強 4→3）が代替提案される
    const rejectedFirstCmp = evaluateMultiWeaponPlanComparison(defaults, [], [
      lv3Adjs[0].id,
    ])!;
    expect(rejectedFirstCmp.rejectedAdjustments).toHaveLength(1);
    expect(rejectedFirstCmp.rejectedAdjustments[0].id).toBe(lv3Adjs[0].id);
    const fallbackLv3 = rejectedFirstCmp.flexibleResult.appliedAdjustments.find(
      (a) => a.level === 'lv3_sub_align',
    )!;
    expect(fallbackLv3).toBeDefined();
    expect(fallbackLv3.touchesMultiStack).toBe(true);

    // 代替の Tier 2 も却下すると strict と同等の4ギアに戻り、両方が rejectedAdjustments に保持される
    const rejectedBothCmp = evaluateMultiWeaponPlanComparison(defaults, [], [
      lv3Adjs[0].id,
      fallbackLv3.id,
    ])!;
    expect(rejectedBothCmp.flexibleResult.totalPhysicalGearCount).toBe(4);
    expect(rejectedBothCmp.rejectedAdjustments).toHaveLength(2);

    // コア保護テスト①（残存保証付きTier 2）：count === 2 のサブを 2→1 に1枠だけ調整してギア削減できる場合は
    // touchesMultiStack: true として許可されること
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
    const tier2Adjs = coreCmp.flexibleResult.appliedAdjustments.filter(
      (a) => a.level === 'lv3_sub_align',
    );
    expect(tier2Adjs.length).toBeGreaterThanOrEqual(1);
    expect(tier2Adjs[0].touchesMultiStack).toBe(true);
    expect(coreCmp.flexibleResult.totalPhysicalGearCount).toBeLessThan(
      coreCmp.strictResult.totalPhysicalGearCount,
    );

    // コア保護テスト②（完全消滅禁止）：2枠積みパワーを 2→0 に全消ししないと統合できないペアは自動Lv.3が発火しないこと
    const noElimA: CompleteMultiWeaponEntry = {
      id: 'noelim-a',
      label: '全消し禁止A',
      slots: {
        head: {
          main: 'comeback',
          mainOwned: true,
          subs: [
            { abilityId: 'swim_speed_up', owned: false },
            { abilityId: 'intensify_action', owned: false },
            { abilityId: 'intensify_action', owned: false },
          ],
        },
        clothing: {
          main: 'ninja_squid',
          mainOwned: true,
          subs: [
            { abilityId: 'quick_respawn', owned: false },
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
            { abilityId: 'special_saver', owned: false },
          ],
        },
      },
    };
    const noElimB: CompleteMultiWeaponEntry = {
      id: 'noelim-b',
      label: '全消し禁止B',
      slots: {
        head: {
          main: 'comeback',
          mainOwned: true,
          subs: [
            { abilityId: 'swim_speed_up', owned: false },
            { abilityId: 'run_speed_up', owned: false },
            { abilityId: 'run_speed_up', owned: false },
          ],
        },
        clothing: {
          main: 'thermal_ink',
          mainOwned: true,
          subs: [
            { abilityId: 'ink_saver_main', owned: false },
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
            { abilityId: 'ink_saver_sub', owned: false },
          ],
        },
      },
    };
    const noElimCmp = evaluateMultiWeaponPlanComparison([noElimA, noElimB])!;
    // 元2枠以上のパワーはどのブキでも 0枠へ完全消滅していないこと（残存>=1保証）
    for (const orig of [noElimA, noElimB]) {
      const origCounts = countWeaponReqSubs(orig);
      const flexWeapon = noElimCmp.flexibleResult.weapons.find(
        (w) => w.id === orig.id,
      )!;
      const flexCounts = countWeaponReqSubs(flexWeapon);
      for (const id of NORMAL_ABILITY_IDS) {
        if (origCounts[id] >= 2) {
          expect(flexCounts[id]).toBeGreaterThanOrEqual(1);
        }
      }
    }
  });

  it('9. 着手順ロードマップ（rankPhysicalGearsForCrafting）：兼用ブキ数・ゲソタウン一致・コスト順で並び、practiceTip が生成されること', () => {
    const entries = [
      createMultiWeaponEntryFromPreset('splattershot', 'mw-1'),
      createMultiWeaponEntryFromPreset('52_gal', 'mw-2'),
      createMultiWeaponEntryFromPreset('splattershot_jr', 'mw-3'),
    ];
    const cmp = evaluateMultiWeaponPlanComparison(entries)!;
    const roadmap = rankPhysicalGearsForCrafting(
      cmp.flexibleResult.physicalGears,
    );

    expect(roadmap).toHaveLength(cmp.flexibleResult.physicalGears.length);
    expect(roadmap[0].stepNumber).toBe(1);
    const firstGear = cmp.flexibleResult.physicalGears.find(
      (g) => g.id === roadmap[0].gearId,
    )!;
    expect(firstGear.isShared).toBe(true);
    expect(roadmap[0].priorityBadge).toContain('最優先');
    expect(roadmap.some((s) => s.practiceTip !== null && s.practiceTip.includes('ドリンク'))).toBe(
      true,
    );
  });

  it('10. 持ってるギア完全流用（exact_reuse）：追加0個・ゲソタウン照合から除外・ロードマップ stepNumber=0', () => {
    const entries = createDefaultMultiWeaponEntries();
    const baseCmp = evaluateMultiWeaponPlanComparison(entries)!;
    const targetGear = baseCmp.flexibleResult.physicalGears[0];

    const ownedExact: OwnedGearCandidate = {
      id: 'owned-exact-1',
      slot: targetGear.slot,
      label: '持ってる完成ギア',
      main: targetGear.main,
      subs: [targetGear.subs[0], targetGear.subs[1], targetGear.subs[2]],
    };

    const cmpWithOwned = evaluateMultiWeaponPlanComparison(
      entries,
      [ownedExact],
      [],
    )!;

    const matched = cmpWithOwned.flexibleResult.physicalGears.find(
      (g) => g.ownedGearMatch?.ownedGearId === ownedExact.id,
    );
    expect(matched).toBeDefined();
    expect(matched!.ownedGearMatch!.matchType).toBe('exact_reuse');
    expect(matched!.mainOwned).toBe(true);
    expect(matched!.mainChunkCost).toBe(0);
    expect(matched!.subChunkCost).toBe(0);
    expect(matched!.totalChunkCost).toBe(0);
    expect(cmpWithOwned.flexibleResult.ownedGearExactReuseCount).toBe(1);
    expect(cmpWithOwned.flexibleResult.ownedGearSavedChunks).toBeGreaterThan(0);

    // ゲソタウン照合から exact_reuse が除外されること
    const gesoPlans = multiWeaponToPhysicalPlans(cmpWithOwned.flexibleResult);
    expect(gesoPlans.some((p) => p.id === matched!.id)).toBe(false);

    // ロードマップで exact_reuse は stepNumber: 0、残りギアが STEP 1 から連番
    const roadmap = rankPhysicalGearsForCrafting(
      cmpWithOwned.flexibleResult.physicalGears,
    );
    const readyStep = roadmap.find((r) => r.gearId === matched!.id)!;
    expect(readyStep.stepNumber).toBe(0);
    expect(readyStep.priorityBadge).toContain('持ってるギア流用');
    const workSteps = roadmap.filter((r) => r.stepNumber > 0);
    expect(workSteps.map((s) => s.stepNumber)).toEqual(
      workSteps.map((_, idx) => idx + 1),
    );
  });

  it('11. 持ってるギア部分上書き（partial_overwrite）：スプラ3正確な差分コスト', () => {
    const dummyGear = {
      id: 'g-1',
      slot: 'shoes' as const,
      main: 'stealth_jump' as const,
      mainOwned: true,
      subs: ['swim_speed_up', 'swim_speed_up', 'quick_super_jump'] as [
        NormalAbilityId,
        NormalAbilityId,
        NormalAbilityId,
      ],
      usedByWeaponIds: ['w-1'],
      usedByWeaponLabels: ['ブキ1'],
      isShared: false,
      mainChunkCost: 0,
      mainRecipe: {} as Partial<Record<NormalAbilityId, number>>,
      subChunkCost: 40,
      subChunksByAbility: { swim_speed_up: 30, quick_super_jump: 10 },
      totalChunkCost: 40,
      recommendedBrands: [],
    };
    const ownedPartial: OwnedGearCandidate = {
      id: 'owned-partial-1',
      slot: 'shoes',
      label: '育成中ステジャン',
      main: 'stealth_jump',
      subs: ['swim_speed_up', null, null],
    };

    const evalCost = evaluateOwnedGearOverwriteCost(dummyGear, ownedPartial)!;
    expect(evalCost.matchType).toBe('partial_overwrite');
    expect(evalCost.diffSubCost).toBe(30); // 20 + 10
    expect(evalCost.savedChunks).toBe(10); // 40 - 30
    expect(evalCost.keptSubs).toEqual(['swim_speed_up']);
    expect(evalCost.addedSubs).toEqual(['swim_speed_up', 'quick_super_jump']);

    const entries = createDefaultMultiWeaponEntries();
    const baseCmp = evaluateMultiWeaponPlanComparison(entries)!;
    const baseShoes = baseCmp.flexibleResult.physicalGears.find(
      (g) => g.slot === 'shoes',
    )!;
    const ownedPartialForDefault: OwnedGearCandidate = {
      id: 'owned-partial-default',
      slot: 'shoes',
      label: '育成中ステジャン',
      main: baseShoes.main,
      subs: [baseShoes.subs[0], null, null],
    };
    const cmp = evaluateMultiWeaponPlanComparison(
      entries,
      [ownedPartialForDefault],
      [],
    )!;
    const matched = cmp.flexibleResult.physicalGears.find(
      (g) => g.ownedGearMatch?.ownedGearId === ownedPartialForDefault.id,
    );
    expect(matched).toBeDefined();
    expect(matched!.ownedGearMatch!.matchType).toBe('partial_overwrite');
  });

  it('12. 1対1マッチング（二重割り当て禁止）：同(slot,main)の2ギアに対して持ってるギア1着は片方のみに割り当てられる', () => {
    const w1: CompleteMultiWeaponEntry = {
      id: 'dup-1',
      label: 'ブキ1',
      slots: {
        head: {
          main: 'comeback',
          mainOwned: true,
          subs: [
            { abilityId: 'swim_speed_up', owned: false },
            { abilityId: 'swim_speed_up', owned: false },
            { abilityId: 'swim_speed_up', owned: false },
          ],
        },
        clothing: {
          main: 'ninja_squid',
          mainOwned: true,
          subs: [
            { abilityId: 'quick_respawn', owned: false },
            { abilityId: 'quick_respawn', owned: false },
            { abilityId: 'quick_respawn', owned: false },
          ],
        },
        shoes: {
          main: 'stealth_jump',
          mainOwned: true,
          subs: [
            { abilityId: 'ink_resistance_up', owned: false },
            { abilityId: 'ink_resistance_up', owned: false },
            { abilityId: 'ink_resistance_up', owned: false },
          ],
        },
      },
    };
    const w2: CompleteMultiWeaponEntry = {
      id: 'dup-2',
      label: 'ブキ2',
      slots: {
        head: {
          main: 'comeback',
          mainOwned: true,
          subs: [
            { abilityId: 'swim_speed_up', owned: false },
            { abilityId: 'run_speed_up', owned: false },
            { abilityId: 'run_speed_up', owned: false },
          ],
        },
        clothing: {
          main: 'thermal_ink',
          mainOwned: true,
          subs: [
            { abilityId: 'ink_saver_main', owned: false },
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
            { abilityId: 'ink_saver_sub', owned: false },
          ],
        },
      },
    };

    const baseRes = optimizeMultiWeaponBuild([w1, w2])!;
    const w1Head = baseRes.physicalGears.find(
      (g) => g.slot === 'head' && g.usedByWeaponIds.includes('dup-1'),
    )!;

    const singleOwnedHead: OwnedGearCandidate = {
      id: 'owned-only-one',
      slot: 'head',
      label: '持ってるカムバ1着',
      main: 'comeback',
      subs: [w1Head.subs[0], w1Head.subs[1], w1Head.subs[2]],
    };

    const res = optimizeMultiWeaponBuild([w1, w2], [singleOwnedHead])!;
    const matchedHeads = res.physicalGears.filter(
      (g) => g.ownedGearMatch?.ownedGearId === singleOwnedHead.id,
    );
    expect(matchedHeads).toHaveLength(1);
    expect(matchedHeads[0].ownedGearMatch!.matchType).toBe('exact_reuse');
    expect(matchedHeads[0].ownedGearMatch!.savedChunksByOwnedGear).toBe(
      w1Head.totalChunkCost,
    );
  });

  it('13. Lv.4（持ってるギアへの1枠寄せ無料流用）：コア保護＆個別却下（rejectedAdjustmentIds）が機能すること', () => {
    const entries = createDefaultMultiWeaponEntries();
    const baseCmp = evaluateMultiWeaponPlanComparison(entries)!;
    const weaponSubCounts = new Map<string, Record<string, number>>();
    for (const w of baseCmp.flexibleResult.weapons) {
      const counts: Record<string, number> = {};
      for (const slot of SLOTS) {
        for (const s of w.slots[slot].subs) {
          counts[s.abilityId] = (counts[s.abilityId] ?? 0) + 1;
        }
      }
      weaponSubCounts.set(w.id, counts);
    }

    let targetGear = baseCmp.flexibleResult.physicalGears[0];
    let nonCoreSubIdx = -1;
    for (const g of baseCmp.flexibleResult.physicalGears) {
      for (let i = 0; i < 3; i++) {
        const subId = g.subs[i];
        const isCore = g.usedByWeaponIds.some((wid) => {
          const w = baseCmp.flexibleResult.weapons.find((x) => x.id === wid)!;
          const cnt = weaponSubCounts.get(wid)?.[subId] ?? 0;
          const isMain = SLOTS.some((s) => w.slots[s].main === subId);
          return cnt >= 2 || isMain;
        });
        if (!isCore) {
          targetGear = g;
          nonCoreSubIdx = i;
          break;
        }
      }
      if (nonCoreSubIdx >= 0) break;
    }
    expect(nonCoreSubIdx).toBeGreaterThanOrEqual(0);

    const replacedAbility = targetGear.subs[nonCoreSubIdx];
    const ownedSubs: [NormalAbilityId, NormalAbilityId, NormalAbilityId] = [
      targetGear.subs[0],
      targetGear.subs[1],
      targetGear.subs[2],
    ];
    ownedSubs[nonCoreSubIdx] = 'ink_recovery_up';

    const nearOwnedGear: OwnedGearCandidate = {
      id: 'owned-lv4-target',
      slot: targetGear.slot,
      label: '持ってる1枠違いギア',
      main: targetGear.main,
      subs: ownedSubs,
    };

    const cmp = evaluateMultiWeaponPlanComparison(
      entries,
      [nearOwnedGear],
      [],
    )!;

    const lv4Adjs = cmp.flexibleResult.appliedAdjustments.filter(
      (a) => a.level === 'lv4_owned_gear_align',
    );
    expect(lv4Adjs.length).toBeGreaterThanOrEqual(1);
    expect(lv4Adjs[0].fromAbility).toBe(replacedAbility);
    expect(lv4Adjs[0].toAbility).toBe('ink_recovery_up');

    const matchedGear = cmp.flexibleResult.physicalGears.find(
      (g) => g.ownedGearMatch?.ownedGearId === nearOwnedGear.id,
    )!;
    expect(matchedGear.ownedGearMatch?.matchType).toBe('exact_reuse');
    expect(matchedGear.totalChunkCost).toBe(0);

    const rejectedCmp = evaluateMultiWeaponPlanComparison(
      entries,
      [nearOwnedGear],
      [lv4Adjs[0].id],
    )!;
    expect(
      rejectedCmp.flexibleResult.appliedAdjustments.some(
        (a) => a.level === 'lv4_owned_gear_align',
      ),
    ).toBe(false);
    expect(
      rejectedCmp.rejectedAdjustments.some((a) => a.id === lv4Adjs[0].id),
    ).toBe(true);
    const gearAfterReject = rejectedCmp.flexibleResult.physicalGears.find(
      (g) => g.ownedGearMatch?.ownedGearId === nearOwnedGear.id,
    )!;
    expect(gearAfterReject.ownedGearMatch?.matchType).toBe('partial_overwrite');
    expect(gearAfterReject.subChunkCost).toBeGreaterThanOrEqual(10);
  });

  it('14. 1ブキ最適化：サブ最安分散・持ってるギア流用・Lv.4手持ち1枠寄せ＆個別却下が機能すること', () => {
    // 1.3固め配置（60+60+30=150個）の1ブキを自動分散すると 90個（-60個お得）になる
    const singleWeapon: CompleteMultiWeaponEntry = {
      id: 'solo-1',
      label: 'スプラシューター',
      slots: {
        head: {
          main: 'comeback',
          mainOwned: true,
          subs: [
            { abilityId: 'swim_speed_up', owned: false },
            { abilityId: 'swim_speed_up', owned: false },
            { abilityId: 'swim_speed_up', owned: false },
          ],
        },
        clothing: {
          main: 'ninja_squid',
          mainOwned: true,
          subs: [
            { abilityId: 'intensify_action', owned: false },
            { abilityId: 'intensify_action', owned: false },
            { abilityId: 'intensify_action', owned: false },
          ],
        },
        shoes: {
          main: 'stealth_jump',
          mainOwned: true,
          subs: [
            { abilityId: 'ink_resistance_up', owned: false },
            { abilityId: 'quick_super_jump', owned: false },
            { abilityId: 'sub_resistance_up', owned: false },
          ],
        },
      },
    };

    const baseCmp = evaluateMultiWeaponPlanComparison([singleWeapon])!;
    expect(baseCmp.strictResult.totalPhysicalGearCount).toBe(3);
    expect(baseCmp.strictResult.individualRawChunksSum).toBe(150);
    expect(baseCmp.strictResult.totalChunksNeededSum).toBe(90);
    expect(baseCmp.strictResult.savedChunksVsRaw).toBe(60);
    expect(baseCmp.hasMeaningfulFlexibleGain).toBe(false);

    // 1ブキでも持ってるギアの1枠寄せ（Lv.4）と個別却下が機能すること
    const baseShoes = baseCmp.strictResult.physicalGears.find(
      (g) => g.slot === 'shoes',
    )!;
    // baseShoes には swim_speed_up(core), intensify_action(core), および非コア1枠が入っている
    const nonCoreIdx = baseShoes.subs.findIndex(
      (s) => s !== 'swim_speed_up' && s !== 'intensify_action',
    );
    expect(nonCoreIdx).toBeGreaterThanOrEqual(0);
    const ownedSubs: [NormalAbilityId, NormalAbilityId, NormalAbilityId] = [
      baseShoes.subs[0],
      baseShoes.subs[1],
      baseShoes.subs[2],
    ];
    ownedSubs[nonCoreIdx] = 'ink_recovery_up';

    const ownedShoes: OwnedGearCandidate = {
      id: 'solo-owned-shoes',
      slot: 'shoes',
      label: '持ってるステジャ靴',
      main: 'stealth_jump',
      subs: ownedSubs,
    };

    const cmpWithOwned = evaluateMultiWeaponPlanComparison(
      [singleWeapon],
      [ownedShoes],
      [],
    )!;
    expect(cmpWithOwned.hasMeaningfulFlexibleGain).toBe(true);
    expect(cmpWithOwned.flexibleResult.ownedGearExactReuseCount).toBe(1);
    expect(cmpWithOwned.flexibleResult.totalChunksNeededSum).toBe(60);

    const lv4Adj = cmpWithOwned.flexibleResult.appliedAdjustments.find(
      (a) => a.level === 'lv4_owned_gear_align',
    )!;
    expect(lv4Adj).toBeDefined();

    // 個別却下すると partial_overwrite（70個）へ戻る
    const rejectedSolo = evaluateMultiWeaponPlanComparison(
      [singleWeapon],
      [ownedShoes],
      [lv4Adj.id],
    )!;
    expect(rejectedSolo.flexibleResult.totalChunksNeededSum).toBe(70);
    expect(rejectedSolo.rejectedAdjustments).toHaveLength(1);
  });

  it('15. 4ブキ実戦ケース：メイン被りの多い4ブキでも高速完了し、自動調整または実測付きニアミス候補で節約提案が出ること', () => {
    const fourWeapons = [
      createMultiWeaponEntryFromPreset('splattershot', 'mw-1'),
      createMultiWeaponEntryFromPreset('52_gal', 'mw-2'),
      createMultiWeaponEntryFromPreset('splash_o_matic', 'mw-3'),
      createMultiWeaponEntryFromPreset('52_gal_deco', 'mw-4'),
    ];

    const t0 = performance.now();
    const cmp = evaluateMultiWeaponPlanComparison(fourWeapons)!;
    const elapsedMs = performance.now() - t0;

    expect(cmp).not.toBeNull();
    expect(elapsedMs).toBeLessThan(1000);
    expect(
      cmp.hasMeaningfulFlexibleGain || cmp.actionableNearMissCandidates.length > 0,
    ).toBe(true);
    for (const cand of cmp.actionableNearMissCandidates) {
      expect(cand.savedGears).toBeGreaterThanOrEqual(1);
      expect(cand.savedChunks).toBeGreaterThanOrEqual(0);
    }
  });

  it('16. 実行可能なニアミス候補の厳密実測一致 ＆ 方式A（非破壊オーバーレイ）の適用・復元検証', () => {
    const defaults = createDefaultMultiWeaponEntries();
    const snapshot = JSON.stringify(defaults);

    // 自動Lv.3（Tier 1 ＆ 代替 Tier 2）を却下して4ギア状態にすると、ニアミス候補に実測付きの1枠入れ替えが提示される
    const baseCmp = evaluateMultiWeaponPlanComparison(defaults)!;
    const autoLv3 = baseCmp.flexibleResult.appliedAdjustments.find(
      (a) => a.level === 'lv3_sub_align',
    )!;
    expect(autoLv3).toBeDefined();

    const afterFirstReject = evaluateMultiWeaponPlanComparison(defaults, [], [
      autoLv3.id,
    ])!;
    const fallbackLv3 = afterFirstReject.flexibleResult.appliedAdjustments.find(
      (a) => a.level === 'lv3_sub_align',
    )!;
    expect(fallbackLv3).toBeDefined();

    const rejectedIds = [autoLv3.id, fallbackLv3.id];
    const rejectedCmp = evaluateMultiWeaponPlanComparison(
      defaults,
      [],
      rejectedIds,
    )!;
    expect(rejectedCmp.flexibleResult.totalPhysicalGearCount).toBe(4);
    expect(rejectedCmp.actionableNearMissCandidates.length).toBeGreaterThanOrEqual(1);

    const cand = rejectedCmp.actionableNearMissCandidates[0];
    expect(cand.savedGears).toBeGreaterThanOrEqual(1);
    expect(cand.afterGearCount).toBe(cand.beforeGearCount - cand.savedGears);
    expect(cand.afterChunksSum).toBe(cand.beforeChunksSum - cand.savedChunks);

    // 候補を非破壊オーバーレイとして適用すると、実測値と100%完全一致する
    const override = overrideFromNearMissCandidate(cand);
    const appliedCmp = evaluateMultiWeaponPlanComparison(
      defaults,
      [],
      rejectedIds,
      [override],
    )!;

    expect(appliedCmp.flexibleResult.totalPhysicalGearCount).toBe(
      cand.afterGearCount,
    );
    expect(appliedCmp.flexibleResult.totalChunksNeededSum).toBe(
      cand.afterChunksSum,
    );
    // strictResult および入力の defaults 配列は一切変更されない（非破壊）
    expect(appliedCmp.strictResult.totalPhysicalGearCount).toBe(
      rejectedCmp.strictResult.totalPhysicalGearCount,
    );
    expect(appliedCmp.strictResult.totalChunksNeededSum).toBe(
      rejectedCmp.strictResult.totalChunksNeededSum,
    );
    expect(JSON.stringify(defaults)).toBe(snapshot);

    // appliedManualOverrides と source: 'manual_near_miss' が記録されていること
    expect(appliedCmp.appliedManualOverrides).toHaveLength(1);
    expect(appliedCmp.appliedManualOverrides[0].id).toBe(override.id);
    expect(
      appliedCmp.flexibleResult.appliedAdjustments.some(
        (a) => a.id === override.id && a.source === 'manual_near_miss',
      ),
    ).toBe(true);

    // オーバーレイ解除（[]）で元の状態に完全復帰すること
    const revertedCmp = evaluateMultiWeaponPlanComparison(
      defaults,
      [],
      rejectedIds,
      [],
    )!;
    expect(revertedCmp.flexibleResult.totalPhysicalGearCount).toBe(
      rejectedCmp.flexibleResult.totalPhysicalGearCount,
    );
    expect(revertedCmp.flexibleResult.totalChunksNeededSum).toBe(
      rejectedCmp.flexibleResult.totalChunksNeededSum,
    );
  });
});
