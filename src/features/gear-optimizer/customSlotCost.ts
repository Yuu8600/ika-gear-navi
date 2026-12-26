import { NORMAL_ABILITY_IDS, WEAPON_PRESETS } from '../../data';
import type {
  ChunkInventory,
  CompleteCustomGearSlotPlan,
  CompleteCustomSlotBuildTarget,
  CompleteCustomSlotSubEntry,
  CustomGearSlotPlan,
  CustomSlotBuildEvaluation,
  CustomSlotBuildTarget,
  CustomSlotEvaluation,
  CustomSlotMissingSummary,
  CustomSlotSubOptimizationResult,
  CustomSubAbilityStepDetail,
  GearSlot,
  NormalAbilityId,
  PhysicalGearPlan,
} from '../../types/gear';
import { evaluateBrandsForAbilities } from './brand';
import {
  calculateShortage,
  createEmptyChunkMap,
  getMainChunkBreakdown,
  getMainChunkCostSum,
  subCountToChunks,
} from './cost';
import { optimizeGears } from './solver';

const SLOTS: readonly GearSlot[] = ['head', 'clothing', 'shoes'];
const NORMAL_INDEX_MAP = new Map<NormalAbilityId, number>(
  NORMAL_ABILITY_IDS.map((id, idx) => [id, idx]),
);

/**
 * 1部位のメイン・サブ3枠がすべて設定済み（非 null）かを判定する型ガード
 */
export function isCustomSlotComplete(
  slotPlan: CustomGearSlotPlan,
): slotPlan is CompleteCustomGearSlotPlan {
  return (
    slotPlan.main !== null &&
    slotPlan.subs.every((entry) => entry.abilityId !== null)
  );
}

/**
 * 頭・服・足の全12枠がすべて設定済み（非 null）かを判定する型ガード
 */
export function isCustomSlotBuildComplete(
  target: CustomSlotBuildTarget,
): target is CompleteCustomSlotBuildTarget {
  return SLOTS.every((slot) => isCustomSlotComplete(target.slots[slot]));
}

/**
 * 未設定枠の総数と、未設定が残っている部位リストを返す
 */
export function getMissingCustomSlotSummary(
  target: CustomSlotBuildTarget,
): CustomSlotMissingSummary {
  let missingCount = 0;
  const missingSlots: GearSlot[] = [];

  for (const slot of SLOTS) {
    const plan = target.slots[slot];
    let slotMissing = plan.main === null ? 1 : 0;
    for (const sub of plan.subs) {
      if (sub.abilityId === null) slotMissing++;
    }
    if (slotMissing > 0) {
      missingCount += slotMissing;
      missingSlots.push(slot);
    }
  }

  return { missingCount, missingSlots };
}

/**
 * 1部位の差分コスト・完了判定・未所持サブに基づくおすすめブランドを算出する純粋関数
 */
