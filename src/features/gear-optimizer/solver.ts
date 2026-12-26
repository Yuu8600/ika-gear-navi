import { NORMAL_ABILITY_IDS } from '../../data';
import type {
  AbilityId,
  ChunkMap,
  GearSlot,
  MainCostMode,
  NormalAbilityId,
  OptimizationResult,
  OptimizeInput,
  PhysicalGearPlan,
  WeaponGearAssignment,
  WeaponTarget,
} from '../../types/gear';
import { evaluateGearBrands, getBestBrandScoreByIndices } from './brand';
import {
  calculateShortage,
  computeUniformBaselineChunks,
  createEmptyChunkMap,
  getMainChunkBreakdown,
  getMainChunkCostSum,
  getSubChunkBreakdown,
  minBalancedSubCost,
  subCountToChunks,
} from './cost';
import { validateOptimizeInput } from './validation';

const NUM_ABILITIES = NORMAL_ABILITY_IDS.length; // 14
const GEAR_SLOTS: readonly GearSlot[] = ['head', 'clothing', 'shoes'];

const ABILITY_TO_INDEX = new Map<NormalAbilityId, number>(
  NORMAL_ABILITY_IDS.map((id, i) => [id, i]),
);

type SubTriple = [number, number, number];

interface BalancedSplitResult {
  triples: SubTriple[];
  brandScore: number;
}

interface SlotPartitionGroup {
  mask: number;
  weapons: number[];
}

interface SharedGearSpec {
  slotIdx: number;
  groupMask: number;
  weapons: number[];
  main: AbilityId;
}

interface CandidatePartition {
  /** 各部位のパーティション */
  slotGroups: [SlotPartitionGroup[], SlotPartitionGroup[], SlotPartitionGroup[]];
  /** 2ブキ以上が共有するギア（groupMask, slotIdx 順にソート済み） */
  sharedGears: SharedGearSpec[];
  /** 各ブキの非共有スロット（slotIdx 一覧） */
  nonSharedSlots: number[][];
  /** 物理ギア総数 */
  totalGearCount: number;
  /** このパーティションの全物理ギアにかかるメインかけら内訳（長さ14） */
  mainNeeded: number[];
  /** メインかけら合計 */
  mainTotalSum: number;
}

interface BestSolution {
  shortageSum: number;
  totalSum: number;
  gearCount: number;
  brandScoreSum: number;
  tieBreakKey: string;
  partition: CandidatePartition;
  sharedSubs: SubTriple[];
  nonSharedSubsByWeapon: SubTriple[][];
}

function compareTriples(a: SubTriple, b: SubTriple): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

function tripleToKey(t: SubTriple): string {
  return `${t[0]},${t[1]},${t[2]}`;
}

function triplesToKey(triples: readonly SubTriple[]): string {
  return triples.map(tripleToKey).join(';');
}

function sortThree(a: number, b: number, c: number): SubTriple {
  let x = a;
  let y = b;
  let z = c;
  if (x > y) [x, y] = [y, x];
  if (y > z) [y, z] = [z, y];
  if (x > y) [x, y] = [y, x];
  return [x, y, z];
}

/**
 * 1ブキの非共有ギア k ∈ {0, 1, 2, 3} 個に対し、
 * 最小かけらコスト（各パワー均等分散）を満たす全配置の中から
 * ブランド相性スコア合計が最大となる配置を厳密に求める（メモ化付き）
 */
