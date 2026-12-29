import { ABILITY_MAP, NORMAL_ABILITY_IDS, WEAPON_PRESETS } from '../../data';
import type {
  AbilityId,
  AcceptedNearMissOverride,
  ActionableNearMissCandidate,
  CompleteCustomGearSlotPlan,
  CompleteMultiWeaponEntry,
  CraftingRoadmapStep,
  CustomGearSlotPlan,
  GearSlot,
  MultiWeaponAdjustment,
  MultiWeaponEntry,
  MultiWeaponMissingEntry,
  MultiWeaponMissingSummary,
  MultiWeaponOptimizationResult,
  MultiWeaponPlanComparison,
  NearMissOverlapHint,
  NearMissSubSwap,
  NormalAbilityId,
  OwnedGearCandidate,
  OwnedGearMatchInfo,
  PhysicalGearPlan,
  SharedPhysicalGearPlan,
} from '../../types/gear';
import { evaluateBrandsForAbilities, getBestBrandScoreByIndices } from './brand';
import {
  createEmptyChunkMap,
  distributeSubsRoundRobin,
  getMainChunkBreakdown,
  getMainChunkCostSum,
  getSubChunkBreakdown,
  minBalancedSubCost,
  subCountToChunks,
} from './cost';

export const MIN_MULTI_WEAPONS = 1;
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
 * 1ブキの全12枠が設定済み（非 null）か判定する型ガード
 */
export function isMultiWeaponEntryComplete(
  entry: MultiWeaponEntry,
): entry is CompleteMultiWeaponEntry {
  return SLOTS.every((slot) => isCustomSlotComplete(entry.slots[slot]));
}

/**
 * ブキリストが 1〜4 件あり、すべてのブキの全12枠が設定済みか判定する型ガード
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
 * プリセットIDからブキエントリを生成する（全160ブキ対応）
 */
export function createMultiWeaponEntryFromPreset(
  presetId: string,
  id: string,
): CompleteMultiWeaponEntry {
  const preset =
    WEAPON_PRESETS.find((p) => p.id === presetId) ?? WEAPON_PRESETS[0];

  const flatSubs: NormalAbilityId[] = [];
  for (const abilityId of NORMAL_ABILITY_IDS) {
    const count = preset.subCounts[abilityId] ?? 0;
    for (let i = 0; i < count; i++) {
      flatSubs.push(abilityId);
    }
  }
  while (flatSubs.length < 9) {
    flatSubs.push('swim_speed_up');
  }

  const makeSlot = (
    slot: GearSlot,
    offset: number,
  ): CompleteCustomGearSlotPlan => ({
    main: preset.main[slot],
    mainOwned: true,
    subs: [
      { abilityId: flatSubs[offset], owned: false },
      { abilityId: flatSubs[offset + 1], owned: false },
      { abilityId: flatSubs[offset + 2], owned: false },
    ],
  });

  return {
    id,
    label: preset.weaponNameJa,
    presetId: preset.id,
    slots: {
      head: makeSlot('head', 0),
      clothing: makeSlot('clothing', 3),
      shoes: makeSlot('shoes', 6),
    },
  };
}

/**
 * 頭・服・足の全12枠が空欄（null）のカスタムブキエントリを生成する
 */