function evaluateSingleSlot(
  slot: GearSlot,
  plan: CompleteCustomGearSlotPlan,
): CustomSlotEvaluation {
  // メインコスト
  const fromScratchMainCost = getMainChunkCostSum(plan.main, 'rewrite_all');
  const remainingMainBreakdown = plan.mainOwned
    ? {}
    : getMainChunkBreakdown(plan.main, 'rewrite_all');
  const remainingMainCost = plan.mainOwned ? 0 : fromScratchMainCost;
  const savedMainCost = fromScratchMainCost - remainingMainCost;

  // サブコスト（理想個数 t、所持済み k に対して 10 * (t(t+1) - k(k+1)) / 2）
  const totalMap = new Map<NormalAbilityId, number>();
  const ownedMap = new Map<NormalAbilityId, number>();

  for (const entry of plan.subs) {
    totalMap.set(entry.abilityId, (totalMap.get(entry.abilityId) ?? 0) + 1);
    if (entry.owned) {
      ownedMap.set(entry.abilityId, (ownedMap.get(entry.abilityId) ?? 0) + 1);
    }
  }

  const subDetails: CustomSubAbilityStepDetail[] = [];
  const remainingSubBreakdown: Partial<Record<NormalAbilityId, number>> = {};
  let remainingSubCost = 0;
  let fromScratchSubCost = 0;

  for (const abilityId of NORMAL_ABILITY_IDS) {
    const t = totalMap.get(abilityId) ?? 0;
    if (t === 0) continue;
    const k = ownedMap.get(abilityId) ?? 0;
    const fromScratch = subCountToChunks(t);
    const ownedCredit = subCountToChunks(k);
    const remaining = fromScratch - ownedCredit;
    const stepOrdinals: number[] = [];
    const stepCosts: number[] = [];
    for (let ord = k + 1; ord <= t; ord++) {
      stepOrdinals.push(ord);
      stepCosts.push(ord * 10);
    }

    subDetails.push({
      abilityId,
      totalCount: t,
      ownedCount: k,
      remainingCount: t - k,
      stepOrdinals,
      stepCosts,
      remainingCost: remaining,
      fromScratchCost: fromScratch,
      savedCost: ownedCredit,
    });

    if (remaining > 0) {
      remainingSubBreakdown[abilityId] = remaining;
    }
    remainingSubCost += remaining;
    fromScratchSubCost += fromScratch;
  }

  const savedSubCost = fromScratchSubCost - remainingSubCost;
  const completed = plan.mainOwned && plan.subs.every((s) => s.owned);

  // 未所持サブのみでブランド相性を算出（全サブ所持済みなら []）
  const unownedSubs = plan.subs.filter((s) => !s.owned).map((s) => s.abilityId);
  const { recommendedBrands, bestBrandScore } = evaluateBrandsForAbilities(unownedSubs);

  return {
    slot,
    main: plan.main,
    mainOwned: plan.mainOwned,
    completed,
    remainingMainCost,
    fromScratchMainCost,
    savedMainCost,
    remainingMainBreakdown,
    remainingSubCost,
    fromScratchSubCost,
    savedSubCost,
    remainingSubBreakdown,
    subDetails,
    remainingTotalCost: remainingMainCost + remainingSubCost,
    recommendedBrands,
    bestBrandScore,
  };
}

/**
 * 1部位が設定済みのときのみ差分コスト評価を返す（未設定枠があれば null）
 */
export function evaluateSingleCustomSlot(
  slot: GearSlot,
  plan: CustomGearSlotPlan,
): CustomSlotEvaluation | null {
  if (!isCustomSlotComplete(plan)) return null;
  return evaluateSingleSlot(slot, plan);
}

/**
 * 「部位ごとに作る」モードの3部位差分コスト・手持ち過不足・分散配置比較を算出する純粋関数
 * 案B: 未設定枠（null）が1つでもある場合は計算を保留し null を返す
 */
export function evaluateCustomSlotBuild(
  target: CustomSlotBuildTarget,
  inventory?: ChunkInventory,
): CustomSlotBuildEvaluation | null {
  if (!isCustomSlotBuildComplete(target)) {
    return null;
  }
  const headEval = evaluateSingleSlot('head', target.slots.head);
  const clothingEval = evaluateSingleSlot('clothing', target.slots.clothing);
  const shoesEval = evaluateSingleSlot('shoes', target.slots.shoes);

  const slots: Record<GearSlot, CustomSlotEvaluation> = {
    head: headEval,
    clothing: clothingEval,
    shoes: shoesEval,
  };

  const totalChunksNeeded = createEmptyChunkMap();
  let totalChunksNeededSum = 0;
  let remainingSubChunksSum = 0;
  let remainingMainChunksSum = 0;
  let fromScratchSubChunksSum = 0;
  let fromScratchMainChunksSum = 0;
  let savedByOwnedSubChunksSum = 0;
  let savedByOwnedMainChunksSum = 0;
  let completedSlotCount = 0;

  // 同一9枠での分散配置比較用に全体の subCounts を集計
  const combinedSubCounts: Partial<Record<NormalAbilityId, number>> = {};

  for (const slot of SLOTS) {
    const ev = slots[slot];
    remainingSubChunksSum += ev.remainingSubCost;
    remainingMainChunksSum += ev.remainingMainCost;
    fromScratchSubChunksSum += ev.fromScratchSubCost;
    fromScratchMainChunksSum += ev.fromScratchMainCost;
    savedByOwnedSubChunksSum += ev.savedSubCost;
    savedByOwnedMainChunksSum += ev.savedMainCost;
    if (ev.completed) completedSlotCount++;

    for (const [id, cost] of Object.entries(ev.remainingMainBreakdown) as [
      NormalAbilityId,
      number,
    ][]) {
      totalChunksNeeded[id] += cost;
      totalChunksNeededSum += cost;
    }
    for (const [id, cost] of Object.entries(ev.remainingSubBreakdown) as [
      NormalAbilityId,
      number,
    ][]) {
      totalChunksNeeded[id] += cost;
      totalChunksNeededSum += cost;
    }

    for (const entry of target.slots[slot].subs) {
      combinedSubCounts[entry.abilityId] = (combinedSubCounts[entry.abilityId] ?? 0) + 1;
    }
  }

  const fromScratchTotalChunksSum = fromScratchSubChunksSum + fromScratchMainChunksSum;
  const { shortageChunks, totalShortageSum } = calculateShortage(
    totalChunksNeeded,
    inventory,
  );

  // 同一のメイン3枠＋サブ9枠をゼロから最安分散配置で作る場合の参考コスト
  const distributedResult = optimizeGears({
    targets: [
      {
        weaponId: 'custom-slot-compare',
        nameJa: target.label,
        main: {
          head: target.slots.head.main,
          clothing: target.slots.clothing.main,
          shoes: target.slots.shoes.main,
        },
        subCounts: combinedSubCounts,
      },
    ],
    options: {
      mainCostMode: 'shop_or_gesotown',
      inventory,
      allowSharing: false,
    },
  });

  return {
    slots,
    totalChunksNeeded,
    totalChunksNeededSum,
    remainingSubChunksSum,
    remainingMainChunksSum,
    fromScratchSubChunksSum,
    fromScratchMainChunksSum,
    fromScratchTotalChunksSum,
    savedByOwnedSubChunksSum,
    savedByOwnedMainChunksSum,
    shortageChunks,
    totalShortageSum,
    completedSlotCount,
    allCompleted: completedSlotCount === 3,
    optimalSubComparison: {
      customRemainingSubSum: remainingSubChunksSum,
      customFromScratchSubSum: fromScratchSubChunksSum,
      distributedFromScratchSubSum: distributedResult.totalChunksNeededSum,
    },
  };
}

