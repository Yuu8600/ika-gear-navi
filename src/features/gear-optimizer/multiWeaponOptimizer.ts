import { ABILITY_MAP, NORMAL_ABILITY_IDS } from '../../data';
import type {
  AbilityId,
  ChunkInventory,
  CompleteCustomGearSlotPlan,
  CompleteFreeGearItem,
  CompleteMultiWeaponEntry,
  CraftingRoadmapStep,
  GearSlot,
  MultiWeaponAdjustment,
  MultiWeaponEntry,
  MultiWeaponMissingEntry,
  MultiWeaponMissingSummary,
  MultiWeaponOptimizationResult,
  MultiWeaponPlanComparison,
  NearMissOverlapHint,
  NormalAbilityId,
  PhysicalGearPlan,
  SavedCustomSlotBuild,
  SharedPhysicalGearPlan,
} from '../../types/gear';
import { evaluateBrandsForAbilities, getBestBrandScoreByIndices } from './brand';
import {
  calculateShortage,
  createEmptyChunkMap,
  distributeSubsRoundRobin,
  getMainChunkBreakdown,
  getMainChunkCostSum,
  getSubChunkBreakdown,
  minBalancedSubCost,
} from './cost';
import {
  createCustomSlotBuildFromPreset,
  isCustomSlotComplete,
} from './customSlotCost';
import { cloneCustomSlotBuild } from './savedBuilds';

export const MIN_MULTI_WEAPONS = 2;
export const MAX_MULTI_WEAPONS = 4;

const MAX_SEARCH_NODES = 1500;
const MAX_NODES_PER_COMBO = 60;
const MAX_TRIPLES_PER_BLOCK = 16;
const MAX_NEAR_MISS_HINTS = 5;
const SLOTS: readonly GearSlot[] = ['head', 'clothing', 'shoes'];
const SLOT_ORDER: Record<GearSlot, number> = {
  head: 0,
  clothing: 1,
  shoes: 2,
};
const SLOT_LABELS_JA: Record<GearSlot, string> = {
  head: 'アタマ',
  clothing: 'フク',
  shoes: 'クツ',
};
const NORMAL_COUNT = NORMAL_ABILITY_IDS.length;
const NORMAL_INDEX_MAP = new Map<NormalAbilityId, number>(
  NORMAL_ABILITY_IDS.map((id, idx) => [id, idx]),
);

/**
 * 1ブキの全12枠が設定済み（非 null）か判定する型ガード
 */
export function isMultiWeaponEntryComplete(
  entry: MultiWeaponEntry,
): entry is CompleteMultiWeaponEntry {
  return SLOTS.every((slot) => isCustomSlotComplete(entry.slots[slot]));
}

/**
 * 複数ブキリストが 2〜4 件あり、すべてのブキの全12枠が設定済みか判定する型ガード
 */
export function isMultiWeaponEntriesComplete(
  entries: readonly MultiWeaponEntry[],
): entries is CompleteMultiWeaponEntry[] {
  return (
    entries.length >= MIN_MULTI_WEAPONS &&
    entries.length <= MAX_MULTI_WEAPONS &&
    entries.every(isMultiWeaponEntryComplete)
  );
}

/**
 * 未設定枠のサマリーを返す（仕様A 保留ガード用）
 */
export function getMissingMultiWeaponSummary(
  entries: readonly MultiWeaponEntry[],
): MultiWeaponMissingSummary {
  let totalMissingSlots = 0;
  const missingEntries: MultiWeaponMissingEntry[] = [];

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    let missingCount = 0;
    const missingSlots: GearSlot[] = [];

    for (const slot of SLOTS) {
      const plan = entry.slots[slot];
      let slotMissing = plan.main === null ? 1 : 0;
      for (const sub of plan.subs) {
        if (sub.abilityId === null) slotMissing++;
      }
      if (slotMissing > 0) {
        missingCount += slotMissing;
        missingSlots.push(slot);
      }
    }

    if (missingCount > 0) {
      totalMissingSlots += missingCount;
      missingEntries.push({
        id: entry.id,
        index: i,
        label: entry.label.trim() || `ブキ #${i + 1}`,
        missingCount,
        missingSlots,
      });
    }
  }

  return { totalMissingSlots, missingEntries };
}

/**
 * プリセットIDから複数ブキ兼用エントリを生成する
 */
export function createMultiWeaponEntryFromPreset(
  presetId: string,
  id: string,
): CompleteMultiWeaponEntry {
  const build = createCustomSlotBuildFromPreset(presetId);
  return {
    id,
    label: build.label,
    presetId: build.presetId,
    slots: build.slots,
  };
}

/**
 * 保存済み「1ブキ構成」から複数ブキ兼用エントリをディープコピー生成する
 */
export function createMultiWeaponEntryFromSavedBuild(
  saved: SavedCustomSlotBuild,
  id: string,
): MultiWeaponEntry {
  const cloned = cloneCustomSlotBuild(saved.customSlotBuild);
  return {
    id,
    label: saved.name.trim() || cloned.label || 'マイブキ構成',
    ...(cloned.presetId !== undefined ? { presetId: cloned.presetId } : {}),
    sourceSavedBuildId: saved.id,
    slots: cloned.slots,
  };
}

/**
 * 初回表示用の2ブキ兼用サンプル（スプラシューター ＋ .52ガロン）
 * 頭・服・足のメインが一致し共通サブも多いため、開いた瞬間に兼用＆節約を体感できる
 */
export function createDefaultMultiWeaponEntries(): CompleteMultiWeaponEntry[] {
  return [
    createMultiWeaponEntryFromPreset('splattershot', 'mw-1'),
    createMultiWeaponEntryFromPreset('52_gal', 'mw-2'),
  ];
}

// =========================================================================
// 内部探索ユーティリティ
// =========================================================================

interface PartitionBlock {
  slot: GearSlot;
  main: AbilityId;
  mainOwned: boolean;
  mainCost: number;
  weaponIndices: number[];
}

interface CandidateGearAssignment {
  slot: GearSlot;
  main: AbilityId;
  mainOwned: boolean;
  weaponIndices: number[];
  subs: [NormalAbilityId, NormalAbilityId, NormalAbilityId];
}

interface EvaluatedSolution {
  gears: CandidateGearAssignment[];
  totalChunksNeededSum: number;
  totalPhysicalGearCount: number;
  totalShortageSum: number;
  brandScoreSum: number;
}

/**
 * 要素リスト（長さ 1〜4）のすべての集合分割（パーティション）を生成する
 */
function generateSetPartitions(items: readonly number[]): number[][][] {
  if (items.length === 0) return [[]];
  const results: number[][][] = [];
  const current: number[][] = [];

  const backtrack = (idx: number) => {
    if (idx === items.length) {
      results.push(current.map((group) => [...group]));
      return;
    }
    const val = items[idx];
    for (let g = 0; g < current.length; g++) {
      current[g].push(val);
      backtrack(idx + 1);
      current[g].pop();
    }
    current.push([val]);
    backtrack(idx + 1);
    current.pop();
  };

  backtrack(0);
  return results;
}

function getIntersectionSum(
  weaponIndices: readonly number[],
  reqSubs: readonly Int8Array[],
): number {
  let total = 0;
  for (let a = 0; a < NORMAL_COUNT; a++) {
    let minVal = reqSubs[weaponIndices[0]][a];
    for (let k = 1; k < weaponIndices.length; k++) {
      const v = reqSubs[weaponIndices[k]][a];
      if (v < minVal) minVal = v;
    }
    total += minVal;
  }
  return total;
}

function generateSlotPartitions(
  slot: GearSlot,
  entries: readonly CompleteMultiWeaponEntry[],
  reqSubs: readonly Int8Array[],
): PartitionBlock[][] {
  const byMain = new Map<AbilityId, number[]>();
  for (let w = 0; w < entries.length; w++) {
    const main = entries[w].slots[slot].main;
    const list = byMain.get(main);
    if (list) list.push(w);
    else byMain.set(main, [w]);
  }

  const perMainPartitions: PartitionBlock[][][] = [];
  for (const [main, indices] of byMain.entries()) {
    const rawParts = generateSetPartitions(indices);
    const validParts: PartitionBlock[][] = [];

    for (const part of rawParts) {
      let feasible = true;
      const blocks: PartitionBlock[] = [];
      for (const group of part) {
        if (group.length >= 2 && getIntersectionSum(group, reqSubs) < 3) {
          feasible = false;
          break;
        }
        const mainOwned = group.some((w) => entries[w].slots[slot].mainOwned);
        const mainCost = mainOwned ? 0 : getMainChunkCostSum(main, 'rewrite_all');
        blocks.push({
          slot,
          main,
          mainOwned,
          mainCost,
          weaponIndices: group,
        });
      }
      if (feasible) {
        validParts.push(blocks);
      }
    }
    perMainPartitions.push(validParts);
  }

  // 異なるメイン間の直積
  let combined: PartitionBlock[][] = [[]];
  for (const groupParts of perMainPartitions) {
    const next: PartitionBlock[][] = [];
    for (const prefix of combined) {
      for (const part of groupParts) {
        next.push([...prefix, ...part]);
      }
    }
    combined = next;
  }
  return combined;
}

