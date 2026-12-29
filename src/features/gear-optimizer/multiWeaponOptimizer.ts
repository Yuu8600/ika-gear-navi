import { ABILITY_MAP, NORMAL_ABILITY_IDS, WEAPON_PRESETS } from '../../data';
import type {
  AbilityId,
  CompleteCustomGearSlotPlan,
  CompleteMultiWeaponEntry,
  CraftingRoadmapStep,
  CustomGearSlotPlan,
  GearSlot,
  MultiWeaponEntry,
  MultiWeaponMissingEntry,
  MultiWeaponMissingSummary,
  MultiWeaponOptimizationResult,
  MultiWeaponPlanComparison,
  NormalAbilityId,
  OwnedGearCandidate,
  OwnedGearMatchInfo,
  PhysicalGearPlan,
  SharedPhysicalGearPlan,
  SlotSwapNote,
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
    slotSwaps: [],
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
    const computeAffinity = (
      gear: SharedPhysicalGearPlan,
      owned: OwnedGearCandidate,
    ): number => {
      let score = 0;
      if (owned.preferredGearKey) {
        const sortedSubs = [...gear.subs].sort(
          (a, b) =>
            (NORMAL_INDEX_MAP.get(a) ?? 0) - (NORMAL_INDEX_MAP.get(b) ?? 0),
        );
        const gearKey = `${gear.slot}|${gear.main}|${sortedSubs.join(',')}`;
        if (owned.preferredGearKey === gearKey) {
          score += 4;
        }
      }
      if (
        gear.usedByWeaponLabels.some((w) => {
          const short = w.trim().slice(0, 6);
          return short.length > 0 && owned.label.includes(short);
        })
      ) {
        score += 1;
      }
      return score;
    };

    const perGearCandidates = gearIndices.map((gIdx) => {
      const gear = result.physicalGears[gIdx];
      const cands: Array<{
        ownedIdx: number;
        owned: OwnedGearCandidate;
        evalRes: OwnedGearOverwriteEvaluation;
        affinity: number;
      }> = [];
      for (let oi = 0; oi < groupOwned.length; oi++) {
        const evalRes = evaluateOwnedGearOverwriteCost(gear, groupOwned[oi].owned);
        if (evalRes) {
          cands.push({
            ownedIdx: oi,
            owned: groupOwned[oi].owned,
            evalRes,
            affinity: computeAffinity(gear, groupOwned[oi].owned),
          });
        }
      }
      cands.sort(
        (a, b) =>
          b.evalRes.savedChunks - a.evalRes.savedChunks ||
          a.evalRes.diffSubCost - b.evalRes.diffSubCost ||
          b.affinity - a.affinity ||
          a.ownedIdx - b.ownedIdx,
      );
      return cands.slice(0, gearIndices.length);
    });

    const usedOwned = new Set<number>();
    const currentChoice: Array<
      | {
          ownedIdx: number;
          owned: OwnedGearCandidate;
          evalRes: OwnedGearOverwriteEvaluation;
          affinity: number;
        }
      | null
    > = new Array(gearIndices.length).fill(null);

    let bestChoice: typeof currentChoice = [...currentChoice];
    let bestSaved = 0;
    let bestExactCount = 0;
    let bestKeptSubs = 0;
    let bestAffinity = -1;

    const searchAssign = (
      pos: number,
      accSaved: number,
      accExact: number,
      accKept: number,
      accAffinity: number,
    ) => {
      if (pos === gearIndices.length) {
        const isBetter =
          accSaved > bestSaved ||
          (accSaved === bestSaved && accExact > bestExactCount) ||
          (accSaved === bestSaved &&
            accExact === bestExactCount &&
            accKept > bestKeptSubs) ||
          (accSaved === bestSaved &&
            accExact === bestExactCount &&
            accKept === bestKeptSubs &&
            accAffinity > bestAffinity);
        if (isBetter) {
          bestSaved = accSaved;
          bestExactCount = accExact;
          bestKeptSubs = accKept;
          bestAffinity = accAffinity;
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
          accKept + cand.evalRes.keptSubs.length,
          accAffinity + cand.affinity,
        );
        currentChoice[pos] = null;
        usedOwned.delete(cand.ownedIdx);
      }

      // 未割当の枝
      currentChoice[pos] = null;
      searchAssign(pos + 1, accSaved, accExact, accKept, accAffinity);
    };

    searchAssign(0, 0, 0, 0, 0);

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
// Lv.1：通常メインの完全無劣化（0GP差）部位スワップ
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
  slotSwaps: SlotSwapNote[];
} {
  const baseEntries = cloneCompleteMultiWeaponEntries(entries);
  const baseResult = applyOwnedGearMatchingToResult(
    runCoreMultiWeaponOptimization(baseEntries, ownedGearPool),
    ownedGearPool,
  );

  if (baseEntries.length < 2) {
    return { entries: baseEntries, result: baseResult, slotSwaps: [] };
  }

  const perWeaponPerms = baseEntries.map((e) =>
    generateSlotPermutationsForWeapon(e),
  );
  const anySwappable = perWeaponPerms.some((p) => p.length > 1);
  if (!anySwappable) {
    return { entries: baseEntries, result: baseResult, slotSwaps: [] };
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
    const res = applyOwnedGearMatchingToResult(
      runCoreMultiWeaponOptimization(cand.entries, ownedGearPool),
      ownedGearPool,
    );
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
    return { entries: baseEntries, result: baseResult, slotSwaps: [] };
  }

  const slotSwaps: SlotSwapNote[] = [];
  for (let w = 0; w < baseEntries.length; w++) {
    const permMeta = perWeaponPerms[w][bestWeaponPerms[w]];
    const weapon = baseEntries[w];
    const weaponLabel = weapon.label.trim() || `ブキ #${w + 1}`;
    for (const pair of permMeta.swapPairs) {
      const shortA = ABILITY_MAP[pair.origA].shortNameJa;
      const shortB = ABILITY_MAP[pair.origB].shortNameJa;
      slotSwaps.push({
        id: `lv1:${weapon.id}:${pair.slotA}:${pair.slotB}`,
        weaponId: weapon.id,
        weaponLabel,
        slotA: pair.slotA,
        slotB: pair.slotB,
        abilityA: pair.origA,
        abilityB: pair.origB,
        summaryText: `${weaponLabel}の${SLOT_LABELS_JA[pair.slotA]}と${SLOT_LABELS_JA[pair.slotB]}の通常メイン（${shortA} ⇔ ${shortB}）を入れ替えて使い回しています`,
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
    slotSwaps,
  };

  return { entries: bestEntries, result: finalResult, slotSwaps };
}

/**
 * 入力どおり配置でブキごとに個別作成する「そのまま作成」プランを生成する純粋関数
 * - メイン・サブ3枠の組み替えおよび複数ブキ兼用化は一切行わない
 * - フェアな比較のため、持ってるギアプールに対して同一の1対1最小コスト流用マッチングを適用する
 */
export function buildAsEnteredResult(
  entries: readonly CompleteMultiWeaponEntry[],
  ownedGearPool: readonly OwnedGearCandidate[] = [],
): MultiWeaponOptimizationResult {
  const clonedEntries = cloneCompleteMultiWeaponEntries(entries);
  const totalChunksNeeded = createEmptyChunkMap();
  let totalChunksNeededSum = 0;
  let individualRawChunksSum = 0;
  let individualOptimizedChunksSum = 0;

  const physicalGears: SharedPhysicalGearPlan[] = [];

  for (let w = 0; w < clonedEntries.length; w++) {
    const weapon = clonedEntries[w];
    const weaponLabel = weapon.label.trim() || `ブキ #${w + 1}`;
    const weaponSubCounts: Partial<Record<NormalAbilityId, number>> = {};
    let weaponMainCost = 0;

    for (const slot of SLOTS) {
      const plan = weapon.slots[slot];
      const subs: [NormalAbilityId, NormalAbilityId, NormalAbilityId] = [
        plan.subs[0].abilityId,
        plan.subs[1].abilityId,
        plan.subs[2].abilityId,
      ];
      for (const s of subs) {
        weaponSubCounts[s] = (weaponSubCounts[s] ?? 0) + 1;
      }

      const mainRecipe = plan.mainOwned
        ? {}
        : getMainChunkBreakdown(plan.main, 'rewrite_all');
      const mainChunkCost = plan.mainOwned
        ? 0
        : getMainChunkCostSum(plan.main, 'rewrite_all');
      weaponMainCost += mainChunkCost;

      const { breakdown: subChunksByAbility, sum: subChunkCost } =
        getSubChunkBreakdown(subs);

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

      const gearCost = mainChunkCost + subChunkCost;
      individualRawChunksSum += gearCost;

      const { recommendedBrands, bestBrandScore } = evaluateBrandsForAbilities(
        subs,
      );

      physicalGears.push({
        id: `as-entered-gear-${w + 1}-${slot}`,
        slot,
        main: plan.main,
        mainOwned: plan.mainOwned,
        subs,
        usedByWeaponIds: [weapon.id],
        usedByWeaponLabels: [weaponLabel],
        isShared: false,
        mainChunkCost,
        mainRecipe,
        subChunkCost,
        subChunksByAbility,
        totalChunkCost: gearCost,
        recommendedBrands,
        bestBrandScore,
      });
    }

    let weaponMinSubCost = 0;
    for (const count of Object.values(weaponSubCounts)) {
      if (count && count > 0) {
        weaponMinSubCost += minBalancedSubCost(count, 3);
      }
    }
    individualOptimizedChunksSum += weaponMainCost + weaponMinSubCost;
  }

  const baseResult: MultiWeaponOptimizationResult = {
    weapons: clonedEntries,
    physicalGears,
    sharedGearCount: 0,
    totalPhysicalGearCount: physicalGears.length,
    individualGearCount: physicalGears.length,
    savedGearCount: 0,
    totalChunksNeeded,
    totalChunksNeededSum,
    individualRawChunksSum,
    individualOptimizedChunksSum,
    savedChunksVsRaw: 0,
    savedChunksVsIndividualOptimal: 0,
    slotSwaps: [],
    ownedGearReusedCount: 0,
    ownedGearExactReuseCount: 0,
    ownedGearSavedChunks: 0,
  };

  return applyOwnedGearMatchingToResult(baseResult, ownedGearPool);
}

/**
 * 1〜4ブキの要求スペック（3部位メイン＋サブ9枠マルチセット）を1枠も劣化させずに
 * 最安分散・兼用ギア・Lv.1 0GP部位スワップ・持ってるギア1対1流用を最適化する純粋関数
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
  return lv1.result;
}

/**
 * 完全無劣化（0GP差）の2プラン比較：
 * 「カケラ最小（optimized：ブキ内/横断サブ交換＋Lv.1 0GP部位スワップ＋持ってるギア1対1流用）」と
 * 「そのまま作成（as_entered：入力どおり配置の個別作成＋持ってるギア1対1流用）」を比較算出する純粋関数
 */
export function evaluateMultiWeaponPlanComparison(
  entries: readonly MultiWeaponEntry[],
  ownedGearPool: readonly OwnedGearCandidate[] = [],
): MultiWeaponPlanComparison | null {
  if (!isMultiWeaponEntriesComplete(entries)) {
    return null;
  }

  const asEnteredResult = buildAsEnteredResult(entries, ownedGearPool);
  const rawOptimized = optimizeMultiWeaponBuild(entries, ownedGearPool)!;

  // 単調性ガード：手持ちギアが入力どおり配置に完全一致する場合など、万が一 optimized が上回らないよう保証
  const optimizedResult =
    rawOptimized.totalChunksNeededSum > asEnteredResult.totalChunksNeededSum ||
    (rawOptimized.totalChunksNeededSum === asEnteredResult.totalChunksNeededSum &&
      rawOptimized.totalPhysicalGearCount > asEnteredResult.totalPhysicalGearCount)
      ? asEnteredResult
      : rawOptimized;

  const savedGearsVsAsEntered = Math.max(
    0,
    asEnteredResult.totalPhysicalGearCount -
      optimizedResult.totalPhysicalGearCount,
  );
  const savedChunksVsAsEntered = Math.max(
    0,
    asEnteredResult.totalChunksNeededSum - optimizedResult.totalChunksNeededSum,
  );

  return {
    optimizedResult,
    asEnteredResult,
    savedGearsVsAsEntered,
    savedChunksVsAsEntered,
    hasOptimizationGain:
      savedGearsVsAsEntered > 0 ||
      savedChunksVsAsEntered > 0 ||
      optimizedResult.slotSwaps.length > 0,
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