/**
 * 部位ごと設計のうち「未完了」の部位のみをゲソタウン照合用の PhysicalGearPlan[] へ変換するアダプタ
 * 未設定枠（null）がある場合は安全に空配列を返す
 */
export function customSlotToPhysicalPlans(
  target: CustomSlotBuildTarget,
  evaluation?: CustomSlotBuildEvaluation | null,
): PhysicalGearPlan[] {
  if (!isCustomSlotBuildComplete(target)) {
    return [];
  }
  const ev = evaluation ?? evaluateCustomSlotBuild(target);
  if (!ev) return [];
  const plans: PhysicalGearPlan[] = [];

  for (const slot of SLOTS) {
    const slotPlan = target.slots[slot];
    const slotEval = ev.slots[slot];
    if (slotEval.completed) continue;

    const sortedSubs = [...slotPlan.subs.map((s) => s.abilityId)].sort(
      (a, b) => (NORMAL_INDEX_MAP.get(a) ?? 0) - (NORMAL_INDEX_MAP.get(b) ?? 0),
    ) as [NormalAbilityId, NormalAbilityId, NormalAbilityId];

    const chunkBreakdown: Partial<Record<NormalAbilityId, number>> = {};
    for (const id of NORMAL_ABILITY_IDS) {
      const m = slotEval.remainingMainBreakdown[id] ?? 0;
      const s = slotEval.remainingSubBreakdown[id] ?? 0;
      if (m + s > 0) {
        chunkBreakdown[id] = m + s;
      }
    }

    plans.push({
      id: `custom-${slot}`,
      slot,
      main: slotPlan.main,
      subs: sortedSubs,
      usedByWeapons: ['custom-slot'],
      subChunkCost: slotEval.remainingSubCost,
      mainChunkCost: slotEval.remainingMainCost,
      chunkBreakdown,
      recommendedBrands: slotEval.recommendedBrands,
      bestBrandScore: slotEval.bestBrandScore,
      needsMain: !slotPlan.mainOwned,
    });
  }

  return plans;
}

/**
 * プリセットから部位ごと設計（CustomSlotBuildTarget）の初期値を生成する
 */
