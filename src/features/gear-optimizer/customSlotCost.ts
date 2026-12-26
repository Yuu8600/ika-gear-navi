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
