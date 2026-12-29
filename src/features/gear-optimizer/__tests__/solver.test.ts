import { describe, expect, it } from 'vitest';
import { NORMAL_ABILITY_IDS, WEAPON_PRESETS } from '../../../data';
import type {
  GearSlot,
  MainCostMode,
  NormalAbilityId,
  OptimizationResult,
  WeaponTarget,
} from '../../../types/gear';
import { createVer12Inventory } from '../cost';
import {
  createEmptyChunkMap,
  evaluateGearBrands,
  getMainChunkBreakdown,
  getSubChunkBreakdown,
  optimizeGears,
  presetToWeaponTarget,
} from '../index';

const SLOTS: readonly GearSlot[] = ['head', 'clothing', 'shoes'];

function getPresetTarget(presetId: string): WeaponTarget {
  const preset = WEAPON_PRESETS.find((p) => p.id === presetId);
  if (!preset) {
    throw new Error(`プリセットが見つかりません: ${presetId}`);
  }
  return presetToWeaponTarget(preset);
}

/**
 * 出力された OptimizationResult が各ブキの要求（メイン3部位＋サブ合計9枠）を完全に満たし、
 * 内部集計値が矛盾していないことを検証するヘルパー
 */
function assertValidSolution(targets: readonly WeaponTarget[], result: OptimizationResult): void {
  const gearById = new Map(result.gears.map((g) => [g.id, g]));
  expect(result.totalGearCount).toBe(result.gears.length);
  expect(result.assignments).toHaveLength(targets.length);

  for (const target of targets) {
    const assignment = result.assignments.find((a) => a.weaponId === target.weaponId);
    expect(assignment).toBeDefined();

    const actualSubCounts: Partial<Record<NormalAbilityId, number>> = {};

    for (const slot of SLOTS) {
      const gearId = assignment!.gearIds[slot];
      const gear = gearById.get(gearId);
      expect(gear).toBeDefined();
      expect(gear!.slot).toBe(slot);
      expect(gear!.main).toBe(target.main[slot]);
      expect(gear!.usedByWeapons).toContain(target.weaponId);
      expect(gear!.subs).toHaveLength(3);

      for (const sub of gear!.subs) {
        actualSubCounts[sub] = (actualSubCounts[sub] ?? 0) + 1;
      }
    }

    // サブ構成が元の要求と完全一致すること
    for (const abilityId of NORMAL_ABILITY_IDS) {
      expect(actualSubCounts[abilityId] ?? 0).toBe(target.subCounts[abilityId] ?? 0);
    }
  }

  // かけら集計の一貫性チェック
  let sumNeeded = 0;
  let sumShortage = 0;
  for (const id of NORMAL_ABILITY_IDS) {
    sumNeeded += result.totalChunksNeeded[id];
    sumShortage += result.shortageChunks[id];
  }
  expect(sumNeeded).toBe(result.totalChunksNeededSum);
  expect(sumShortage).toBe(result.totalShortageSum);
  expect(result.savedVsUniform).toBe(
    result.uniformBaselineChunksSum - result.totalChunksNeededSum,
  );
  expect(result.savedVsNoSharing).toBe(
    result.noSharingOptimalChunksSum - result.totalChunksNeededSum,
  );
}

/**
 * 2ブキ用の独立した単純ブルートフォース（全探索）ソルバー（テスト8のクロスチェック用）
 */
