import { ABILITY_MAP, NORMAL_ABILITY_IDS } from '../../data';
import type {
  AbilityId,
  ChunkInventory,
  CompleteFreeGearItem,
  CompleteMultiWeaponEntry,
  GearSlot,
  MultiWeaponEntry,
  MultiWeaponMissingEntry,
  MultiWeaponMissingSummary,
  MultiWeaponOptimizationResult,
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
 * 2〜4ブキの要求スペック（3部位メイン＋サブ9枠マルチセット）を1枠も劣化させずに
 * 兼用ギアとサブ配置を最適化する純粋関数
 * ガード: 2ブキ未満 または 未設定枠(null)がある場合は null を返す
 */
export function optimizeMultiWeaponBuild(
  entries: readonly MultiWeaponEntry[],
  inventory?: ChunkInventory,
): MultiWeaponOptimizationResult | null {
  if (!isMultiWeaponEntriesComplete(entries)) {
    return null;
  }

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
  };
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