interface TripleCandidate {
  a: number;
  b: number;
  c: number;
  cost: number;
}

function generateTripleCandidatesFromIntersection(
  inter: Int8Array,
): TripleCandidate[] {
  const active: number[] = [];
  for (let i = 0; i < NORMAL_COUNT; i++) {
    if (inter[i] > 0) active.push(i);
  }
  const triples: TripleCandidate[] = [];
  for (let ia = 0; ia < active.length; ia++) {
    const a = active[ia];
    for (let ib = ia; ib < active.length; ib++) {
      const b = active[ib];
      if (b === a && inter[a] < 2) continue;
      for (let ic = ib; ic < active.length; ic++) {
        const c = active[ic];
        if (c === a && inter[a] < 3) continue;
        if (c === b && b !== a && inter[b] < 2) continue;
        const cost = a === c ? 60 : a === b || b === c ? 40 : 30;
        triples.push({ a, b, c, cost });
      }
    }
  }
  triples.sort((x, y) => x.cost - y.cost || x.a - y.a || x.b - y.b || x.c - y.c);
  return triples;
}

function evaluateCandidateGears(
  gears: CandidateGearAssignment[],
  inventory?: ChunkInventory,
): EvaluatedSolution {
  const totalChunksNeeded = createEmptyChunkMap();
  let totalChunksNeededSum = 0;
  let brandScoreSum = 0;

  for (const g of gears) {
    if (!g.mainOwned) {
      const mb = getMainChunkBreakdown(g.main, 'rewrite_all');
      for (const [id, cost] of Object.entries(mb) as [NormalAbilityId, number][]) {
        totalChunksNeeded[id] += cost;
        totalChunksNeededSum += cost;
      }
    }
    const { breakdown, sum } = getSubChunkBreakdown(g.subs);
    totalChunksNeededSum += sum;
    for (const [id, cost] of Object.entries(breakdown) as [NormalAbilityId, number][]) {
      totalChunksNeeded[id] += cost;
    }
    const bestBrandScore = getBestBrandScoreByIndices(
      NORMAL_INDEX_MAP.get(g.subs[0])!,
      NORMAL_INDEX_MAP.get(g.subs[1])!,
      NORMAL_INDEX_MAP.get(g.subs[2])!,
    );
    brandScoreSum += bestBrandScore;
  }

  const { totalShortageSum } = calculateShortage(totalChunksNeeded, inventory);

  return {
    gears,
    totalChunksNeededSum,
    totalPhysicalGearCount: gears.length,
    totalShortageSum,
    brandScoreSum,
  };
}

function isBetterSolution(a: EvaluatedSolution, b: EvaluatedSolution): boolean {
  if (a.totalChunksNeededSum !== b.totalChunksNeededSum) {
    return a.totalChunksNeededSum < b.totalChunksNeededSum;
  }
  if (a.totalPhysicalGearCount !== b.totalPhysicalGearCount) {
    return a.totalPhysicalGearCount < b.totalPhysicalGearCount;
  }
  if (a.totalShortageSum !== b.totalShortageSum) {
    return a.totalShortageSum < b.totalShortageSum;
  }
  return a.brandScoreSum > b.brandScoreSum;
}

function intArrayToSubCounts(
  arr: Int8Array,
): Partial<Record<NormalAbilityId, number>> {
  const out: Partial<Record<NormalAbilityId, number>> = {};
  for (let i = 0; i < NORMAL_COUNT; i++) {
    if (arr[i] > 0) {
      out[NORMAL_ABILITY_IDS[i]] = arr[i];
    }
  }
  return out;
}

/**
 * 同部位・同メインなのに別ギアになってしまった物理ギアペアから、
 * 「あと1〜2枠揃えれば統合可能」なニアミス候補を検出する
 */
export function detectNearMissOverlaps(
  physicalGears: readonly SharedPhysicalGearPlan[],
): NearMissOverlapHint[] {
  const hints: NearMissOverlapHint[] = [];

  for (let i = 0; i < physicalGears.length; i++) {
    const gearA = physicalGears[i];
    for (let j = i + 1; j < physicalGears.length; j++) {
      const gearB = physicalGears[j];
      if (gearA.slot !== gearB.slot || gearA.main !== gearB.main) continue;

      const countA = new Int8Array(NORMAL_COUNT);
      const countB = new Int8Array(NORMAL_COUNT);
      for (const s of gearA.subs) countA[NORMAL_INDEX_MAP.get(s)!]++;
      for (const s of gearB.subs) countB[NORMAL_INDEX_MAP.get(s)!]++;

      let matchingSubCount = 0;
      const remA: NormalAbilityId[] = [];
      const remB: NormalAbilityId[] = [];

      for (let a = 0; a < NORMAL_COUNT; a++) {
        const common = Math.min(countA[a], countB[a]);
        matchingSubCount += common;
        for (let k = common; k < countA[a]; k++) {
          remA.push(NORMAL_ABILITY_IDS[a]);
        }
        for (let k = common; k < countB[a]; k++) {
          remB.push(NORMAL_ABILITY_IDS[a]);
        }
      }

      if (matchingSubCount !== 1 && matchingSubCount !== 2) continue;

      const diffNeededCount = (3 - matchingSubCount) as 1 | 2;
      const diffPairs: Array<{ from: NormalAbilityId; to: NormalAbilityId }> = [];
      for (let k = 0; k < remA.length && k < remB.length; k++) {
        diffPairs.push({ from: remA[k], to: remB[k] });
      }

      const estimatedSavedChunks = Math.min(
        gearA.totalChunkCost,
        gearB.totalChunkCost,
      );

      hints.push({
        slot: gearA.slot,
        main: gearA.main,
        weaponLabels: [
          gearA.usedByWeaponLabels.join('・'),
          gearB.usedByWeaponLabels.join('・'),
        ],
        matchingSubCount,
        diffNeededCount,
        diffPairs,
        estimatedSavedChunks,
      });
    }
  }

  hints.sort(
    (x, y) =>
      y.estimatedSavedChunks - x.estimatedSavedChunks ||
      x.diffNeededCount - y.diffNeededCount ||
      SLOT_ORDER[x.slot] - SLOT_ORDER[y.slot],
  );

  return hints.slice(0, MAX_NEAR_MISS_HINTS);
}

/**
 * コア最適化（パーティション＋サブ割当の厳密/枝刈り探索）
 * 入力エントリのメイン・サブマルチセットを一切変更せず最小コスト解を返す
 */
