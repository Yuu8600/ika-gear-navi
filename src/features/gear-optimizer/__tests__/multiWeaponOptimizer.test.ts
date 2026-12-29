import { describe, expect, it } from 'vitest';
import { ABILITIES, NORMAL_ABILITY_IDS } from '../../../data';
import type {
  AbilityId,
  CompleteMultiWeaponEntry,
  GearSlot,
  MultiWeaponEntry,
  MultiWeaponOptimizationResult,
  NormalAbilityId,
  OwnedGearCandidate,
} from '../../../types/gear';
import {
  buildAsEnteredResult,
  createDefaultMultiWeaponEntries,
  createEmptyMultiWeaponEntry,
  createMultiWeaponEntryFromPreset,
  evaluateMultiWeaponPlanComparison,
  evaluateOwnedGearOverwriteCost,
  getMissingMultiWeaponSummary,
  multiWeaponToPhysicalPlans,
  optimizeMultiWeaponBuild,
  rankPhysicalGearsForCrafting,
} from '../multiWeaponOptimizer';

const SLOTS: readonly GearSlot[] = ['head', 'clothing', 'shoes'];

function countWeaponMainAndSubTotals(
  entry: CompleteMultiWeaponEntry,
): {
  mains: Record<AbilityId, number>;
  subs: Record<NormalAbilityId, number>;
} {
  const mains = Object.fromEntries(
    ABILITIES.map((a) => [a.id, 0]),
  ) as Record<AbilityId, number>;
  const subs = Object.fromEntries(
    NORMAL_ABILITY_IDS.map((id) => [id, 0]),
  ) as Record<NormalAbilityId, number>;

  for (const slot of SLOTS) {
    mains[entry.slots[slot].main]++;
    for (const s of entry.slots[slot].subs) {
      subs[s.abilityId]++;
    }
  }
  return { mains, subs };
}

function assertLosslessInvariant(
  inputEntries: readonly CompleteMultiWeaponEntry[],
  result: MultiWeaponOptimizationResult,
) {
  for (const weapon of inputEntries) {
    const assigned = result.physicalGears.filter((g) =>
      g.usedByWeaponIds.includes(weapon.id),
    );
    expect(assigned).toHaveLength(3);

    const slotsCovered = new Set(assigned.map((g) => g.slot));
    expect(slotsCovered.size).toBe(3);

    const actualMains = Object.fromEntries(
      ABILITIES.map((a) => [a.id, 0]),
    ) as Record<AbilityId, number>;
    const actualSubs = Object.fromEntries(
      NORMAL_ABILITY_IDS.map((id) => [id, 0]),
    ) as Record<NormalAbilityId, number>;

    for (const gear of assigned) {
      actualMains[gear.main]++;
      for (const s of gear.subs) {
        actualSubs[s]++;
      }
    }

    const expected = countWeaponMainAndSubTotals(weapon);
    expect(actualMains).toEqual(expected.mains);
    expect(actualSubs).toEqual(expected.subs);
  }
}