function createBalancedSplitter() {
  const cache = new Map<string, BalancedSplitResult>();

  return function solveBestBalancedNonShared(
    remCounts: readonly number[],
    k: number,
  ): BalancedSplitResult {
    if (k === 0) {
      return { triples: [], brandScore: 0 };
    }

    const cacheKey = `${k}:${remCounts.join(',')}`;
    const cached = cache.get(cacheKey);
    if (cached) {
      return cached;
    }

    if (k === 1) {
      const items: number[] = [];
      for (let a = 0; a < NUM_ABILITIES; a++) {
        for (let c = 0; c < remCounts[a]; c++) {
          items.push(a);
        }
      }
      const triple: SubTriple = [items[0], items[1], items[2]];
      const res: BalancedSplitResult = {
        triples: [triple],
        brandScore: getBestBrandScoreByIndices(triple[0], triple[1], triple[2]),
      };
      cache.set(cacheKey, res);
      return res;
    }

    if (k === 2) {
      const base: number[] = [];
      const odds: number[] = [];
      for (let a = 0; a < NUM_ABILITIES; a++) {
        const c = remCounts[a];
        if (c === 0) continue;
        const q = Math.floor(c / 2);
        for (let i = 0; i < q; i++) base.push(a);
        if (c % 2 === 1) odds.push(a);
      }

      const need = 3 - base.length;
      if (need === 0) {
        const t = sortThree(base[0], base[1], base[2]);
        const score = getBestBrandScoreByIndices(t[0], t[1], t[2]) * 2;
        const res: BalancedSplitResult = { triples: [t, [...t] as SubTriple], brandScore: score };
        cache.set(cacheKey, res);
        return res;
      }

      let bestScore = -1;
      let bestTriples: SubTriple[] = [];
      let bestKey = '';

      // 対称性除去: odds[0] は必ずギア0に配置し、残り need - 1 個を odds[1..] から選ぶ
      const pick = (startIdx: number, chosen: number[]) => {
        if (chosen.length === need) {
          const chosenSet = new Set(chosen);
          const g0 = [...base];
          const g1 = [...base];
          for (let i = 0; i < odds.length; i++) {
            if (chosenSet.has(i)) g0.push(odds[i]);
            else g1.push(odds[i]);
          }
          const t0 = sortThree(g0[0], g0[1], g0[2]);
          const t1 = sortThree(g1[0], g1[1], g1[2]);
          const ordered: SubTriple[] = compareTriples(t0, t1) <= 0 ? [t0, t1] : [t1, t0];
          const score =
            getBestBrandScoreByIndices(ordered[0][0], ordered[0][1], ordered[0][2]) +
            getBestBrandScoreByIndices(ordered[1][0], ordered[1][1], ordered[1][2]);
          const key = triplesToKey(ordered);
          if (score > bestScore || (score === bestScore && (bestKey === '' || key < bestKey))) {
            bestScore = score;
            bestTriples = ordered;
            bestKey = key;
          }
          return;
        }
        for (let i = startIdx; i <= odds.length - (need - chosen.length); i++) {
          chosen.push(i);
          pick(i + 1, chosen);
          chosen.pop();
        }
      };

      pick(1, [0]);
      const res: BalancedSplitResult = { triples: bestTriples, brandScore: bestScore };
      cache.set(cacheKey, res);
      return res;
    }

    // k === 3
    const base: number[] = [];
    const remItems: { ability: number; rem: 1 | 2 }[] = [];
    for (let a = 0; a < NUM_ABILITIES; a++) {
      const c = remCounts[a];
      if (c === 0) continue;
      const q = Math.floor(c / 3);
      for (let i = 0; i < q; i++) base.push(a);
      const r = c % 3;
      if (r === 1 || r === 2) {
        remItems.push({ ability: a, rem: r });
      }
    }

    // rem === 2 を先に処理すると分岐がさらに減る
    remItems.sort((x, y) => y.rem - x.rem || x.ability - y.ability);

    if (remItems.length === 0) {
      const t = sortThree(base[0], base[1], base[2]);
      const score = getBestBrandScoreByIndices(t[0], t[1], t[2]) * 3;
      const res: BalancedSplitResult = {
        triples: [t, [...t] as SubTriple, [...t] as SubTriple],
        brandScore: score,
      };
      cache.set(cacheKey, res);
      return res;
    }

    const buckets: number[][] = [[...base], [...base], [...base]];
    let bestScore = -1;
    let bestTriples: SubTriple[] = [];
    let bestKey = '';

    const bucketSig = (idx: number): string => buckets[idx].join(',');

    const assign = (itemIdx: number) => {
      if (itemIdx === remItems.length) {
        const t0 = sortThree(buckets[0][0], buckets[0][1], buckets[0][2]);
        const t1 = sortThree(buckets[1][0], buckets[1][1], buckets[1][2]);
        const t2 = sortThree(buckets[2][0], buckets[2][1], buckets[2][2]);
        const ordered: SubTriple[] = [t0, t1, t2].sort(compareTriples);
        const score =
          getBestBrandScoreByIndices(ordered[0][0], ordered[0][1], ordered[0][2]) +
          getBestBrandScoreByIndices(ordered[1][0], ordered[1][1], ordered[1][2]) +
          getBestBrandScoreByIndices(ordered[2][0], ordered[2][1], ordered[2][2]);
        const key = triplesToKey(ordered);
        if (score > bestScore || (score === bestScore && (bestKey === '' || key < bestKey))) {
          bestScore = score;
          bestTriples = ordered;
          bestKey = key;
        }
        return;
      }

      const { ability, rem } = remItems[itemIdx];
      const sigs = [bucketSig(0), bucketSig(1), bucketSig(2)];

      if (rem === 1) {
        const triedSigs = new Set<string>();
        for (let g = 0; g < 3; g++) {
          if (buckets[g].length >= 3) continue;
          if (triedSigs.has(sigs[g])) continue;
          triedSigs.add(sigs[g]);
          buckets[g].push(ability);
          assign(itemIdx + 1);
          buckets[g].pop();
        }
      } else {
        // rem === 2: 3ギアのうち2ギアに配置する（＝1ギアだけスキップする）
        const triedSkipSigs = new Set<string>();
        for (let skip = 0; skip < 3; skip++) {
          const gA = (skip + 1) % 3;
          const gB = (skip + 2) % 3;
          if (buckets[gA].length >= 3 || buckets[gB].length >= 3) continue;
          if (triedSkipSigs.has(sigs[skip])) continue;
          triedSkipSigs.add(sigs[skip]);
          buckets[gA].push(ability);
          buckets[gB].push(ability);
          assign(itemIdx + 1);
          buckets[gA].pop();
          buckets[gB].pop();
        }
      }
    };

    assign(0);
    const res: BalancedSplitResult = { triples: bestTriples, brandScore: bestScore };
    cache.set(cacheKey, res);
    return res;
  };
}