function bruteForceTwoWeapons(
  t0: WeaponTarget,
  t1: WeaponTarget,
  mainCostMode: MainCostMode,
  inventory?: Partial<Record<NormalAbilityId, number>>,
): {
  shortageSum: number;
  totalChunksSum: number;
  gearCount: number;
  brandScoreSum: number;
} {
  type Triple = [NormalAbilityId, NormalAbilityId, NormalAbilityId];

  // 1ブキのサブ9枠を3つのソート済み3枠ギア (head, clothing, shoes) に割り当てる全パターンを列挙
  function enumerateThreeGearAssignments(
    subCounts: Partial<Record<NormalAbilityId, number>>,
  ): [Triple, Triple, Triple][] {
    const counts = NORMAL_ABILITY_IDS.map((id) => subCounts[id] ?? 0);
    const results: [Triple, Triple, Triple][] = [];

    const pickGear = (
      rem: number[],
      onPick: (t: Triple, nextRem: number[]) => void,
    ) => {
      for (let a = 0; a < NORMAL_ABILITY_IDS.length; a++) {
        if (rem[a] < 1) continue;
        for (let b = a; b < NORMAL_ABILITY_IDS.length; b++) {
          if (rem[b] < (b === a ? 2 : 1)) continue;
          for (let c = b; c < NORMAL_ABILITY_IDS.length; c++) {
            const needC = c === a ? 3 : c === b ? 2 : 1;
            if (rem[c] < needC) continue;
            const next = [...rem];
            next[a]--;
            next[b]--;
            next[c]--;
            onPick(
              [NORMAL_ABILITY_IDS[a], NORMAL_ABILITY_IDS[b], NORMAL_ABILITY_IDS[c]],
              next,
            );
          }
        }
      }
    };

    pickGear(counts, (g0, rem1) => {
      pickGear(rem1, (g1, rem2) => {
        const g2List: NormalAbilityId[] = [];
        for (let i = 0; i < NORMAL_ABILITY_IDS.length; i++) {
          for (let k = 0; k < rem2[i]; k++) g2List.push(NORMAL_ABILITY_IDS[i]);
        }
        results.push([g0, g1, g2List as Triple]);
      });
    });

    return results;
  }

  const plans0 = enumerateThreeGearAssignments(t0.subCounts);
  const plans1 = enumerateThreeGearAssignments(t1.subCounts);

  const sameTriple = (a: Triple, b: Triple) =>
    a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

  const mainMatches = [
    t0.main.head === t1.main.head,
    t0.main.clothing === t1.main.clothing,
    t0.main.shoes === t1.main.shoes,
  ];

  let best = {
    shortageSum: Number.POSITIVE_INFINITY,
    totalChunksSum: Number.POSITIVE_INFINITY,
    gearCount: Number.POSITIVE_INFINITY,
    brandScoreSum: -1,
  };

  for (const p0 of plans0) {
    for (const p1 of plans1) {
      // 各部位について、メインとサブが完全一致している場合は共有可能（共有する方がギア数・コストともに有利だが、念のため全サブセットを確認）
      const canShare = [
        mainMatches[0] && sameTriple(p0[0], p1[0]),
        mainMatches[1] && sameTriple(p0[1], p1[1]),
        mainMatches[2] && sameTriple(p0[2], p1[2]),
      ];

      for (let mask = 0; mask < 8; mask++) {
        if ((mask & 1) && !canShare[0]) continue;
        if ((mask & 2) && !canShare[1]) continue;
        if ((mask & 4) && !canShare[2]) continue;

        const needed = createEmptyChunkMap();
        let totalChunksSum = 0;
        let gearCount = 0;
        let brandScoreSum = 0;

        const addGear = (slot: GearSlot, main: WeaponTarget['main'][GearSlot], subs: Triple) => {
          gearCount++;
          const mBreak = getMainChunkBreakdown(main, mainCostMode);
          for (const [id, cost] of Object.entries(mBreak) as [NormalAbilityId, number][]) {
            needed[id] += cost;
            totalChunksSum += cost;
          }
          const { breakdown: sBreak, sum: sSum } = getSubChunkBreakdown(subs);
          for (const [id, cost] of Object.entries(sBreak) as [NormalAbilityId, number][]) {
            needed[id] += cost;
          }
          totalChunksSum += sSum;
          brandScoreSum += evaluateGearBrands(subs).bestBrandScore;
          void slot;
        };

        for (let s = 0; s < 3; s++) {
          const slot = SLOTS[s];
          if (mask & (1 << s)) {
            addGear(slot, t0.main[slot], p0[s]);
          } else {
            addGear(slot, t0.main[slot], p0[s]);
            addGear(slot, t1.main[slot], p1[s]);
          }
        }

        let shortageSum = 0;
        for (const id of NORMAL_ABILITY_IDS) {
          const inv = inventory?.[id] ?? 0;
          if (needed[id] > inv) {
            shortageSum += needed[id] - inv;
          }
        }

        const better =
          shortageSum < best.shortageSum ||
          (shortageSum === best.shortageSum &&
            (totalChunksSum < best.totalChunksSum ||
              (totalChunksSum === best.totalChunksSum &&
                (gearCount < best.gearCount ||
                  (gearCount === best.gearCount && brandScoreSum > best.brandScoreSum)))));

        if (better) {
          best = { shortageSum, totalChunksSum, gearCount, brandScoreSum };
        }
      }
    }
  }

  return best;
}