describe('完全無劣化 複数ブキ最適化エンジン (multiWeaponOptimizer)', () => {
  it('1. 2ブキ（スプラシューター＋.52ガロン）：性能100%そのまま（0GP差）で6→4ギアに削減され、そのまま作成よりお得になること', () => {
    const entries = createDefaultMultiWeaponEntries();
    const cmp = evaluateMultiWeaponPlanComparison(entries)!;

    expect(cmp).not.toBeNull();
    expect(cmp.asEnteredResult.totalPhysicalGearCount).toBe(6);
    expect(cmp.asEnteredResult.sharedGearCount).toBe(0);
    expect(cmp.optimizedResult.totalPhysicalGearCount).toBe(4);
    expect(cmp.optimizedResult.sharedGearCount).toBe(2);
    expect(cmp.savedGearsVsAsEntered).toBe(2);
    expect(cmp.savedChunksVsAsEntered).toBeGreaterThan(0);
    expect(cmp.hasOptimizationGain).toBe(true);

    // 不変条件：両プランとも各ブキのメイン＋サブ総数が100%完全一致
    assertLosslessInvariant(entries, cmp.optimizedResult);
    assertLosslessInvariant(entries, cmp.asEnteredResult);
  });

  it('2. 4ブキ実戦ケース（ホッカス・プライムFRZN・スシコラ・スプラローラー）：完全無劣化（死にステ混入ゼロ）＆高速完了＆手持ちフェア反映', () => {
    const fourWeapons = [
      createMultiWeaponEntryFromPreset('custom_blaster', 'mw-1'),
      createMultiWeaponEntryFromPreset('splattershot_pro_frzn', 'mw-2'),
      createMultiWeaponEntryFromPreset('tentatek_splattershot', 'mw-3'),
      createMultiWeaponEntryFromPreset('splat_roller', 'mw-4'),
    ];

    const t0 = performance.now();
    const cmp = evaluateMultiWeaponPlanComparison(fourWeapons)!;
    const elapsedMs = performance.now() - t0;

    expect(cmp).not.toBeNull();
    expect(elapsedMs).toBeLessThan(500);
    expect(cmp.asEnteredResult.totalPhysicalGearCount).toBe(12);
    expect(cmp.optimizedResult.totalPhysicalGearCount).toBeLessThanOrEqual(
      cmp.asEnteredResult.totalPhysicalGearCount,
    );
    expect(cmp.optimizedResult.totalChunksNeededSum).toBeLessThanOrEqual(
      cmp.asEnteredResult.totalChunksNeededSum,
    );

    // 完全無劣化不変条件：全4ブキのメイン＆サブ総数が100%一致
    assertLosslessInvariant(fourWeapons, cmp.optimizedResult);
    assertLosslessInvariant(fourWeapons, cmp.asEnteredResult);

    // スプラローラーに元構成で積んでいないパワー（例：アク強 intensify_action）が一切混入していないこと
    const rollerInput = fourWeapons[3];
    const rollerExpectedSubs = countWeaponMainAndSubTotals(rollerInput).subs;
    const rollerAssigned = cmp.optimizedResult.physicalGears.filter((g) =>
      g.usedByWeaponIds.includes(rollerInput.id),
    );
    const rollerActualIntensify = rollerAssigned.reduce(
      (sum, g) => sum + g.subs.filter((s) => s === 'intensify_action').length,
      0,
    );
    expect(rollerActualIntensify).toBe(rollerExpectedSubs.intensify_action);

    // 手持ちギア1着を登録すると、両プランへフェアに1対1反映されること
    const targetRollerShoes = cmp.asEnteredResult.physicalGears.find(
      (g) => g.usedByWeaponIds.includes(rollerInput.id) && g.slot === 'shoes',
    )!;
    const ownedShoes: OwnedGearCandidate = {
      id: 'owned-roller-shoes',
      slot: 'shoes',
      label: '持ってるローラー靴',
      main: targetRollerShoes.main,
      subs: [
        targetRollerShoes.subs[0],
        targetRollerShoes.subs[1],
        targetRollerShoes.subs[2],
      ],
    };
    const cmpWithOwned = evaluateMultiWeaponPlanComparison(fourWeapons, [
      ownedShoes,
    ])!;
    expect(cmpWithOwned.asEnteredResult.ownedGearExactReuseCount).toBe(1);
    expect(cmpWithOwned.optimizedResult.ownedGearReusedCount).toBeGreaterThanOrEqual(
      1,
    );
    expect(cmpWithOwned.optimizedResult.totalChunksNeededSum).toBeLessThanOrEqual(
      cmpWithOwned.asEnteredResult.totalChunksNeededSum,
    );
  });

  it('3. 1ブキ：1.3偏り配置は「カケラ最小」が安く、すでに分散済みの1ブキは同値（hasOptimizationGain=false）になること', () => {
    // 1.3偏り配置（60+60+30=150個）→ 分散最適化で 90個（-60個お得）
    const concentrated: CompleteMultiWeaponEntry = {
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

    const cmpConc = evaluateMultiWeaponPlanComparison([concentrated])!;
    expect(cmpConc.asEnteredResult.totalPhysicalGearCount).toBe(3);
    expect(cmpConc.asEnteredResult.totalChunksNeededSum).toBe(150);
    expect(cmpConc.optimizedResult.totalPhysicalGearCount).toBe(3);
    expect(cmpConc.optimizedResult.totalChunksNeededSum).toBe(90);
    expect(cmpConc.savedGearsVsAsEntered).toBe(0);
    expect(cmpConc.savedChunksVsAsEntered).toBe(60);
    expect(cmpConc.hasOptimizationGain).toBe(true);
    assertLosslessInvariant([concentrated], cmpConc.optimizedResult);

    // すでに分散済み（各ギア30個×3＝90個）の1ブキは同値（hasOptimizationGain === false）
    const alreadySpread: CompleteMultiWeaponEntry = {
      id: 'solo-spread',
      label: '分散済みスシ',
      slots: {
        head: {
          main: 'comeback',
          mainOwned: true,
          subs: [
            { abilityId: 'swim_speed_up', owned: false },
            { abilityId: 'intensify_action', owned: false },
            { abilityId: 'ink_resistance_up', owned: false },
          ],
        },
        clothing: {
          main: 'ninja_squid',
          mainOwned: true,
          subs: [
            { abilityId: 'swim_speed_up', owned: false },
            { abilityId: 'intensify_action', owned: false },
            { abilityId: 'quick_super_jump', owned: false },
          ],
        },
        shoes: {
          main: 'stealth_jump',
          mainOwned: true,
          subs: [
            { abilityId: 'swim_speed_up', owned: false },
            { abilityId: 'intensify_action', owned: false },
            { abilityId: 'sub_resistance_up', owned: false },
          ],
        },
      },
    };
    const cmpSpread = evaluateMultiWeaponPlanComparison([alreadySpread])!;
    expect(cmpSpread.asEnteredResult.totalChunksNeededSum).toBe(90);
    expect(cmpSpread.optimizedResult.totalChunksNeededSum).toBe(90);
    expect(cmpSpread.savedChunksVsAsEntered).toBe(0);
    expect(cmpSpread.hasOptimizationGain).toBe(false);
  });

  it('4. 単調性ガード：入力どおり1.3構成の手持ちギアをすでに全部持っている場合、optimizedResult が asEnteredResult より高くならないこと', () => {
    const oneWeapon: CompleteMultiWeaponEntry = {
      id: 'mono-1',
      label: '1.3所持テスト',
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
            { abilityId: 'quick_super_jump', owned: false },
            { abilityId: 'sub_resistance_up', owned: false },
          ],
        },
      },
    };

    const ownedAll: OwnedGearCandidate[] = [
      {
        id: 'o-h',
        slot: 'head',
        label: '手持ちカムバ1.3',
        main: 'comeback',
        subs: ['swim_speed_up', 'swim_speed_up', 'swim_speed_up'],
      },
      {
        id: 'o-c',
        slot: 'clothing',
        label: '手持ちイカニン1.3',
        main: 'ninja_squid',
        subs: ['quick_respawn', 'quick_respawn', 'quick_respawn'],
      },
      {
        id: 'o-s',
        slot: 'shoes',
        label: '手持ちステジャ',
        main: 'stealth_jump',
        subs: ['ink_resistance_up', 'quick_super_jump', 'sub_resistance_up'],
      },
    ];

    const cmp = evaluateMultiWeaponPlanComparison([oneWeapon], ownedAll)!;
    expect(cmp.asEnteredResult.totalChunksNeededSum).toBe(0);
    expect(cmp.optimizedResult.totalChunksNeededSum).toBe(0);
    expect(cmp.optimizedResult.totalChunksNeededSum).toBeLessThanOrEqual(
      cmp.asEnteredResult.totalChunksNeededSum,
    );
    expect(cmp.hasOptimizationGain).toBe(false);
  });

  it('5. 0ブキ、または未設定枠（null）がある場合は null を返し、未設定サマリーが正確であること', () => {
    const [first, second] = createDefaultMultiWeaponEntries();
    expect(optimizeMultiWeaponBuild([])).toBeNull();
    expect(evaluateMultiWeaponPlanComparison([])).toBeNull();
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

  it('6. multiWeaponToPhysicalPlans のゲソタウン照合用変換が正確であること', () => {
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

  it('7. Lv.1（通常メインの0GP部位スワップ）：クロス配置の通常メインが完全無劣化で兼用化され、slotSwaps に記録されること（専用メインや所持済メインは不変）', () => {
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

    const wA = mk('mw-a', 'ブキA', 'swim_speed_up', 'run_speed_up', false, false);
    const wB = mk('mw-b', 'ブキB', 'run_speed_up', 'swim_speed_up', false, false);

    const res = optimizeMultiWeaponBuild([wA, wB])!;
    expect(res.totalPhysicalGearCount).toBe(3);
    expect(res.savedGearCount).toBe(3);
    expect(res.slotSwaps.length).toBeGreaterThanOrEqual(1);
    assertLosslessInvariant([wA, wB], res);

    // 所持済メイン（mainOwned: true）がある場合は移動しないこと
    const wAOwned = mk('mw-a', 'ブキA', 'swim_speed_up', 'run_speed_up', true, true);
    const wBOwned = mk('mw-b', 'ブキB', 'run_speed_up', 'swim_speed_up', true, true);
    const resOwned = optimizeMultiWeaponBuild([wAOwned, wBOwned])!;
    expect(resOwned.slotSwaps).toHaveLength(0);
    expect(resOwned.totalPhysicalGearCount).toBe(5);
  });

  it('8. 着手順ロードマップ（rankPhysicalGearsForCrafting）：兼用ブキ数・ゲソタウン一致・コスト順で並び、practiceTip が生成されること', () => {
    const entries = [
      createMultiWeaponEntryFromPreset('splattershot', 'mw-1'),
      createMultiWeaponEntryFromPreset('52_gal', 'mw-2'),
      createMultiWeaponEntryFromPreset('splattershot_jr', 'mw-3'),
    ];
    const cmp = evaluateMultiWeaponPlanComparison(entries)!;
    const roadmap = rankPhysicalGearsForCrafting(
      cmp.optimizedResult.physicalGears,
    );

    expect(roadmap).toHaveLength(cmp.optimizedResult.physicalGears.length);
    expect(roadmap[0].stepNumber).toBe(1);
    const firstGear = cmp.optimizedResult.physicalGears.find(
      (g) => g.id === roadmap[0].gearId,
    )!;
    expect(firstGear.isShared).toBe(true);
    expect(roadmap[0].priorityBadge).toContain('最優先');
    expect(
      roadmap.some(
        (s) => s.practiceTip !== null && s.practiceTip.includes('ドリンク'),
      ),
    ).toBe(true);
  });

  it('9. 持ってるギア完全流用（exact_reuse）・部分上書き（partial_overwrite）・1対1二重割り当て禁止（両プラン）', () => {
    const entries = createDefaultMultiWeaponEntries();
    const baseCmp = evaluateMultiWeaponPlanComparison(entries)!;
    const targetGear = baseCmp.optimizedResult.physicalGears[0];

    const ownedExact: OwnedGearCandidate = {
      id: 'owned-exact-1',
      slot: targetGear.slot,
      label: '持ってる完成ギア',
      main: targetGear.main,
      subs: [targetGear.subs[0], targetGear.subs[1], targetGear.subs[2]],
    };

    const cmpWithOwned = evaluateMultiWeaponPlanComparison(entries, [
      ownedExact,
    ])!;
    const matched = cmpWithOwned.optimizedResult.physicalGears.find(
      (g) => g.ownedGearMatch?.ownedGearId === ownedExact.id,
    );
    expect(matched).toBeDefined();
    expect(matched!.ownedGearMatch!.matchType).toBe('exact_reuse');
    expect(matched!.totalChunkCost).toBe(0);
    expect(cmpWithOwned.optimizedResult.ownedGearExactReuseCount).toBe(1);

    // ゲソタウン照合から exact_reuse が除外されること
    const gesoPlans = multiWeaponToPhysicalPlans(cmpWithOwned.optimizedResult);
    expect(gesoPlans.some((p) => p.id === matched!.id)).toBe(false);

    // ロードマップで exact_reuse は stepNumber: 0
    const roadmap = rankPhysicalGearsForCrafting(
      cmpWithOwned.optimizedResult.physicalGears,
    );
    const readyStep = roadmap.find((r) => r.gearId === matched!.id)!;
    expect(readyStep.stepNumber).toBe(0);

    // 部分上書きの正確な差分コスト（40 -> 30, saved 10）
    const dummyGear = {
      slot: 'shoes' as const,
      main: 'stealth_jump' as const,
      subs: ['swim_speed_up', 'swim_speed_up', 'quick_super_jump'] as [
        NormalAbilityId,
        NormalAbilityId,
        NormalAbilityId,
      ],
      totalChunkCost: 40,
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
    expect(evalCost.diffSubCost).toBe(30);
    expect(evalCost.savedChunks).toBe(10);

    // 二重割り当て禁止：同(slot, main)の2ギアを持つ asEnteredResult に対して手持ち1着は片方のみ
    const asEnteredWithOneOwned = buildAsEnteredResult(entries, [ownedExact]);
    const matchedInAsEntered = asEnteredWithOneOwned.physicalGears.filter(
      (g) => g.ownedGearMatch?.ownedGearId === ownedExact.id,
    );
    expect(matchedInAsEntered.length).toBeLessThanOrEqual(1);
  });
});
