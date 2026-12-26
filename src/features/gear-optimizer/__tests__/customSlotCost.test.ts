import { describe, expect, it } from 'vitest';
import { ABILITY_MAP } from '../../../data';
import type {
  CompleteCustomSlotBuildTarget,
  CustomSlotBuildTarget,
  GearSlot,
  NormalAbilityId,
} from '../../../types/gear';
import { createVer12Inventory } from '../cost';
import {
  createDefaultCustomSlotBuild,
  customSlotToPhysicalPlans,
  evaluateCustomSlotBuild,
  evaluateSingleCustomSlot,
  getMissingCustomSlotSummary,
  isCustomSlotBuildComplete,
  isCustomSlotComplete,
  optimizeCustomSlotSubs,
} from '../customSlotCost';

function makeBuild(
  overrides?: Partial<CustomSlotBuildTarget['slots']>,
): CustomSlotBuildTarget {
  const base = createDefaultCustomSlotBuild();
  return {
    ...base,
    slots: {
      head: overrides?.head ?? base.slots.head,
      clothing: overrides?.clothing ?? base.slots.clothing,
      shoes: overrides?.shoes ?? base.slots.shoes,
    },
  };
}

describe('部位ごと差分コスト計算 (evaluateCustomSlotBuild / customSlotToPhysicalPlans)', () => {
  it('1.3構成（同種3枠）の所持済み個数 0→60, 1→50, 2→30, 3→0 が厳密に算出されること', () => {
    const expectedRemaining = [60, 50, 30, 0];
    const expectedSaved = [0, 10, 30, 60];

    for (let ownedCount = 0; ownedCount <= 3; ownedCount++) {
      const target = makeBuild({
        clothing: {
          main: 'swim_speed_up',
          mainOwned: true,
          subs: [
            { abilityId: 'swim_speed_up', owned: ownedCount >= 1 },
            { abilityId: 'swim_speed_up', owned: ownedCount >= 2 },
            { abilityId: 'swim_speed_up', owned: ownedCount >= 3 },
          ],
        },
      });

      const res = evaluateCustomSlotBuild(target)!;
      expect(res).not.toBeNull();
      const clothing = res.slots.clothing;

      expect(clothing.remainingSubCost).toBe(expectedRemaining[ownedCount]);
      expect(clothing.fromScratchSubCost).toBe(60);
      expect(clothing.savedSubCost).toBe(expectedSaved[ownedCount]);
      expect(clothing.completed).toBe(ownedCount === 3);

      const detail = clothing.subDetails[0];
      expect(detail.abilityId).toBe('swim_speed_up');
      expect(detail.totalCount).toBe(3);
      expect(detail.ownedCount).toBe(ownedCount);
      expect(detail.remainingCount).toBe(3 - ownedCount);
      expect(detail.remainingCost).toBe(expectedRemaining[ownedCount]);
    }
  });

  it('混合サブ（2+1、1+1+1）での一部所持済み差分コストが正確に計算されること', () => {
    const target = makeBuild({
      // 2+1: イカ速2（うち1所持 → 残り20）＋ 安全靴1（未所持 → 残り10）= 30
      head: {
        main: 'comeback',
        mainOwned: true,
        subs: [
          { abilityId: 'swim_speed_up', owned: true },
          { abilityId: 'swim_speed_up', owned: false },
          { abilityId: 'ink_resistance_up', owned: false },
        ],
      },
      // 1+1+1: 3種中2種所持 → 残り10
      clothing: {
        main: 'swim_speed_up',
        mainOwned: true,
        subs: [
          { abilityId: 'ink_resistance_up', owned: true },
          { abilityId: 'quick_super_jump', owned: true },
          { abilityId: 'sub_resistance_up', owned: false },
        ],
      },
      // 2+1: アク強2（両方所持 → 0）＋ スパ短1（未所持 → 10）= 10
      shoes: {
        main: 'stealth_jump',
        mainOwned: true,
        subs: [
          { abilityId: 'intensify_action', owned: true },
          { abilityId: 'intensify_action', owned: true },
          { abilityId: 'quick_super_jump', owned: false },
        ],
      },
    });

    const res = evaluateCustomSlotBuild(target)!;
    expect(res).not.toBeNull();
    expect(res.slots.head.remainingSubCost).toBe(30);
    expect(res.slots.head.fromScratchSubCost).toBe(40);
    expect(res.slots.head.savedSubCost).toBe(10);

    expect(res.slots.clothing.remainingSubCost).toBe(10);
    expect(res.slots.clothing.fromScratchSubCost).toBe(30);
    expect(res.slots.clothing.savedSubCost).toBe(20);

    expect(res.slots.shoes.remainingSubCost).toBe(10);
    expect(res.slots.shoes.fromScratchSubCost).toBe(40);
    expect(res.slots.shoes.savedSubCost).toBe(30);

    expect(res.remainingSubChunksSum).toBe(50);
    expect(res.savedByOwnedSubChunksSum).toBe(60);
    expect(res.totalChunksNeeded.swim_speed_up).toBe(20);
    expect(res.totalChunksNeeded.ink_resistance_up).toBe(10);
    expect(res.totalChunksNeeded.sub_resistance_up).toBe(10);
    expect(res.totalChunksNeeded.quick_super_jump).toBe(10);
  });

  it('mainOwned=false で通常メイン45個・部位専用メイン15×3個が正確に計上され、completed判定が厳密なこと', () => {
    const stealthRecipe = ABILITY_MAP.stealth_jump.exclusiveRecipe!;
    expect(stealthRecipe).toHaveLength(3);

    const target = makeBuild({
      // すべて所持済み → completed = true
      head: {
        main: 'comeback',
        mainOwned: true,
        subs: [
          { abilityId: 'ink_resistance_up', owned: true },
          { abilityId: 'quick_super_jump', owned: true },
          { abilityId: 'sub_resistance_up', owned: true },
        ],
      },
      // 通常メイン未所持（45個）、サブ全所持 → completed = false
      clothing: {
        main: 'swim_speed_up',
        mainOwned: false,
        subs: [
          { abilityId: 'swim_speed_up', owned: true },
          { abilityId: 'swim_speed_up', owned: true },
          { abilityId: 'swim_speed_up', owned: true },
        ],
      },
      // 部位専用メイン未所持（15×3=45個）、サブ1枠未所持（3個目=30個）
      shoes: {
        main: 'stealth_jump',
        mainOwned: false,
        subs: [
          { abilityId: 'intensify_action', owned: true },
          { abilityId: 'intensify_action', owned: true },
          { abilityId: 'intensify_action', owned: false },
        ],
      },
    });

    const res = evaluateCustomSlotBuild(target)!;
    expect(res).not.toBeNull();
    expect(res.slots.head.completed).toBe(true);
    expect(res.slots.clothing.completed).toBe(false);
    expect(res.slots.shoes.completed).toBe(false);
    expect(res.completedSlotCount).toBe(1);
    expect(res.allCompleted).toBe(false);

    expect(res.slots.clothing.remainingMainCost).toBe(45);
    expect(res.slots.clothing.remainingMainBreakdown).toEqual({ swim_speed_up: 45 });

    expect(res.slots.shoes.remainingMainCost).toBe(45);
    for (const r of stealthRecipe) {
      expect(res.slots.shoes.remainingMainBreakdown[r]).toBe(15);
    }

    // 合計: clothing main 45 + shoes main 45 + shoes sub 30 = 120
    expect(res.remainingMainChunksSum).toBe(90);
    expect(res.remainingSubChunksSum).toBe(30);
    expect(res.totalChunksNeededSum).toBe(120);
  });

  it('手持ちかけら過不足と分散配置との参考比較（optimalSubComparison）が正しく算出されること', () => {
    const target = createDefaultCustomSlotBuild();
    // デフォルト: head(お守り3種=30) + clothing(イカ速3=60) + shoes(アク強3=60) = 150
    // 同じ9枠を分散配置で作ると各部位に均等配分されて 90個（10×9）になる
    const noInvRes = evaluateCustomSlotBuild(target)!;
    expect(noInvRes).not.toBeNull();
    expect(noInvRes.optimalSubComparison.customRemainingSubSum).toBe(150);
    expect(noInvRes.optimalSubComparison.customFromScratchSubSum).toBe(150);
    expect(noInvRes.optimalSubComparison.distributedFromScratchSubSum).toBe(90);
    expect(noInvRes.totalShortageSum).toBe(150);

    // Ver.12配布かけら（全14種×100個）を適用すると不足0
    const ver12Res = evaluateCustomSlotBuild(target, createVer12Inventory())!;
    expect(ver12Res.totalShortageSum).toBe(0);

    // 一部在庫あり（イカ速40個所持）→ イカ速不足20個
    const partialRes = evaluateCustomSlotBuild(target, { swim_speed_up: 40 })!;
    expect(partialRes.shortageChunks.swim_speed_up).toBe(20);
    expect(partialRes.totalShortageSum).toBe(110);
  });

  it('customSlotToPhysicalPlans が完了部位を除外し、未所持サブのみでおすすめブランドを算出すること', () => {
    const target = makeBuild({
      // 完了済み → 除外される
      head: {
        main: 'comeback',
        mainOwned: true,
        subs: [
          { abilityId: 'ink_resistance_up', owned: true },
          { abilityId: 'quick_super_jump', owned: true },
          { abilityId: 'sub_resistance_up', owned: true },
        ],
      },
      // メイン未所持・サブ全所持 → 含まれるが needsMain=true, recommendedBrands=[]
      clothing: {
        main: 'swim_speed_up',
        mainOwned: false,
        subs: [
          { abilityId: 'swim_speed_up', owned: true },
          { abilityId: 'swim_speed_up', owned: true },
          { abilityId: 'swim_speed_up', owned: true },
        ],
      },
      // メイン所持済み・サブ一部未所持（アク強2枠未所持） → needsMain=false, バラズシ等が推薦される
      shoes: {
        main: 'stealth_jump',
        mainOwned: true,
        subs: [
          { abilityId: 'swim_speed_up', owned: true },
          { abilityId: 'intensify_action', owned: false },
          { abilityId: 'intensify_action', owned: false },
        ],
      },
    });

    const plans = customSlotToPhysicalPlans(target);
    expect(plans.map((p) => p.slot)).toEqual(['clothing', 'shoes']);

    const clothingPlan = plans[0];
    expect(clothingPlan.needsMain).toBe(true);
    expect(clothingPlan.recommendedBrands).toEqual([]);
    expect(clothingPlan.mainChunkCost).toBe(45);
    expect(clothingPlan.subChunkCost).toBe(0);

    const shoesPlan = plans[1];
    expect(shoesPlan.needsMain).toBe(false);
    // 所持済みの swim_speed_up は無視され、未所持の intensify_action (バラズシが付きやすい) が最優先になる
    expect(shoesPlan.recommendedBrands.length).toBeGreaterThan(0);
    expect(shoesPlan.recommendedBrands[0].brandId).toBe('barazushi');
    // イカ速付きやすいクラーゲス（krak_on）は未所持サブに含まれないため推薦されない
    expect(
      shoesPlan.recommendedBrands.some((b) => b.brandId === 'krak_on'),
    ).toBe(false);
  });

  it('全3部位完了時は customSlotToPhysicalPlans が空配列を返すこと', () => {
    const allOwnedSub: [
      { abilityId: NormalAbilityId; owned: true },
      { abilityId: NormalAbilityId; owned: true },
      { abilityId: NormalAbilityId; owned: true },
    ] = [
      { abilityId: 'swim_speed_up', owned: true },
      { abilityId: 'swim_speed_up', owned: true },
      { abilityId: 'swim_speed_up', owned: true },
    ];
    const target = makeBuild({
      head: { main: 'comeback', mainOwned: true, subs: allOwnedSub },
      clothing: { main: 'swim_speed_up', mainOwned: true, subs: allOwnedSub },
      shoes: { main: 'stealth_jump', mainOwned: true, subs: allOwnedSub },
    });

    const ev = evaluateCustomSlotBuild(target)!;
    expect(ev).not.toBeNull();
    expect(ev.allCompleted).toBe(true);
    expect(ev.totalChunksNeededSum).toBe(0);
    expect(customSlotToPhysicalPlans(target, ev)).toEqual([]);
  });

  it('未設定枠（null）を含む場合は案Bガードにより evaluateCustomSlotBuild=null・customSlotToPhysicalPlans=[] になること', () => {
    const partialTarget = makeBuild({
      // アタマを4枠すべてクリア
      head: {
        main: null,
        mainOwned: false,
        subs: [
          { abilityId: null, owned: false },
          { abilityId: null, owned: false },
          { abilityId: null, owned: false },
        ],
      },
      // クツのサブ2枠目だけ未設定
      shoes: {
        main: 'stealth_jump',
        mainOwned: true,
        subs: [
          { abilityId: 'intensify_action', owned: true },
          { abilityId: null, owned: false },
          { abilityId: 'intensify_action', owned: false },
        ],
      },
    });

    expect(isCustomSlotComplete(partialTarget.slots.head)).toBe(false);
    expect(isCustomSlotComplete(partialTarget.slots.clothing)).toBe(true);
    expect(isCustomSlotComplete(partialTarget.slots.shoes)).toBe(false);
    expect(isCustomSlotBuildComplete(partialTarget)).toBe(false);

    const missing = getMissingCustomSlotSummary(partialTarget);
    expect(missing.missingCount).toBe(5);
    expect(missing.missingSlots).toEqual(['head', 'shoes']);

    // 単一部位評価は埋まっているフクのみ結果を返し、未完部位は null
    expect(evaluateSingleCustomSlot('head', partialTarget.slots.head)).toBeNull();
    expect(
      evaluateSingleCustomSlot('clothing', partialTarget.slots.clothing)?.remainingSubCost,
    ).toBe(60);
    expect(evaluateSingleCustomSlot('shoes', partialTarget.slots.shoes)).toBeNull();

    // 全体評価は案Bにより null、ゲソタウン用プランも空配列
    expect(evaluateCustomSlotBuild(partialTarget)).toBeNull();
    expect(customSlotToPhysicalPlans(partialTarget)).toEqual([]);
  });
});