export function createEmptyMultiWeaponEntry(
  id: string,
  label = '',
): MultiWeaponEntry {
  const makeEmptySlot = (): CustomGearSlotPlan => ({
    main: null,
    mainOwned: false,
    subs: [
      { abilityId: null, owned: false },
      { abilityId: null, owned: false },
      { abilityId: null, owned: false },
    ],
  });
  return {
    id,
    label,
    slots: {
      head: makeEmptySlot(),
      clothing: makeEmptySlot(),
      shoes: makeEmptySlot(),
    },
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

  return {
    gears,
    totalChunksNeededSum,
    totalPhysicalGearCount: gears.length,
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
  ownedGearPool: readonly OwnedGearCandidate[] = [],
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
  let best = evaluateCandidateGears(baselineGears);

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

        const evaluated = evaluateCandidateGears(gears);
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
        // 同部位・同メインの手持ちギアとのサブ一致にも優先ボーナスを付与（自然な流用揃え）
        for (const owned of ownedGearPool) {
          if (owned.slot !== g.slot || owned.main !== g.main) continue;
          const c1 = new Int8Array(NORMAL_COUNT);
          const c2 = new Int8Array(NORMAL_COUNT);
          for (const s of b) c1[NORMAL_INDEX_MAP.get(s)!]++;
          for (const s of owned.subs) {
            if (s !== null) c2[NORMAL_INDEX_MAP.get(s)!]++;
          }
          let ownedOverlap = 0;
          for (let a = 0; a < NORMAL_COUNT; a++) {
            ownedOverlap += Math.min(c1[a], c2[a]);
          }
          overlap += ownedOverlap * 2;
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
    nearMissHints,
    appliedAdjustments: [],
    ownedGearReusedCount: 0,
    ownedGearExactReuseCount: 0,
    ownedGearSavedChunks: 0,
  };
}

// =========================================================================
// 手持ちギア：上書き差分コスト評価 ＆ 1対1厳密最小コストマッチング
// =========================================================================

export interface OwnedGearOverwriteEvaluation {
  matchType: 'exact_reuse' | 'partial_overwrite';
  keptSubs: NormalAbilityId[];
  addedSubs: NormalAbilityId[];
  diffSubCost: number;
  diffSubBreakdown: Partial<Record<NormalAbilityId, number>>;
  savedChunks: number;
}

/**
 * 物理ギア1着に対し、同部位・同メインの手持ちギア1着を流用（そのまま or 一部上書き）した場合の
 * スプラトゥーン3仕様に忠実な差分コストを算出する純粋関数
 * 節約額が0かつ追加コスト > 0（流用メリットなし）の場合は null を返す
 */
export function evaluateOwnedGearOverwriteCost(
  gear: Pick<SharedPhysicalGearPlan, 'slot' | 'main' | 'subs' | 'totalChunkCost'>,
  owned: OwnedGearCandidate,
): OwnedGearOverwriteEvaluation | null {
  if (gear.slot !== owned.slot || gear.main !== owned.main) {
    return null;
  }

  const targetCounts = new Int8Array(NORMAL_COUNT);
  const ownedCounts = new Int8Array(NORMAL_COUNT);
  for (const s of gear.subs) targetCounts[NORMAL_INDEX_MAP.get(s)!]++;
  for (const s of owned.subs) {
    if (s !== null) ownedCounts[NORMAL_INDEX_MAP.get(s)!]++;
  }

  const keptSubs: NormalAbilityId[] = [];
  const addedSubs: NormalAbilityId[] = [];
  const diffSubBreakdown: Partial<Record<NormalAbilityId, number>> = {};
  let diffSubCost = 0;

  for (let a = 0; a < NORMAL_COUNT; a++) {
    const t = targetCounts[a];
    if (t === 0) continue;
    const id = NORMAL_ABILITY_IDS[a];
    const kept = Math.min(t, ownedCounts[a]);
    const added = t - kept;
    for (let k = 0; k < kept; k++) keptSubs.push(id);
    for (let u = 0; u < added; u++) addedSubs.push(id);

    if (added > 0) {
      const cost = subCountToChunks(kept + added) - subCountToChunks(kept);
      diffSubBreakdown[id] = cost;
      diffSubCost += cost;
    }
  }

  const savedChunks = Math.max(0, gear.totalChunkCost - diffSubCost);
  if (diffSubCost > 0 && savedChunks === 0) {
    return null;
  }

  return {
    matchType: diffSubCost === 0 ? 'exact_reuse' : 'partial_overwrite',
    keptSubs,
    addedSubs,
    diffSubCost,
    diffSubBreakdown,
    savedChunks,
  };
}

/**
 * 物理ギア群と手持ちギア候補プールを厳密1対1マッチング（二重使用禁止）し、
 * かけら消費・不足数・おすすめブランドを流用後の実必要数へ再集計する純粋関数
 */
export function applyOwnedGearMatchingToResult(
  result: MultiWeaponOptimizationResult,
  ownedGearPool: readonly OwnedGearCandidate[],
): MultiWeaponOptimizationResult {
  if (ownedGearPool.length === 0 || result.physicalGears.length === 0) {
    return result;
  }

  // (slot, main) ごとに物理ギアのインデックスをグループ化
  const gearGroups = new Map<string, number[]>();
  for (let i = 0; i < result.physicalGears.length; i++) {
    const g = result.physicalGears[i];
    const key = `${g.slot}|${g.main}`;
    const list = gearGroups.get(key);
    if (list) list.push(i);
    else gearGroups.set(key, [i]);
  }

  const matchedByGearIdx = new Map<
    number,
    { owned: OwnedGearCandidate; evalRes: OwnedGearOverwriteEvaluation }
  >();

  for (const [, gearIndices] of gearGroups.entries()) {
    const firstGear = result.physicalGears[gearIndices[0]];
    const groupOwned = ownedGearPool
      .map((owned, poolOrder) => ({ owned, poolOrder }))
      .filter(
        ({ owned }) =>
          owned.slot === firstGear.slot && owned.main === firstGear.main,
      );
    if (groupOwned.length === 0) continue;

    // 各物理ギアに対し上位 gearIndices.length 件の候補だけを抽出（1対1最適解を保証しつつ高速化）
    const perGearCandidates = gearIndices.map((gIdx) => {
      const gear = result.physicalGears[gIdx];
      const cands: Array<{
        ownedIdx: number;
        owned: OwnedGearCandidate;
        evalRes: OwnedGearOverwriteEvaluation;
      }> = [];
      for (let oi = 0; oi < groupOwned.length; oi++) {
        const evalRes = evaluateOwnedGearOverwriteCost(gear, groupOwned[oi].owned);
        if (evalRes) {
          cands.push({ ownedIdx: oi, owned: groupOwned[oi].owned, evalRes });
        }
      }
      cands.sort(
        (a, b) =>
          b.evalRes.savedChunks - a.evalRes.savedChunks ||
          a.evalRes.diffSubCost - b.evalRes.diffSubCost ||
          a.ownedIdx - b.ownedIdx,
      );
      return cands.slice(0, gearIndices.length);
    });

    const usedOwned = new Set<number>();
    const currentChoice: Array<
      { ownedIdx: number; owned: OwnedGearCandidate; evalRes: OwnedGearOverwriteEvaluation } | null
    > = new Array(gearIndices.length).fill(null);

    let bestChoice: typeof currentChoice = [...currentChoice];
    let bestSaved = 0;
    let bestExactCount = 0;

    const searchAssign = (pos: number, accSaved: number, accExact: number) => {
      if (pos === gearIndices.length) {
        if (
          accSaved > bestSaved ||
          (accSaved === bestSaved && accExact > bestExactCount)
        ) {
          bestSaved = accSaved;
          bestExactCount = accExact;
          bestChoice = [...currentChoice];
        }
        return;
      }

      // 候補に割り当てる枝
      for (const cand of perGearCandidates[pos]) {
        if (usedOwned.has(cand.ownedIdx)) continue;
        usedOwned.add(cand.ownedIdx);
        currentChoice[pos] = cand;
        searchAssign(
          pos + 1,
          accSaved + cand.evalRes.savedChunks,
          accExact + (cand.evalRes.matchType === 'exact_reuse' ? 1 : 0),
        );
        currentChoice[pos] = null;
        usedOwned.delete(cand.ownedIdx);
      }

      // 未割当の枝
      currentChoice[pos] = null;
      searchAssign(pos + 1, accSaved, accExact);
    };

    searchAssign(0, 0, 0);

    for (let pos = 0; pos < gearIndices.length; pos++) {
      const chosen = bestChoice[pos];
      if (chosen) {
        matchedByGearIdx.set(gearIndices[pos], {
          owned: chosen.owned,
          evalRes: chosen.evalRes,
        });
      }
    }
  }

  if (matchedByGearIdx.size === 0) {
    return result;
  }

  const totalChunksNeeded = createEmptyChunkMap();
  let totalChunksNeededSum = 0;
  let ownedGearReusedCount = 0;
  let ownedGearExactReuseCount = 0;
  let ownedGearSavedChunks = 0;

  const updatedGears: SharedPhysicalGearPlan[] = result.physicalGears.map(
    (gear, idx) => {
      const matched = matchedByGearIdx.get(idx);
      if (!matched) {
        for (const [id, cost] of Object.entries(gear.mainRecipe) as [
          NormalAbilityId,
          number,
        ][]) {
          totalChunksNeeded[id] += cost;
          totalChunksNeededSum += cost;
        }
        for (const [id, cost] of Object.entries(gear.subChunksByAbility) as [
          NormalAbilityId,
          number,
        ][]) {
          totalChunksNeeded[id] += cost;
          totalChunksNeededSum += cost;
        }
        return gear;
      }

      const { owned, evalRes } = matched;
      ownedGearReusedCount++;
      if (evalRes.matchType === 'exact_reuse') ownedGearExactReuseCount++;
      ownedGearSavedChunks += evalRes.savedChunks;

      for (const [id, cost] of Object.entries(evalRes.diffSubBreakdown) as [
        NormalAbilityId,
        number,
      ][]) {
        totalChunksNeeded[id] += cost;
        totalChunksNeededSum += cost;
      }

      // 追加が必要なサブのみでおすすめブランドを再算出（exact_reuse なら []）
      const { recommendedBrands, bestBrandScore } = evaluateBrandsForAbilities(
        evalRes.addedSubs,
      );

      const ownedGearMatch: OwnedGearMatchInfo = {
        ownedGearId: owned.id,
        ownedGearLabel: owned.label,
        matchType: evalRes.matchType,
        keptSubs: evalRes.keptSubs,
        addedSubs: evalRes.addedSubs,
        savedChunksByOwnedGear: evalRes.savedChunks,
      };

      return {
        ...gear,
        mainOwned: true,
        mainChunkCost: 0,
        mainRecipe: {},
        subChunkCost: evalRes.diffSubCost,
        subChunksByAbility: evalRes.diffSubBreakdown,
        totalChunkCost: evalRes.diffSubCost,
        recommendedBrands,
        bestBrandScore,
        ownedGearMatch,
      };
    },
  );

  return {
    ...result,
    physicalGears: updatedGears,
    totalChunksNeeded,
    totalChunksNeededSum,
    savedChunksVsRaw: Math.max(
      0,
      result.individualRawChunksSum - totalChunksNeededSum,
    ),
    savedChunksVsIndividualOptimal: Math.max(
      0,
      result.individualOptimizedChunksSum - totalChunksNeededSum,
    ),
    ownedGearReusedCount,
    ownedGearExactReuseCount,
    ownedGearSavedChunks,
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
  return candidate.totalPhysicalGearCount < baseline.totalPhysicalGearCount;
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
  ownedGearPool: readonly OwnedGearCandidate[] = [],
): {
  entries: CompleteMultiWeaponEntry[];
  result: MultiWeaponOptimizationResult;
  adjustments: MultiWeaponAdjustment[];
} {
  const baseEntries = cloneCompleteMultiWeaponEntries(entries);
  const baseResult = runCoreMultiWeaponOptimization(baseEntries, ownedGearPool);

  if (baseEntries.length < 2) {
    return { entries: baseEntries, result: baseResult, adjustments: [] };
  }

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
    const res = runCoreMultiWeaponOptimization(cand.entries, ownedGearPool);
    if (
      isResultStrictlyBetter(res, bestResult) ||
      (res.totalChunksNeededSum === bestResult.totalChunksNeededSum &&
        res.totalPhysicalGearCount === bestResult.totalPhysicalGearCount &&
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
): {
  entries: CompleteMultiWeaponEntry[];
  result: MultiWeaponOptimizationResult;
  adjustments: MultiWeaponAdjustment[];
} {
  let workingEntries = cloneCompleteMultiWeaponEntries(startEntries);
  if (workingEntries.length < 2) {
    return { entries: workingEntries, result: startResult, adjustments: [] };
  }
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
          const nextRes = runCoreMultiWeaponOptimization(nextEntries);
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

interface OriginalWeaponProfile {
  origSubCounts: Map<NormalAbilityId, number>;
  origNormalMains: Set<NormalAbilityId>;
}

function buildOriginalWeaponProfiles(
  originalEntries: readonly CompleteMultiWeaponEntry[],
): Map<string, OriginalWeaponProfile> {
  const map = new Map<string, OriginalWeaponProfile>();
  for (const orig of originalEntries) {
    const origSubCounts = getWeaponSubCountsMap(orig);
    const origNormalMains = new Set<NormalAbilityId>();
    for (const slot of SLOTS) {
      const m = orig.slots[slot].main;
      if (ABILITY_MAP[m].category === 'normal') {
        origNormalMains.add(m as NormalAbilityId);
      }
    }
    map.set(orig.id, { origSubCounts, origNormalMains });
  }
  return map;
}

/**
 * 残存ありの複数積み1枠調整を許可しつつ、元2枠以上の完全消滅（0枠化）を禁止する判定ヘルパー
 */
function checkRemovalLegality(
  profile: OriginalWeaponProfile | undefined,
  currentCounts: ReadonlyMap<NormalAbilityId, number>,
  fromList: readonly NormalAbilityId[],
): {
  legal: boolean;
  touchesMultiStack: boolean;
  perItemMultiStack: boolean[];
} {
  const removeTotals = new Map<NormalAbilityId, number>();
  for (const id of fromList) {
    removeTotals.set(id, (removeTotals.get(id) ?? 0) + 1);
  }

  for (const [id, remQty] of removeTotals.entries()) {
    const currQty = currentCounts.get(id) ?? 0;
    if (currQty < remQty) {
      return { legal: false, touchesMultiStack: true, perItemMultiStack: [] };
    }
    const origQty = profile?.origSubCounts.get(id) ?? 0;
    const hasNormalMain = profile?.origNormalMains.has(id) ?? false;
    // 元サブ2枠以上積んでいたのに0枠へ完全消滅させる変更は禁止（メインに同種がある場合は残存扱い）
    if (origQty >= 2 && !hasNormalMain && currQty - remQty <= 0) {
      return { legal: false, touchesMultiStack: true, perItemMultiStack: [] };
    }
  }

  const perItemMultiStack = fromList.map((id) => {
    const origQty = profile?.origSubCounts.get(id) ?? 0;
    const hasNormalMain = profile?.origNormalMains.has(id) ?? false;
    return origQty >= 2 || hasNormalMain;
  });

  return {
    legal: true,
    touchesMultiStack: perItemMultiStack.some(Boolean),
    perItemMultiStack,
  };
}

interface SwapProposal {
  slot: GearSlot;
  main: AbilityId;
  weaponId: string;
  partnerWeaponIds: string[];
  pairs: Array<{ from: NormalAbilityId; to: NormalAbilityId }>;
  touchesMultiStack: boolean;
  perPairMultiStack: boolean[];
}

/**
 * 同部位・同メインで別ギアになったペアから、
 * ① 物理ギア3枠の直接差分 と ② ブキ全体9枠を横断した共通部分ベース の両方で1〜2枠入れ替え候補を生成する
 */
function generateNearMissSwapProposals(
  physicalGears: readonly SharedPhysicalGearPlan[],
  workingEntries: readonly CompleteMultiWeaponEntry[],
  profiles: ReadonlyMap<string, OriginalWeaponProfile>,
): SwapProposal[] {
  const proposals: SwapProposal[] = [];
  const seenKeys = new Set<string>();
  const weaponById = new Map(workingEntries.map((e) => [e.id, e]));
  const weaponCountsById = new Map(
    workingEntries.map((e) => [e.id, getWeaponSubCountsMap(e)]),
  );

  const pushProposal = (
    slot: GearSlot,
    main: AbilityId,
    weaponId: string,
    partnerWeaponIds: string[],
    pairs: Array<{ from: NormalAbilityId; to: NormalAbilityId }>,
  ) => {
    if (pairs.length !== 1 && pairs.length !== 2) return;
    if (pairs.some((p) => p.from === p.to)) return;
    const currCounts = weaponCountsById.get(weaponId);
    if (!currCounts) return;
    const legality = checkRemovalLegality(
      profiles.get(weaponId),
      currCounts,
      pairs.map((p) => p.from),
    );
    if (!legality.legal) return;

    const sortedPairsKey = [...pairs]
      .map((p) => `${p.from}>${p.to}`)
      .sort()
      .join(',');
    const dedupeKey = `${slot}|${main}|${weaponId}|${sortedPairsKey}`;
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);

    proposals.push({
      slot,
      main,
      weaponId,
      partnerWeaponIds,
      pairs,
      touchesMultiStack: legality.touchesMultiStack,
      perPairMultiStack: legality.perItemMultiStack,
    });
  };

  /**
   * 対象ブキの9枠から、指定の必要サブ(neededSubs)を得るための「削る側」候補を優先順位付きで選ぶ
   * 優先：相手と被っていない Tier1(0.1) → 相手と被っていない Tier2(複数積み残存あり) → その他
   */
  const buildRemovableFromCandidates = (
    weaponId: string,
    avoidSet: ReadonlySet<NormalAbilityId>,
    needCount: 1 | 2,
  ): NormalAbilityId[][] => {
    const currCounts = weaponCountsById.get(weaponId);
    if (!currCounts) return [];
    const profile = profiles.get(weaponId);

    const scored: Array<{ id: NormalAbilityId; score: number }> = [];
    for (const [id, qty] of currCounts.entries()) {
      if (qty <= 0) continue;
      const origQty = profile?.origSubCounts.get(id) ?? 0;
      const hasMain = profile?.origNormalMains.has(id) ?? false;
      const isMulti = origQty >= 2 || hasMain;
      const avoided = avoidSet.has(id);
      // 削れる個数上限（元2枠以上＆メイン無しの完全消滅を防ぐ）
      const maxRemovable =
        origQty >= 2 && !hasMain ? Math.max(0, qty - 1) : qty;
      if (maxRemovable <= 0) continue;
      const baseScore = (avoided ? 10 : 0) + (isMulti ? 2 : 0);
      scored.push({ id, score: baseScore });
      if (needCount === 2 && maxRemovable >= 2) {
        scored.push({ id, score: baseScore + 1 });
      }
    }
    scored.sort((a, b) => a.score - b.score || a.id.localeCompare(b.id));
    const top = scored.slice(0, 6);

    if (needCount === 1) {
      return top.slice(0, 4).map((x) => [x.id]);
    }
    const combos: NormalAbilityId[][] = [];
    for (let a = 0; a < top.length && combos.length < 4; a++) {
      for (let b = a + 1; b < top.length && combos.length < 4; b++) {
        combos.push([top[a].id, top[b].id]);
      }
    }
    return combos;
  };

  for (let i = 0; i < physicalGears.length; i++) {
    const gearA = physicalGears[i];
    for (let j = i + 1; j < physicalGears.length; j++) {
      const gearB = physicalGears[j];
      if (gearA.slot !== gearB.slot || gearA.main !== gearB.main) continue;

      // ① 物理ギア3枠同士の直接差分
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

      if (remA.length === 1 || remA.length === 2) {
        if (gearA.usedByWeaponIds.length === 1) {
          pushProposal(
            gearA.slot,
            gearA.main,
            gearA.usedByWeaponIds[0],
            gearB.usedByWeaponIds,
            remA.map((from, idx) => ({ from, to: remB[idx] })),
          );
        }
        if (gearB.usedByWeaponIds.length === 1) {
          pushProposal(
            gearB.slot,
            gearB.main,
            gearB.usedByWeaponIds[0],
            gearA.usedByWeaponIds,
            remB.map((from, idx) => ({ from, to: remA[idx] })),
          );
        }
      }

      // ② ブキ全体9枠を横断した共通部分ベースの候補生成
      const crossDirections: Array<{
        sourceGear: SharedPhysicalGearPlan;
        targetGear: SharedPhysicalGearPlan;
      }> = [
        { sourceGear: gearA, targetGear: gearB },
        { sourceGear: gearB, targetGear: gearA },
      ];

      for (const { sourceGear, targetGear } of crossDirections) {
        if (sourceGear.usedByWeaponIds.length !== 1) continue;
        const srcWeaponId = sourceGear.usedByWeaponIds[0];
        const srcCounts = weaponCountsById.get(srcWeaponId);
        if (!srcCounts || !weaponById.has(srcWeaponId)) continue;

        // 相手ギアの3サブのうち、自ブキ9枠に足りていないサブを抽出
        const targetSubCounts = new Map<NormalAbilityId, number>();
        for (const s of targetGear.subs) {
          targetSubCounts.set(s, (targetSubCounts.get(s) ?? 0) + 1);
        }
        const missingForTargetGear: NormalAbilityId[] = [];
        for (const [subId, need] of targetSubCounts.entries()) {
          const have = srcCounts.get(subId) ?? 0;
          for (let k = have; k < need; k++) {
            missingForTargetGear.push(subId);
          }
        }

        if (
          missingForTargetGear.length === 1 ||
          missingForTargetGear.length === 2
        ) {
          const avoidSet = new Set<NormalAbilityId>(targetGear.subs);
          const fromCombos = buildRemovableFromCandidates(
            srcWeaponId,
            avoidSet,
            missingForTargetGear.length as 1 | 2,
          );
          for (const froms of fromCombos) {
            pushProposal(
              sourceGear.slot,
              sourceGear.main,
              srcWeaponId,
              targetGear.usedByWeaponIds,
              froms.map((from, idx) => ({
                from,
                to: missingForTargetGear[idx],
              })),
            );
          }
        }

        // 相手も単体ブキなら、両ブキの9枠全体の共通部分を確認して不足1〜2枠を補う候補も追加
        if (targetGear.usedByWeaponIds.length === 1) {
          const tgtWeaponId = targetGear.usedByWeaponIds[0];
          const tgtCounts = weaponCountsById.get(tgtWeaponId);
          if (!tgtCounts) continue;

          let common9 = 0;
          const surplusTgt: NormalAbilityId[] = [];
          const commonSet = new Set<NormalAbilityId>();
          for (const id of NORMAL_ABILITY_IDS) {
            const cSrc = srcCounts.get(id) ?? 0;
            const cTgt = tgtCounts.get(id) ?? 0;
            const c = Math.min(cSrc, cTgt);
            common9 += c;
            if (c > 0) commonSet.add(id);
            for (let k = c; k < cTgt; k++) {
              surplusTgt.push(id);
            }
          }

          if (common9 === 1 || common9 === 2) {
            const neededCount = (3 - common9) as 1 | 2;
            const uniqueSurplus = [...new Set(surplusTgt)].slice(0, 3);
            const toCombos: NormalAbilityId[][] =
              neededCount === 1
                ? uniqueSurplus.map((x) => [x])
                : uniqueSurplus.length >= 2
                  ? [[uniqueSurplus[0], uniqueSurplus[1]]]
                  : surplusTgt.length >= 2
                    ? [[surplusTgt[0], surplusTgt[1]]]
                    : [];

            const fromCombos = buildRemovableFromCandidates(
              srcWeaponId,
              commonSet,
              neededCount,
            );
            for (const tos of toCombos) {
              for (const froms of fromCombos.slice(0, 2)) {
                pushProposal(
                  sourceGear.slot,
                  sourceGear.main,
                  srcWeaponId,
                  targetGear.usedByWeaponIds,
                  froms.map((from, idx) => ({ from, to: tos[idx] })),
                );
              }
            }
          }
        }
      }
    }
  }

  // Tier 1（0.1枠調整）・入れ替え枠数小を優先して並べる
  proposals.sort(
    (a, b) =>
      Number(a.touchesMultiStack) - Number(b.touchesMultiStack) ||
      a.pairs.length - b.pairs.length,
  );
  return proposals;
}

/**
 * Lv.3：残存あり複数積み1枠調整＆ブキ全体9枠横断対応の自動寄せ
 * - 1ブキあたり最大2枠（手動適用分含む）
 * - 元2枠以上の完全消滅（0枠化）は禁止
 * - コスパ基準：ギア-1以上かつかけら-10以上、またはギア同数でかけら-30以上
 * - 同ギア削減数なら Tier 1（0.1枠調整）を Tier 2（複数積み1枠調整）より優先
 */
function applyLv3SubAlignments(
  originalEntries: readonly CompleteMultiWeaponEntry[],
  startEntries: readonly CompleteMultiWeaponEntry[],
  startResult: MultiWeaponOptimizationResult,
  rejectedSet: ReadonlySet<string>,
  skippedRejectedMap: Map<string, MultiWeaponAdjustment>,
  ownedGearPool: readonly OwnedGearCandidate[] = [],
  initialUsedByWeapon?: ReadonlyMap<string, number>,
): {
  entries: CompleteMultiWeaponEntry[];
  result: MultiWeaponOptimizationResult;
  adjustments: MultiWeaponAdjustment[];
} {
  if (startEntries.length < 2) {
    return {
      entries: cloneCompleteMultiWeaponEntries(startEntries),
      result: startResult,
      adjustments: [],
    };
  }

  const profiles = buildOriginalWeaponProfiles(originalEntries);

  let workingEntries = cloneCompleteMultiWeaponEntries(startEntries);
  let currentRes = startResult;
  const adjustments: MultiWeaponAdjustment[] = [];
  const lv3CountByWeapon = new Map<string, number>(
    initialUsedByWeapon ? [...initialUsedByWeapon.entries()] : [],
  );
  const occCounter = new Map<string, number>();

  for (let iter = 0; iter < 4; iter++) {
    let bestCand: {
      nextEntries: CompleteMultiWeaponEntry[];
      nextRes: MultiWeaponOptimizationResult;
      newAdjustments: MultiWeaponAdjustment[];
      weaponId: string;
      diffCount: number;
      touchesMultiStack: boolean;
      savedChunks: number;
      savedGears: number;
      occKeys: string[];
    } | null = null;

    const proposals = generateNearMissSwapProposals(
      currentRes.physicalGears,
      workingEntries,
      profiles,
    );

    let simsInIter = 0;
    const MAX_LV3_SIMS_PER_ITER = startEntries.length >= 4 ? 8 : 12;

    for (const prop of proposals) {
      if (simsInIter >= MAX_LV3_SIMS_PER_ITER) break;
      const d = prop.pairs.length;
      const usedLv3 = lv3CountByWeapon.get(prop.weaponId) ?? 0;
      if (usedLv3 + d > 2) continue;

      const wIdx = workingEntries.findIndex((e) => e.id === prop.weaponId);
      if (wIdx === -1) continue;

      const weapon = workingEntries[wIdx];
      const weaponLabel = weapon.label.trim() || `ブキ #${wIdx + 1}`;
      const updatedWeapon = replaceSubAbilitiesInWeapon(weapon, prop.pairs);
      if (!updatedWeapon) continue;

      simsInIter++;
      const nextEntries = workingEntries.map((e, idx) =>
        idx === wIdx ? updatedWeapon : e,
      );
      const nextRes = runCoreMultiWeaponOptimization(nextEntries, ownedGearPool);
      const savedGears =
        currentRes.totalPhysicalGearCount - nextRes.totalPhysicalGearCount;
      const savedChunks =
        currentRes.totalChunksNeededSum - nextRes.totalChunksNeededSum;

      // コスパ基準：ギア-1以上＆かけら-10以上、またはギア同数でかけら-30以上
      const meetsThreshold =
        (savedGears >= 1 && savedChunks >= 10) ||
        (savedGears === 0 && savedChunks >= 30);
      if (!meetsThreshold) continue;

      const localOcc = new Map<string, number>();
      const occKeys: string[] = [];
      const newAdjustments: MultiWeaponAdjustment[] = prop.pairs.map((p, idx) => {
        const baseKey = `${prop.weaponId}:${p.from}:${p.to}`;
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
          weaponId: prop.weaponId,
          weaponLabel,
          slot: prop.slot,
          summaryText: `${weaponLabel}のサブ「${shortFrom} 0.1」→「${shortTo} 0.1」に変更`,
          fromAbility: p.from,
          toAbility: p.to,
          estimatedSavedChunks: Math.round(savedChunks / d),
          estimatedSavedGears: savedGears,
          rejectable: true,
          touchesMultiStack: prop.perPairMultiStack[idx],
          source: 'auto',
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

      const isBetterCandidate = (): boolean => {
        if (!bestCand) return true;
        if (savedGears !== bestCand.savedGears) {
          return savedGears > bestCand.savedGears;
        }
        // 同じギア数削減なら Tier 1（0.1枠調整）を Tier 2（複数積み1枠調整）より優先
        if (prop.touchesMultiStack !== bestCand.touchesMultiStack) {
          return !prop.touchesMultiStack;
        }
        const eff = savedChunks / d;
        const bestEff = bestCand.savedChunks / bestCand.diffCount;
        if (eff !== bestEff) return eff > bestEff;
        if (savedChunks !== bestCand.savedChunks) {
          return savedChunks > bestCand.savedChunks;
        }
        return d < bestCand.diffCount;
      };

      if (isBetterCandidate()) {
        bestCand = {
          nextEntries,
          nextRes,
          newAdjustments,
          weaponId: prop.weaponId,
          diffCount: d,
          touchesMultiStack: prop.touchesMultiStack,
          savedChunks,
          savedGears,
          occKeys,
        };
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
 * Lv.4：手持ちギアへ1枠寄せて追加0個で無料流用する（コア保護＋Lv.3合算で1ブキ最大2枠＋10個以上節約）
 */
function applyLv4OwnedGearAlignments(
  originalEntries: readonly CompleteMultiWeaponEntry[],
  startEntries: readonly CompleteMultiWeaponEntry[],
  startCoreResult: MultiWeaponOptimizationResult,
  lv3Adjustments: readonly MultiWeaponAdjustment[],
  ownedGearPool: readonly OwnedGearCandidate[],
  rejectedSet: ReadonlySet<string>,
  skippedRejectedMap: Map<string, MultiWeaponAdjustment>,
): {
  entries: CompleteMultiWeaponEntry[];
  matchedResult: MultiWeaponOptimizationResult;
  adjustments: MultiWeaponAdjustment[];
} {
  if (ownedGearPool.length === 0) {
    return {
      entries: cloneCompleteMultiWeaponEntries(startEntries),
      matchedResult: startCoreResult,
      adjustments: [],
    };
  }

  // コア保護マップ（Lv.3と同一基準：元サブ2枠以上 OR 元メインと同種）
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

  // 1ブキあたり変更枠数（Lv.3 + Lv.4 合計 <= 2）
  const changeCountByWeapon = new Map<string, number>();
  for (const adj of lv3Adjustments) {
    changeCountByWeapon.set(
      adj.weaponId,
      (changeCountByWeapon.get(adj.weaponId) ?? 0) + 1,
    );
  }

  let workingEntries = cloneCompleteMultiWeaponEntries(startEntries);
  let currentMatched = applyOwnedGearMatchingToResult(
    startCoreResult,
    ownedGearPool,
  );
  const adjustments: MultiWeaponAdjustment[] = [];

  for (let iter = 0; iter < 4; iter++) {
    let bestCand: {
      nextEntries: CompleteMultiWeaponEntry[];
      nextMatched: MultiWeaponOptimizationResult;
      adjustment: MultiWeaponAdjustment;
      affectedWeaponIds: string[];
      savedChunks: number;
    } | null = null;

    for (const gear of currentMatched.physicalGears) {
      if (gear.ownedGearMatch?.matchType === 'exact_reuse') continue;

      for (const owned of ownedGearPool) {
        if (owned.slot !== gear.slot || owned.main !== gear.main) continue;
        // サブ3枠すべて埋まっている手持ちギアのみ対象
        if (owned.subs.some((s) => s === null)) continue;
        const ownedSubs = owned.subs as [
          NormalAbilityId,
          NormalAbilityId,
          NormalAbilityId,
        ];

        // 2枠一致・1枠だけ異なるかチェック
        const countT = new Int8Array(NORMAL_COUNT);
        const countH = new Int8Array(NORMAL_COUNT);
        for (const s of gear.subs) countT[NORMAL_INDEX_MAP.get(s)!]++;
        for (const s of ownedSubs) countH[NORMAL_INDEX_MAP.get(s)!]++;

        const remT: NormalAbilityId[] = [];
        const remH: NormalAbilityId[] = [];
        for (let a = 0; a < NORMAL_COUNT; a++) {
          const common = Math.min(countT[a], countH[a]);
          for (let k = common; k < countT[a]; k++) remT.push(NORMAL_ABILITY_IDS[a]);
          for (let k = common; k < countH[a]; k++) remH.push(NORMAL_ABILITY_IDS[a]);
        }
        if (remT.length !== 1 || remH.length !== 1) continue;

        const fromAbility = remT[0];
        const toAbility = remH[0];
        if (fromAbility === toAbility) continue;

        // 使用するすべてのブキでコア保護＆変更枠上限（Lv.3+Lv.4 <= 2）をチェック
        let allowed = true;
        for (const wId of gear.usedByWeaponIds) {
          if (coreByWeapon.get(wId)?.has(fromAbility)) {
            allowed = false;
            break;
          }
          if ((changeCountByWeapon.get(wId) ?? 0) + 1 > 2) {
            allowed = false;
            break;
          }
        }
        if (!allowed) continue;

        const adjId = `lv4:${owned.id}:${gear.slot}:${fromAbility}:${toAbility}:${gear.usedByWeaponIds.join('+')}`;

        // 該当ギアを使用するすべてのブキのサブから fromAbility 1枠を toAbility へ寄せる
        const nextEntries = cloneCompleteMultiWeaponEntries(workingEntries);
        let replaceOk = true;
        for (const wId of gear.usedByWeaponIds) {
          const wIdx = nextEntries.findIndex((e) => e.id === wId);
          if (wIdx === -1) {
            replaceOk = false;
            break;
          }
          const updated = replaceSubAbilitiesInWeapon(nextEntries[wIdx], [
            { from: fromAbility, to: toAbility },
          ]);
          if (!updated) {
            replaceOk = false;
            break;
          }
          nextEntries[wIdx] = updated;
        }
        if (!replaceOk) continue;

        const nextCore = runCoreMultiWeaponOptimization(
          nextEntries,
          ownedGearPool,
        );
        const nextMatched = applyOwnedGearMatchingToResult(
          nextCore,
          ownedGearPool,
        );

        // 手持ちギアが実際に exact_reuse（追加0個）としてマッチし、総かけらが10個以上減ること
        const achievedExact = nextMatched.physicalGears.some(
          (ng) =>
            ng.ownedGearMatch?.ownedGearId === owned.id &&
            ng.ownedGearMatch.matchType === 'exact_reuse',
        );
        if (!achievedExact) continue;

        const savedChunks =
          currentMatched.totalChunksNeededSum - nextMatched.totalChunksNeededSum;
        if (savedChunks < 10) continue;

        const savedGears = Math.max(
          0,
          currentMatched.totalPhysicalGearCount - nextMatched.totalPhysicalGearCount,
        );
        const shortFrom = ABILITY_MAP[fromAbility].shortNameJa;
        const shortTo = ABILITY_MAP[toAbility].shortNameJa;

        const adjustment: MultiWeaponAdjustment = {
          id: adjId,
          level: 'lv4_owned_gear_align',
          weaponId: gear.usedByWeaponIds[0],
          weaponLabel: gear.usedByWeaponLabels.join('・'),
          slot: gear.slot,
          summaryText: `持ってるギア「${owned.label}」に1枠寄せ（${shortFrom} 0.1 → ${shortTo} 0.1）で追加0個で流用`,
          fromAbility,
          toAbility,
          estimatedSavedChunks: savedChunks,
          estimatedSavedGears: savedGears,
          rejectable: true,
        };

        if (rejectedSet.has(adjId)) {
          if (!skippedRejectedMap.has(adjId)) {
            skippedRejectedMap.set(adjId, adjustment);
          }
          continue;
        }

        if (!bestCand || savedChunks > bestCand.savedChunks) {
          bestCand = {
            nextEntries,
            nextMatched,
            adjustment,
            affectedWeaponIds: [...gear.usedByWeaponIds],
            savedChunks,
          };
        }
      }
    }

    if (!bestCand) break;
    workingEntries = bestCand.nextEntries;
    currentMatched = bestCand.nextMatched;
    adjustments.push(bestCand.adjustment);
    for (const wId of bestCand.affectedWeaponIds) {
      changeCountByWeapon.set(wId, (changeCountByWeapon.get(wId) ?? 0) + 1);
    }
  }

  return { entries: workingEntries, matchedResult: currentMatched, adjustments };
}

/**
 * 1〜4ブキの要求スペック（3部位メイン＋サブ9枠マルチセット）を1枠も劣化させずに
 * 最安分散・兼用ギア・持ってるギア1対1流用を最適化する純粋関数
 * ガード: 0ブキ または 未設定枠(null)がある場合は null を返す
 */
export function optimizeMultiWeaponBuild(
  entries: readonly MultiWeaponEntry[],
  ownedGearPool: readonly OwnedGearCandidate[] = [],
): MultiWeaponOptimizationResult | null {
  if (!isMultiWeaponEntriesComplete(entries)) {
    return null;
  }
  const lv1 = applyLv1SlotSwaps(entries, ownedGearPool);
  return applyOwnedGearMatchingToResult(lv1.result, ownedGearPool);
}

/**
 * ActionableNearMissCandidate を非破壊オーバーレイ（AcceptedNearMissOverride）へ変換する純粋ヘルパー
 */
export function overrideFromNearMissCandidate(
  candidate: ActionableNearMissCandidate,
): AcceptedNearMissOverride {
  return {
    id: candidate.id,
    slot: candidate.slot,
    main: candidate.main,
    weaponLabels: [...candidate.weaponLabels],
    swaps: candidate.swaps.map((s) => ({ ...s })),
    summaryText: candidate.summaryText,
  };
}

function runFlexiblePipeline(
  originalEntries: readonly CompleteMultiWeaponEntry[],
  strictResult: MultiWeaponOptimizationResult,
  ownedGearPool: readonly OwnedGearCandidate[],
  rejectedSet: ReadonlySet<string>,
  skippedRejectedMap: Map<string, MultiWeaponAdjustment>,
  acceptedNearMissOverrides: readonly AcceptedNearMissOverride[],
): {
  flexibleResult: MultiWeaponOptimizationResult;
  workingEntries: CompleteMultiWeaponEntry[];
  appliedManualOverrides: AcceptedNearMissOverride[];
} {
  // 1. 手動ニアミスオーバーレイを元構成のクローンへ非破壊適用
  const baseEntries = cloneCompleteMultiWeaponEntries(originalEntries);
  const appliedManualOverrides: AcceptedNearMissOverride[] = [];
  const manualAdjustments: MultiWeaponAdjustment[] = [];
  const manualUsedByWeapon = new Map<string, number>();

  for (const ov of acceptedNearMissOverrides) {
    const tentative = cloneCompleteMultiWeaponEntries(baseEntries);
    let allOk = true;
    for (const swap of ov.swaps) {
      const wIdx = tentative.findIndex((e) => e.id === swap.weaponId);
      if (wIdx === -1) {
        allOk = false;
        break;
      }
      const updated = replaceSubAbilitiesInWeapon(tentative[wIdx], [
        { from: swap.fromAbility, to: swap.toAbility },
      ]);
      if (!updated) {
        allOk = false;
        break;
      }
      tentative[wIdx] = updated;
    }
    if (!allOk) continue;

    for (let i = 0; i < baseEntries.length; i++) {
      baseEntries[i] = tentative[i];
    }
    appliedManualOverrides.push(ov);
    for (const swap of ov.swaps) {
      manualUsedByWeapon.set(
        swap.weaponId,
        (manualUsedByWeapon.get(swap.weaponId) ?? 0) + 1,
      );
    }
    const firstSwap = ov.swaps[0];
    if (firstSwap) {
      manualAdjustments.push({
        id: ov.id,
        level: 'lv3_sub_align',
        weaponId: firstSwap.weaponId,
        weaponLabel: ov.weaponLabels.join('・'),
        slot: ov.slot,
        summaryText: ov.summaryText,
        fromAbility: firstSwap.fromAbility,
        toAbility: firstSwap.toAbility,
        estimatedSavedChunks: 0,
        estimatedSavedGears: 0,
        rejectable: true,
        touchesMultiStack: ov.swaps.some((s) => s.touchesMultiStack),
        source: 'manual_near_miss',
      });
    }
  }

  const lv1 = applyLv1SlotSwaps(baseEntries, ownedGearPool);
  const lv2 = applyLv2MainSubSwaps(
    lv1.entries,
    lv1.result,
    rejectedSet,
    skippedRejectedMap,
  );
  const lv3 = applyLv3SubAlignments(
    originalEntries,
    lv2.entries,
    lv2.result,
    rejectedSet,
    skippedRejectedMap,
    ownedGearPool,
    manualUsedByWeapon,
  );
  const lv4 = applyLv4OwnedGearAlignments(
    originalEntries,
    lv3.entries,
    lv3.result,
    lv3.adjustments,
    ownedGearPool,
    rejectedSet,
    skippedRejectedMap,
  );

  const flexibleAdjustments: MultiWeaponAdjustment[] = [
    ...manualAdjustments,
    ...lv1.adjustments.map((a) => ({ ...a, source: 'auto' as const })),
    ...lv2.adjustments.map((a) => ({ ...a, source: 'auto' as const })),
    ...lv3.adjustments,
    ...lv4.adjustments.map((a) => ({ ...a, source: 'auto' as const })),
  ];

  const flexibleResult: MultiWeaponOptimizationResult = {
    ...lv4.matchedResult,
    individualRawChunksSum: strictResult.individualRawChunksSum,
    individualOptimizedChunksSum: strictResult.individualOptimizedChunksSum,
    savedChunksVsRaw: Math.max(
      0,
      strictResult.individualRawChunksSum - lv4.matchedResult.totalChunksNeededSum,
    ),
    savedChunksVsIndividualOptimal: Math.max(
      0,
      strictResult.individualOptimizedChunksSum -
        lv4.matchedResult.totalChunksNeededSum,
    ),
    appliedAdjustments: flexibleAdjustments,
  };

  return {
    flexibleResult,
    workingEntries: lv4.entries,
    appliedManualOverrides,
  };
}

/**
 * 現在の flexibleResult を基準に、さらに1〜2枠のサブ入れ替えで実測1ギア以上削減できる
 * 「あと少しで兼用できる候補」を抽出する（全件実測シミュレーション・最大5件）
 */
function evaluateActionableNearMissCandidates(
  originalEntries: readonly CompleteMultiWeaponEntry[],
  strictResult: MultiWeaponOptimizationResult,
  currentFlexibleResult: MultiWeaponOptimizationResult,
  currentWorkingEntries: readonly CompleteMultiWeaponEntry[],
  ownedGearPool: readonly OwnedGearCandidate[],
  rejectedSet: ReadonlySet<string>,
  appliedManualOverrides: readonly AcceptedNearMissOverride[],
): ActionableNearMissCandidate[] {
  if (originalEntries.length < 2) return [];

  const profiles = buildOriginalWeaponProfiles(originalEntries);
  const appliedIds = new Set(appliedManualOverrides.map((o) => o.id));
  const weaponLabelById = new Map(
    originalEntries.map((e, idx) => [e.id, e.label.trim() || `ブキ #${idx + 1}`]),
  );

  const proposals = generateNearMissSwapProposals(
    currentFlexibleResult.physicalGears,
    currentWorkingEntries,
    profiles,
  );

  const beforeGearCount = currentFlexibleResult.totalPhysicalGearCount;
  const beforeChunksSum = currentFlexibleResult.totalChunksNeededSum;

  interface PrefilteredCand {
    override: AcceptedNearMissOverride;
    weaponIds: string[];
    touchesMultiStack: boolean;
    estSavedGears: number;
    estSavedChunks: number;
    groupKey: string;
  }

  const prefiltered: PrefilteredCand[] = [];
  let simCount = 0;
  const MAX_PREFILTER_SIMS = 14;

  for (const prop of proposals) {
    if (simCount >= MAX_PREFILTER_SIMS) break;
    const wIdx = currentWorkingEntries.findIndex((e) => e.id === prop.weaponId);
    if (wIdx === -1) continue;

    const sortedPairKey = [...prop.pairs]
      .map((p) => `${p.from}>${p.to}`)
      .sort()
      .join(',');
    const candId = `nm:${prop.slot}:${prop.main}:${prop.weaponId}:${sortedPairKey}`;
    if (appliedIds.has(candId)) continue;

    const updatedWeapon = replaceSubAbilitiesInWeapon(
      currentWorkingEntries[wIdx],
      prop.pairs,
    );
    if (!updatedWeapon) continue;

    simCount++;
    const nextEntries = currentWorkingEntries.map((e, idx) =>
      idx === wIdx ? updatedWeapon : e,
    );
    const fastRes = applyOwnedGearMatchingToResult(
      runCoreMultiWeaponOptimization(nextEntries, ownedGearPool),
      ownedGearPool,
    );

    const estSavedGears = beforeGearCount - fastRes.totalPhysicalGearCount;
    const estSavedChunks = beforeChunksSum - fastRes.totalChunksNeededSum;
    if (estSavedGears < 1 || estSavedChunks < 0) continue;

    const wLabel = weaponLabelById.get(prop.weaponId) ?? prop.weaponId;
    const allWeaponIds = [
      prop.weaponId,
      ...prop.partnerWeaponIds.filter((id) => id !== prop.weaponId),
    ];
    const allWeaponLabels = allWeaponIds.map(
      (id) => weaponLabelById.get(id) ?? id,
    );
    const swaps: NearMissSubSwap[] = prop.pairs.map((p, idx) => ({
      weaponId: prop.weaponId,
      weaponLabel: wLabel,
      fromAbility: p.from,
      toAbility: p.to,
      touchesMultiStack: prop.perPairMultiStack[idx],
    }));

    const swapDesc = swaps
      .map(
        (s) =>
          `${ABILITY_MAP[s.fromAbility].shortNameJa}→${ABILITY_MAP[s.toAbility].shortNameJa}`,
      )
      .join('・');
    const summaryText = `${wLabel}のサブ「${swapDesc}」に入れ替えて${SLOT_LABELS_JA[prop.slot]}を兼用`;

    const groupKey = `${prop.slot}|${prop.main}|${[...allWeaponIds].sort().join(',')}`;

    prefiltered.push({
      override: {
        id: candId,
        slot: prop.slot,
        main: prop.main,
        weaponLabels: allWeaponLabels,
        swaps,
        summaryText,
      },
      weaponIds: allWeaponIds,
      touchesMultiStack: prop.touchesMultiStack,
      estSavedGears,
      estSavedChunks,
      groupKey,
    });
  }

  if (prefiltered.length === 0) return [];

  // 優先順位でソートし、同一 (slot, main, weaponIds) グループは上位1〜2件に絞る
  prefiltered.sort(
    (a, b) =>
      b.estSavedGears - a.estSavedGears ||
      b.estSavedChunks - a.estSavedChunks ||
      a.override.swaps.length - b.override.swaps.length ||
      Number(a.touchesMultiStack) - Number(b.touchesMultiStack),
  );

  const maxPerGroup = originalEntries.length >= 3 ? 1 : 2;
  const maxShortlisted = originalEntries.length >= 4 ? 3 : 4;
  const perGroupCount = new Map<string, number>();
  const shortlisted: PrefilteredCand[] = [];
  for (const item of prefiltered) {
    const cnt = perGroupCount.get(item.groupKey) ?? 0;
    if (cnt >= maxPerGroup) continue;
    perGroupCount.set(item.groupKey, cnt + 1);
    shortlisted.push(item);
    if (shortlisted.length >= maxShortlisted) break;
  }

  // 上位候補を実パイプラインで精密実測（ボタン押下後の結果と100%完全一致させる）
  const verified: ActionableNearMissCandidate[] = [];
  for (const item of shortlisted) {
    const { flexibleResult: simFlex } = runFlexiblePipeline(
      originalEntries,
      strictResult,
      ownedGearPool,
      rejectedSet,
      new Map(),
      [...appliedManualOverrides, item.override],
    );

    const afterGearCount = simFlex.totalPhysicalGearCount;
    const afterChunksSum = simFlex.totalChunksNeededSum;
    const savedGears = beforeGearCount - afterGearCount;
    const savedChunks = beforeChunksSum - afterChunksSum;
    if (savedGears < 1 || savedChunks < 0) continue;

    verified.push({
      id: item.override.id,
      slot: item.override.slot,
      main: item.override.main,
      weaponIds: item.weaponIds,
      weaponLabels: item.override.weaponLabels,
      swaps: item.override.swaps,
      touchesMultiStack: item.touchesMultiStack,
      beforeGearCount,
      afterGearCount,
      savedGears,
      beforeChunksSum,
      afterChunksSum,
      savedChunks,
      summaryText: item.override.summaryText,
    });
  }

  verified.sort(
    (a, b) =>
      b.savedGears - a.savedGears ||
      b.savedChunks - a.savedChunks ||
      a.swaps.length - b.swaps.length ||
      Number(a.touchesMultiStack) - Number(b.touchesMultiStack),
  );

  return verified.slice(0, MAX_NEAR_MISS_HINTS);
}

/**
 * 「理想のまま作る（strict: Lv.1＋持ってるギア1対1流用）」と
 * 「少し調整して安くする（flexible: 非破壊オーバーレイ＋Lv.1〜Lv.4）」
 * の2プランと実測値つきニアミス追加候補を比較算出する純粋関数（1〜4ブキ統一）
 */
export function evaluateMultiWeaponPlanComparison(
  entries: readonly MultiWeaponEntry[],
  ownedGearPool: readonly OwnedGearCandidate[] = [],
  rejectedAdjustmentIds: readonly string[] = [],
  acceptedNearMissOverrides: readonly AcceptedNearMissOverride[] = [],
): MultiWeaponPlanComparison | null {
  if (!isMultiWeaponEntriesComplete(entries)) {
    return null;
  }

  const lv1Strict = applyLv1SlotSwaps(entries, ownedGearPool);
  const strictResult = applyOwnedGearMatchingToResult(
    lv1Strict.result,
    ownedGearPool,
  );

  const rejectedSet = new Set(rejectedAdjustmentIds);
  const skippedRejectedMap = new Map<string, MultiWeaponAdjustment>();

  const { flexibleResult, workingEntries, appliedManualOverrides } =
    runFlexiblePipeline(
      entries,
      strictResult,
      ownedGearPool,
      rejectedSet,
      skippedRejectedMap,
      acceptedNearMissOverrides,
    );

  // 未却下時の参照パスから、連鎖的に消えた却下IDのメタデータも補完する
  if (rejectedSet.size > 0) {
    const missingRejectedIds = [...rejectedSet].filter(
      (id) => !skippedRejectedMap.has(id),
    );
    if (missingRejectedIds.length > 0) {
      const refPipe = runFlexiblePipeline(
        entries,
        strictResult,
        ownedGearPool,
        new Set<string>(),
        new Map<string, MultiWeaponAdjustment>(),
        acceptedNearMissOverrides,
      );
      for (const adj of refPipe.flexibleResult.appliedAdjustments) {
        if (rejectedSet.has(adj.id) && !skippedRejectedMap.has(adj.id)) {
          skippedRejectedMap.set(adj.id, adj);
        }
      }
    }
  }

  const actionableNearMissCandidates = evaluateActionableNearMissCandidates(
    entries,
    strictResult,
    flexibleResult,
    workingEntries,
    ownedGearPool,
    rejectedSet,
    appliedManualOverrides,
  );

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
    actionableNearMissCandidates,
    appliedManualOverrides,
  };
}

/**
 * ギア1着の追加サブかけらについて、ブランド＋ドリンクで1〜2枠自然付与できた場合の圧縮後コスト目安を算出
 */
function buildPracticeTip(gear: SharedPhysicalGearPlan): string | null {
  if (
    gear.ownedGearMatch?.matchType === 'exact_reuse' ||
    gear.subChunkCost < 20 ||
    gear.recommendedBrands.length === 0
  ) {
    return null;
  }
  const topBrand = gear.recommendedBrands[0];
  const stepCosts: number[] = [];
  const counts = new Map<NormalAbilityId, number>();

  if (gear.ownedGearMatch) {
    for (const s of gear.ownedGearMatch.keptSubs) {
      counts.set(s, (counts.get(s) ?? 0) + 1);
    }
    for (const s of gear.ownedGearMatch.addedSubs) {
      const nextCount = (counts.get(s) ?? 0) + 1;
      counts.set(s, nextCount);
      stepCosts.push(nextCount * 10);
    }
  } else {
    for (const s of gear.subs) {
      const nextCount = (counts.get(s) ?? 0) + 1;
      counts.set(s, nextCount);
      stepCosts.push(nextCount * 10);
    }
  }

  stepCosts.sort((a, b) => b - a);
  const afterOneNatural = Math.max(0, gear.subChunkCost - (stepCosts[0] ?? 10));
  const afterTwoNatural =
    stepCosts.length >= 2
      ? Math.max(
          0,
          gear.subChunkCost - (stepCosts[0] ?? 10) - (stepCosts[1] ?? 10),
        )
      : afterOneNatural;
  const rangeText =
    afterTwoNatural === afterOneNatural
      ? `${afterOneNatural}個`
      : `${afterTwoNatural}〜${afterOneNatural}個`;

  return `${topBrand.brandNameJa}＋ドリンクで1〜2枠自然につければ、かけら消費を ${gear.subChunkCost}個→${rangeText} に抑えられます`;
}

/**
 * 「まずこの1着から作る」優先順位ロードマップを算出する純粋関数
 * - exact_reuse（持ってるギアそのまま・追加0個）は stepNumber: 0（準備OK）として分離
 * - 作業が必要なギア（partial_overwrite / 新規）に STEP 1〜 を採番
 *   優先順：① 使い回しブキ数が多い → ② 持ってるギア一部上書き優先 → ③ ゲソタウンSS/S一致 → ④ 必要かけらが安い
 */
export function rankPhysicalGearsForCrafting(
  physicalGears: readonly SharedPhysicalGearPlan[],
  highPriorityGearIds?: ReadonlySet<string>,
): CraftingRoadmapStep[] {
  const exactReuseGears: SharedPhysicalGearPlan[] = [];
  const workGears: SharedPhysicalGearPlan[] = [];

  for (const gear of physicalGears) {
    if (gear.ownedGearMatch?.matchType === 'exact_reuse') {
      exactReuseGears.push(gear);
    } else {
      workGears.push(gear);
    }
  }

  const enrichedWork = workGears.map((gear) => {
    const isGesotownHot = highPriorityGearIds?.has(gear.id) ?? false;
    const isPartialOverwrite =
      gear.ownedGearMatch?.matchType === 'partial_overwrite';
    return { gear, isGesotownHot, isPartialOverwrite };
  });

  enrichedWork.sort((a, b) => {
    if (b.gear.usedByWeaponIds.length !== a.gear.usedByWeaponIds.length) {
      return b.gear.usedByWeaponIds.length - a.gear.usedByWeaponIds.length;
    }
    if (Number(b.isPartialOverwrite) !== Number(a.isPartialOverwrite)) {
      return Number(b.isPartialOverwrite) - Number(a.isPartialOverwrite);
    }
    if (Number(b.isGesotownHot) !== Number(a.isGesotownHot)) {
      return Number(b.isGesotownHot) - Number(a.isGesotownHot);
    }
    if (a.gear.totalChunkCost !== b.gear.totalChunkCost) {
      return a.gear.totalChunkCost - b.gear.totalChunkCost;
    }
    return SLOT_ORDER[a.gear.slot] - SLOT_ORDER[b.gear.slot];
  });

  const workSteps: CraftingRoadmapStep[] = enrichedWork.map(
    ({ gear, isGesotownHot, isPartialOverwrite }, idx) => {
      const weaponCount = gear.usedByWeaponIds.length;
      const ownedMatch = gear.ownedGearMatch;
      let priorityBadge: string;
      if (isPartialOverwrite) {
        priorityBadge = `持ってるギア流用・残り${gear.totalChunkCost}個`;
      } else if (idx === 0 && gear.isShared) {
        priorityBadge = `最優先・${weaponCount}ブキ兼用`;
      } else if (gear.isShared) {
        priorityBadge = `${weaponCount}ブキ兼用`;
      } else if (isGesotownHot) {
        priorityBadge = 'ゲソタウン買い時';
      } else {
        priorityBadge = idx === 0 ? 'まずこの1着' : '仕上げギア';
      }

      let priorityReason: string;
      if (isPartialOverwrite && ownedMatch) {
        priorityReason = `持ってるギア「${ownedMatch.ownedGearLabel}」をベースに上書きすればすぐ完成します`;
      } else if (gear.isShared && isGesotownHot) {
        priorityReason = `${weaponCount}ブキ兼用かつゲソタウンSS/S一致！今すぐ確保すると最もお得です`;
      } else if (gear.isShared) {
        priorityReason = `${weaponCount}ブキで使い回せるため、先に作ると複数ブキが一気に戦力化します`;
      } else if (isGesotownHot) {
        priorityReason = 'ゲソタウンにSS/S一致あり！おカネで買えばかけらを節約できます';
      } else {
        priorityReason = `必要かけら ${gear.totalChunkCost}個で仕上げられます`;
      }

      return {
        stepNumber: idx + 1,
        gearId: gear.id,
        priorityBadge,
        priorityReason,
        practiceTip: buildPracticeTip(gear),
      };
    },
  );

  const exactSteps: CraftingRoadmapStep[] = exactReuseGears.map((gear) => ({
    stepNumber: 0,
    gearId: gear.id,
    priorityBadge: '準備OK・持ってるギア流用',
    priorityReason: `持ってるギア「${gear.ownedGearMatch?.ownedGearLabel ?? ''}」をそのまま使い回せます（追加0個）`,
    practiceTip: null,
  }));

  return [...workSteps, ...exactSteps];
}

/**
 * 1〜4ブキ最適化結果をゲソタウン照合用の PhysicalGearPlan[] へ変換する
 * - exact_reuse（持ってるギアそのまま・残り0個）は除外
 * - partial_overwrite は needsMain: false、addedSubs 基準のおすすめブランドで照合
 */
export function multiWeaponToPhysicalPlans(
  result: MultiWeaponOptimizationResult | null,
): PhysicalGearPlan[] {
  if (!result) return [];

  return result.physicalGears
    .filter((gear) => gear.ownedGearMatch?.matchType !== 'exact_reuse')
    .map((gear) => {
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
        needsMain: gear.ownedGearMatch ? false : !gear.mainOwned,
      };
    });
}