function runCoreMultiWeaponOptimization(
  entries: readonly CompleteMultiWeaponEntry[],
  inventory?: ChunkInventory,
): MultiWeaponOptimizationResult {

  const weaponCount = entries.length;
  const reqSubs: Int8Array[] = [];
  let individualRawChunksSum = 0;
  let individualOptimizedChunksSum = 0;

  for (let w = 0; w < weaponCount; w++) {
    const entry = entries[w];
    const counts = new Int8Array(NORMAL_COUNT);

    for (const slot of SLOTS) {
      const plan = entry.slots[slot];
      const mainCost = plan.mainOwned
        ? 0
        : getMainChunkCostSum(plan.main, 'rewrite_all');
      individualRawChunksSum += mainCost;
      individualOptimizedChunksSum += mainCost;

      const slotSubTuple: [NormalAbilityId, NormalAbilityId, NormalAbilityId] = [
        plan.subs[0].abilityId,
        plan.subs[1].abilityId,
        plan.subs[2].abilityId,
      ];
      individualRawChunksSum += getSubChunkBreakdown(slotSubTuple).sum;

      for (const sub of plan.subs) {
        counts[NORMAL_INDEX_MAP.get(sub.abilityId)!]++;
      }
    }

    for (let a = 0; a < NORMAL_COUNT; a++) {
      if (counts[a] > 0) {
        individualOptimizedChunksSum += minBalancedSubCost(counts[a], 3);
      }
    }
    reqSubs.push(counts);
  }

  // 1. ベースライン解（共有なし・各ブキ独立に均等分散）で暫定最良を初期化
  const baselineGears: CandidateGearAssignment[] = [];
  for (let w = 0; w < weaponCount; w++) {
    const entry = entries[w];
    const distributed = distributeSubsRoundRobin(intArrayToSubCounts(reqSubs[w]), 3);
    for (let sIdx = 0; sIdx < 3; sIdx++) {
      const slot = SLOTS[sIdx];
      const sorted = [...distributed[sIdx]].sort(
        (a, b) => (NORMAL_INDEX_MAP.get(a) ?? 0) - (NORMAL_INDEX_MAP.get(b) ?? 0),
      ) as [NormalAbilityId, NormalAbilityId, NormalAbilityId];
      baselineGears.push({
        slot,
        main: entry.slots[slot].main,
        mainOwned: entry.slots[slot].mainOwned,
        weaponIndices: [w],
        subs: sorted,
      });
    }
  }
  let best = evaluateCandidateGears(baselineGears, inventory);

  // 2. 部位ごとの集合分割候補を生成
  const headParts = generateSlotPartitions('head', entries, reqSubs);
  const clothParts = generateSlotPartitions('clothing', entries, reqSubs);
  const shoesParts = generateSlotPartitions('shoes', entries, reqSubs);

  interface PartitionCombo {
    sharedBlocks: PartitionBlock[];
    dedicatedByWeapon: PartitionBlock[][];
    totalPhysicalGearCount: number;
    partMainCost: number;
    lowerBoundCost: number;
  }

  const combos: PartitionCombo[] = [];
  for (const hp of headParts) {
    for (const cp of clothParts) {
      for (const sp of shoesParts) {
        const allBlocks = [...hp, ...cp, ...sp];
        const sharedBlocks: PartitionBlock[] = [];
        const dedicatedByWeapon: PartitionBlock[][] = Array.from(
          { length: weaponCount },
          () => [],
        );
        let partMainCost = 0;

        for (const b of allBlocks) {
          partMainCost += b.mainCost;
          if (b.weaponIndices.length >= 2) {
            sharedBlocks.push(b);
          } else {
            dedicatedByWeapon[b.weaponIndices[0]].push(b);
          }
        }

        // 共有ギアが0個のケースはすでにベースラインで評価済み
        if (sharedBlocks.length === 0) continue;

        // 枝刈り: 同一ブキ集合（およびその部分ペア）が複数部位で共有される場合、共通サブ総数が 3 * 共有数 以上必要
        let comboFeasible = true;
        if (sharedBlocks.length >= 2) {
          const groupCounts = new Map<string, { members: number[]; count: number }>();
          for (const b of sharedBlocks) {
            const key = b.weaponIndices.join(',');
            const existing = groupCounts.get(key);
            if (existing) existing.count++;
            else groupCounts.set(key, { members: b.weaponIndices, count: 1 });
          }
          for (const { members, count } of groupCounts.values()) {
            if (count >= 2 && getIntersectionSum(members, reqSubs) < count * 3) {
              comboFeasible = false;
              break;
            }
          }
          // 任意の2ブキペア (u, v) が共有ブロックに r 回同時に含まれるなら、2ブキの共通サブ >= 3*r
          if (comboFeasible) {
            for (let u = 0; u < weaponCount && comboFeasible; u++) {
              for (let v = u + 1; v < weaponCount; v++) {
                let pairShared = 0;
                for (const b of sharedBlocks) {
                  if (
                    b.weaponIndices.includes(u) &&
                    b.weaponIndices.includes(v)
                  ) {
                    pairShared++;
                  }
                }
                if (
                  pairShared >= 2 &&
                  getIntersectionSum([u, v], reqSubs) < pairShared * 3
                ) {
                  comboFeasible = false;
                  break;
                }
              }
            }
          }
        }
        if (!comboFeasible) continue;

        const totalPhysicalGearCount = allBlocks.length;
        const lowerBoundCost = partMainCost + totalPhysicalGearCount * 30;
        combos.push({
          sharedBlocks,
          dedicatedByWeapon,
          totalPhysicalGearCount,
          partMainCost,
          lowerBoundCost,
        });
      }
    }
  }

  // 下界コスト昇順・物理ギア数昇順で探索し、早期に強い上界を得る
  combos.sort(
    (x, y) =>
      x.lowerBoundCost - y.lowerBoundCost ||
      x.totalPhysicalGearCount - y.totalPhysicalGearCount,
  );

  let nodesVisited = 0;

  for (const combo of combos) {
    if (nodesVisited >= MAX_SEARCH_NODES) break;
    if (combo.lowerBoundCost > best.totalChunksNeededSum) break;
    if (
      combo.lowerBoundCost === best.totalChunksNeededSum &&
      combo.totalPhysicalGearCount > best.totalPhysicalGearCount
    ) {
      continue;
    }

    const totalDedicatedGears =
      combo.totalPhysicalGearCount - combo.sharedBlocks.length;
    const remSubs = reqSubs.map((arr) => new Int8Array(arr));
    const chosenSharedSubs: [NormalAbilityId, NormalAbilityId, NormalAbilityId][] =
      new Array(combo.sharedBlocks.length);
    let comboNodes = 0;

    const searchShared = (k: number, accSubCost: number) => {
      if (nodesVisited >= MAX_SEARCH_NODES || comboNodes >= MAX_NODES_PER_COMBO) {
        return;
      }

      const remainingShared = combo.sharedBlocks.length - k;
      const lb =
        combo.partMainCost +
        accSubCost +
        (remainingShared + totalDedicatedGears) * 30;
      if (lb > best.totalChunksNeededSum) return;
      if (
        lb === best.totalChunksNeededSum &&
        combo.totalPhysicalGearCount > best.totalPhysicalGearCount
      ) {
        return;
      }

      if (k === combo.sharedBlocks.length) {
        nodesVisited++;
        comboNodes++;
        const gears: CandidateGearAssignment[] = [];

        for (let s = 0; s < combo.sharedBlocks.length; s++) {
          const block = combo.sharedBlocks[s];
          gears.push({
            slot: block.slot,
            main: block.main,
            mainOwned: block.mainOwned,
            weaponIndices: block.weaponIndices,
            subs: chosenSharedSubs[s],
          });
        }

        for (let w = 0; w < weaponCount; w++) {
          const dedBlocks = combo.dedicatedByWeapon[w];
          if (dedBlocks.length === 0) continue;
          const distributed = distributeSubsRoundRobin(
            intArrayToSubCounts(remSubs[w]),
            dedBlocks.length,
          );
          for (let d = 0; d < dedBlocks.length; d++) {
            const block = dedBlocks[d];
            const sorted = [...distributed[d]].sort(
              (a, b) =>
                (NORMAL_INDEX_MAP.get(a) ?? 0) - (NORMAL_INDEX_MAP.get(b) ?? 0),
            ) as [NormalAbilityId, NormalAbilityId, NormalAbilityId];
            gears.push({
              slot: block.slot,
              main: block.main,
              mainOwned: block.mainOwned,
              weaponIndices: block.weaponIndices,
              subs: sorted,
            });
          }
        }

        const evaluated = evaluateCandidateGears(gears, inventory);
        if (isBetterSolution(evaluated, best)) {
          best = evaluated;
        }
        return;
      }

      nodesVisited++;
      comboNodes++;
      const block = combo.sharedBlocks[k];
      const inter = new Int8Array(NORMAL_COUNT);
      let interSum = 0;
      for (let a = 0; a < NORMAL_COUNT; a++) {
        let minVal = remSubs[block.weaponIndices[0]][a];
        for (let i = 1; i < block.weaponIndices.length; i++) {
          const v = remSubs[block.weaponIndices[i]][a];
          if (v < minVal) minVal = v;
        }
        inter[a] = minVal;
        interSum += minVal;
      }
      if (interSum < 3) return;

      const triples = generateTripleCandidatesFromIntersection(inter).slice(
        0,
        MAX_TRIPLES_PER_BLOCK,
      );
      for (const t of triples) {
        if (nodesVisited >= MAX_SEARCH_NODES || comboNodes >= MAX_NODES_PER_COMBO) {
          return;
        }

        for (const w of block.weaponIndices) {
          remSubs[w][t.a]--;
          remSubs[w][t.b]--;
          remSubs[w][t.c]--;
        }
        chosenSharedSubs[k] = [
          NORMAL_ABILITY_IDS[t.a],
          NORMAL_ABILITY_IDS[t.b],
          NORMAL_ABILITY_IDS[t.c],
        ];

        searchShared(k + 1, accSubCost + t.cost);

        for (const w of block.weaponIndices) {
          remSubs[w][t.a]++;
          remSubs[w][t.b]++;
          remSubs[w][t.c]++;
        }
      }
    };

    searchShared(0, 0);
  }

  // 2.5 専用ギアのバケット割当順を最適化（同部位・同メインを持つ他ブキとのサブ一致数を最大化、コスト不変）
  for (let w = 0; w < weaponCount; w++) {
    const myDed = best.gears.filter(
      (g) => g.weaponIndices.length === 1 && g.weaponIndices[0] === w,
    );
    if (myDed.length < 2) continue;

    // 同じ (slot, main) を持つ別ギアのサブ集合を参照
    const scoreAssignment = (
      slots: readonly CandidateGearAssignment[],
      buckets: readonly [NormalAbilityId, NormalAbilityId, NormalAbilityId][],
    ): number => {
      let overlap = 0;
      for (let idx = 0; idx < slots.length; idx++) {
        const g = slots[idx];
        const b = buckets[idx];
        for (const other of best.gears) {
          if (other === g || other.slot !== g.slot || other.main !== g.main) {
            continue;
          }
          const c1 = new Int8Array(NORMAL_COUNT);
          const c2 = new Int8Array(NORMAL_COUNT);
          for (const s of b) c1[NORMAL_INDEX_MAP.get(s)!]++;
          for (const s of other.subs) c2[NORMAL_INDEX_MAP.get(s)!]++;
          for (let a = 0; a < NORMAL_COUNT; a++) {
            overlap += Math.min(c1[a], c2[a]);
          }
        }
      }
      return overlap;
    };

    const origBuckets = myDed.map((g) => g.subs);
    const perms: number[][] =
      myDed.length === 2
        ? [
            [0, 1],
            [1, 0],
          ]
        : [
            [0, 1, 2],
            [0, 2, 1],
            [1, 0, 2],
            [1, 2, 0],
            [2, 0, 1],
            [2, 1, 0],
          ];

    let bestPerm = perms[0];
    let bestScore = scoreAssignment(myDed, origBuckets);
    for (let p = 1; p < perms.length; p++) {
      const candidateBuckets = perms[p].map((i) => origBuckets[i]);
      const sc = scoreAssignment(myDed, candidateBuckets);
      if (sc > bestScore) {
        bestScore = sc;
        bestPerm = perms[p];
      }
    }
    for (let i = 0; i < myDed.length; i++) {
      myDed[i].subs = origBuckets[bestPerm[i]];
    }
  }

  // 3. 出力形式へ整形（兼用ギアを先頭、次に部位順）
  const sortedCandidates = [...best.gears].sort((a, b) => {
    const aShared = a.weaponIndices.length >= 2 ? 0 : 1;
    const bShared = b.weaponIndices.length >= 2 ? 0 : 1;
    if (aShared !== bShared) return aShared - bShared;
    if (b.weaponIndices.length !== a.weaponIndices.length) {
      return b.weaponIndices.length - a.weaponIndices.length;
    }
    if (SLOT_ORDER[a.slot] !== SLOT_ORDER[b.slot]) {
      return SLOT_ORDER[a.slot] - SLOT_ORDER[b.slot];
    }
    return a.weaponIndices[0] - b.weaponIndices[0];
  });

  const totalChunksNeeded = createEmptyChunkMap();
  let totalChunksNeededSum = 0;
  let sharedGearCount = 0;

  const physicalGears: SharedPhysicalGearPlan[] = sortedCandidates.map((cand, idx) => {
    const isShared = cand.weaponIndices.length >= 2;
    if (isShared) sharedGearCount++;

    const mainRecipe = cand.mainOwned
      ? {}
      : getMainChunkBreakdown(cand.main, 'rewrite_all');
    const mainChunkCost = cand.mainOwned
      ? 0
      : getMainChunkCostSum(cand.main, 'rewrite_all');

    const { breakdown: subChunksByAbility, sum: subChunkCost } =
      getSubChunkBreakdown(cand.subs);

    for (const [id, cost] of Object.entries(mainRecipe) as [
      NormalAbilityId,
      number,
    ][]) {
      totalChunksNeeded[id] += cost;
      totalChunksNeededSum += cost;
    }
    for (const [id, cost] of Object.entries(subChunksByAbility) as [
      NormalAbilityId,
      number,
    ][]) {
      totalChunksNeeded[id] += cost;
      totalChunksNeededSum += cost;
    }

    const { recommendedBrands, bestBrandScore } = evaluateBrandsForAbilities(
      cand.subs,
    );

    const usedByWeaponIds = cand.weaponIndices.map((w) => entries[w].id);
    const usedByWeaponLabels = cand.weaponIndices.map(
      (w) => entries[w].label.trim() || `ブキ #${w + 1}`,
    );

    return {
      id: `mw-gear-${idx + 1}`,
      slot: cand.slot,
      main: cand.main,
      mainOwned: cand.mainOwned,
      subs: cand.subs,
      usedByWeaponIds,
      usedByWeaponLabels,
      isShared,
      mainChunkCost,
      mainRecipe,
      subChunkCost,
      subChunksByAbility,
      totalChunkCost: mainChunkCost + subChunkCost,
      recommendedBrands,
      bestBrandScore,
    };
  });

  const { shortageChunks, totalShortageSum } = calculateShortage(
    totalChunksNeeded,
    inventory,
  );
  const individualGearCount = weaponCount * 3;
  const totalPhysicalGearCount = physicalGears.length;
  const nearMissHints = detectNearMissOverlaps(physicalGears);

  return {
    weapons: [...entries],
    physicalGears,
    sharedGearCount,
    totalPhysicalGearCount,
    individualGearCount,
    savedGearCount: individualGearCount - totalPhysicalGearCount,
    totalChunksNeeded,
    totalChunksNeededSum,
    individualRawChunksSum,
    individualOptimizedChunksSum,
    savedChunksVsRaw: Math.max(0, individualRawChunksSum - totalChunksNeededSum),
    savedChunksVsIndividualOptimal: Math.max(
      0,
      individualOptimizedChunksSum - totalChunksNeededSum,
    ),
    shortageChunks,
    totalShortageSum,
    nearMissHints,
    appliedAdjustments: [],
  };
}

