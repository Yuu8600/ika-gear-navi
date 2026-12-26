import { NORMAL_MAIN_REPLACE_CHUNKS } from '../../data';
import type { PhysicalGearPlan } from '../../types/gear';
import type {
  EvaluateGesotownOptions,
  GesotownEvaluationResult,
  GesotownMatchItem,
  GesotownMatchRank,
  MatchedTargetGearDetail,
  SanitizedGesotownItem,
} from '../../types/gesotown';
import { getGearSignature } from '../gear-optimizer/useGearPlanState';

const RANK_PRIORITY: Record<GesotownMatchRank, number> = {
  SS: 0,
  S: 1,
  A: 2,
};

function compareByEndTimeThenId(
  a: Pick<SanitizedGesotownItem, 'saleEndTime' | 'id'>,
  b: Pick<SanitizedGesotownItem, 'saleEndTime' | 'id'>,
): number {
  const ta = Date.parse(a.saleEndTime);
  const tb = Date.parse(b.saleEndTime);
  if (ta !== tb) return ta - tb;
  return a.id.localeCompare(b.id);
}

/**
 * ゲソタウン商品一覧と目標物理ギア設計図を照合し、買い時ランク（SS / S / A）を判定する純粋関数
 */
export function evaluateGesotownMatches(
  items: readonly SanitizedGesotownItem[],
  gears: readonly PhysicalGearPlan[],
  options: EvaluateGesotownOptions = {},
): GesotownEvaluationResult {
  const nowMs = (options.now ?? new Date()).getTime();
  const excludeCheckedGears = options.excludeCheckedGears ?? true;
  const checkedSet = new Set(options.checkedGearSignatures ?? []);

  // 作成済みギアの除外
  const activeTargetGears = excludeCheckedGears
    ? gears.filter((gear) => !checkedSet.has(getGearSignature(gear)))
    : [...gears];

  const expiredItems: SanitizedGesotownItem[] = [];
  const matches: GesotownMatchItem[] = [];
  const otherItems: SanitizedGesotownItem[] = [];

  for (const item of items) {
    const endMs = Date.parse(item.saleEndTime);
    if (Number.isNaN(endMs) || endMs <= nowMs) {
      expiredItems.push(item);
      continue;
    }

    const matchedGears: MatchedTargetGearDetail[] = [];

    for (const gear of activeTargetGears) {
      if (item.slot !== gear.slot) continue;

      const needsMain = gear.needsMain ?? true;
      const mainMatches = needsMain && item.mainAbilityId === gear.main;
      const brandMatch = gear.recommendedBrands.find(
        (b) => b.brandId === item.brandId && b.score > 0,
      );
      const brandMatches = Boolean(brandMatch);

      let rank: GesotownMatchRank | null = null;
      if (mainMatches && brandMatches) {
        rank = 'SS';
      } else if (mainMatches) {
        rank = 'S';
      } else if (brandMatches) {
        rank = 'A';
      }

      if (rank !== null) {
        matchedGears.push({
          gearId: gear.id,
          gearSignature: getGearSignature(gear),
          slot: gear.slot,
          main: gear.main,
          usedByWeapons: [...gear.usedByWeapons],
          isShared: gear.usedByWeapons.length >= 2,
          rank,
          matchedBrandScore: brandMatch?.score ?? 0,
          savedMainReplaceChunks: mainMatches ? NORMAL_MAIN_REPLACE_CHUNKS : 0,
          needsMain,
        });
      }
    }

    if (matchedGears.length === 0) {
      otherItems.push(item);
      continue;
    }

    // 商品内のマッチギア詳細を優先度順にソート（ランク順 → 兼用優先 → gearId順）
    matchedGears.sort(
      (a, b) =>
        RANK_PRIORITY[a.rank] - RANK_PRIORITY[b.rank] ||
        Number(b.isShared) - Number(a.isShared) ||
        a.gearId.localeCompare(b.gearId),
    );

    const bestRank = matchedGears[0].rank;
    const hasSharedGearMatch = matchedGears.some((g) => g.isShared);
    const maxSavedMainChunks = matchedGears.reduce(
      (max, g) => Math.max(max, g.savedMainReplaceChunks),
      0,
    );

    matches.push({
      item,
      rank: bestRank,
      hasSharedGearMatch,
      matchedGears,
      maxSavedMainChunks,
    });
  }

  // ソート順: 1. ランク順 (SS → S → A)  2. 兼用パーツ優先  3. saleEndTime が近い順
  matches.sort(
    (a, b) =>
      RANK_PRIORITY[a.rank] - RANK_PRIORITY[b.rank] ||
      Number(b.hasSharedGearMatch) - Number(a.hasSharedGearMatch) ||
      compareByEndTimeThenId(a.item, b.item),
  );

  otherItems.sort(compareByEndTimeThenId);

  let ssCount = 0;
  let sCount = 0;
  let aCount = 0;
  for (const m of matches) {
    if (m.rank === 'SS') ssCount++;
    else if (m.rank === 'S') sCount++;
    else aCount++;
  }

  return {
    matches,
    otherItems,
    expiredItems,
    ssCount,
    sCount,
    aCount,
    highPriorityCount: ssCount + sCount,
  };
}

/**
 * 残り販売時間を日本語の読みやすい形式にフォーマットする
 */
export function formatRemainingTimeJa(
  saleEndTime: string,
  now: Date = new Date(),
): string {
  const diffMs = Date.parse(saleEndTime) - now.getTime();
  if (Number.isNaN(diffMs) || diffMs <= 0) {
    return '販売終了';
  }
  const totalMinutes = Math.floor(diffMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return remHours > 0 ? `あと ${days}日${remHours}時間` : `あと ${days}日`;
  }
  if (hours > 0) {
    return `あと ${hours}時間${minutes}分`;
  }
  return `あと ${Math.max(1, minutes)}分`;
}

/**
 * ISO8601 の更新時刻を「M月D日 HH:MM」形式でフォーマットする
 */
export function formatUpdatedAtJa(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '--';
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${month}月${day}日 ${hours}:${minutes}`;
}