function assertSubOptimizationInvariants(
  before: CompleteCustomSlotBuildTarget,
  after: CompleteCustomSlotBuildTarget,
) {
  const slots: readonly GearSlot[] = ['head', 'clothing', 'shoes'];
  const beforeUnowned = new Map<NormalAbilityId, number>();
  const afterUnowned = new Map<NormalAbilityId, number>();

  for (const slot of slots) {
    // メイン枠と mainOwned は完全不変
    expect(after.slots[slot].main).toBe(before.slots[slot].main);
    expect(after.slots[slot].mainOwned).toBe(before.slots[slot].mainOwned);

    for (let i = 0; i < 3; i++) {
      const b = before.slots[slot].subs[i];
      const a = after.slots[slot].subs[i];
      if (b.owned) {
        // owned=true の枠は元の部位・元のスロット位置に完全固定
        expect(a.owned).toBe(true);
        expect(a.abilityId).toBe(b.abilityId);
      } else {
        expect(a.owned).toBe(false);
        beforeUnowned.set(b.abilityId, (beforeUnowned.get(b.abilityId) ?? 0) + 1);
        afterUnowned.set(a.abilityId, (afterUnowned.get(a.abilityId) ?? 0) + 1);
      }
    }
  }

  // 未所持サブのマルチセットが完全一致
  expect(afterUnowned).toEqual(beforeUnowned);
}