// =========================================================================
// Lv.1〜Lv.3 使い回しアドバイザー（純粋関数群）
// =========================================================================

function cloneCompleteMultiWeaponEntries(
  entries: readonly CompleteMultiWeaponEntry[],
): CompleteMultiWeaponEntry[] {
  return entries.map((e) => ({
    id: e.id,
    label: e.label,
    ...(e.presetId !== undefined ? { presetId: e.presetId } : {}),
    ...(e.sourceSavedBuildId !== undefined
      ? { sourceSavedBuildId: e.sourceSavedBuildId }
      : {}),
    slots: {
      head: {
        main: e.slots.head.main,
        mainOwned: e.slots.head.mainOwned,
        subs: [
          { ...e.slots.head.subs[0] },
          { ...e.slots.head.subs[1] },
          { ...e.slots.head.subs[2] },
        ],
      },
      clothing: {
        main: e.slots.clothing.main,
        mainOwned: e.slots.clothing.mainOwned,
        subs: [
          { ...e.slots.clothing.subs[0] },
          { ...e.slots.clothing.subs[1] },
          { ...e.slots.clothing.subs[2] },
        ],
      },
      shoes: {
        main: e.slots.shoes.main,
        mainOwned: e.slots.shoes.mainOwned,
        subs: [
          { ...e.slots.shoes.subs[0] },
          { ...e.slots.shoes.subs[1] },
          { ...e.slots.shoes.subs[2] },
        ],
      },
    },
  }));
}

function isResultStrictlyBetter(
  candidate: MultiWeaponOptimizationResult,
  baseline: MultiWeaponOptimizationResult,
): boolean {
  if (candidate.totalChunksNeededSum !== baseline.totalChunksNeededSum) {
    return candidate.totalChunksNeededSum < baseline.totalChunksNeededSum;
  }
  if (candidate.totalPhysicalGearCount !== baseline.totalPhysicalGearCount) {
    return candidate.totalPhysicalGearCount < baseline.totalPhysicalGearCount;
  }
  return candidate.totalShortageSum < baseline.totalShortageSum;
}

function countPairwiseMainOverlaps(
  entries: readonly CompleteMultiWeaponEntry[],
): number {
  let score = 0;
  for (const slot of SLOTS) {
    for (let i = 0; i < entries.length; i++) {
      for (let j = i + 1; j < entries.length; j++) {
        if (entries[i].slots[slot].main === entries[j].slots[slot].main) {
          score++;
        }
      }
    }
  }
  return score;
}