/**
 * 1部位に対する有効なブキ集合分割を列挙する（メイン一致制約で枝刈り）
 */
function getValidSlotPartitions(
  targets: readonly WeaponTarget[],
  slot: GearSlot,
  allowSharing: boolean,
): SlotPartitionGroup[][] {
  const n = targets.length;
  if (n === 1 || !allowSharing) {
    return [
      Array.from({ length: n }, (_, i) => ({
        mask: 1 << i,
        weapons: [i],
      })),
    ];
  }

  const mains = targets.map((t) => t.main[slot]);

  if (n === 2) {
    const partitions: SlotPartitionGroup[][] = [
      [
        { mask: 1, weapons: [0] },
        { mask: 2, weapons: [1] },
      ],
    ];
    if (mains[0] === mains[1]) {
      partitions.push([{ mask: 3, weapons: [0, 1] }]);
    }
    return partitions;
  }

  // n === 3 (Bell number B_3 = 5)
  const partitions: SlotPartitionGroup[][] = [
    [
      { mask: 1, weapons: [0] },
      { mask: 2, weapons: [1] },
      { mask: 4, weapons: [2] },
    ],
  ];
  if (mains[0] === mains[1]) {
    partitions.push([
      { mask: 3, weapons: [0, 1] },
      { mask: 4, weapons: [2] },
    ]);
  }
  if (mains[0] === mains[2]) {
    partitions.push([
      { mask: 5, weapons: [0, 2] },
      { mask: 2, weapons: [1] },
    ]);
  }
  if (mains[1] === mains[2]) {
    partitions.push([
      { mask: 6, weapons: [1, 2] },
      { mask: 1, weapons: [0] },
    ]);
  }
  if (mains[0] === mains[1] && mains[1] === mains[2]) {
    partitions.push([{ mask: 7, weapons: [0, 1, 2] }]);
  }
  return partitions;
}