export function createCustomSlotBuildFromPreset(
  presetId: string,
): CompleteCustomSlotBuildTarget {
  const preset =
    WEAPON_PRESETS.find((p) => p.id === presetId) ?? WEAPON_PRESETS[0];

  // プリセットのサブ9枠をフラットに並べて 3枠 × 3部位へ割り当て
  const flatSubs: NormalAbilityId[] = [];
  for (const id of NORMAL_ABILITY_IDS) {
    const count = preset.subCounts[id] ?? 0;
    for (let i = 0; i < count; i++) {
      flatSubs.push(id);
    }
  }

  const toSubEntries = (
    a: NormalAbilityId,
    b: NormalAbilityId,
    c: NormalAbilityId,
  ): [
    CompleteCustomSlotSubEntry,
    CompleteCustomSlotSubEntry,
    CompleteCustomSlotSubEntry,
  ] => [
    { abilityId: a, owned: false },
    { abilityId: b, owned: false },
    { abilityId: c, owned: false },
  ];

  return {
    label: preset.weaponNameJa,
    presetId: preset.id,
    slots: {
      head: {
        main: preset.main.head,
        mainOwned: true,
        subs: toSubEntries(
          flatSubs[0] ?? 'ink_resistance_up',
          flatSubs[1] ?? 'quick_super_jump',
          flatSubs[2] ?? 'sub_resistance_up',
        ),
      },
      clothing: {
        main: preset.main.clothing,
        mainOwned: true,
        subs: toSubEntries(
          flatSubs[3] ?? 'swim_speed_up',
          flatSubs[4] ?? 'swim_speed_up',
          flatSubs[5] ?? 'swim_speed_up',
        ),
      },
      shoes: {
        main: preset.main.shoes,
        mainOwned: true,
        subs: toSubEntries(
          flatSubs[6] ?? 'intensify_action',
          flatSubs[7] ?? 'intensify_action',
          flatSubs[8] ?? 'intensify_action',
        ),
      },
    },
  };
}

/**
 * 初回表示用の分かりやすい部位ごと設計デフォルト（スプラシューター・イカ速1.3＋ステジャ＋アク強0.3＋お守り3種）
 */
export function createDefaultCustomSlotBuild(): CompleteCustomSlotBuildTarget {
  return {
    label: 'スプラシューター',
    presetId: 'splattershot',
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
        main: 'swim_speed_up',
        mainOwned: true,
        subs: [
          { abilityId: 'swim_speed_up', owned: false },
          { abilityId: 'swim_speed_up', owned: false },
          { abilityId: 'swim_speed_up', owned: false },
        ],
      },
      shoes: {
        main: 'stealth_jump',
        mainOwned: true,
        subs: [
          { abilityId: 'intensify_action', owned: false },
          { abilityId: 'intensify_action', owned: false },
          { abilityId: 'intensify_action', owned: false },
        ],
      },
    },
  };
}

function cloneCompleteTarget(
  target: CompleteCustomSlotBuildTarget,
): CompleteCustomSlotBuildTarget {
  const cloneSlot = (slot: GearSlot): CompleteCustomGearSlotPlan => ({
    main: target.slots[slot].main,
    mainOwned: target.slots[slot].mainOwned,
    subs: [
      { ...target.slots[slot].subs[0] },
      { ...target.slots[slot].subs[1] },
      { ...target.slots[slot].subs[2] },
    ],
  });
  return {
    label: target.label,
    ...(target.presetId !== undefined ? { presetId: target.presetId } : {}),
    slots: {
      head: cloneSlot('head'),
      clothing: cloneSlot('clothing'),
      shoes: cloneSlot('shoes'),
    },
  };
}

/**
 * メイン枠および owned=true のサブ枠を完全固定し、未所持サブ（owned=false）だけの
 * 配置をバックトラッキング厳密探索で最適化する純粋関数
 *
 * 評価優先順位:
 * 1. 3部位合計の追加必要サブかけら数（最小）
 * 2. 手持ちかけら（inventory）を考慮した全体の不足かけら合計（最小）
 * 3. 元の部位に留まる未所持サブの個数（最大）
 */
