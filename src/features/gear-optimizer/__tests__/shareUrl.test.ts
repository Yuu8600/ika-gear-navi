import { describe, expect, it } from 'vitest';
import { ABILITIES } from '../../../data';
import { createDefaultCustomSlotBuild, evaluateCustomSlotBuild } from '../customSlotCost';
import { createDefaultFreeGears, evaluateFreeGears } from '../freeGearCost';
import {
  createDefaultMultiWeaponEntries,
  optimizeMultiWeaponBuild,
} from '../multiWeaponOptimizer';
import {
  buildCustomSlotShareText,
  buildCustomSlotShareUrl,
  buildFreeGearsShareText,
  buildFreeGearsShareUrl,
  buildMultiWeaponShareText,
  buildMultiWeaponShareUrl,
  decodeCustomSlotPlanFromQuery,
  decodeFreeGearsPlanFromQuery,
  decodeMultiWeaponPlanFromQuery,
  encodeCustomSlotPlanToQuery,
  encodeFreeGearsPlanToQuery,
  encodeMultiWeaponPlanToQuery,
} from '../shareUrl';

function toBase64Url(obj: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

describe('URLシェア機能 (shareUrl: ?splan= / ?fplan=)', () => {
  it('ブキ構成（?splan=...）のエンコード→デコード往復一致と不正入力拒否が正しく機能すること', () => {
    const custom = createDefaultCustomSlotBuild();
    custom.label = 'スシ 1.3練習用★';
    custom.slots.head.mainOwned = false;
    custom.slots.clothing.subs[0].owned = true;
    custom.slots.clothing.subs[1].owned = true;

    const encoded = encodeCustomSlotPlanToQuery(custom);
    const decoded = decodeCustomSlotPlanFromQuery(encoded);

    expect(decoded).not.toBeNull();
    expect(decoded!.label).toBe('スシ 1.3練習用★');
    expect(decoded!.presetId).toBe('splattershot');
    expect(decoded!.slots.head.mainOwned).toBe(false);
    expect(decoded!.slots.clothing.subs.map((s) => s.owned)).toEqual([true, true, false]);
    expect(decoded!.slots.shoes).toEqual(custom.slots.shoes);

    const doublerIdx = ABILITIES.findIndex((a) => a.id === 'ability_doubler');
    const stealthJumpIdx = ABILITIES.findIndex((a) => a.id === 'stealth_jump');

    const badPayloads = [
      '',
      '!!!bad!!!',
      toBase64Url({ v: 2, l: 'x', s: [] }),
      // アタマにクツ専用 stealth_jump
      toBase64Url({
        v: 1,
        l: '不正部位',
        p: '',
        s: [
          [stealthJumpIdx, 1, 0, 0, 0, 0, 0, 0],
          [0, 1, 0, 0, 0, 0, 0, 0],
          [0, 1, 0, 0, 0, 0, 0, 0],
        ],
      }),
      // ability_doubler 指定
      toBase64Url({
        v: 1,
        l: '倍化',
        p: '',
        s: [
          [0, 1, 0, 0, 0, 0, 0, 0],
          [doublerIdx, 1, 0, 0, 0, 0, 0, 0],
          [0, 1, 0, 0, 0, 0, 0, 0],
        ],
      }),
    ];
    for (const bad of badPayloads) {
      expect(decodeCustomSlotPlanFromQuery(bad)).toBeNull();
    }

    const shareUrl = buildCustomSlotShareUrl(
      custom,
      'http://localhost:5173/ika-gear-navi/?plan=old&fplan=old2',
    );
    expect(shareUrl).toContain('?splan=');
    expect(shareUrl).not.toContain('plan=old');
    expect(shareUrl).not.toContain('fplan=');

    const evaluation = evaluateCustomSlotBuild(custom)!;
    const shareText = buildCustomSlotShareText(evaluation, custom, shareUrl);
    expect(shareText).toContain('【イカギア最安ナビ】ブキ構成ギア設計図');
    expect(shareText).toContain('スシ 1.3練習用★');
    expect(shareText).toContain('ゼロから最安分散 90個');
    expect(shareText).toContain(shareUrl);
  });

  it('自由ギア一覧（?fplan=...）のエンコード→デコード往復一致・不正拒否（20件超・部位違反・倍化含む）・テキスト出力が正しく機能すること', () => {
    const items = createDefaultFreeGears();
    items[0].label = '汎用ステジャ★';
    items[0].mainOwned = false;
    items[0].subs[0].owned = true;
    items[1].created = true;

    const encoded = encodeFreeGearsPlanToQuery(items);
    const decoded = decodeFreeGearsPlanFromQuery(encoded);

    expect(decoded).not.toBeNull();
    expect(decoded).toHaveLength(2);
    expect(decoded![0].slot).toBe('shoes');
    expect(decoded![0].label).toBe('汎用ステジャ★');
    expect(decoded![0].mainOwned).toBe(false);
    expect(decoded![0].subs[0].owned).toBe(true);
    expect(decoded![0].created).toBe(false);
    expect(decoded![1].created).toBe(true);

    const doublerIdx = ABILITIES.findIndex((a) => a.id === 'ability_doubler');
    const stealthJumpIdx = ABILITIES.findIndex((a) => a.id === 'stealth_jump');

    const badPayloads = [
      '',
      '!!!invalid!!!',
      toBase64Url({ v: 2, g: [] }),
      toBase64Url({ v: 1, g: [] }), // 0件
      // 21件（上限20超）
      toBase64Url({
        v: 1,
        g: Array.from({ length: 21 }, () => [0, 'x', 0, 1, 0, 0, 0, 0, 0, 0, 0]),
      }),
      // アタマにクツ専用 stealth_jump
      toBase64Url({
        v: 1,
        g: [[0, '不正部位', stealthJumpIdx, 1, 0, 0, 0, 0, 0, 0, 0]],
      }),
      // ability_doubler 指定
      toBase64Url({
        v: 1,
        g: [[1, '倍化', doublerIdx, 1, 0, 0, 0, 0, 0, 0, 0]],
      }),
    ];
    for (const bad of badPayloads) {
      expect(decodeFreeGearsPlanFromQuery(bad)).toBeNull();
    }

    const shareUrl = buildFreeGearsShareUrl(
      items,
      'http://localhost:5173/ika-gear-navi/?splan=old',
    );
    expect(shareUrl).toContain('?fplan=');
    expect(shareUrl).not.toContain('splan=old');

    const evaluation = evaluateFreeGears(items)!;
    const shareText = buildFreeGearsShareText(evaluation, items, shareUrl);
    expect(shareText).toContain('【イカギア最安ナビ】自由ギア設計図');
    expect(shareText).toContain('汎用ステジャ★');
    expect(shareText).toContain('作成済');
    expect(shareText).toContain(shareUrl);
  });

  it('複数ブキ兼用（?mplan=...）のエンコード→デコード往復一致・不正拒否・テキスト出力が正しく機能すること', () => {
    const entries = createDefaultMultiWeaponEntries();
    entries[0].label = 'スシ前衛★';
    entries[1].slots.shoes.mainOwned = false;

    const encoded = encodeMultiWeaponPlanToQuery(entries);
    const decoded = decodeMultiWeaponPlanFromQuery(encoded);

    expect(decoded).not.toBeNull();
    expect(decoded).toHaveLength(2);
    expect(decoded![0].label).toBe('スシ前衛★');
    expect(decoded![1].slots.shoes.mainOwned).toBe(false);
    expect(decoded![0].slots).toEqual(entries[0].slots);

    const doublerIdx = ABILITIES.findIndex((a) => a.id === 'ability_doubler');
    const stealthJumpIdx = ABILITIES.findIndex((a) => a.id === 'stealth_jump');
    const validSlots = [
      [0, 1, 0, 0, 0, 0, 0, 0],
      [0, 1, 0, 0, 0, 0, 0, 0],
      [0, 1, 0, 0, 0, 0, 0, 0],
    ];

    const badPayloads = [
      '',
      '!!!bad!!!',
      toBase64Url({ v: 2, w: [] }),
      // 1ブキのみ（下限2未満）
      toBase64Url({ v: 1, w: [{ l: 'A', s: validSlots }] }),
      // 5ブキ（上限4超）
      toBase64Url({
        v: 1,
        w: Array.from({ length: 5 }, (_, i) => ({ l: `W${i}`, s: validSlots })),
      }),
      // アタマにクツ専用 stealth_jump
      toBase64Url({
        v: 1,
        w: [
          {
            l: '不正部位',
            s: [
              [stealthJumpIdx, 1, 0, 0, 0, 0, 0, 0],
              [0, 1, 0, 0, 0, 0, 0, 0],
              [0, 1, 0, 0, 0, 0, 0, 0],
            ],
          },
          { l: '正常', s: validSlots },
        ],
      }),
      // ability_doubler 指定
      toBase64Url({
        v: 1,
        w: [
          {
            l: '倍化',
            s: [
              [0, 1, 0, 0, 0, 0, 0, 0],
              [doublerIdx, 1, 0, 0, 0, 0, 0, 0],
              [0, 1, 0, 0, 0, 0, 0, 0],
            ],
          },
          { l: '正常', s: validSlots },
        ],
      }),
    ];
    for (const bad of badPayloads) {
      expect(decodeMultiWeaponPlanFromQuery(bad)).toBeNull();
    }

    const shareUrl = buildMultiWeaponShareUrl(
      entries,
      'http://localhost:5173/ika-gear-navi/?splan=old&fplan=old2',
    );
    expect(shareUrl).toContain('?mplan=');
    expect(shareUrl).not.toContain('splan=');
    expect(shareUrl).not.toContain('fplan=');

    const result = optimizeMultiWeaponBuild(entries)!;
    const shareText = buildMultiWeaponShareText(result, shareUrl);
    expect(shareText).toContain('【イカギア最安ナビ】複数ブキ兼用ギア設計図');
    expect(shareText).toContain('スシ前衛★');
    expect(shareText).toContain('2ブキ兼用');
    expect(shareText).toContain(shareUrl);
  });
});
