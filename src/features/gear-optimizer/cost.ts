import {
  ABILITY_MAP,
  EXCLUSIVE_RECIPE_CHUNKS_PER_ABILITY,
  NORMAL_ABILITY_IDS,
  NORMAL_MAIN_REPLACE_CHUNKS,
} from '../../data';
import type {
  AbilityId,
  ChunkInventory,
  ChunkMap,
  MainCostMode,
  NormalAbilityId,
  WeaponTarget,
} from '../../types/gear';

const NORMAL_ABILITY_COUNT = NORMAL_ABILITY_IDS.length;

/**
 * 物理ギア1個（サブ3枠）に同一通常ギアパワーが count 個付くときの消費かけら数
 * 0 -> 0, 1 -> 10, 2 -> 30, 3 -> 60
 */
export function subCountToChunks(count: number): number {
  if (!Number.isInteger(count) || count < 0 || count > 3) {
    throw new RangeError(`サブ枠の同一ギアパワー個数は 0〜3 の整数である必要があります: ${count}`);
  }
  return (10 * count * (count + 1)) / 2;
}

/**
 * 全14種の通常ギアパワーを 0 で初期化した ChunkMap を返す
 */
export function createEmptyChunkMap(): ChunkMap {
  const map = {} as ChunkMap;
  for (const id of NORMAL_ABILITY_IDS) {
    map[id] = 0;
  }
  return map;
}

/**
 * Ver.12 配布「全14種 × 各100個」の手持ちかけらマップを返す
 */
export function createVer12Inventory(): ChunkMap {
  const map = {} as ChunkMap;
  for (const id of NORMAL_ABILITY_IDS) {
    map[id] = 100;
  }
  return map;
}

/**
 * メインギアパワー1枠に必要なかけら内訳を返す
 */
export function getMainChunkBreakdown(
  main: AbilityId,
  mode: MainCostMode,
): Partial<Record<NormalAbilityId, number>> {
  if (mode === 'shop_or_gesotown') {
    return {};
  }

  const master = ABILITY_MAP[main];
  if (!master) {
    throw new Error(`未知のギアパワーIDです: ${main}`);
  }

  if (master.category === 'normal') {
    return { [master.id as NormalAbilityId]: NORMAL_MAIN_REPLACE_CHUNKS };
  }

  if (!master.exclusiveRecipe) {
    throw new Error(`付け替え不可のギアパワーは指定できません: ${master.nameJa} (${master.id})`);
  }

  const breakdown: Partial<Record<NormalAbilityId, number>> = {};
  for (const ingredient of master.exclusiveRecipe) {
    breakdown[ingredient] = EXCLUSIVE_RECIPE_CHUNKS_PER_ABILITY;
  }
  return breakdown;
}

/**
 * メインギアパワー1枠の合計消費かけら数
 */
export function getMainChunkCostSum(main: AbilityId, mode: MainCostMode): number {
  if (mode === 'shop_or_gesotown') {
    return 0;
  }
  const master = ABILITY_MAP[main];
  if (!master) {
    throw new Error(`未知のギアパワーIDです: ${main}`);
  }
  if (master.category === 'normal') {
    return NORMAL_MAIN_REPLACE_CHUNKS;
  }
  if (!master.exclusiveRecipe) {
    throw new Error(`付け替え不可のギアパワーは指定できません: ${master.nameJa} (${master.id})`);
  }
  return master.exclusiveRecipe.length * EXCLUSIVE_RECIPE_CHUNKS_PER_ABILITY;
}

/**
 * サブ3枠の消費かけら内訳と合計を返す
 */
export function getSubChunkBreakdown(
  subs: readonly [NormalAbilityId, NormalAbilityId, NormalAbilityId],
): { breakdown: Partial<Record<NormalAbilityId, number>>; sum: number } {
  const counts = new Map<NormalAbilityId, number>();
  for (const sub of subs) {
    counts.set(sub, (counts.get(sub) ?? 0) + 1);
  }
  const breakdown: Partial<Record<NormalAbilityId, number>> = {};
  let sum = 0;
  for (const [id, c] of counts.entries()) {
    const cost = subCountToChunks(c);
    breakdown[id] = cost;
    sum += cost;
  }
  return { breakdown, sum };
}

/**
 * 1種のギアパワー count 個を gearCount 個のギアに均等分散したときの厳密最小かけら数
 */
export function minBalancedSubCost(count: number, gearCount: number): number {
  if (count === 0) return 0;
  if (gearCount <= 0) return Number.POSITIVE_INFINITY;
  const q = Math.floor(count / gearCount);
  const r = count % gearCount;
  return r * ((10 * (q + 1) * (q + 2)) / 2) + (gearCount - r) * ((10 * q * (q + 1)) / 2);
}

/**
 * 手持ちかけらから不足かけらマップと合計を算出する
 */