export function optimizeCustomSlotSubs(
  target: CompleteCustomSlotBuildTarget,
  inventory?: ChunkInventory,
): CustomSlotSubOptimizationResult {
  const currentEval = evaluateCustomSlotBuild(target, inventory);
  const currentSubCostSum = currentEval ? currentEval.remainingSubChunksSum : 0;
  const currentShortageSum = currentEval ? currentEval.totalShortageSum : 0;

  // 各部位の未所持枠容量・所持済みカウント・元の未所持カウントを集計
  const capacity: [number, number, number] = [0, 0, 0];
  const ownedCounts: [
    Record<NormalAbilityId, number>,
    Record<NormalAbilityId, number>,
    Record<NormalAbilityId, number>,
  ] = [createEmptyChunkMap(), createEmptyChunkMap(), createEmptyChunkMap()];
  const origUnownedCounts: [
    Record<NormalAbilityId, number>,
    Record<NormalAbilityId, number>,
    Record<NormalAbilityId, number>,
  ] = [createEmptyChunkMap(), createEmptyChunkMap(), createEmptyChunkMap()];
  const totalUnowned = createEmptyChunkMap();

  // 未所持メイン分のかけら必要数（探索中不変）
  const baseMainNeeded = createEmptyChunkMap();

  for (let s = 0; s < 3; s++) {
    const slot = SLOTS[s];
    const plan = target.slots[slot];
    if (!plan.mainOwned) {
      const mainBreakdown = getMainChunkBreakdown(plan.main, 'rewrite_all');
      for (const [id, cost] of Object.entries(mainBreakdown) as [
        NormalAbilityId,
        number,
      ][]) {
        baseMainNeeded[id] += cost;
      }
    }
    for (const entry of plan.subs) {
      if (entry.owned) {
        ownedCounts[s][entry.abilityId]++;
      } else {
        capacity[s]++;
        origUnownedCounts[s][entry.abilityId]++;
        totalUnowned[entry.abilityId]++;
      }
    }
  }

  const activeAbilities = NORMAL_ABILITY_IDS.filter((id) => totalUnowned[id] > 0);
  const totalUnownedCount = capacity[0] + capacity[1] + capacity[2];

  // 全サブ所持済みの場合は即座に不変結果を返す
  if (totalUnownedCount === 0 || activeAbilities.length === 0) {
    return {
      optimizedTarget: cloneCompleteTarget(target),
      currentSubCostSum,
      optimizedSubCostSum: currentSubCostSum,
      savedChunks: 0,
      currentShortageSum,
      optimizedShortageSum: currentShortageSum,
      savedShortage: 0,
      canOptimize: false,
    };
  }

  // 在庫マップを非負整数で正規化
  const invMap = createEmptyChunkMap();
  if (inventory) {
    for (const id of NORMAL_ABILITY_IDS) {
      const raw = inventory[id];
      if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
        invMap[id] = Math.floor(raw);
      }
    }
  }

  // 未所持サブに含まれない能力のメイン不足分（探索中定数）
  const activeSet = new Set<NormalAbilityId>(activeAbilities);
  let fixedShortageBase = 0;
  for (const id of NORMAL_ABILITY_IDS) {
    if (!activeSet.has(id)) {
      fixedShortageBase += Math.max(0, baseMainNeeded[id] - invMap[id]);
    }
  }

  // 初期ベスト解を「現在の配置」に設定（第1優先での枝刈り基準にもなる）
  let bestSubCostSum = currentSubCostSum;
  let bestShortageSum = currentShortageSum;
  let bestStayCount = totalUnownedCount;
  let bestAssignment: [number, number, number][] = activeAbilities.map((id) => [
    origUnownedCounts[0][id],
    origUnownedCounts[1][id],
    origUnownedCounts[2][id],
  ]);

  const curAssignment: [number, number, number][] = activeAbilities.map(() => [0, 0, 0]);
  const curAbilitySubCost: number[] = new Array(activeAbilities.length).fill(0);
  const remCap: [number, number, number] = [capacity[0], capacity[1], capacity[2]];

  const dfs = (idx: number, subCostAcc: number, stayAcc: number): void => {
    if (idx === activeAbilities.length) {
      // 全体の不足かけら合計を計算
      let shortageSum = fixedShortageBase;
      for (let i = 0; i < activeAbilities.length; i++) {
        const id = activeAbilities[i];
        const needed = baseMainNeeded[id] + curAbilitySubCost[i];
        if (needed > invMap[id]) {
          shortageSum += needed - invMap[id];
        }
      }

      const isBetter =
        subCostAcc < bestSubCostSum ||
        (subCostAcc === bestSubCostSum &&
          (shortageSum < bestShortageSum ||
            (shortageSum === bestShortageSum && stayAcc > bestStayCount)));

      if (isBetter) {
        bestSubCostSum = subCostAcc;
        bestShortageSum = shortageSum;
        bestStayCount = stayAcc;
        bestAssignment = curAssignment.map(([a, b, c]) => [a, b, c]);
      }
      return;
    }

    const id = activeAbilities[idx];
    const cnt = totalUnowned[id];
    const k0 = ownedCounts[0][id];
    const k1 = ownedCounts[1][id];
    const k2 = ownedCounts[2][id];
    const o0 = origUnownedCounts[0][id];
    const o1 = origUnownedCounts[1][id];
    const o2 = origUnownedCounts[2][id];

    const u0Min = Math.max(0, cnt - remCap[1] - remCap[2]);
    const u0Max = Math.min(cnt, remCap[0]);

    for (let u0 = u0Min; u0 <= u0Max; u0++) {
      const c0 = u0 === 0 ? 0 : subCountToChunks(k0 + u0) - subCountToChunks(k0);
      if (subCostAcc + c0 > bestSubCostSum) continue;

      const remAfter0 = cnt - u0;
      const u1Min = Math.max(0, remAfter0 - remCap[2]);
      const u1Max = Math.min(remAfter0, remCap[1]);

      for (let u1 = u1Min; u1 <= u1Max; u1++) {
        const u2 = remAfter0 - u1;
        const c1 = u1 === 0 ? 0 : subCountToChunks(k1 + u1) - subCountToChunks(k1);
        const c2 = u2 === 0 ? 0 : subCountToChunks(k2 + u2) - subCountToChunks(k2);
        const abilityCost = c0 + c1 + c2;
        const nextSubCost = subCostAcc + abilityCost;
        if (nextSubCost > bestSubCostSum) continue;

        const nextStay =
          stayAcc + Math.min(u0, o0) + Math.min(u1, o1) + Math.min(u2, o2);

        remCap[0] -= u0;
        remCap[1] -= u1;
        remCap[2] -= u2;
        curAssignment[idx][0] = u0;
        curAssignment[idx][1] = u1;
        curAssignment[idx][2] = u2;
        curAbilitySubCost[idx] = abilityCost;

        dfs(idx + 1, nextSubCost, nextStay);

        remCap[0] += u0;
        remCap[1] += u1;
        remCap[2] += u2;
      }
    }
  };

  dfs(0, 0, 0);

  const savedChunks = Math.max(0, currentSubCostSum - bestSubCostSum);
  const savedShortage = Math.max(0, currentShortageSum - bestShortageSum);
  const canOptimize = savedChunks > 0 || savedShortage > 0;

  if (!canOptimize) {
    return {
      optimizedTarget: cloneCompleteTarget(target),
      currentSubCostSum,
      optimizedSubCostSum: currentSubCostSum,
      savedChunks: 0,
      currentShortageSum,
      optimizedShortageSum: currentShortageSum,
      savedShortage: 0,
      canOptimize: false,
    };
  }

  // 最適配置を自然なスロット位置へ書き戻す（owned=true固定、同部位に残る未所持は元インデックス優先）
  const optimizedTarget = cloneCompleteTarget(target);

  for (let s = 0; s < 3; s++) {
    const slot = SLOTS[s];
    const origSubs = target.slots[slot].subs;
    const assigned = createEmptyChunkMap();
    for (let i = 0; i < activeAbilities.length; i++) {
      assigned[activeAbilities[i]] = bestAssignment[i][s];
    }

    const nextSubs: CompleteCustomGearSlotPlan['subs'] = [
      { ...origSubs[0] },
      { ...origSubs[1] },
      { ...origSubs[2] },
    ];
    const unfilledIndices: (0 | 1 | 2)[] = [];

    // 第1パス: 未所持スロットのうち、元のパワーが同部位に残る枠は元のインデックスを維持
    for (const idx of [0, 1, 2] as const) {
      if (origSubs[idx].owned) continue;
      const origId = origSubs[idx].abilityId;
      if (assigned[origId] > 0) {
        nextSubs[idx] = { abilityId: origId, owned: false };
        assigned[origId]--;
      } else {
        unfilledIndices.push(idx);
      }
    }

    // 第2パス: 残りの割り当てを NORMAL_ABILITY_IDS 順で空きインデックスへ配置
    const remainingPool: NormalAbilityId[] = [];
    for (const id of NORMAL_ABILITY_IDS) {
      for (let c = 0; c < assigned[id]; c++) {
        remainingPool.push(id);
      }
    }
    for (let p = 0; p < unfilledIndices.length; p++) {
      nextSubs[unfilledIndices[p]] = {
        abilityId: remainingPool[p],
        owned: false,
      };
    }

    optimizedTarget.slots[slot] = {
      main: target.slots[slot].main,
      mainOwned: target.slots[slot].mainOwned,
      subs: nextSubs,
    };
  }

  return {
    optimizedTarget,
    currentSubCostSum,
    optimizedSubCostSum: bestSubCostSum,
    savedChunks,
    currentShortageSum,
    optimizedShortageSum: bestShortageSum,
    savedShortage,
    canOptimize: true,
  };
}