function generateSlotPermutationsForWeapon(
  entry: CompleteMultiWeaponEntry,
): Array<{
  slots: Record<GearSlot, CompleteCustomGearSlotPlan>;
  swappedCount: number;
  swapPairs: Array<{ slotA: GearSlot; slotB: GearSlot; origA: AbilityId; origB: AbilityId }>;
}> {
  const swappable = SLOTS.filter((slot) => {
    const plan = entry.slots[slot];
    return !plan.mainOwned && ABILITY_MAP[plan.main].category === 'normal';
  });

  const base = {
    slots: entry.slots,
    swappedCount: 0,
    swapPairs: [] as Array<{
      slotA: GearSlot;
      slotB: GearSlot;
      origA: AbilityId;
      origB: AbilityId;
    }>,
  };

  if (swappable.length <= 1) {
    return [base];
  }

  const perms: GearSlot[][] = [];
  const buildPerms = (arr: GearSlot[], start: number) => {
    if (start === arr.length) {
      perms.push([...arr]);
      return;
    }
    for (let i = start; i < arr.length; i++) {
      [arr[start], arr[i]] = [arr[i], arr[start]];
      buildPerms(arr, start + 1);
      [arr[start], arr[i]] = [arr[i], arr[start]];
    }
  };
  buildPerms([...swappable], 0);

  const seenMainKeys = new Set<string>();
  const results: Array<{
    slots: Record<GearSlot, CompleteCustomGearSlotPlan>;
    swappedCount: number;
    swapPairs: Array<{ slotA: GearSlot; slotB: GearSlot; origA: AbilityId; origB: AbilityId }>;
  }> = [];

  for (const perm of perms) {
    const nextSlots: Record<GearSlot, CompleteCustomGearSlotPlan> = {
      head: entry.slots.head,
      clothing: entry.slots.clothing,
      shoes: entry.slots.shoes,
    };
    let moved = 0;
    for (let i = 0; i < swappable.length; i++) {
      const targetSlot = swappable[i];
      const sourceSlot = perm[i];
      if (targetSlot !== sourceSlot) moved++;
      nextSlots[targetSlot] = {
        ...entry.slots[targetSlot],
        main: entry.slots[sourceSlot].main,
      };
    }

    const key = `${nextSlots.head.main}|${nextSlots.clothing.main}|${nextSlots.shoes.main}`;
    if (seenMainKeys.has(key)) continue;
    seenMainKeys.add(key);

    // 変更された部位ペアを簡潔に記録
    const swapPairs: Array<{
      slotA: GearSlot;
      slotB: GearSlot;
      origA: AbilityId;
      origB: AbilityId;
    }> = [];
    if (moved === 2) {
      const changed = swappable.filter((s, idx) => s !== perm[idx]);
      if (changed.length === 2) {
        const [slotA, slotB] = changed;
        swapPairs.push({
          slotA,
          slotB,
          origA: entry.slots[slotA].main,
          origB: entry.slots[slotB].main,
        });
      }
    } else if (moved === 3) {
      swapPairs.push({
        slotA: swappable[0],
        slotB: swappable[1],
        origA: entry.slots[swappable[0]].main,
        origB: nextSlots[swappable[0]].main,
      });
      swapPairs.push({
        slotA: swappable[1],
        slotB: swappable[2],
        origA: entry.slots[swappable[1]].main,
        origB: nextSlots[swappable[1]].main,
      });
    }

    results.push({ slots: nextSlots, swappedCount: moved, swapPairs });
  }

  return results;
}

/**
 * Lv.1：通常メイン（かつ mainOwned === false）の部位スワップ（完全無劣化・0GP差）
 */
function applyLv1SlotSwaps(
  entries: readonly CompleteMultiWeaponEntry[],
  inventory?: ChunkInventory,
): {
  entries: CompleteMultiWeaponEntry[];
  result: MultiWeaponOptimizationResult;
  adjustments: MultiWeaponAdjustment[];
} {
  const baseEntries = cloneCompleteMultiWeaponEntries(entries);
  const baseResult = runCoreMultiWeaponOptimization(baseEntries, inventory);

  const perWeaponPerms = baseEntries.map((e) =>
    generateSlotPermutationsForWeapon(e),
  );
  const anySwappable = perWeaponPerms.some((p) => p.length > 1);
  if (!anySwappable) {
    return { entries: baseEntries, result: baseResult, adjustments: [] };
  }

  const candidateStates: Array<{
    entries: CompleteMultiWeaponEntry[];
    swapCount: number;
    overlapScore: number;
    weaponPerms: number[];
  }> = [];

  if (baseEntries.length === 2) {
    for (let p0 = 0; p0 < perWeaponPerms[0].length; p0++) {
      for (let p1 = 0; p1 < perWeaponPerms[1].length; p1++) {
        if (p0 === 0 && p1 === 0) continue;
        const next = [
          { ...baseEntries[0], slots: perWeaponPerms[0][p0].slots },
          { ...baseEntries[1], slots: perWeaponPerms[1][p1].slots },
        ];
        candidateStates.push({
          entries: next,
          swapCount:
            perWeaponPerms[0][p0].swappedCount + perWeaponPerms[1][p1].swappedCount,
          overlapScore: countPairwiseMainOverlaps(next),
          weaponPerms: [p0, p1],
        });
      }
    }
  } else {
    // 3〜4ブキは座標上昇法でメイン一致数最大化の候補を高速抽出
    const chosenIdx = baseEntries.map(() => 0);
    const current = [...baseEntries];
    for (let pass = 0; pass < 2; pass++) {
      for (let w = 0; w < baseEntries.length; w++) {
        let bestP = chosenIdx[w];
        let bestOverlap = countPairwiseMainOverlaps(current);
        for (let p = 0; p < perWeaponPerms[w].length; p++) {
          const prev = current[w];
          current[w] = { ...baseEntries[w], slots: perWeaponPerms[w][p].slots };
          const sc = countPairwiseMainOverlaps(current);
          if (sc > bestOverlap) {
            bestOverlap = sc;
            bestP = p;
          }
          current[w] = prev;
        }
        chosenIdx[w] = bestP;
        current[w] = { ...baseEntries[w], slots: perWeaponPerms[w][bestP].slots };
      }
    }
    const totalSwap = chosenIdx.reduce(
      (sum, p, w) => sum + perWeaponPerms[w][p].swappedCount,
      0,
    );
    if (totalSwap > 0) {
      candidateStates.push({
        entries: [...current],
        swapCount: totalSwap,
        overlapScore: countPairwiseMainOverlaps(current),
        weaponPerms: chosenIdx,
      });
    }
  }

  const baseOverlap = countPairwiseMainOverlaps(baseEntries);
  const topCandidates = candidateStates
    .filter((c) => c.overlapScore > baseOverlap)
    .sort((a, b) => b.overlapScore - a.overlapScore || a.swapCount - b.swapCount)
    .slice(0, 6);

  let bestEntries = baseEntries;
  let bestResult = baseResult;
  let bestWeaponPerms: number[] | null = null;
  let bestSwapCount = 0;

  for (const cand of topCandidates) {
    const res = runCoreMultiWeaponOptimization(cand.entries, inventory);
    if (
      isResultStrictlyBetter(res, bestResult) ||
      (res.totalChunksNeededSum === bestResult.totalChunksNeededSum &&
        res.totalPhysicalGearCount === bestResult.totalPhysicalGearCount &&
        res.totalShortageSum === bestResult.totalShortageSum &&
        bestWeaponPerms !== null &&
        cand.swapCount < bestSwapCount)
    ) {
      bestEntries = cand.entries;
      bestResult = res;
      bestWeaponPerms = cand.weaponPerms;
      bestSwapCount = cand.swapCount;
    }
  }

  if (!bestWeaponPerms) {
    return { entries: baseEntries, result: baseResult, adjustments: [] };
  }

  const savedChunks = Math.max(
    0,
    baseResult.totalChunksNeededSum - bestResult.totalChunksNeededSum,
  );
  const savedGears = Math.max(
    0,
    baseResult.totalPhysicalGearCount - bestResult.totalPhysicalGearCount,
  );

  const adjustments: MultiWeaponAdjustment[] = [];
  for (let w = 0; w < baseEntries.length; w++) {
    const permMeta = perWeaponPerms[w][bestWeaponPerms[w]];
    const weapon = baseEntries[w];
    const weaponLabel = weapon.label.trim() || `ブキ #${w + 1}`;
    for (const pair of permMeta.swapPairs) {
      const shortA = ABILITY_MAP[pair.origA].shortNameJa;
      const shortB = ABILITY_MAP[pair.origB].shortNameJa;
      adjustments.push({
        id: `lv1:${weapon.id}:${pair.slotA}:${pair.slotB}`,
        level: 'lv1_slot_swap',
        weaponId: weapon.id,
        weaponLabel,
        slot: pair.slotA,
        swapTargetSlot: pair.slotB,
        summaryText: `${weaponLabel}の通常メイン「${shortA}」(${SLOT_LABELS_JA[pair.slotA]})と「${shortB}」(${SLOT_LABELS_JA[pair.slotB]})を入替（性能そのまま）`,
        fromAbility: pair.origA,
        toAbility: pair.origB,
        estimatedSavedChunks: savedChunks,
        estimatedSavedGears: savedGears,
        rejectable: false,
      });
    }
  }

  const finalResult: MultiWeaponOptimizationResult = {
    ...bestResult,
    individualRawChunksSum: baseResult.individualRawChunksSum,
    individualOptimizedChunksSum: baseResult.individualOptimizedChunksSum,
    savedChunksVsRaw: Math.max(
      0,
      baseResult.individualRawChunksSum - bestResult.totalChunksNeededSum,
    ),
    savedChunksVsIndividualOptimal: Math.max(
      0,
      baseResult.individualOptimizedChunksSum - bestResult.totalChunksNeededSum,
    ),
    appliedAdjustments: adjustments,
  };

  return { entries: bestEntries, result: finalResult, adjustments };
}