export function calculateShortage(
  needed: ChunkMap,
  inventory?: ChunkInventory,
): { shortageChunks: ChunkMap; totalShortageSum: number } {
  const shortageChunks = createEmptyChunkMap();
  let totalShortageSum = 0;
  for (const id of NORMAL_ABILITY_IDS) {
    const inv = inventory?.[id] ?? 0;
    const short = Math.max(0, needed[id] - inv);
    shortageChunks[id] = short;
    totalShortageSum += short;
  }
  return { shortageChunks, totalShortageSum };
}

/**
 * ラウンドロビン法で subCounts（合計 3 * gearCount）を gearCount 個のギアに均等分散する
 */
export function distributeSubsRoundRobin(
  subCounts: Partial<Record<NormalAbilityId, number>>,
  gearCount: number,
): [NormalAbilityId, NormalAbilityId, NormalAbilityId][] {
  if (gearCount === 0) return [];

  const buckets: NormalAbilityId[][] = Array.from({ length: gearCount }, () => []);
  let idx = 0;
  for (const id of NORMAL_ABILITY_IDS) {
    const count = subCounts[id] ?? 0;
    for (let i = 0; i < count; i++) {
      buckets[idx % gearCount].push(id);
      idx++;
    }
  }

  return buckets.map((bucket) => {
    if (bucket.length !== 3) {
      throw new Error(`ギア1個あたりのサブ枠数が3ではありません: ${bucket.length}`);
    }
    return [bucket[0], bucket[1], bucket[2]] as [
      NormalAbilityId,
      NormalAbilityId,
      NormalAbilityId,
    ];
  });
}

/**
 * 1ブキのサブ9枠を可能な限り同一ギアパワーで1ギアに固めた（AAA/BBB/CCC型）場合のサブかけら総数
 */
function computeSingleWeaponUniformSubChunks(
  subCounts: Partial<Record<NormalAbilityId, number>>,
): number {
  const entries: { id: NormalAbilityId; count: number; order: number }[] = [];
  for (let i = 0; i < NORMAL_ABILITY_COUNT; i++) {
    const id = NORMAL_ABILITY_IDS[i];
    const count = subCounts[id] ?? 0;
    if (count > 0) {
      entries.push({ id, count, order: i });
    }
  }

  // 3枠ブロック -> 2枠ブロック -> 1枠ブロック の順に空きギアへパッキング（First-Fit Decreasing）
  const gears: NormalAbilityId[][] = [[], [], []];
  const remaining = new Map<NormalAbilityId, number>();

  // 1. まず3個ずつ固められる分を丸ごと1ギアに詰める
  for (const entry of entries) {
    let rem = entry.count;
    while (rem >= 3) {
      const emptyGear = gears.find((g) => g.length === 0);
      if (!emptyGear) break;
      emptyGear.push(entry.id, entry.id, entry.id);
      rem -= 3;
    }
    if (rem > 0) {
      remaining.set(entry.id, rem);
    }
  }

  // 2. 次に2個のブロックを空き2枠以上のギアに詰める
  for (const entry of entries) {
    const rem = remaining.get(entry.id) ?? 0;
    if (rem === 2) {
      const targetGear = gears.find((g) => g.length <= 1);
      if (targetGear) {
        targetGear.push(entry.id, entry.id);
        remaining.delete(entry.id);
      }
    }
  }

  // 3. 残りの1個（または空き2枠が無かった2個）を空きギアに詰める（同種がすでにあるギアを優先）
  for (const entry of entries) {
    let rem = remaining.get(entry.id) ?? 0;
    while (rem > 0) {
      const sameAbilityGear = gears.find((g) => g.length < 3 && g.includes(entry.id));
      const targetGear = sameAbilityGear ?? gears.find((g) => g.length < 3);
      if (!targetGear) {
        throw new Error('統一ベースライン計算でサブ枠の配置に失敗しました');
      }
      targetGear.push(entry.id);
      rem--;
    }
  }

  let total = 0;
  for (const gear of gears) {
    const { sum } = getSubChunkBreakdown(
      gear as [NormalAbilityId, NormalAbilityId, NormalAbilityId],
    );
    total += sum;
  }
  return total;
}

/**
 * 共有なし・同一サブパワーを可能な限り1ギアに固めた（AAA/BBB/CCC型）場合の必要かけら総数
 */
export function computeUniformBaselineChunks(
  targets: readonly WeaponTarget[],
  mainCostMode: MainCostMode,
): number {
  let total = 0;
  for (const target of targets) {
    total += getMainChunkCostSum(target.main.head, mainCostMode);
    total += getMainChunkCostSum(target.main.clothing, mainCostMode);
    total += getMainChunkCostSum(target.main.shoes, mainCostMode);
    total += computeSingleWeaponUniformSubChunks(target.subCounts);
  }
  return total;
}
