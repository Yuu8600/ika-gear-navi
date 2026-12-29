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
  createMultiWeaponEntryFromPreset,
  detectNearMissOverlaps,
  evaluateMultiWeaponPlanComparison,
  evaluateOwnedGearOverwriteCost,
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

  it('10. 手持ちギア完全流用（exact_reuse）：追加0個・ゲソタウン＆自由ギア書き出しから除外・ロードマップ stepNumber=0', () => {
    const entries = createDefaultMultiWeaponEntries();
    const baseCmp = evaluateMultiWeaponPlanComparison(entries)!;
    const targetGear = baseCmp.flexibleResult.physicalGears[0];

    const ownedExact: OwnedGearCandidate = {
      id: 'owned-exact-1',
      slot: targetGear.slot,
      label: '手持ち完成ギア',
      main: targetGear.main,
      subs: [targetGear.subs[0], targetGear.subs[1], targetGear.subs[2]],
      source: 'owned_box',
    };

    const cmpWithOwned = evaluateMultiWeaponPlanComparison(
      entries,
      undefined,
      [],
      [ownedExact],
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

    // ゲソタウン照合・自由ギア書き出しから exact_reuse が除外されること
    const gesoPlans = multiWeaponToPhysicalPlans(cmpWithOwned.flexibleResult);
    expect(gesoPlans.some((p) => p.id === matched!.id)).toBe(false);
    const exportedFree = multiWeaponToFreeGearItems(cmpWithOwned.flexibleResult);
    expect(exportedFree).toHaveLength(
      cmpWithOwned.flexibleResult.totalPhysicalGearCount - 1,
    );

    // ロードマップで exact_reuse は stepNumber: 0、残りギアが STEP 1 から連番
    const roadmap = rankPhysicalGearsForCrafting(
      cmpWithOwned.flexibleResult.physicalGears,
    );
    const readyStep = roadmap.find((r) => r.gearId === matched!.id)!;
    expect(readyStep.stepNumber).toBe(0);
    expect(readyStep.priorityBadge).toContain('手持ち流用');
    const workSteps = roadmap.filter((r) => r.stepNumber > 0);
    expect(workSteps.map((s) => s.stepNumber)).toEqual(
      workSteps.map((_, idx) => idx + 1),
    );
  });

  it('11. 手持ちギア部分上書き（partial_overwrite）：スプラ3正確な差分コスト＆自由ギア書き出し時の owned 引き継ぎ', () => {
    // ターゲット：swim_speed_up x2, quick_super_jump x1（ゼロからサブ 30 + 10 = 40個）
    // 手持ち：swim_speed_up x1, null, null → 残りは swim_speed_up 2個目(20個) + quick_super_jump 1個目(10個) = 30個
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
      source: 'owned_box',
    };

    const evalCost = evaluateOwnedGearOverwriteCost(dummyGear, ownedPartial)!;
    expect(evalCost.matchType).toBe('partial_overwrite');
    expect(evalCost.diffSubCost).toBe(30); // 20 + 10
    expect(evalCost.savedChunks).toBe(10); // 40 - 30
    expect(evalCost.keptSubs).toEqual(['swim_speed_up']);
    expect(evalCost.addedSubs).toEqual(['swim_speed_up', 'quick_super_jump']);

    // 実最適化フロー＋自由ギア書き出しで mainOwned: true / keptSubs は owned: true / addedSubs は owned: false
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
      source: 'owned_box',
    };
    const cmp = evaluateMultiWeaponPlanComparison(
      entries,
      undefined,
      [],
      [ownedPartialForDefault],
    )!;
    const matched = cmp.flexibleResult.physicalGears.find(
      (g) => g.ownedGearMatch?.ownedGearId === ownedPartialForDefault.id,
    );
    expect(matched).toBeDefined();
    expect(matched!.ownedGearMatch!.matchType).toBe('partial_overwrite');

    const exported = multiWeaponToFreeGearItems(cmp.flexibleResult);
    const exportedShoes = exported.find((f) => f.slot === 'shoes')!;
    expect(exportedShoes.mainOwned).toBe(true);
    expect(exportedShoes.subs.filter((s) => s.owned).length).toBe(
      matched!.ownedGearMatch!.keptSubs.length,
    );
  });

  it('12. 1対1マッチング（二重割り当て禁止）：同(slot,main)の2ギアに対して手持ち1着は片方のみに割り当てられる', () => {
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
      label: '手持ちカムバ1着',
      main: 'comeback',
      subs: [w1Head.subs[0], w1Head.subs[1], w1Head.subs[2]],
      source: 'owned_box',
    };

    const res = optimizeMultiWeaponBuild([w1, w2], undefined, [singleOwnedHead])!;
    const matchedHeads = res.physicalGears.filter(
      (g) => g.ownedGearMatch?.ownedGearId === singleOwnedHead.id,
    );
    expect(matchedHeads).toHaveLength(1);
    // 節約額が大きい方（w1Head の exact_reuse）が優先して割り当てられ、もう一方には二重割り当てされないこと
    expect(matchedHeads[0].ownedGearMatch!.matchType).toBe('exact_reuse');
    expect(matchedHeads[0].ownedGearMatch!.savedChunksByOwnedGear).toBe(
      w1Head.totalChunkCost,
    );
  });

  it('13. Lv.4（手持ちギアへの1枠寄せ無料流用）：コア保護＆個別却下（rejectedAdjustmentIds）が機能すること', () => {
    // デフォルト2ブキの flexible 結果から、非コアサブ（各使用ブキ内で計1枠のみ）を持つギアを特定し、
    // その非コア1枠だけを ink_recovery_up に差し替えた手持ちギアを登録する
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
      label: '手持ち1枠違いギア',
      main: targetGear.main,
      subs: ownedSubs,
      source: 'owned_box',
    };

    const cmp = evaluateMultiWeaponPlanComparison(
      entries,
      undefined,
      [],
      [nearOwnedGear],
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

    // 個別却下：Lv.4 ID を却下すると partial_overwrite に戻り、rejectedAdjustments に保持される
    const rejectedCmp = evaluateMultiWeaponPlanComparison(
      entries,
      undefined,
      [lv4Adjs[0].id],
      [nearOwnedGear],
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
});