function replaceSubAbilitiesInWeapon(
  entry: CompleteMultiWeaponEntry,
  replacements: ReadonlyArray<{ from: NormalAbilityId; to: NormalAbilityId }>,
): CompleteMultiWeaponEntry | null {
  const cloned = cloneCompleteMultiWeaponEntries([entry])[0];
  for (const rep of replacements) {
    let replaced = false;
    for (const slot of SLOTS) {
      for (let i = 0; i < 3; i++) {
        if (cloned.slots[slot].subs[i].abilityId === rep.from) {
          cloned.slots[slot].subs[i] = { abilityId: rep.to, owned: false };
          replaced = true;
          break;
        }
      }
      if (replaced) break;
    }
    if (!replaced) return null;
  }
  return cloned;
}

function getWeaponSubCountsMap(
  entry: CompleteMultiWeaponEntry,
): Map<NormalAbilityId, number> {
  const map = new Map<NormalAbilityId, number>();
  for (const slot of SLOTS) {
    for (const sub of entry.slots[slot].subs) {
      map.set(sub.abilityId, (map.get(sub.abilityId) ?? 0) + 1);
    }
  }
  return map;
}

/**
 * Lv.2：メイン1.0 ⇔ サブ0.3 の等価スワップ（ほぼ無劣化・1GP差）
 */
function applyLv2MainSubSwaps(
  startEntries: readonly CompleteMultiWeaponEntry[],
  startResult: MultiWeaponOptimizationResult,
  rejectedSet: ReadonlySet<string>,
  skippedRejectedMap: Map<string, MultiWeaponAdjustment>,
  inventory?: ChunkInventory,
): {
  entries: CompleteMultiWeaponEntry[];
  result: MultiWeaponOptimizationResult;
  adjustments: MultiWeaponAdjustment[];
} {
  let workingEntries = cloneCompleteMultiWeaponEntries(startEntries);
  let currentRes = startResult;
  const adjustments: MultiWeaponAdjustment[] = [];
  const usedWeaponSlots = new Set<string>();

  for (let iter = 0; iter < 4; iter++) {
    let bestCand: {
      nextEntries: CompleteMultiWeaponEntry[];
      nextRes: MultiWeaponOptimizationResult;
      adjustment: MultiWeaponAdjustment;
      savedChunks: number;
      savedGears: number;
      wsKey: string;
    } | null = null;

    for (let w = 0; w < workingEntries.length; w++) {
      const weapon = workingEntries[w];
      const weaponLabel = weapon.label.trim() || `ブキ #${w + 1}`;
      const subCounts = getWeaponSubCountsMap(weapon);

      for (const slot of SLOTS) {
        const wsKey = `${weapon.id}:${slot}`;
        if (usedWeaponSlots.has(wsKey)) continue;

        const plan = weapon.slots[slot];
        if (plan.mainOwned) continue;
        const mainB = plan.main;
        if (ABILITY_MAP[mainB].category !== 'normal') continue;
        const normalB = mainB as NormalAbilityId;

        // 他ブキの同部位にある通常メイン A を候補にする
        const targetMains = new Set<NormalAbilityId>();
        for (let other = 0; other < workingEntries.length; other++) {
          if (other === w) continue;
          const otherMain = workingEntries[other].slots[slot].main;
          if (
            otherMain !== normalB &&
            ABILITY_MAP[otherMain].category === 'normal'
          ) {
            targetMains.add(otherMain as NormalAbilityId);
          }
        }

        for (const mainA of targetMains) {
          if ((subCounts.get(mainA) ?? 0) < 3) continue;

          const adjId = `lv2:${weapon.id}:${slot}:${normalB}:${mainA}`;
          const updatedWeapon = replaceSubAbilitiesInWeapon(weapon, [
            { from: mainA, to: normalB },
            { from: mainA, to: normalB },
            { from: mainA, to: normalB },
          ]);
          if (!updatedWeapon) continue;
          updatedWeapon.slots[slot] = {
            ...updatedWeapon.slots[slot],
            main: mainA,
            mainOwned: false,
          };

          const nextEntries = workingEntries.map((e, idx) =>
            idx === w ? updatedWeapon : e,
          );
          const nextRes = runCoreMultiWeaponOptimization(nextEntries, inventory);
          const savedGears =
            currentRes.totalPhysicalGearCount - nextRes.totalPhysicalGearCount;
          const savedChunks =
            currentRes.totalChunksNeededSum - nextRes.totalChunksNeededSum;

          if (savedGears < 1 && savedChunks < 30) continue;

          const shortB = ABILITY_MAP[normalB].shortNameJa;
          const shortA = ABILITY_MAP[mainA].shortNameJa;
          const adjustment: MultiWeaponAdjustment = {
            id: adjId,
            level: 'lv2_main_sub_swap',
            weaponId: weapon.id,
            weaponLabel,
            slot,
            summaryText: `${weaponLabel}の${SLOT_LABELS_JA[slot]}メイン「${shortB}」とサブ「${shortA} 0.3」を等価入替`,
            fromAbility: normalB,
            toAbility: mainA,
            estimatedSavedChunks: Math.max(0, savedChunks),
            estimatedSavedGears: Math.max(0, savedGears),
            rejectable: true,
          };

          if (rejectedSet.has(adjId)) {
            if (!skippedRejectedMap.has(adjId)) {
              skippedRejectedMap.set(adjId, adjustment);
            }
            continue;
          }

          if (
            !bestCand ||
            savedChunks > bestCand.savedChunks ||
            (savedChunks === bestCand.savedChunks &&
              savedGears > bestCand.savedGears)
          ) {
            bestCand = {
              nextEntries,
              nextRes,
              adjustment,
              savedChunks,
              savedGears,
              wsKey,
            };
          }
        }
      }
    }

    if (!bestCand) break;
    workingEntries = bestCand.nextEntries;
    currentRes = bestCand.nextRes;
    adjustments.push(bestCand.adjustment);
    usedWeaponSlots.add(bestCand.wsKey);
  }

  return { entries: workingEntries, result: currentRes, adjustments };
}

/**
 * Lv.3：コア保護付きサブ1〜2枠の自動寄せ（1ブキ最大2枠・ギア-1かつかけら-30以上の高コスパのみ採用）
 */