/**
 * 3部位の有効な分割組み合わせを構築し、ギア数昇順にソート＋等価な対称分割を重複排除する
 */
function buildCandidatePartitions(
  targets: readonly WeaponTarget[],
  mainCostMode: MainCostMode,
  allowSharing: boolean,
): CandidatePartition[] {
  const headParts = getValidSlotPartitions(targets, 'head', allowSharing);
  const clothingParts = getValidSlotPartitions(targets, 'clothing', allowSharing);
  const shoesParts = getValidSlotPartitions(targets, 'shoes', allowSharing);

  const candidates: CandidatePartition[] = [];
  const seenSignatures = new Set<string>();

  for (const hp of headParts) {
    for (const cp of clothingParts) {
      for (const sp of shoesParts) {
        const slotGroups: [SlotPartitionGroup[], SlotPartitionGroup[], SlotPartitionGroup[]] = [
          hp,
          cp,
          sp,
        ];
        const sharedGears: SharedGearSpec[] = [];
        const nonSharedSlots: number[][] = Array.from({ length: targets.length }, () => []);
        const mainNeeded = new Array<number>(NUM_ABILITIES).fill(0);
        let mainTotalSum = 0;
        let totalGearCount = 0;

        for (let slotIdx = 0; slotIdx < 3; slotIdx++) {
          const slot = GEAR_SLOTS[slotIdx];
          for (const group of slotGroups[slotIdx]) {
            totalGearCount++;
            const mainId = targets[group.weapons[0]].main[slot];
            if (mainCostMode === 'rewrite_all') {
              const breakdown = getMainChunkBreakdown(mainId, mainCostMode);
              for (const [abilityId, cost] of Object.entries(breakdown) as [
                NormalAbilityId,
                number,
              ][]) {
                const idx = ABILITY_TO_INDEX.get(abilityId)!;
                mainNeeded[idx] += cost;
                mainTotalSum += cost;
              }
            }

            if (group.weapons.length >= 2) {
              sharedGears.push({
                slotIdx,
                groupMask: group.mask,
                weapons: group.weapons,
                main: mainId,
              });
            } else {
              nonSharedSlots[group.weapons[0]].push(slotIdx);
            }
          }
        }

        // 同一 groupMask の共有ギアが隣接するようにソート（対称性除去用）
        sharedGears.sort((a, b) => a.groupMask - b.groupMask || a.slotIdx - b.slotIdx);

        // 同一の共有マスク構成 かつ 同一のメインコスト内訳を持つ対称分割は完全に等価なので重複排除
        const sig = `${sharedGears.map((g) => g.groupMask).join(',')}|${mainNeeded.join(',')}`;
        if (seenSignatures.has(sig)) {
          continue;
        }
        seenSignatures.add(sig);

        candidates.push({
          slotGroups,
          sharedGears,
          nonSharedSlots,
          totalGearCount,
          mainNeeded,
          mainTotalSum,
        });
      }
    }
  }

  // 共有が多い（ギア数が少ない）パーティションを先に探索して強い上界を即座に得る
  candidates.sort((a, b) => a.totalGearCount - b.totalGearCount || a.mainTotalSum - b.mainTotalSum);
  return candidates;
}

/**
 * 厳密最適解を探索するコア関数
 */
