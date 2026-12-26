import { describe, expect, it } from 'vitest';
import type { PhysicalGearPlan } from '../../../types/gear';
import type { SanitizedGesotownItem } from '../../../types/gesotown';
import { getGearSignature } from '../../gear-optimizer/useGearPlanState';
import { evaluateGesotownMatches } from '../matcher';

const NOW = new Date('2026-12-26T12:00:00Z');

const sampleGears: PhysicalGearPlan[] = [
  {
    id: 'shoes-1',
    slot: 'shoes',
    main: 'stealth_jump',
    subs: ['sub_resistance_up', 'intensify_action', 'intensify_action'],
    usedByWeapons: ['w1', 'w2'], // 2ブキ兼用
    subChunkCost: 40,
    mainChunkCost: 0,
    chunkBreakdown: { sub_resistance_up: 10, intensify_action: 30 },
    recommendedBrands: [
      {
        brandId: 'barazushi',
        brandNameJa: 'バラズシ',
        score: 4,
        favoredMatches: 2,
        unfavoredMatches: 0,
      },
    ],
    bestBrandScore: 4,
  },
  {
    id: 'head-1',
    slot: 'head',
    main: 'comeback',
    subs: ['swim_speed_up', 'special_saver', 'quick_super_jump'],
    usedByWeapons: ['w1'], // 単体ブキ
    subChunkCost: 30,
    mainChunkCost: 0,
    chunkBreakdown: { swim_speed_up: 10, special_saver: 10, quick_super_jump: 10 },
    recommendedBrands: [
      {
        brandId: 'zink',
        brandNameJa: 'アイロニック',
        score: 2,
        favoredMatches: 1,
        unfavoredMatches: 0,
      },
    ],
    bestBrandScore: 2,
  },
];

