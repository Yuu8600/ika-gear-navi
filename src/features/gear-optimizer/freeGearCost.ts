import { NORMAL_ABILITY_IDS } from '../../data';
import type {
  ChunkInventory,
  CompleteFreeGearItem,
  FreeGearItem,
  FreeGearItemEvaluation,
  FreeGearMissingEntry,
  FreeGearsEvaluation,
  FreeGearsMissingSummary,
  GearSlot,
  NormalAbilityId,
  PhysicalGearPlan,
} from '../../types/gear';
import { calculateShortage, createEmptyChunkMap } from './cost';
import { evaluateSingleCustomSlot } from './customSlotCost';

export const MAX_FREE_GEARS = 20;

const SLOT_LABELS: Record<GearSlot, string> = {
  head: 'アタマ',
  clothing: 'フク',
  shoes: 'クツ',
};

const NORMAL_INDEX_MAP = new Map<NormalAbilityId, number>(
  NORMAL_ABILITY_IDS.map((id, idx) => [id, idx]),
);

/**
 * 自由ギアの表示名を返す（メモ未入力時は「アタマ #1」等）
 */
export function getFreeGearDisplayName(
  item: Pick<FreeGearItem, 'slot' | 'label'>,
  index: number,
): string {
  const trimmed = item.label.trim();
  return trimmed.length > 0 ? trimmed : `${SLOT_LABELS[item.slot]} #${index + 1}`;
}

/**
 * 単体自由ギアのメイン＋サブ3枠がすべて非 null か判定する型ガード
 */
export function isFreeGearItemComplete(
  item: FreeGearItem,
): item is CompleteFreeGearItem {
  return (
    item.main !== null &&
    item.subs.every((entry) => entry.abilityId !== null)
  );
}

/**
 * 自由ギアリストが1件以上あり、すべてのギアの全4枠が設定済みかを判定する型ガード
 */
export function isFreeGearsComplete(
  items: readonly FreeGearItem[],
): items is CompleteFreeGearItem[] {
  return items.length > 0 && items.every(isFreeGearItemComplete);
}

/**
 * 自由ギアリスト内の未設定枠総数と、未設定枠を含むギア一覧を返す
 */
export function getMissingFreeGearsSummary(
  items: readonly FreeGearItem[],
): FreeGearsMissingSummary {
  let totalMissingSlots = 0;
  const missingItems: FreeGearMissingEntry[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    let missingCount = item.main === null ? 1 : 0;
    for (const sub of item.subs) {
      if (sub.abilityId === null) missingCount++;
    }
    if (missingCount > 0) {
      totalMissingSlots += missingCount;
      missingItems.push({
        id: item.id,
        index: i,
        slot: item.slot,
        displayName: getFreeGearDisplayName(item, i),
        missingCount,
      });
    }
  }

  return { totalMissingSlots, missingItems };
}

/**
 * 自由ギアリスト全体の差分コスト・手持ち過不足・単体即作成可能判定を算出する純粋関数
 * 仕様Aガード: 0件または未設定枠（null）が1つでもある場合は null を返す
 */