function solveExact(
  targets: readonly WeaponTarget[],
  mainCostMode: MainCostMode,
  invArr: readonly number[],
  allowSharing: boolean,
): BestSolution {
  const W = targets.length;
  const targetCounts: number[][] = targets.map((t) => {
    const arr = new Array<number>(NUM_ABILITIES).fill(0);
    for (let i = 0; i < NUM_ABILITIES; i++) {
      arr[i] = t.subCounts[NORMAL_ABILITY_IDS[i]] ?? 0;
    }
    return arr;
  });

  const solveBestBalancedNonShared = createBalancedSplitter();
  const candidates = buildCandidatePartitions(targets, mainCostMode, allowSharing);

  let best: BestSolution | null = null;

  for (const partition of candidates) {
    const { sharedGears, nonSharedSlots, totalGearCount, mainNeeded, mainTotalSum } = partition;
    const S = sharedGears.length;
    const nonSharedGearCounts = nonSharedSlots.map((slots) => slots.length);
    const totalNonSharedGears = nonSharedGearCounts.reduce((acc, v) => acc + v, 0);

    // 各 depth における各ブキの残り関与ギア数（残り共有ギア数 + 非共有ギア数）を事前計算
    const remainingGearsPerWeaponAtDepth: number[][] = Array.from({ length: S + 1 }, () =>
      new Array<number>(W).fill(0),
    );
    for (let d = 0; d <= S; d++) {
      for (let w = 0; w < W; w++) {
        let count = nonSharedGearCounts[w];
        for (let g = d; g < S; g++) {
          if ((sharedGears[g].groupMask & (1 << w)) !== 0) {
            count++;
          }
        }
        remainingGearsPerWeaponAtDepth[d][w] = count;
      }
    }

    const rem: number[][] = targetCounts.map((arr) => [...arr]);
    const committed: number[] = [...mainNeeded];
    let committedSum = mainTotalSum;
    const chosenShared: SubTriple[] = new Array(S);

    const evaluateLeaf = () => {
      let totalSum = committedSum;
      let shortageSum = 0;

      for (let a = 0; a < NUM_ABILITIES; a++) {
        let needA = committed[a];
        for (let w = 0; w < W; w++) {
          const c = rem[w][a];
          if (c > 0) {
            const cost = minBalancedSubCost(c, nonSharedGearCounts[w]);
            needA += cost;
            totalSum += cost;
          }
        }
        if (needA > invArr[a]) {
          shortageSum += needA - invArr[a];
        }
      }

      if (best !== null) {
        if (shortageSum > best.shortageSum) return;
        if (shortageSum === best.shortageSum) {
          if (totalSum > best.totalSum) return;
          if (totalSum === best.totalSum && totalGearCount > best.gearCount) return;
        }
      }

      // 暫定最良以下なので、非共有ギアのブランド相性スコアまで含めて厳密評価する
      let brandScoreSum = 0;
      for (let g = 0; g < S; g++) {
        const t = chosenShared[g];
        brandScoreSum += getBestBrandScoreByIndices(t[0], t[1], t[2]);
      }

      const nonSharedSubsByWeapon: SubTriple[][] = new Array(W);
      for (let w = 0; w < W; w++) {
        const split = solveBestBalancedNonShared(rem[w], nonSharedGearCounts[w]);
        brandScoreSum += split.brandScore;
        nonSharedSubsByWeapon[w] = split.triples;
      }

      const tieBreakKey = `${chosenShared.map(tripleToKey).join('|')}#${nonSharedSubsByWeapon
        .map(triplesToKey)
        .join('|')}`;

      let isBetter = false;
      if (best === null) {
        isBetter = true;
      } else if (shortageSum !== best.shortageSum) {
        isBetter = shortageSum < best.shortageSum;
      } else if (totalSum !== best.totalSum) {
        isBetter = totalSum < best.totalSum;
      } else if (totalGearCount !== best.gearCount) {
        isBetter = totalGearCount < best.gearCount;
      } else if (brandScoreSum !== best.brandScoreSum) {
        isBetter = brandScoreSum > best.brandScoreSum;
      } else {
        isBetter = tieBreakKey < best.tieBreakKey;
      }

      if (isBetter) {
        best = {
          shortageSum,
          totalSum,
          gearCount: totalGearCount,
          brandScoreSum,
          tieBreakKey,
          partition,
          sharedSubs: chosenShared.map((t) => [t[0], t[1], t[2]] as SubTriple),
          nonSharedSubsByWeapon: nonSharedSubsByWeapon.map((list) =>
            list.map((t) => [t[0], t[1], t[2]] as SubTriple),
          ),
        };
      }
    };

    const backtrack = (depth: number, prevComboId: number) => {
      if (depth === S) {
        evaluateLeaf();
        return;
      }

      // 1. 実行可能性チェック: 各ブキの残需要が残り容量（非共有 + 残り共有ギアの最大受入量）を超えないこと
      for (let w = 0; w < W; w++) {
        const nonSharedCap = nonSharedGearCounts[w] * 3;
        const wBit = 1 << w;
        for (let a = 0; a < NUM_ABILITIES; a++) {
          const need = rem[w][a];
          if (need <= nonSharedCap) continue;
          let maxAbsorb = nonSharedCap;
          for (let g = depth; g < S; g++) {
            if ((sharedGears[g].groupMask & wBit) === 0) continue;
            let groupMin = 3;
            const ws = sharedGears[g].weapons;
            for (let wi = 0; wi < ws.length; wi++) {
              const v = rem[ws[wi]][a];
              if (v < groupMin) groupMin = v;
            }
            maxAbsorb += groupMin;
          }
          if (need > maxAbsorb) {
            return;
          }
        }
      }

      // 2. 無損失下界枝刈り
      if (best !== null) {
        const remainingGearCount = S - depth + totalNonSharedGears;
        const remGearsAtD = remainingGearsPerWeaponAtDepth[depth];
        let lbShortage = 0;
        let lbNeededSum = 0;

        for (let a = 0; a < NUM_ABILITIES; a++) {
          let maxWeaponMin = 0;
          for (let w = 0; w < W; w++) {
            const c = rem[w][a];
            if (c > 0) {
              const cost = minBalancedSubCost(c, remGearsAtD[w]);
              if (cost > maxWeaponMin) maxWeaponMin = cost;
            }
          }
          const lbNeedA = committed[a] + maxWeaponMin;
          lbNeededSum += lbNeedA;
          if (lbNeedA > invArr[a]) {
            lbShortage += lbNeedA - invArr[a];
          }
        }

        const lbTotal = Math.max(committedSum + 30 * remainingGearCount, lbNeededSum);
        if (lbShortage > best.shortageSum) return;
        if (lbShortage === best.shortageSum) {
          if (lbTotal > best.totalSum) return;
          if (lbTotal === best.totalSum && totalGearCount > best.gearCount) return;
        }
      }

      // 3. 共有ギア sharedGears[depth] のサブ3枠 (a <= b <= c) を列挙
      const gear = sharedGears[depth];
      const ws = gear.weapons;
      const sameGroupAsPrev =
        depth > 0 && sharedGears[depth - 1].groupMask === gear.groupMask;
      const minComboId = sameGroupAsPrev ? prevComboId : 0;

      const cap = new Array<number>(NUM_ABILITIES);
      let capSum = 0;
      for (let a = 0; a < NUM_ABILITIES; a++) {
        let m = 3;
        for (let wi = 0; wi < ws.length; wi++) {
          const v = rem[ws[wi]][a];
          if (v < m) m = v;
        }
        cap[a] = m;
        capSum += m;
      }
      if (capSum < 3) return;

      for (let a = 0; a < NUM_ABILITIES; a++) {
        if (cap[a] < 1) continue;
        for (let b = a; b < NUM_ABILITIES; b++) {
          if (cap[b] < (b === a ? 2 : 1)) continue;
          for (let c = b; c < NUM_ABILITIES; c++) {
            const reqC = c === a ? 3 : c === b ? 2 : 1;
            if (cap[c] < reqC) continue;

            const comboId = (a << 8) | (b << 4) | c;
            if (comboId < minComboId) continue;

            // サブ3枠のかけらコスト計算 & 状態更新
            let addA = 0;
            let addB = 0;
            let addC = 0;
            if (a === b && b === c) {
              addA = 60;
              committed[a] += 60;
              committedSum += 60;
            } else if (a === b) {
              addA = 30;
              addC = 10;
              committed[a] += 30;
              committed[c] += 10;
              committedSum += 40;
            } else if (b === c) {
              addA = 10;
              addB = 30;
              committed[a] += 10;
              committed[b] += 30;
              committedSum += 40;
            } else {
              addA = 10;
              addB = 10;
              addC = 10;
              committed[a] += 10;
              committed[b] += 10;
              committed[c] += 10;
              committedSum += 30;
            }

            for (let wi = 0; wi < ws.length; wi++) {
              const w = ws[wi];
              rem[w][a]--;
              rem[w][b]--;
              rem[w][c]--;
            }

            chosenShared[depth] = [a, b, c];
            backtrack(depth + 1, comboId);

            // 状態復元
            for (let wi = 0; wi < ws.length; wi++) {
              const w = ws[wi];
              rem[w][a]++;
              rem[w][b]++;
              rem[w][c]++;
            }
            if (a === b && b === c) {
              committed[a] -= addA;
              committedSum -= addA;
            } else if (a === b) {
              committed[a] -= addA;
              committed[c] -= addC;
              committedSum -= addA + addC;
            } else if (b === c) {
              committed[a] -= addA;
              committed[b] -= addB;
              committedSum -= addA + addB;
            } else {
              committed[a] -= addA;
              committed[b] -= addB;
              committed[c] -= addC;
              committedSum -= addA + addB + addC;
            }
          }
        }
      }
    };

    backtrack(0, 0);
  }

  if (best === null) {
    throw new Error('有効なギア構成が見つかりませんでした');
  }
  return best;
}

