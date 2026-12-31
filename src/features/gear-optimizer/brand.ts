import { BRANDS, NORMAL_ABILITY_IDS } from '../../data';
import type { BrandRecommendation, NormalAbilityId } from '../../types/gear';

const ABILITY_INDEX_MAP = new Map<NormalAbilityId, number>(
  NORMAL_ABILITY_IDS.map((id, idx) => [id, idx]),
);

interface IndexedBiasedBrand {
  brandId: string;
  brandNameJa: string;
  favoredAbility: NormalAbilityId;
  favoredIdx: number;
  unfavoredIdx: number;
  order: number;
}

/**
 * 全18傾向ブランドの高速評価用テーブル
 */
const BIASED_BRANDS: readonly IndexedBiasedBrand[] = BRANDS.flatMap((brand, idx) => {
  if (brand.favoredAbility === null || brand.unfavoredAbility === null) {
    return [];
  }
  return [
    {
      brandId: brand.id,
      brandNameJa: brand.nameJa,
      favoredAbility: brand.favoredAbility,
      favoredIdx: ABILITY_INDEX_MAP.get(brand.favoredAbility)!,
      unfavoredIdx: ABILITY_INDEX_MAP.get(brand.unfavoredAbility)!,
      order: idx,
    },
  ];
});

/**
 * 整数インデックス（0..13）3枠のサブ構成に対する最高ブランド相性スコアを高速算出
 * favored: +2, unfavored: -1, 正のスコアがなければ 0
 */
export function getBestBrandScoreByIndices(a: number, b: number, c: number): number {
  let best = 0;
  for (let i = 0; i < BIASED_BRANDS.length; i++) {
    const brand = BIASED_BRANDS[i];
    const fav = brand.favoredIdx;
    const unfav = brand.unfavoredIdx;
    let score = 0;
    if (a === fav) score += 2;
    else if (a === unfav) score -= 1;
    if (b === fav) score += 2;
    else if (b === unfav) score -= 1;
    if (c === fav) score += 2;
    else if (c === unfav) score -= 1;
    if (score > best) {
      best = score;
    }
  }
  return best;
}

/**
 * 任意個数（0〜3枠）のサブギアパワーに対するブランド相性スコアを全18傾向ブランドで評価し、
 * 正のスコアを持つブランドをスコア降順で返す
 */
export function evaluateBrandsForAbilities(
  abilities: readonly NormalAbilityId[],
): { recommendedBrands: BrandRecommendation[]; bestBrandScore: number } {
  if (abilities.length === 0) {
    return { recommendedBrands: [], bestBrandScore: 0 };
  }

  const indices = abilities.map((id) => ABILITY_INDEX_MAP.get(id)!);
  const recommendations: (BrandRecommendation & { _order: number })[] = [];

  for (let i = 0; i < BIASED_BRANDS.length; i++) {
    const brand = BIASED_BRANDS[i];
    let favoredMatches = 0;
    let unfavoredMatches = 0;
    for (let j = 0; j < indices.length; j++) {
      const idx = indices[j];
      if (idx === brand.favoredIdx) favoredMatches++;
      else if (idx === brand.unfavoredIdx) unfavoredMatches++;
    }

    const score = favoredMatches * 2 - unfavoredMatches;
    if (score > 0) {
      recommendations.push({
        brandId: brand.brandId,
        brandNameJa: brand.brandNameJa,
        favoredAbility: brand.favoredAbility,
        score,
        favoredMatches,
        unfavoredMatches,
        _order: brand.order,
      });
    }
  }

  recommendations.sort((x, y) => y.score - x.score || x._order - y._order);

  const recommendedBrands: BrandRecommendation[] = recommendations.map(
    ({ _order: _, ...rest }) => rest,
  );
  const bestBrandScore = recommendedBrands[0]?.score ?? 0;

  return { recommendedBrands, bestBrandScore };
}

/**
 * 物理ギア1個（サブ3枠）に対するブランド相性スコアを全18傾向ブランドで評価し、
 * 正のスコアを持つブランドをスコア降順で返す
 */
export function evaluateGearBrands(
  subs: readonly [NormalAbilityId, NormalAbilityId, NormalAbilityId],
): { recommendedBrands: BrandRecommendation[]; bestBrandScore: number } {
  return evaluateBrandsForAbilities(subs);
}