function applyLv3SubAlignments(
  originalEntries: readonly CompleteMultiWeaponEntry[],
  startEntries: readonly CompleteMultiWeaponEntry[],
  startResult: MultiWeaponOptimizationResult,
  rejectedSet: ReadonlySet<string>,
  skippedRejectedMap: Map<string, MultiWeaponAdjustment>,
  inventory?: ChunkInventory,
): {
  entries: CompleteMultiWeaponEntry[];
  result: MultiWeaponOptimizationResult;
  adjustments: MultiWeaponAdjustment[];
} {
  // ガード1: 元構成からブキごとのコアパワー集合を算出（元サブ2枠以上 OR 元メインと同種）
  const coreByWeapon = new Map<string, Set<NormalAbilityId>>();
  for (const orig of originalEntries) {
    const core = new Set<NormalAbilityId>();
    const counts = getWeaponSubCountsMap(orig);
    for (const [abilityId, count] of counts.entries()) {
      if (count >= 2) core.add(abilityId);
    }
    for (const slot of SLOTS) {
      const m = orig.slots[slot].main;
      if (ABILITY_MAP[m].category === 'normal') {
        core.add(m as NormalAbilityId);
      }
    }
    coreByWeapon.set(orig.id, core);
  }

  let workingEntries = cloneCompleteMultiWeaponEntries(startEntries);
  let currentRes = startResult;
  const adjustments: MultiWeaponAdjustment[] = [];
  const lv3CountByWeapon = new Map<string, number>();
  const occCounter = new Map<string, number>();

  for (let iter = 0; iter < 6; iter++) {
    let bestCand: {
      nextEntries: CompleteMultiWeaponEntry[];
      nextRes: MultiWeaponOptimizationResult;
      newAdjustments: MultiWeaponAdjustment[];
      weaponId: string;
      diffCount: number;
      savedChunks: number;
      savedGears: number;
      occKeys: string[];
    } | null = null;

    const gears = currentRes.physicalGears;
    for (let i = 0; i < gears.length; i++) {
      const gearA = gears[i];
      for (let j = i + 1; j < gears.length; j++) {
        const gearB = gears[j];
        if (gearA.slot !== gearB.slot || gearA.main !== gearB.main) continue;

        const countA = new Int8Array(NORMAL_COUNT);
        const countB = new Int8Array(NORMAL_COUNT);
        for (const s of gearA.subs) countA[NORMAL_INDEX_MAP.get(s)!]++;
        for (const s of gearB.subs) countB[NORMAL_INDEX_MAP.get(s)!]++;

        const remA: NormalAbilityId[] = [];
        const remB: NormalAbilityId[] = [];
        for (let a = 0; a < NORMAL_COUNT; a++) {
          const common = Math.min(countA[a], countB[a]);
          for (let k = common; k < countA[a]; k++) remA.push(NORMAL_ABILITY_IDS[a]);
          for (let k = common; k < countB[a]; k++) remB.push(NORMAL_ABILITY_IDS[a]);
        }

        const d = remA.length;
        if (d !== 1 && d !== 2) continue;

        // 双方向（単体ギア側を相手ギアへ寄せる）を評価
        const directions: Array<{
          sourceGear: SharedPhysicalGearPlan;
          fromList: NormalAbilityId[];
          toList: NormalAbilityId[];
        }> = [
          { sourceGear: gearA, fromList: remA, toList: remB },
          { sourceGear: gearB, fromList: remB, toList: remA },
        ];

        for (const dir of directions) {
          if (dir.sourceGear.usedByWeaponIds.length !== 1) continue;
          const weaponId = dir.sourceGear.usedByWeaponIds[0];
          const wIdx = workingEntries.findIndex((e) => e.id === weaponId);
          if (wIdx === -1) continue;

          // ガード2: 1ブキあたり最大2枠まで
          const usedLv3 = lv3CountByWeapon.get(weaponId) ?? 0;
          if (usedLv3 + d > 2) continue;

          // ガード1: コアパワーは削る側から除外
          const coreSet = coreByWeapon.get(weaponId);
          if (dir.fromList.some((fromId) => coreSet?.has(fromId))) continue;

          const weapon = workingEntries[wIdx];
          const weaponLabel = weapon.label.trim() || `ブキ #${wIdx + 1}`;
          const pairs = dir.fromList.map((from, idx) => ({
            from,
            to: dir.toList[idx],
          }));

          const updatedWeapon = replaceSubAbilitiesInWeapon(weapon, pairs);
          if (!updatedWeapon) continue;

          const nextEntries = workingEntries.map((e, idx) =>
            idx === wIdx ? updatedWeapon : e,
          );
          const nextRes = runCoreMultiWeaponOptimization(nextEntries, inventory);
          const savedGears =
            currentRes.totalPhysicalGearCount - nextRes.totalPhysicalGearCount;
          const savedChunks =
            currentRes.totalChunksNeededSum - nextRes.totalChunksNeededSum;

          // ガード3: 物理ギア数-1以上 かつ 総必要かけら-30以上のみ採用
          if (savedGears < 1 || savedChunks < 30) continue;

          const localOcc = new Map<string, number>();
          const occKeys: string[] = [];
          const newAdjustments: MultiWeaponAdjustment[] = pairs.map((p) => {
            const baseKey = `${weaponId}:${p.from}:${p.to}`;
            const occ =
              (occCounter.get(baseKey) ?? 0) + (localOcc.get(baseKey) ?? 0) + 1;
            localOcc.set(baseKey, (localOcc.get(baseKey) ?? 0) + 1);
            occKeys.push(baseKey);
            const id = `lv3:${baseKey}:${occ}`;
            const shortFrom = ABILITY_MAP[p.from].shortNameJa;
            const shortTo = ABILITY_MAP[p.to].shortNameJa;
            return {
              id,
              level: 'lv3_sub_align',
              weaponId,
              weaponLabel,
              slot: dir.sourceGear.slot,
              summaryText: `${weaponLabel}のサブ「${shortFrom} 0.1」→「${shortTo} 0.1」に変更`,
              fromAbility: p.from,
              toAbility: p.to,
              estimatedSavedChunks: Math.round(savedChunks / d),
              estimatedSavedGears: savedGears,
              rejectable: true,
            };
          });

          const isAnyRejected = newAdjustments.some((a) => rejectedSet.has(a.id));
          if (isAnyRejected) {
            for (const adj of newAdjustments) {
              if (rejectedSet.has(adj.id) && !skippedRejectedMap.has(adj.id)) {
                skippedRejectedMap.set(adj.id, adj);
              }
            }
            continue;
          }

          const efficiency = savedChunks / d;
          const bestEfficiency = bestCand
            ? bestCand.savedChunks / bestCand.diffCount
            : -1;
          if (
            !bestCand ||
            efficiency > bestEfficiency ||
            (efficiency === bestEfficiency && savedGears > bestCand.savedGears) ||
            (efficiency === bestEfficiency &&
              savedGears === bestCand.savedGears &&
              d < bestCand.diffCount)
          ) {
            bestCand = {
              nextEntries,
              nextRes,
              newAdjustments,
              weaponId,
              diffCount: d,
              savedChunks,
              savedGears,
              occKeys,
            };
          }
        }
      }
    }

    if (!bestCand) break;
    workingEntries = bestCand.nextEntries;
    currentRes = bestCand.nextRes;
    adjustments.push(...bestCand.newAdjustments);
    lv3CountByWeapon.set(
      bestCand.weaponId,
      (lv3CountByWeapon.get(bestCand.weaponId) ?? 0) + bestCand.diffCount,
    );
    for (const k of bestCand.occKeys) {
      occCounter.set(k, (occCounter.get(k) ?? 0) + 1);
    }
  }

  return { entries: workingEntries, result: currentRes, adjustments };
}

/**
 * 2〜4ブキの要求スペック（3部位メイン＋サブ9枠マルチセット）を1枠も劣化させずに
 * 兼用ギアとサブ配置を最適化する純粋関数（Lv.1 通常メイン部位スワップ標準適用）
 * ガード: 2ブキ未満 または 未設定枠(null)がある場合は null を返す
 */
export function optimizeMultiWeaponBuild(
  entries: readonly MultiWeaponEntry[],
  inventory?: ChunkInventory,
): MultiWeaponOptimizationResult | null {
  if (!isMultiWeaponEntriesComplete(entries)) {
    return null;
  }
  return applyLv1SlotSwaps(entries, inventory).result;
}

/**
 * 「理想そのまま（strict: Lv.1適用）」と「使い回し優先（flexible: Lv.1＋Lv.2＋Lv.3）」
 * の2プランを比較算出する純粋関数（個別却下 rejectedAdjustmentIds 対応）
 */
export function evaluateMultiWeaponPlanComparison(
  entries: readonly MultiWeaponEntry[],
  inventory?: ChunkInventory,
  rejectedAdjustmentIds: readonly string[] = [],
): MultiWeaponPlanComparison | null {
  if (!isMultiWeaponEntriesComplete(entries)) {
    return null;
  }

  const lv1 = applyLv1SlotSwaps(entries, inventory);
  const strictResult = lv1.result;

  const rejectedSet = new Set(rejectedAdjustmentIds);
  const skippedRejectedMap = new Map<string, MultiWeaponAdjustment>();

  const lv2 = applyLv2MainSubSwaps(
    lv1.entries,
    strictResult,
    rejectedSet,
    skippedRejectedMap,
    inventory,
  );
  const lv3 = applyLv3SubAlignments(
    entries,
    lv2.entries,
    lv2.result,
    rejectedSet,
    skippedRejectedMap,
    inventory,
  );

  // 未却下時の参照パスから、連鎖的に消えた却下IDのメタデータも補完する
  if (rejectedSet.size > 0) {
    const missingRejectedIds = [...rejectedSet].filter(
      (id) => !skippedRejectedMap.has(id),
    );
    if (missingRejectedIds.length > 0) {
      const refEmpty = new Set<string>();
      const refMap = new Map<string, MultiWeaponAdjustment>();
      const refLv2 = applyLv2MainSubSwaps(
        lv1.entries,
        strictResult,
        refEmpty,
        refMap,
        inventory,
      );
      const refLv3 = applyLv3SubAlignments(
        entries,
        refLv2.entries,
        refLv2.result,
        refEmpty,
        refMap,
        inventory,
      );
      for (const adj of [...refLv2.adjustments, ...refLv3.adjustments]) {
        if (rejectedSet.has(adj.id) && !skippedRejectedMap.has(adj.id)) {
          skippedRejectedMap.set(adj.id, adj);
        }
      }
    }
  }

  const flexibleAdjustments: MultiWeaponAdjustment[] = [
    ...lv1.adjustments,
    ...lv2.adjustments,
    ...lv3.adjustments,
  ];

  const flexibleResult: MultiWeaponOptimizationResult = {
    ...lv3.result,
    individualRawChunksSum: strictResult.individualRawChunksSum,
    individualOptimizedChunksSum: strictResult.individualOptimizedChunksSum,
    savedChunksVsRaw: Math.max(
      0,
      strictResult.individualRawChunksSum - lv3.result.totalChunksNeededSum,
    ),
    savedChunksVsIndividualOptimal: Math.max(
      0,
      strictResult.individualOptimizedChunksSum - lv3.result.totalChunksNeededSum,
    ),
    appliedAdjustments: flexibleAdjustments,
  };

  const flexibleSavedGearsVsStrict = Math.max(
    0,
    strictResult.totalPhysicalGearCount - flexibleResult.totalPhysicalGearCount,
  );
  const flexibleSavedChunksVsStrict = Math.max(
    0,
    strictResult.totalChunksNeededSum - flexibleResult.totalChunksNeededSum,
  );

  const rejectedAdjustments = rejectedAdjustmentIds
    .map((id) => skippedRejectedMap.get(id))
    .filter((a): a is MultiWeaponAdjustment => a !== undefined);

  return {
    strictResult,
    flexibleResult,
    rejectedAdjustmentIds: rejectedAdjustments.map((a) => a.id),
    rejectedAdjustments,
    flexibleSavedGearsVsStrict,
    flexibleSavedChunksVsStrict,
    hasMeaningfulFlexibleGain:
      flexibleSavedGearsVsStrict > 0 || flexibleSavedChunksVsStrict > 0,
  };
}