describe('ギア最適化ソルバー (optimizeGears)', () => {
  it('1. 1ブキ分散配置テスト: 3種×3枠で統一180個 → 分散90個（savedVsUniform === 90）', () => {
    const target: WeaponTarget = {
      weaponId: 'test_3x3',
      main: {
        head: 'comeback',
        clothing: 'swim_speed_up',
        shoes: 'stealth_jump',
      },
      subCounts: {
        swim_speed_up: 3,
        ink_resistance_up: 3,
        intensify_action: 3,
      },
    };

    const result = optimizeGears({
      targets: [target],
      options: { mainCostMode: 'shop_or_gesotown' },
    });

    assertValidSolution([target], result);
    expect(result.totalGearCount).toBe(3);
    expect(result.uniformBaselineChunksSum).toBe(180);
    expect(result.totalChunksNeededSum).toBe(90);
    expect(result.savedVsUniform).toBe(90);
    expect(result.savedVsNoSharing).toBe(0);

    // 決定論性の確認
    const result2 = optimizeGears({
      targets: [target],
      options: { mainCostMode: 'shop_or_gesotown' },
    });
    expect(result2).toEqual(result);
  });

  it('2. 極端な偏り境界テスト: 1種×9枠（180個・節約0）および 9種×1枠（90個・節約0）', () => {
    const allSameTarget: WeaponTarget = {
      weaponId: 'all_same_9',
      main: {
        head: 'run_speed_up',
        clothing: 'run_speed_up',
        shoes: 'run_speed_up',
      },
      subCounts: {
        run_speed_up: 9,
      },
    };

    const resSame = optimizeGears({
      targets: [allSameTarget],
      options: { mainCostMode: 'shop_or_gesotown' },
    });
    assertValidSolution([allSameTarget], resSame);
    expect(resSame.totalChunksNeededSum).toBe(180);
    expect(resSame.uniformBaselineChunksSum).toBe(180);
    expect(resSame.savedVsUniform).toBe(0);

    const allDiffTarget: WeaponTarget = {
      weaponId: 'all_diff_9',
      main: {
        head: 'comeback',
        clothing: 'ninja_squid',
        shoes: 'stealth_jump',
      },
      subCounts: {
        ink_saver_main: 1,
        ink_saver_sub: 1,
        ink_recovery_up: 1,
        run_speed_up: 1,
        swim_speed_up: 1,
        special_charge_up: 1,
        special_saver: 1,
        quick_super_jump: 1,
        ink_resistance_up: 1,
      },
    };

    const resDiff = optimizeGears({
      targets: [allDiffTarget],
      options: { mainCostMode: 'shop_or_gesotown' },
    });
    assertValidSolution([allDiffTarget], resDiff);
    expect(resDiff.totalChunksNeededSum).toBe(90);
    expect(resDiff.uniformBaselineChunksSum).toBe(90);
    expect(resDiff.savedVsUniform).toBe(0);
  });

  it('3. 2ブキ兼用テスト: プリセット2ブキで物理ギア数が6個→5個以下に圧縮され savedVsNoSharing > 0 となる', () => {
    const t1 = getPresetTarget('splattershot');
    const t2 = getPresetTarget('52_gal');

    const result = optimizeGears({
      targets: [t1, t2],
      options: { mainCostMode: 'shop_or_gesotown' },
    });

    assertValidSolution([t1, t2], result);
    expect(result.totalGearCount).toBeLessThanOrEqual(5);
    expect(result.savedVsNoSharing).toBeGreaterThan(0);

    const sharedGears = result.gears.filter((g) => g.usedByWeapons.length === 2);
    expect(sharedGears.length).toBeGreaterThanOrEqual(1);
    // 各ギアにブランド推薦が付与されていること
    for (const gear of result.gears) {
      expect(gear.recommendedBrands.length).toBeGreaterThan(0);
      expect(gear.bestBrandScore).toBeGreaterThan(0);
    }
  });

  it('4. 3ブキ兼用テスト: 3ブキ全員共有・2ブキ部分共有が正しく機能すること', () => {
    // スプラシューター・.52ガロン・スプラローラー:
    // アタマ(カムバ)・クツ(ステジャ)は3ブキ全員一致、フク(イカ速)はスシ&.52のみ一致（ローラーはイカニン）
    const t1 = getPresetTarget('splattershot');
    const t2 = getPresetTarget('52_gal');
    const t3 = getPresetTarget('splat_roller');

    const result = optimizeGears({
      targets: [t1, t2, t3],
      options: { mainCostMode: 'shop_or_gesotown' },
    });

    assertValidSolution([t1, t2, t3], result);
    expect(result.totalGearCount).toBeLessThan(9);
    expect(result.savedVsNoSharing).toBeGreaterThan(0);

    const threeWayShared = result.gears.filter((g) => g.usedByWeapons.length === 3);
    const twoWayShared = result.gears.filter((g) => g.usedByWeapons.length === 2);
    expect(threeWayShared.length).toBeGreaterThanOrEqual(1);
    expect(twoWayShared.length).toBeGreaterThanOrEqual(1);
  });

  it('5. メイン一致不可テスト: 全3部位でメインが異なる2ブキでは共有が発生しない（物理ギア6個）', () => {
    const t1 = getPresetTarget('splattershot'); // comeback / swim_speed_up / stealth_jump
    const t2 = getPresetTarget('heavy_splatling'); // run_speed_up / run_speed_up / object_shredder

    const result = optimizeGears({
      targets: [t1, t2],
      options: { mainCostMode: 'shop_or_gesotown' },
    });

    assertValidSolution([t1, t2], result);
    expect(result.totalGearCount).toBe(6);
    expect(result.savedVsNoSharing).toBe(0);
    expect(result.gears.every((g) => g.usedByWeapons.length === 1)).toBe(true);
  });

  it('6. 手持ちかけら・Ver.12配布テスト: 全14種×100個で不足0、特定在庫0時は不足最小化を優先', () => {
    const ver12 = createVer12Inventory();
    expect(Object.keys(ver12)).toHaveLength(14);
    for (const id of NORMAL_ABILITY_IDS) {
      expect(ver12[id]).toBe(100);
    }

    const t1 = getPresetTarget('splattershot');
    const t2 = getPresetTarget('52_gal');
    const resVer12 = optimizeGears({
      targets: [t1, t2],
      options: { mainCostMode: 'shop_or_gesotown', inventory: ver12 },
    });
    assertValidSolution([t1, t2], resVer12);
    expect(resVer12.totalShortageSum).toBe(0);

    // 不足かけら数最小化が総かけら数最小化に優先するケース
    // アタマのみ共通メイン。共有ギアに [run, run, run] を置くと総数220・swim20、
    // [swim, run, run] を置くと総数240・swim10。
    const wA: WeaponTarget = {
      weaponId: 'inv_w1',
      main: { head: 'comeback', clothing: 'ninja_squid', shoes: 'stealth_jump' },
      subCounts: { swim_speed_up: 1, run_speed_up: 7, ink_resistance_up: 1 },
    };
    const wB: WeaponTarget = {
      weaponId: 'inv_w2',
      main: { head: 'comeback', clothing: 'thermal_ink', shoes: 'object_shredder' },
      subCounts: { swim_speed_up: 1, run_speed_up: 7, quick_super_jump: 1 },
    };

    const noInvRes = optimizeGears({
      targets: [wA, wB],
      options: { mainCostMode: 'shop_or_gesotown' },
    });
    assertValidSolution([wA, wB], noInvRes);
    expect(noInvRes.totalChunksNeededSum).toBe(220);
    expect(noInvRes.totalChunksNeeded.swim_speed_up).toBe(20);

    const selectiveInvRes = optimizeGears({
      targets: [wA, wB],
      options: {
        mainCostMode: 'shop_or_gesotown',
        inventory: {
          swim_speed_up: 0,
          run_speed_up: 300,
          ink_resistance_up: 300,
          quick_super_jump: 300,
        },
      },
    });
    assertValidSolution([wA, wB], selectiveInvRes);
    expect(selectiveInvRes.totalShortageSum).toBe(10);
    expect(selectiveInvRes.shortageChunks.swim_speed_up).toBe(10);
    expect(selectiveInvRes.totalChunksNeededSum).toBe(240);
  });

  it('7. rewrite_all モードテスト: 部位専用メインが15個×3種で計上され、共有でメインコストも節約される', () => {
    const t1 = getPresetTarget('splattershot');
    const t2 = getPresetTarget('52_gal');

    // 単体でステルスジャンプ（クツ専用）のレシピ計上を確認
    const singleRewrite = optimizeGears({
      targets: [t1],
      options: { mainCostMode: 'rewrite_all' },
    });
    const shoesGear = singleRewrite.gears.find((g) => g.slot === 'shoes')!;
    expect(shoesGear.main).toBe('stealth_jump');
    expect(shoesGear.mainChunkCost).toBe(45);
    // ステルスジャンプのレシピ: スパ短15・サブ軽減15・アク強15
    expect(singleRewrite.totalChunksNeeded.quick_super_jump).toBeGreaterThanOrEqual(15);
    expect(singleRewrite.totalChunksNeeded.sub_resistance_up).toBeGreaterThanOrEqual(15);
    expect(singleRewrite.totalChunksNeeded.intensify_action).toBeGreaterThanOrEqual(15);

    // 2ブキ共有時、共有ギア1個あたりメイン45個も削減される
    const sharedRewrite = optimizeGears({
      targets: [t1, t2],
      options: { mainCostMode: 'rewrite_all', allowSharing: true },
    });
    const noShareRewrite = optimizeGears({
      targets: [t1, t2],
      options: { mainCostMode: 'rewrite_all', allowSharing: false },
    });
    assertValidSolution([t1, t2], sharedRewrite);
    const reducedGears = noShareRewrite.totalGearCount - sharedRewrite.totalGearCount;
    expect(reducedGears).toBeGreaterThanOrEqual(1);
    expect(sharedRewrite.savedVsNoSharing).toBeGreaterThanOrEqual(reducedGears * 45);
  });

  it('8. 総当たり（ブルートフォース）との厳密最適性クロスチェックテスト（2ブキ複数パターン）', () => {
    const cases: {
      name: string;
      t0: WeaponTarget;
      t1: WeaponTarget;
      mode: MainCostMode;
      inventory?: Partial<Record<NormalAbilityId, number>>;
    }[] = [
      {
        name: '全3部位メイン一致・3種サブ重複',
        t0: {
          weaponId: 'bf_a1',
          main: { head: 'comeback', clothing: 'swim_speed_up', shoes: 'stealth_jump' },
          subCounts: { swim_speed_up: 4, intensify_action: 3, ink_resistance_up: 2 },
        },
        t1: {
          weaponId: 'bf_a2',
          main: { head: 'comeback', clothing: 'swim_speed_up', shoes: 'stealth_jump' },
          subCounts: { swim_speed_up: 3, intensify_action: 4, quick_super_jump: 2 },
        },
        mode: 'shop_or_gesotown',
      },
      {
        name: '2部位メイン一致・rewrite_all',
        t0: {
          weaponId: 'bf_b1',
          main: { head: 'comeback', clothing: 'ninja_squid', shoes: 'stealth_jump' },
          subCounts: { swim_speed_up: 5, quick_respawn: 2, ink_resistance_up: 2 },
        },
        t1: {
          weaponId: 'bf_b2',
          main: { head: 'comeback', clothing: 'quick_respawn', shoes: 'stealth_jump' },
          subCounts: { swim_speed_up: 3, quick_respawn: 4, sub_resistance_up: 2 },
        },
        mode: 'rewrite_all',
      },
      {
        name: '1部位メイン一致・在庫偏りあり',
        t0: {
          weaponId: 'bf_c1',
          main: { head: 'last_ditch_effort', clothing: 'ink_saver_sub', shoes: 'swim_speed_up' },
          subCounts: { ink_saver_sub: 4, ink_recovery_up: 3, swim_speed_up: 2 },
        },
        t1: {
          weaponId: 'bf_c2',
          main: {
            head: 'last_ditch_effort',
            clothing: 'special_charge_up',
            shoes: 'stealth_jump',
          },
          subCounts: { ink_saver_sub: 3, ink_recovery_up: 4, special_charge_up: 2 },
        },
        mode: 'shop_or_gesotown',
        inventory: {
          ink_saver_sub: 10,
          ink_recovery_up: 200,
          swim_speed_up: 200,
          special_charge_up: 200,
        },
      },
      {
        name: '全3部位メイン一致・完全同一サブ構成（3ギア共有）',
        t0: {
          weaponId: 'bf_d1',
          main: { head: 'run_speed_up', clothing: 'run_speed_up', shoes: 'object_shredder' },
          subCounts: { run_speed_up: 5, ink_resistance_up: 2, quick_super_jump: 2 },
        },
        t1: {
          weaponId: 'bf_d2',
          main: { head: 'run_speed_up', clothing: 'run_speed_up', shoes: 'object_shredder' },
          subCounts: { run_speed_up: 5, ink_resistance_up: 2, quick_super_jump: 2 },
        },
        mode: 'rewrite_all',
      },
    ];

    for (const tc of cases) {
      const actual = optimizeGears({
        targets: [tc.t0, tc.t1],
        options: { mainCostMode: tc.mode, inventory: tc.inventory },
      });
      assertValidSolution([tc.t0, tc.t1], actual);

      const expected = bruteForceTwoWeapons(tc.t0, tc.t1, tc.mode, tc.inventory);
      expect(actual.totalShortageSum, `${tc.name}: shortageSum`).toBe(expected.shortageSum);
      expect(actual.totalChunksNeededSum, `${tc.name}: totalChunksSum`).toBe(
        expected.totalChunksSum,
      );
      expect(actual.totalGearCount, `${tc.name}: gearCount`).toBe(expected.gearCount);
      expect(actual.brandScoreSum, `${tc.name}: brandScoreSum`).toBe(expected.brandScoreSum);
    }
  });

  it('9. パフォーマンスベンチマークテスト: 3ブキ最重ケースでも 100ms 未満で完了する', () => {
    // 最重ケース1: 3部位すべてメイン一致・9種×1枠の共通サブ多数ケース
    const heavySubs: Partial<Record<NormalAbilityId, number>> = {
      ink_saver_main: 1,
      ink_saver_sub: 1,
      ink_recovery_up: 1,
      run_speed_up: 1,
      swim_speed_up: 1,
      special_charge_up: 1,
      quick_super_jump: 1,
      ink_resistance_up: 1,
      sub_resistance_up: 1,
    };
    const heavyTargets: WeaponTarget[] = [
      {
        weaponId: 'heavy_1',
        main: { head: 'comeback', clothing: 'swim_speed_up', shoes: 'stealth_jump' },
        subCounts: heavySubs,
      },
      {
        weaponId: 'heavy_2',
        main: { head: 'comeback', clothing: 'swim_speed_up', shoes: 'stealth_jump' },
        subCounts: heavySubs,
      },
      {
        weaponId: 'heavy_3',
        main: { head: 'comeback', clothing: 'swim_speed_up', shoes: 'stealth_jump' },
        subCounts: {
          ...heavySubs,
          ink_saver_sub: 0,
          intensify_action: 1,
        },
      },
    ];

    const start1 = performance.now();
    const res1 = optimizeGears({
      targets: heavyTargets,
      options: { mainCostMode: 'shop_or_gesotown' },
    });
    const elapsed1 = performance.now() - start1;
    assertValidSolution(heavyTargets, res1);
    expect(elapsed1).toBeLessThan(100);

    // 最重ケース2: 実戦プリセット3ブキ（すべてカムバ/イカ速/ステジャで3部位メイン完全一致）
    const presetTargets = [
      getPresetTarget('splattershot'),
      getPresetTarget('splash_o_matic'),
      getPresetTarget('52_gal'),
    ];
    const start2 = performance.now();
    const res2 = optimizeGears({
      targets: presetTargets,
      options: { mainCostMode: 'rewrite_all' },
    });
    const elapsed2 = performance.now() - start2;
    assertValidSolution(presetTargets, res2);
    expect(elapsed2).toBeLessThan(100);
  });

  it('10. 入力バリデーション異常系テスト', () => {
    const valid = getPresetTarget('splattershot');

    // ブキ数 0 / 4
    expect(() =>
      optimizeGears({ targets: [], options: { mainCostMode: 'shop_or_gesotown' } }),
    ).toThrow();
    expect(() =>
      optimizeGears({
        targets: [
          valid,
          getPresetTarget('52_gal'),
          getPresetTarget('splash_o_matic'),
          getPresetTarget('splat_roller'),
        ],
        options: { mainCostMode: 'shop_or_gesotown' },
      }),
    ).toThrow();

    // サブ合計が9でない
    expect(() =>
      optimizeGears({
        targets: [{ ...valid, subCounts: { swim_speed_up: 8 } }],
        options: { mainCostMode: 'shop_or_gesotown' },
      }),
    ).toThrow();

    // メインの部位制約違反（クツ専用をアタマに指定）
    expect(() =>
      optimizeGears({
        targets: [
          {
            ...valid,
            main: { head: 'stealth_jump', clothing: 'swim_speed_up', shoes: 'stealth_jump' },
          },
        ],
        options: { mainCostMode: 'shop_or_gesotown' },
      }),
    ).toThrow();

    // ability_doubler（フェスT専用）指定
    expect(() =>
      optimizeGears({
        targets: [
          {
            ...valid,
            main: { head: 'comeback', clothing: 'ability_doubler', shoes: 'stealth_jump' },
          },
        ],
        options: { mainCostMode: 'shop_or_gesotown' },
      }),
    ).toThrow();

    // weaponId 重複
    expect(() =>
      optimizeGears({
        targets: [valid, valid],
        options: { mainCostMode: 'shop_or_gesotown' },
      }),
    ).toThrow();

    // 負の在庫
    expect(() =>
      optimizeGears({
        targets: [valid],
        options: { mainCostMode: 'shop_or_gesotown', inventory: { swim_speed_up: -10 } },
      }),
    ).toThrow();
  });
});