/**
 * 最適解から決定論的な OptimizationResult を組み立てる
 */
function buildOptimizationResult(
  targets: readonly WeaponTarget[],
  input: OptimizeInput,
  best: BestSolution,
  noSharingOptimalChunksSum: number,
  uniformBaselineChunksSum: number,
): OptimizationResult {
  const { mainCostMode, inventory } = input.options;
  const { partition, sharedSubs, nonSharedSubsByWeapon } = best;

  const slotCounters: Record<GearSlot, number> = { head: 0, clothing: 0, shoes: 0 };
  const gearsBySlot: Record<GearSlot, PhysicalGearPlan[]> = {
    head: [],
    clothing: [],
    shoes: [],
  };

  const assignmentMap: Record<GearSlot, string>[] = targets.map(() => ({
    head: '',
    clothing: '',
    shoes: '',
  }));

  const makeGearPlan = (
    slot: GearSlot,
    main: AbilityId,
    triple: SubTriple,
    weaponIndices: readonly number[],
  ): PhysicalGearPlan => {
    slotCounters[slot]++;
    const id = `${slot}-${slotCounters[slot]}`;
    const subs: [NormalAbilityId, NormalAbilityId, NormalAbilityId] = [
      NORMAL_ABILITY_IDS[triple[0]],
      NORMAL_ABILITY_IDS[triple[1]],
      NORMAL_ABILITY_IDS[triple[2]],
    ];

    const mainBreakdown = getMainChunkBreakdown(main, mainCostMode);
    const mainChunkCost = getMainChunkCostSum(main, mainCostMode);
    const { breakdown: subBreakdown, sum: subChunkCost } = getSubChunkBreakdown(subs);

    const chunkBreakdown: Partial<Record<NormalAbilityId, number>> = {};
    for (const abilityId of NORMAL_ABILITY_IDS) {
      const m = mainBreakdown[abilityId] ?? 0;
      const s = subBreakdown[abilityId] ?? 0;
      if (m + s > 0) {
        chunkBreakdown[abilityId] = m + s;
      }
    }

    const { recommendedBrands, bestBrandScore } = evaluateGearBrands(subs);
    const usedByWeapons = weaponIndices.map((wi) => targets[wi].weaponId);

    for (const wi of weaponIndices) {
      assignmentMap[wi][slot] = id;
    }

    return {
      id,
      slot,
      main,
      subs,
      usedByWeapons,
      subChunkCost,
      mainChunkCost,
      chunkBreakdown,
      recommendedBrands,
      bestBrandScore,
    };
  };

  // 1. 共有ギアを部位順（slotIdx 昇順）で生成
  const sharedEntries = partition.sharedGears
    .map((spec, idx) => ({ spec, triple: sharedSubs[idx] }))
    .sort((a, b) => a.spec.slotIdx - b.spec.slotIdx || a.spec.groupMask - b.spec.groupMask);

  for (const { spec, triple } of sharedEntries) {
    const slot = GEAR_SLOTS[spec.slotIdx];
    const plan = makeGearPlan(slot, spec.main, triple, spec.weapons);
    gearsBySlot[slot].push(plan);
  }

  // 2. 各ブキの非共有ギアをブキ順・部位順で生成
  for (let w = 0; w < targets.length; w++) {
    const slots = [...partition.nonSharedSlots[w]].sort((a, b) => a - b);
    const triples = nonSharedSubsByWeapon[w];
    for (let i = 0; i < slots.length; i++) {
      const slot = GEAR_SLOTS[slots[i]];
      const main = targets[w].main[slot];
      const plan = makeGearPlan(slot, main, triples[i], [w]);
      gearsBySlot[slot].push(plan);
    }
  }

  const gears: PhysicalGearPlan[] = [
    ...gearsBySlot.head,
    ...gearsBySlot.clothing,
    ...gearsBySlot.shoes,
  ];

  const assignments: WeaponGearAssignment[] = targets.map((t, wi) => ({
    weaponId: t.weaponId,
    gearIds: assignmentMap[wi],
  }));

  const totalChunksNeeded: ChunkMap = createEmptyChunkMap();
  let totalChunksNeededSum = 0;
  let brandScoreSum = 0;

  for (const gear of gears) {
    brandScoreSum += gear.bestBrandScore;
    for (const [abilityId, cost] of Object.entries(gear.chunkBreakdown) as [
      NormalAbilityId,
      number,
    ][]) {
      totalChunksNeeded[abilityId] += cost;
      totalChunksNeededSum += cost;
    }
  }

  const { shortageChunks, totalShortageSum } = calculateShortage(totalChunksNeeded, inventory);

  return {
    gears,
    assignments,
    totalChunksNeeded,
    totalChunksNeededSum,
    shortageChunks,
    totalShortageSum,
    totalGearCount: gears.length,
    brandScoreSum,
    uniformBaselineChunksSum,
    noSharingOptimalChunksSum,
    savedVsUniform: uniformBaselineChunksSum - totalChunksNeededSum,
    savedVsNoSharing: noSharingOptimalChunksSum - totalChunksNeededSum,
  };
}

/**
 * 1〜3ブキに対する分散配置＆複数ブキ兼用ギアの厳密最適化ソルバー
 * （React非依存の純粋関数・決定論的）
 */
export function optimizeGears(input: OptimizeInput): OptimizationResult {
  validateOptimizeInput(input);

  const { targets, options } = input;
  const allowSharing = options.allowSharing ?? true;

  const invArr = NORMAL_ABILITY_IDS.map((id) => options.inventory?.[id] ?? 0);
  const uniformBaselineChunksSum = computeUniformBaselineChunks(targets, options.mainCostMode);

  const best = solveExact(targets, options.mainCostMode, invArr, allowSharing);

  const noSharingOptimalChunksSum =
    allowSharing && targets.length > 1
      ? solveExact(targets, options.mainCostMode, invArr, false).totalSum
      : best.totalSum;

  // 念のため subCountToChunks を参照して型整合を保つ（すべて内部的に一致）
  void subCountToChunks;

  return buildOptimizationResult(
    targets,
    input,
    best,
    noSharingOptimalChunksSum,
    uniformBaselineChunksSum,
  );
}