describe('ゲソタウン買い時判定ロジック (evaluateGesotownMatches)', () => {
  it('SS / S / A ランク判定、兼用パーツ優先ソート、販売期限切れ除外が正しく機能すること', () => {
    const items: SanitizedGesotownItem[] = [
      // 期限切れ（除外対象）
      {
        id: 'expired-1',
        source: 'limited',
        gearNameJa: '期限切れクツ',
        slot: 'shoes',
        brandId: 'barazushi',
        mainAbilityId: 'stealth_jump',
        additionalSlots: 3,
        price: 5000,
        saleEndTime: '2026-12-26T11:59:59Z',
      },
      // Aランク: クツ + おすすめブランド一致（メイン違い）
      {
        id: 'item-a',
        source: 'limited',
        gearNameJa: 'バラズシランナー',
        slot: 'shoes',
        brandId: 'barazushi',
        mainAbilityId: 'swim_speed_up',
        additionalSlots: 2,
        price: 3000,
        saleEndTime: '2026-12-26T14:00:00Z',
      },
      // Sランク（単体ブキ・終了早い）: アタマ + カムバ一致（ブランド別）
      {
        id: 'item-s-single',
        source: 'limited',
        gearNameJa: 'カムバキャップ',
        slot: 'head',
        brandId: 'squidforce',
        mainAbilityId: 'comeback',
        additionalSlots: 2,
        price: 2500,
        saleEndTime: '2026-12-26T13:00:00Z',
      },
      // Sランク（兼用パーツ・終了遅い）: クツ + ステジャ一致（ブランド別）→ 兼用優先で item-s-single より先に来る
      {
        id: 'item-s-shared',
        source: 'limited',
        gearNameJa: 'ステジャブーツ',
        slot: 'shoes',
        brandId: 'squidforce',
        mainAbilityId: 'stealth_jump',
        additionalSlots: 3,
        price: 7800,
        saleEndTime: '2026-12-26T20:00:00Z',
      },
      // SSランク（兼用パーツ）: クツ + ステジャ一致 + バラズシ一致
      {
        id: 'item-ss',
        source: 'pickup',
        gearNameJa: 'バラズシステジャ靴',
        slot: 'shoes',
        brandId: 'barazushi',
        mainAbilityId: 'stealth_jump',
        additionalSlots: 3,
        price: 9200,
        saleEndTime: '2026-12-27T00:00:00Z',
      },
      // 未マッチ（フク）
      {
        id: 'item-other',
        source: 'limited',
        gearNameJa: '無関係Tシャツ',
        slot: 'clothing',
        brandId: 'rockenberg',
        mainAbilityId: 'ninja_squid',
        additionalSlots: 1,
        price: 1200,
        saleEndTime: '2026-12-26T16:00:00Z',
      },
    ];

    const res = evaluateGesotownMatches(items, sampleGears, { now: NOW });

    expect(res.expiredItems.map((i) => i.id)).toEqual(['expired-1']);
    expect(res.otherItems.map((i) => i.id)).toEqual(['item-other']);
    expect(res.ssCount).toBe(1);
    expect(res.sCount).toBe(2);
    expect(res.aCount).toBe(1);
    expect(res.highPriorityCount).toBe(3);

    // ランク順 (SS → S → A) かつ 同ランク内は兼用パーツ優先
    expect(res.matches.map((m) => m.item.id)).toEqual([
      'item-ss',
      'item-s-shared',
      'item-s-single',
      'item-a',
    ]);
    expect(res.matches[0].rank).toBe('SS');
    expect(res.matches[0].maxSavedMainChunks).toBe(45);
    expect(res.matches[0].hasSharedGearMatch).toBe(true);
    expect(res.matches[3].rank).toBe('A');
    expect(res.matches[3].maxSavedMainChunks).toBe(0);
  });

  it('作成済みギア除外トグル（excludeCheckedGears）が正しく機能すること', () => {
    const shoesSig = getGearSignature(sampleGears[0]);
    const items: SanitizedGesotownItem[] = [
      {
        id: 'item-ss',
        source: 'pickup',
        gearNameJa: 'バラズシステジャ靴',
        slot: 'shoes',
        brandId: 'barazushi',
        mainAbilityId: 'stealth_jump',
        additionalSlots: 3,
        price: 9200,
        saleEndTime: '2026-12-27T00:00:00Z',
      },
    ];

    // 除外ON（デフォルト）: 作成済みクツはマッチ対象外になる
    const excludedRes = evaluateGesotownMatches(items, sampleGears, {
      now: NOW,
      checkedGearSignatures: [shoesSig],
      excludeCheckedGears: true,
    });
    expect(excludedRes.matches).toHaveLength(0);
    expect(excludedRes.otherItems).toHaveLength(1);

    // 除外OFF: 作成済みでもマッチ対象に含まれる
    const includedRes = evaluateGesotownMatches(items, sampleGears, {
      now: NOW,
      checkedGearSignatures: [shoesSig],
      excludeCheckedGears: false,
    });
    expect(includedRes.matches).toHaveLength(1);
    expect(includedRes.matches[0].rank).toBe('SS');
  });

  it('needsMain=false のギアはメイン一致でも SS/S にならず、おすすめブランド一致時のみ A ランクになること', () => {
    const ownedMainGears: PhysicalGearPlan[] = [
      {
        ...sampleGears[0],
        needsMain: false,
      },
    ];

    const items: SanitizedGesotownItem[] = [
      // メイン一致＋ブランド一致 → needsMain=false なので SS ではなく A ランク（savedMainReplaceChunks=0）
      {
        id: 'item-main-and-brand',
        source: 'pickup',
        gearNameJa: 'バラズシステジャ靴',
        slot: 'shoes',
        brandId: 'barazushi',
        mainAbilityId: 'stealth_jump',
        additionalSlots: 3,
        price: 9200,
        saleEndTime: '2026-12-27T00:00:00Z',
      },
      // メイン一致＋ブランド不一致 → needsMain=false なので S にならず未マッチ（otherItems）
      {
        id: 'item-main-only',
        source: 'limited',
        gearNameJa: '別ブランドステジャ靴',
        slot: 'shoes',
        brandId: 'squidforce',
        mainAbilityId: 'stealth_jump',
        additionalSlots: 3,
        price: 7800,
        saleEndTime: '2026-12-26T20:00:00Z',
      },
    ];

    const res = evaluateGesotownMatches(items, ownedMainGears, { now: NOW });
    expect(res.ssCount).toBe(0);
    expect(res.sCount).toBe(0);
    expect(res.aCount).toBe(1);
    expect(res.highPriorityCount).toBe(0);
    expect(res.matches).toHaveLength(1);
    expect(res.matches[0].item.id).toBe('item-main-and-brand');
    expect(res.matches[0].rank).toBe('A');
    expect(res.matches[0].maxSavedMainChunks).toBe(0);
    expect(res.matches[0].matchedGears[0].needsMain).toBe(false);
    expect(res.otherItems.map((i) => i.id)).toEqual(['item-main-only']);
  });
});