describe('所持済固定・サブ最安再配置 (optimizeCustomSlotSubs)', () => {
  it('3部位1.3構成（すべて未所持・計180個）が均等分散で計90個（savedChunks=90）になること', () => {
    const target: CompleteCustomSlotBuildTarget = {
      label: '3部位1.3テスト',
      slots: {
        head: {
          main: 'swim_speed_up',
          mainOwned: true,
          subs: [
            { abilityId: 'swim_speed_up', owned: false },
            { abilityId: 'swim_speed_up', owned: false },
            { abilityId: 'swim_speed_up', owned: false },
          ],
        },
        clothing: {
          main: 'ink_resistance_up',
          mainOwned: true,
          subs: [
            { abilityId: 'ink_resistance_up', owned: false },
            { abilityId: 'ink_resistance_up', owned: false },
            { abilityId: 'ink_resistance_up', owned: false },
          ],
        },
        shoes: {
          main: 'intensify_action',
          mainOwned: true,
          subs: [
            { abilityId: 'intensify_action', owned: false },
            { abilityId: 'intensify_action', owned: false },
            { abilityId: 'intensify_action', owned: false },
          ],
        },
      },
    };

    const res = optimizeCustomSlotSubs(target);
    expect(res.currentSubCostSum).toBe(180);
    expect(res.optimizedSubCostSum).toBe(90);
    expect(res.savedChunks).toBe(90);
    expect(res.canOptimize).toBe(true);
    assertSubOptimizationInvariants(target, res.optimizedTarget);

    // 実際に evaluateCustomSlotBuild で再評価しても 90個と一致すること
    const ev = evaluateCustomSlotBuild(res.optimizedTarget)!;
    expect(ev.remainingSubChunksSum).toBe(90);
  });

  it('一部所持済（頭のイカ速1個がowned=true、計170個）でowned枠を元の位置に固定したまま計80個（savedChunks=90）になること', () => {
    const target: CompleteCustomSlotBuildTarget = {
      label: '一部所持1.3テスト',
      slots: {
        head: {
          main: 'swim_speed_up',
          mainOwned: true,
          subs: [
            { abilityId: 'swim_speed_up', owned: false },
            { abilityId: 'swim_speed_up', owned: true }, // index 1 に固定
            { abilityId: 'swim_speed_up', owned: false },
          ],
        },
        clothing: {
          main: 'ink_resistance_up',
          mainOwned: false,
          subs: [
            { abilityId: 'ink_resistance_up', owned: false },
            { abilityId: 'ink_resistance_up', owned: false },
            { abilityId: 'ink_resistance_up', owned: false },
          ],
        },
        shoes: {
          main: 'intensify_action',
          mainOwned: true,
          subs: [
            { abilityId: 'intensify_action', owned: false },
            { abilityId: 'intensify_action', owned: false },
            { abilityId: 'intensify_action', owned: false },
          ],
        },
      },
    };

    const res = optimizeCustomSlotSubs(target);
    expect(res.currentSubCostSum).toBe(170);
    expect(res.optimizedSubCostSum).toBe(80);
    expect(res.savedChunks).toBe(90);
    expect(res.canOptimize).toBe(true);
    assertSubOptimizationInvariants(target, res.optimizedTarget);
    // 頭の index 1 がそのまま owned=true の swim_speed_up であること
    expect(res.optimizedTarget.slots.head.subs[1]).toEqual({
      abilityId: 'swim_speed_up',
      owned: true,
    });
  });

  it('すでに最安の分散配置では canOptimize=false / savedChunks=0 で不変であること', () => {
    const target: CompleteCustomSlotBuildTarget = {
      label: 'すでに分散済み',
      slots: {
        head: {
          main: 'comeback',
          mainOwned: true,
          subs: [
            { abilityId: 'swim_speed_up', owned: false },
            { abilityId: 'ink_resistance_up', owned: false },
            { abilityId: 'intensify_action', owned: false },
          ],
        },
        clothing: {
          main: 'swim_speed_up',
          mainOwned: true,
          subs: [
            { abilityId: 'swim_speed_up', owned: false },
            { abilityId: 'ink_resistance_up', owned: false },
            { abilityId: 'intensify_action', owned: false },
          ],
        },
        shoes: {
          main: 'stealth_jump',
          mainOwned: true,
          subs: [
            { abilityId: 'swim_speed_up', owned: false },
            { abilityId: 'ink_resistance_up', owned: false },
            { abilityId: 'intensify_action', owned: false },
          ],
        },
      },
    };

    const res = optimizeCustomSlotSubs(target);
    expect(res.currentSubCostSum).toBe(90);
    expect(res.optimizedSubCostSum).toBe(90);
    expect(res.savedChunks).toBe(0);
    expect(res.savedShortage).toBe(0);
    expect(res.canOptimize).toBe(false);
    expect(res.optimizedTarget).toEqual(target);
  });

  it('同コストの複数配置があるとき、手持ち在庫 inventory による不足数が減る配置を優先すること', () => {
    // 頭: [イカ速(所持), 安全靴(所持), イカ速(未所持)] → イカ速2個目(20)
    // 服: [スパ短(所持), スパ短(所持), 安全靴(未所持)] → 安全靴1個目(10)
    // 足: 全所持
    // 現状サブ合計 = 30（イカ速20, 安全靴10）
    // 入れ替え後サブ合計 = 30（イカ速10, 安全靴20）
    const target: CompleteCustomSlotBuildTarget = {
      label: '在庫不足タイブレーク',
      slots: {
        head: {
          main: 'comeback',
          mainOwned: true,
          subs: [
            { abilityId: 'swim_speed_up', owned: true },
            { abilityId: 'ink_resistance_up', owned: true },
            { abilityId: 'swim_speed_up', owned: false },
          ],
        },
        clothing: {
          main: 'swim_speed_up',
          mainOwned: true,
          subs: [
            { abilityId: 'quick_super_jump', owned: true },
            { abilityId: 'quick_super_jump', owned: true },
            { abilityId: 'ink_resistance_up', owned: false },
          ],
        },
        shoes: {
          main: 'stealth_jump',
          mainOwned: true,
          subs: [
            { abilityId: 'intensify_action', owned: true },
            { abilityId: 'intensify_action', owned: true },
            { abilityId: 'intensify_action', owned: true },
          ],
        },
      },
    };

    // 在庫: イカ速10・安全靴20 → 入れ替えれば不足 10 → 0 に改善
    const res = optimizeCustomSlotSubs(target, {
      swim_speed_up: 10,
      ink_resistance_up: 20,
    });
    expect(res.currentSubCostSum).toBe(30);
    expect(res.optimizedSubCostSum).toBe(30);
    expect(res.savedChunks).toBe(0);
    expect(res.currentShortageSum).toBe(10);
    expect(res.optimizedShortageSum).toBe(0);
    expect(res.savedShortage).toBe(10);
    expect(res.canOptimize).toBe(true);
    assertSubOptimizationInvariants(target, res.optimizedTarget);
    expect(res.optimizedTarget.slots.head.subs[2].abilityId).toBe('ink_resistance_up');
    expect(res.optimizedTarget.slots.clothing.subs[2].abilityId).toBe('swim_speed_up');
  });

  it('全9枠が owned=true の場合は配置不変・canOptimize=false になること', () => {
    const allOwned: CompleteCustomSlotBuildTarget = {
      label: '全サブ所持済み',
      slots: {
        head: {
          main: 'comeback',
          mainOwned: true,
          subs: [
            { abilityId: 'swim_speed_up', owned: true },
            { abilityId: 'swim_speed_up', owned: true },
            { abilityId: 'swim_speed_up', owned: true },
          ],
        },
        clothing: {
          main: 'swim_speed_up',
          mainOwned: true,
          subs: [
            { abilityId: 'ink_resistance_up', owned: true },
            { abilityId: 'ink_resistance_up', owned: true },
            { abilityId: 'ink_resistance_up', owned: true },
          ],
        },
        shoes: {
          main: 'stealth_jump',
          mainOwned: true,
          subs: [
            { abilityId: 'intensify_action', owned: true },
            { abilityId: 'intensify_action', owned: true },
            { abilityId: 'intensify_action', owned: true },
          ],
        },
      },
    };

    const res = optimizeCustomSlotSubs(allOwned);
    expect(res.currentSubCostSum).toBe(0);
    expect(res.optimizedSubCostSum).toBe(0);
    expect(res.savedChunks).toBe(0);
    expect(res.canOptimize).toBe(false);
    expect(res.optimizedTarget).toEqual(allOwned);
  });
});