/**
 * ギア1着のサブかけらについて、ブランド＋ドリンクで1〜2枠自然付与できた場合の圧縮後コスト目安を算出
 */
function buildPracticeTip(gear: SharedPhysicalGearPlan): string | null {
  if (gear.subChunkCost < 20 || gear.recommendedBrands.length === 0) {
    return null;
  }
  const topBrand = gear.recommendedBrands[0];
  // 各サブ枠のステップコスト（10 / 20 / 30）を降順で並べ、自然付与1枠・2枠で削れる上位コストを引く
  const stepCosts: number[] = [];
  const counts = new Map<NormalAbilityId, number>();
  for (const s of gear.subs) {
    const nextCount = (counts.get(s) ?? 0) + 1;
    counts.set(s, nextCount);
    stepCosts.push(nextCount * 10);
  }
  stepCosts.sort((a, b) => b - a);
  const afterOneNatural = Math.max(0, gear.subChunkCost - (stepCosts[0] ?? 10));
  const afterTwoNatural = Math.max(
    0,
    gear.subChunkCost - (stepCosts[0] ?? 10) - (stepCosts[1] ?? 10),
  );
  const rangeText =
    afterTwoNatural === afterOneNatural
      ? `${afterOneNatural}個`
      : `${afterTwoNatural}〜${afterOneNatural}個`;

  return `${topBrand.brandNameJa}＋ドリンクで1〜2枠自然につければ、かけら消費を ${gear.subChunkCost}個→${rangeText} に抑えられます`;
}

/**
 * 「まずこの1着から作る」優先順位ロードマップを算出する純粋関数
 * 優先順：① 使い回しブキ数が多い → ② 今すぐ作れる or ゲソタウンSS/S一致 → ③ 必要かけらが安い
 */
export function rankPhysicalGearsForCrafting(
  physicalGears: readonly SharedPhysicalGearPlan[],
  inventory?: ChunkInventory,
  highPriorityGearIds?: ReadonlySet<string>,
): CraftingRoadmapStep[] {
  const enriched = physicalGears.map((gear) => {
    const mergedNeeded = new Map<NormalAbilityId, number>();
    for (const [id, cost] of Object.entries(gear.mainRecipe) as [
      NormalAbilityId,
      number,
    ][]) {
      mergedNeeded.set(id, (mergedNeeded.get(id) ?? 0) + cost);
    }
    for (const [id, cost] of Object.entries(gear.subChunksByAbility) as [
      NormalAbilityId,
      number,
    ][]) {
      mergedNeeded.set(id, (mergedNeeded.get(id) ?? 0) + cost);
    }

    let canCraftNowWithInventory = true;
    for (const [id, cost] of mergedNeeded.entries()) {
      if ((inventory?.[id] ?? 0) < cost) {
        canCraftNowWithInventory = false;
        break;
      }
    }
    const isGesotownHot = highPriorityGearIds?.has(gear.id) ?? false;
    return { gear, canCraftNowWithInventory, isGesotownHot };
  });

  enriched.sort((a, b) => {
    if (b.gear.usedByWeaponIds.length !== a.gear.usedByWeaponIds.length) {
      return b.gear.usedByWeaponIds.length - a.gear.usedByWeaponIds.length;
    }
    const aReady = a.canCraftNowWithInventory || a.isGesotownHot ? 1 : 0;
    const bReady = b.canCraftNowWithInventory || b.isGesotownHot ? 1 : 0;
    if (bReady !== aReady) return bReady - aReady;
    if (a.gear.totalChunkCost !== b.gear.totalChunkCost) {
      return a.gear.totalChunkCost - b.gear.totalChunkCost;
    }
    return SLOT_ORDER[a.gear.slot] - SLOT_ORDER[b.gear.slot];
  });

  return enriched.map(({ gear, canCraftNowWithInventory, isGesotownHot }, idx) => {
    const weaponCount = gear.usedByWeaponIds.length;
    let priorityBadge: string;
    if (idx === 0 && gear.isShared) {
      priorityBadge = `最優先・${weaponCount}ブキ兼用`;
    } else if (gear.isShared) {
      priorityBadge = `${weaponCount}ブキ兼用`;
    } else if (isGesotownHot) {
      priorityBadge = 'ゲソタウン買い時';
    } else if (canCraftNowWithInventory) {
      priorityBadge = '今すぐ作れる';
    } else {
      priorityBadge = '専用仕上げ';
    }

    let priorityReason: string;
    if (gear.isShared && isGesotownHot) {
      priorityReason = `${weaponCount}ブキ兼用かつゲソタウンSS/S一致！今すぐ確保すると最もお得です`;
    } else if (gear.isShared && canCraftNowWithInventory) {
      priorityReason = `${weaponCount}ブキで使い回せて、手持ちかけらだけで今すぐ完成できます`;
    } else if (gear.isShared) {
      priorityReason = `${weaponCount}ブキで使い回せるため、先に作ると複数ブキが一気に戦力化します`;
    } else if (isGesotownHot) {
      priorityReason = 'ゲソタウンにSS/S一致あり！おカネで買えばかけらを節約できます';
    } else if (canCraftNowWithInventory) {
      priorityReason = '手持ちかけらだけで今すぐ完成できます';
    } else {
      priorityReason = `必要かけら ${gear.totalChunkCost}個で仕上げられる専用ギアです`;
    }

    return {
      stepNumber: idx + 1,
      gearId: gear.id,
      priorityBadge,
      priorityReason,
      canCraftNowWithInventory,
      practiceTip: buildPracticeTip(gear),
    };
  });
}

/**
 * 複数ブキ兼用最適化結果をゲソタウン照合用の PhysicalGearPlan[] へ変換する
 */
export function multiWeaponToPhysicalPlans(
  result: MultiWeaponOptimizationResult | null,
): PhysicalGearPlan[] {
  if (!result) return [];

  return result.physicalGears.map((gear) => {
    const chunkBreakdown: Partial<Record<NormalAbilityId, number>> = {
      ...gear.subChunksByAbility,
    };
    for (const [id, cost] of Object.entries(gear.mainRecipe) as [
      NormalAbilityId,
      number,
    ][]) {
      chunkBreakdown[id] = (chunkBreakdown[id] ?? 0) + cost;
    }

    return {
      id: gear.id,
      slot: gear.slot,
      main: gear.main,
      subs: gear.subs,
      usedByWeapons: gear.usedByWeaponIds,
      subChunkCost: gear.subChunkCost,
      mainChunkCost: gear.mainChunkCost,
      chunkBreakdown,
      recommendedBrands: gear.recommendedBrands,
      bestBrandScore: gear.bestBrandScore,
      needsMain: !gear.mainOwned,
    };
  });
}

function shortenWeaponLabelForGearName(label: string): string {
  const trimmed = label.trim();
  if (trimmed.length <= 6) return trimmed;
  return trimmed.slice(0, 6);
}

/**
 * 複数ブキ兼用で算出した最小物理ギア群を「自由ギア（FreeGearItem[]）」へ変換する
 */
export function multiWeaponToFreeGearItems(
  result: MultiWeaponOptimizationResult,
): CompleteFreeGearItem[] {
  return result.physicalGears.map((gear, idx) => {
    const mainShort = ABILITY_MAP[gear.main].shortNameJa;
    const rawLabel = gear.isShared
      ? `兼用(${gear.usedByWeaponLabels
          .map(shortenWeaponLabelForGearName)
          .join('・')}) ${mainShort}`
      : `${shortenWeaponLabelForGearName(gear.usedByWeaponLabels[0] ?? 'ブキ')} ${mainShort}`;

    return {
      id: `free-${idx + 1}`,
      slot: gear.slot,
      label: rawLabel.slice(0, 40),
      main: gear.main,
      mainOwned: gear.mainOwned,
      subs: [
        { abilityId: gear.subs[0], owned: false },
        { abilityId: gear.subs[1], owned: false },
        { abilityId: gear.subs[2], owned: false },
      ],
      created: false,
    };
  });
}
