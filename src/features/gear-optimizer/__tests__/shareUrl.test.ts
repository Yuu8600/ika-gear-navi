import { describe, expect, it } from 'vitest';
import {
  createDefaultMultiWeaponEntries,
  createMultiWeaponEntryFromPreset,
  evaluateMultiWeaponPlanComparison,
  rankPhysicalGearsForCrafting,
} from '../multiWeaponOptimizer';
import {
  buildMultiWeaponShareText,
  buildMultiWeaponShareUrl,
  decodeLegacySplanToWeaponEntries,
  decodeMultiWeaponPlanFromQuery,
  encodeCustomSlotPlanToQuery,
  encodeMultiWeaponPlanToQuery,
} from '../shareUrl';

describe('URLシェア ＆ テキストコピー (shareUrl)', () => {
  it('1. 1ブキおよび複数ブキ（1〜4本）を ?mplan= で往復エンコード・デコードでき、不正パラメータは null を返すこと', () => {
    // 1ブキ
    const oneWeapon = [createMultiWeaponEntryFromPreset('splattershot', 'mw-1')];
    const encodedOne = encodeMultiWeaponPlanToQuery(oneWeapon);
    const decodedOne = decodeMultiWeaponPlanFromQuery(encodedOne);
    expect(decodedOne).not.toBeNull();
    expect(decodedOne).toHaveLength(1);
    expect(decodedOne![0].label).toBe('スプラシューター');

    // 2ブキ
    const twoWeapons = createDefaultMultiWeaponEntries();
    const shareUrl = buildMultiWeaponShareUrl(
      twoWeapons,
      'https://yuu8600.github.io/ika-gear-navi/',
    );
    const parsed = new URL(shareUrl);
    const mplan = parsed.searchParams.get('mplan');
    expect(mplan).toBeTruthy();

    const decodedTwo = decodeMultiWeaponPlanFromQuery(mplan!);
    expect(decodedTwo).not.toBeNull();
    expect(decodedTwo).toHaveLength(2);
    expect(decodedTwo![0].label).toBe('スプラシューター');
    expect(decodedTwo![1].label).toBe('.52ガロン');

    // 破損・空文字は安全に null
    expect(decodeMultiWeaponPlanFromQuery('')).toBeNull();
    expect(decodeMultiWeaponPlanFromQuery('!!!invalid!!!')).toBeNull();
  });

  it('2. 旧 ?splan= 共有URLが1ブキの CompleteMultiWeaponEntry[] として後方互換デコードされること', () => {
    const one = createMultiWeaponEntryFromPreset('52_gal', 'mw-1');
    const legacyEncoded = encodeCustomSlotPlanToQuery({
      label: one.label,
      presetId: one.presetId,
      slots: one.slots,
    });

    const decoded = decodeLegacySplanToWeaponEntries(legacyEncoded);
    expect(decoded).not.toBeNull();
    expect(decoded).toHaveLength(1);
    expect(decoded![0].label).toBe('.52ガロン');
    expect(decoded![0].slots.head.main).toBe(one.slots.head.main);

    expect(decodeLegacySplanToWeaponEntries('corrupted')).toBeNull();
  });

  it('3. buildMultiWeaponShareText が新プラン名（カケラ最小／そのまま作成）・STEP順・在庫表記なしで簡潔に整形されること', () => {
    const entries = createDefaultMultiWeaponEntries();
    const cmp = evaluateMultiWeaponPlanComparison(entries)!;
    const roadmap = rankPhysicalGearsForCrafting(cmp.optimizedResult.physicalGears);
    const url = buildMultiWeaponShareUrl(
      entries,
      'https://yuu8600.github.io/ika-gear-navi/',
    );

    const optText = buildMultiWeaponShareText(cmp.optimizedResult, url, {
      planVariant: 'optimized',
      roadmap,
    });
    expect(optText).toContain('カケラ最小（おすすめ）');
    expect(optText).toContain('スプラシューター / .52ガロン');
    expect(optText).toContain('STEP 1');
    expect(optText).not.toContain('手持ちかけら');
    expect(optText).not.toContain('不足');
    expect(optText).not.toContain('少し調整して安くする');
    expect(optText).toContain(url);

    const asEnteredText = buildMultiWeaponShareText(cmp.asEnteredResult, url, {
      planVariant: 'as_entered',
    });
    expect(asEnteredText).toContain('そのまま作成');
  });
});
