import { describe, expect, it } from 'vitest';
import { ABILITIES, BRANDS } from '../../src/data';
import {
  ABILITY_NAME_MAP,
  BRAND_INTERNAL_ID_MAP,
  BRAND_NAME_MAP,
  resolveAbilityId,
  resolveBrandId,
  sanitizeGesotownPayload,
} from '../lib/sanitizeGesotown.mjs';
import { assertNoForbiddenContent } from '../lib/splatoon3InkClient.mjs';

describe('splatoon3.ink 浄化パイプライン (sanitizeGesotown)', () => {
  it('pickupBrand.brandGears と limitedGears を正しく浄化し、画像URL系フィールドを完全消去すること', () => {
    const mockGearJson = {
      data: {
        gesotown: {
          pickupBrand: {
            image: { url: 'https://assets.splatoon3.ink/splatnet/v3/banner.png' },
            saleEndTime: '2026-12-27T00:00:00Z',
            brand: {
              id: 'QnJhbmQtMTU=', // Brand-15 (Annaki)
              name: 'Annaki',
              image: { url: 'https://assets.splatoon3.ink/splatnet/v3/brand.png' },
            },
            brandGears: [
              {
                id: 'sale-pickup-1',
                saleEndTime: '2026-12-27T00:00:00Z',
                price: 2400,
                gear: {
                  __splatoon3ink_id: 'gear-001',
                  __typename: 'HeadGear',
                  name: 'Annaki Charms',
                  image: { url: 'https://assets.splatoon3.ink/splatnet/v3/gear.png' },
                  primaryGearPower: {
                    __splatoon3ink_id: '719305cabfd863f9',
                    name: 'Comeback',
                    image: { url: 'https://assets.splatoon3.ink/splatnet/v3/skill.png' },
                  },
                  additionalGearPowers: [
                    { name: 'Unknown', image: { url: 'https://cdn.nintendo.net/u.webp' } },
                    { name: 'Unknown', image: { url: 'https://cdn.nintendo.net/u.webp' } },
                  ],
                  brand: {
                    id: 'QnJhbmQtMTU=',
                    name: 'Annaki',
                    image: { url: 'https://assets.splatoon3.ink/splatnet/v3/brand.png' },
                  },
                },
              },
            ],
          },
          limitedGears: [
            {
              id: 'sale-limited-1',
              saleEndTime: '2026-12-26T18:00:00Z',
              price: 8500,
              gear: {
                __splatoon3ink_id: 'gear-002',
                __typename: 'ShoesGear',
                name: 'Test Boots',
                image: { url: 'https://assets.splatoon3.ink/splatnet/v3/shoes.png' },
                primaryGearPower: {
                  __splatoon3ink_id: 'fc0d34e5084cfa0c',
                  name: 'Stealth Jump',
                  image: { url: 'https://assets.splatoon3.ink/splatnet/v3/sj.png' },
                },
                additionalGearPowers: [{ name: 'Unknown' }, { name: 'Unknown' }, { name: 'Unknown' }],
                brand: {
                  id: 'QnJhbmQtMTk=', // Brand-19 (Barazushi)
                  name: 'Barazushi',
                },
              },
            },
          ],
        },
      },
    };

    const mockJaLocale = {
      gear: {
        'gear-001': { name: 'アナアキチャーム' },
        'gear-002': { name: 'バラズシブーツ' },
      },
      brands: {
        'QnJhbmQtMTU=': { name: 'アナアキ' },
        'QnJhbmQtMTk=': { name: 'バラズシ' },
      },
      powers: {
        '719305cabfd863f9': { name: 'カムバック' },
        fc0d34e5084cfa0c: { name: 'ステルスジャンプ' },
      },
    };

    const result = sanitizeGesotownPayload(
      mockGearJson,
      mockJaLocale,
      '2026-12-26T10:00:00Z',
    );

    expect(result.schemaVersion).toBe(1);
    expect(result.sourceName).toBe('Splatoon3.ink');
    expect(result.pickupBrandId).toBe('annaki');
    expect(result.pickupSaleEndTime).toBe('2026-12-27T00:00:00Z');
    expect(result.items).toHaveLength(2);

    expect(result.items[0]).toEqual({
      id: 'sale-pickup-1',
      source: 'pickup',
      gearNameJa: 'アナアキチャーム',
      slot: 'head',
      brandId: 'annaki',
      mainAbilityId: 'comeback',
      additionalSlots: 2,
      price: 2400,
      saleEndTime: '2026-12-27T00:00:00Z',
    });

    expect(result.items[1]).toEqual({
      id: 'sale-limited-1',
      source: 'limited',
      gearNameJa: 'バラズシブーツ',
      slot: 'shoes',
      brandId: 'barazushi',
      mainAbilityId: 'stealth_jump',
      additionalSlots: 3,
      price: 8500,
      saleEndTime: '2026-12-26T18:00:00Z',
    });

    // シリアライズJSONに禁止文字列が一切含まれないこと
    const serialized = JSON.stringify(result);
    expect(() => assertNoForbiddenContent(serialized)).not.toThrow();
    expect(serialized).not.toMatch(/http|nintendo|image|\.png|\.webp/i);
  });

  it('全21ブランドおよび全26ギアパワーのIDマッピングに漏れがないこと', () => {
    const mappedBrandIds = new Set([
      ...Object.values(BRAND_INTERNAL_ID_MAP),
      ...Object.values(BRAND_NAME_MAP),
    ]);
    for (const brand of BRANDS) {
      expect(mappedBrandIds.has(brand.id), `ブランド未マップ: ${brand.id}`).toBe(true);
      // 日本語名でも確実に解決できること
      expect(resolveBrandId({ name: brand.nameJa })).toBe(brand.id);
    }

    const mappedAbilityIds = new Set(Object.values(ABILITY_NAME_MAP));
    for (const ability of ABILITIES) {
      expect(mappedAbilityIds.has(ability.id), `ギアパワー未マップ: ${ability.id}`).toBe(true);
      // 日本語名（全角括弧含む）でも確実に解決できること
      expect(resolveAbilityId({ name: ability.nameJa })).toBe(ability.id);
    }
  });

  it('画像URLや禁止パターン混入時に assertNoForbiddenContent が即座にエラーを投げること', () => {
    const badSamples = [
      '{"url":"https://assets.splatoon3.ink/foo.png"}',
      '{"url":"http://example.com/a"}',
      '{"vendor":"nintendo"}',
      '{"image":"foo"}',
      '{"file":"icon.png"}',
      '{"file":"icon.webp"}',
      '{"path":"splatnet/v3/gear"}',
    ];

    for (const sample of badSamples) {
      expect(() => assertNoForbiddenContent(sample), sample).toThrow();
    }
  });
});