export function evaluateFreeGears(
  items: readonly FreeGearItem[],
  inventory?: ChunkInventory,
): FreeGearsEvaluation | null {
  if (!isFreeGearsComplete(items)) {
    return null;
  }

  const invMap = createEmptyChunkMap();
  if (inventory) {
    for (const id of NORMAL_ABILITY_IDS) {
      const raw = inventory[id];
      if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
        invMap[id] = Math.floor(raw);
      }
    }
  }

  const totalChunksNeeded = createEmptyChunkMap();
  let totalChunksNeededSum = 0;
  let remainingSubChunksSum = 0;
  let remainingMainChunksSum = 0;
  let savedByOwnedSubChunksSum = 0;
  let savedByOwnedMainChunksSum = 0;
  let activeGearCount = 0;
  let doneGearCount = 0;

  const itemEvals: FreeGearItemEvaluation[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const slotEvaluation = evaluateSingleCustomSlot(item.slot, item);
    if (!slotEvaluation) {
      return null;
    }

    const displayName = getFreeGearDisplayName(item, i);
    const isActiveTarget = !item.created && !slotEvaluation.completed;

    const gearChunksNeeded: Partial<Record<NormalAbilityId, number>> = {};
    for (const id of NORMAL_ABILITY_IDS) {
      const m = slotEvaluation.remainingMainBreakdown[id] ?? 0;
      const s = slotEvaluation.remainingSubBreakdown[id] ?? 0;
      if (m + s > 0) {
        gearChunksNeeded[id] = m + s;
      }
    }

    // このギア単体だけなら現在在庫だけで今すぐ作れるか
    const canCraftNowWithInventory = NORMAL_ABILITY_IDS.every(
      (id) => (gearChunksNeeded[id] ?? 0) <= invMap[id],
    );

    if (!item.created) {
      savedByOwnedSubChunksSum += slotEvaluation.savedSubCost;
      savedByOwnedMainChunksSum += slotEvaluation.savedMainCost;
    }

    if (isActiveTarget) {
      activeGearCount++;
      remainingSubChunksSum += slotEvaluation.remainingSubCost;
      remainingMainChunksSum += slotEvaluation.remainingMainCost;
      for (const [id, cost] of Object.entries(gearChunksNeeded) as [
        NormalAbilityId,
        number,
      ][]) {
        totalChunksNeeded[id] += cost;
        totalChunksNeededSum += cost;
      }
    } else {
      doneGearCount++;
    }

    itemEvals.push({
      id: item.id,
      slot: item.slot,
      label: item.label,
      displayName,
      created: item.created,
      slotEvaluation,
      isActiveTarget,
      gearChunksNeeded,
      canCraftNowWithInventory,
    });
  }

  const { shortageChunks, totalShortageSum } = calculateShortage(
    totalChunksNeeded,
    inventory,
  );

  return {
    items: itemEvals,
    totalGearCount: items.length,
    activeGearCount,
    doneGearCount,
    totalChunksNeeded,
    totalChunksNeededSum,
    remainingSubChunksSum,
    remainingMainChunksSum,
    savedByOwnedSubChunksSum,
    savedByOwnedMainChunksSum,
    shortageChunks,
    totalShortageSum,
    allDone: activeGearCount === 0,
  };
}

/**
 * 自由ギアリストのうち「未作成かつ未完了」のギアのみをゲソタウン照合用の PhysicalGearPlan[] へ変換する
 * 未設定枠がある（または0件）場合は空配列 [] を返す
 */
export function freeGearsToPhysicalPlans(
  items: readonly FreeGearItem[],
  evaluation?: FreeGearsEvaluation | null,
): PhysicalGearPlan[] {
  if (!isFreeGearsComplete(items)) {
    return [];
  }
  const ev = evaluation ?? evaluateFreeGears(items);
  if (!ev) return [];

  const plans: PhysicalGearPlan[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const itemEval = ev.items[i];
    if (!itemEval || !itemEval.isActiveTarget) continue;

    const sortedSubs = [...item.subs.map((s) => s.abilityId)].sort(
      (a, b) => (NORMAL_INDEX_MAP.get(a) ?? 0) - (NORMAL_INDEX_MAP.get(b) ?? 0),
    ) as [NormalAbilityId, NormalAbilityId, NormalAbilityId];

    plans.push({
      id: `free-${item.id}`,
      slot: item.slot,
      main: item.main,
      subs: sortedSubs,
      usedByWeapons: [item.id],
      subChunkCost: itemEval.slotEvaluation.remainingSubCost,
      mainChunkCost: itemEval.slotEvaluation.remainingMainCost,
      chunkBreakdown: { ...itemEval.gearChunksNeeded },
      recommendedBrands: itemEval.slotEvaluation.recommendedBrands,
      bestBrandScore: itemEval.slotEvaluation.bestBrandScore,
      needsMain: !item.mainOwned,
    });
  }

  return plans;
}

/**
 * 「ギアを自由につくる」モードの初回サンプル（全枠設定済み2件）
 */
export function createDefaultFreeGears(): CompleteFreeGearItem[] {
  return [
    {
      id: 'free-1',
      slot: 'shoes',
      label: '汎用ステジャ',
      main: 'stealth_jump',
      mainOwned: true,
      subs: [
        { abilityId: 'ink_resistance_up', owned: false },
        { abilityId: 'quick_super_jump', owned: false },
        { abilityId: 'sub_resistance_up', owned: false },
      ],
      created: false,
    },
    {
      id: 'free-2',
      slot: 'clothing',
      label: '前衛イカ速1.3',
      main: 'swim_speed_up',
      mainOwned: true,
      subs: [
        { abilityId: 'swim_speed_up', owned: false },
        { abilityId: 'swim_speed_up', owned: false },
        { abilityId: 'swim_speed_up', owned: false },
      ],
      created: false,
    },
  ];
}
