import { describe, expect, it } from 'vitest';
import { ABILITIES, WEAPON_PRESETS } from '../../../data';
import type { NormalAbilityId } from '../../../types/gear';
import { optimizeGears, presetToWeaponTarget } from '../index';
import {
  buildBlueprintShareText,
  buildCustomSlotShareText,
  buildCustomSlotShareUrl,
  buildShareUrl,
  decodeCustomSlotPlanFromQuery,
  decodePlanFromQuery,
  encodeCustomSlotPlanToQuery,
  encodePlanToQuery,
} from '../shareUrl';
import { createDefaultCustomSlotBuild, evaluateCustomSlotBuild } from '../customSlotCost';
import type { EditableWeaponTarget } from '../useGearPlanState';

function fromPreset(presetId: string, instanceId: string, customLabel?: string): EditableWeaponTarget {
  const preset = WEAPON_PRESETS.find((p) => p.id === presetId)!;
  return {
    instanceId,
    label: customLabel ?? preset.weaponNameJa,
    presetId: preset.id,
    main: { ...preset.main },
    subCounts: { ...(preset.subCounts as Partial<Record<NormalAbilityId, number>>) },
  };
}

describe('URLシェア機能 (shareUrl)', () => {
  it('1〜3ブキおよび両 mainCostMode でエンコード→デコードが完全往復一致すること', () => {
    const oneWeapon = [fromPreset('splattershot', 'target-1', 'スシ前衛カスタム★')];
    const encoded1 = encodePlanToQuery(oneWeapon, 'shop_or_gesotown');
    const decoded1 = decodePlanFromQuery(encoded1);

    expect(decoded1).not.toBeNull();
    expect(decoded1!.mainCostMode).toBe('shop_or_gesotown');
    expect(decoded1!.targets).toHaveLength(1);
    expect(decoded1!.targets[0].label).toBe('スシ前衛カスタム★');
    expect(decoded1!.targets[0].main).toEqual(oneWeapon[0].main);
    expect(decoded1!.targets[0].subCounts).toEqual(oneWeapon[0].subCounts);

    const threeWeapons = [
      fromPreset('splattershot', 'target-1'),
      fromPreset('52_gal', 'target-2'),
      fromPreset('splat_roller', 'target-3', 'ローラー潜伏用（ヤグラ）'),
    ];
    const encoded3 = encodePlanToQuery(threeWeapons, 'rewrite_all');
    const decoded3 = decodePlanFromQuery(encoded3);

    expect(decoded3).not.toBeNull();
    expect(decoded3!.mainCostMode).toBe('rewrite_all');
    expect(decoded3!.targets).toHaveLength(3);
    expect(decoded3!.targets.map((t) => t.label)).toEqual([
      'スプラシューター',
      '.52ガロン',
      'ローラー潜伏用（ヤグラ）',
    ]);
    for (let i = 0; i < 3; i++) {
      expect(decoded3!.targets[i].main).toEqual(threeWeapons[i].main);
      expect(decoded3!.targets[i].subCounts).toEqual(threeWeapons[i].subCounts);
    }
  });

  it('不正・改ざん・破損・部位制約違反・サブ合計!=9・ability_doubler に対して安全に null を返すこと', () => {
    const toBase64Url = (obj: unknown) => {
      const bytes = new TextEncoder().encode(JSON.stringify(obj));
      let bin = '';
      for (const b of bytes) bin += String.fromCharCode(b);
      return btoa(bin).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
    };

    const doublerIdx = ABILITIES.findIndex((a) => a.id === 'ability_doubler');
    const stealthJumpIdx = ABILITIES.findIndex((a) => a.id === 'stealth_jump'); // クツ専用

    const invalidInputs = [
      '',
      '   ',
      '!!!not-base64!!!',
      'a'.repeat(5000),
      toBase64Url({ v: 2, m: 0, t: [] }), // バージョン違い
      toBase64Url({ v: 1, m: 0, t: [] }), // 0ブキ
      // サブ合計が 8（!= 9）
      toBase64Url({
        v: 1,
        m: 0,
        t: [['テスト', 'splattershot', 0, 0, 0, [[0, 8]]]],
      }),
      // クツ専用メインをアタマに指定（部位制約違反）
      toBase64Url({
        v: 1,
        m: 0,
        t: [['テスト', 'splattershot', stealthJumpIdx, 0, 0, [[0, 9]]]],
      }),
      // ability_doubler 指定
      toBase64Url({
        v: 1,
        m: 0,
        t: [['テスト', 'splattershot', 0, doublerIdx, 0, [[0, 9]]]],
      }),
      // 範囲外インデックス
      toBase64Url({
        v: 1,
        m: 0,
        t: [['テスト', 'splattershot', 999, 0, 0, [[0, 9]]]],
      }),
    ];

    for (const bad of invalidInputs) {
      expect(decodePlanFromQuery(bad), bad.slice(0, 40)).toBeNull();
    }
  });

  it('buildShareUrl と buildBlueprintShareText が簡潔で共有可能な文字列を生成すること', () => {
    const targets = [
      fromPreset('splattershot', 'target-1'),
      fromPreset('52_gal', 'target-2'),
    ];
    const result = optimizeGears({
      targets: targets.map((t) => ({
        ...presetToWeaponTarget(WEAPON_PRESETS.find((p) => p.id === t.presetId)!),
        weaponId: t.instanceId,
      })),
      options: { mainCostMode: 'shop_or_gesotown' },
    });

    const url = buildShareUrl(targets, 'shop_or_gesotown', 'http://localhost:5173/ika-gear-navi/');
    expect(url).toContain('?plan=');

    const text = buildBlueprintShareText(result, targets, 'shop_or_gesotown', url);
    expect(text).toContain('【イカギア最安ナビ】ギア設計図');
    expect(text).toContain('スプラシューター / .52ガロン');
    expect(text).toContain('6個→4個に圧縮');
    expect(text).toContain('★2ブキ兼用');
    expect(text).toContain(url);
  });

  it('部位ごと設計（?splan=...）のエンコード→デコード往復一致と不正入力拒否が正しく機能すること', () => {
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

    // 不正・改ざん・部位制約違反・ability_doubler の拒否
    const toBase64Url = (obj: unknown) => {
      const bytes = new TextEncoder().encode(JSON.stringify(obj));
      let bin = '';
      for (const b of bytes) bin += String.fromCharCode(b);
      return btoa(bin).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
    };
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

    // URL生成とテキストコピー生成
    const shareUrl = buildCustomSlotShareUrl(custom, 'http://localhost:5173/ika-gear-navi/?plan=old');
    expect(shareUrl).toContain('?splan=');
    expect(shareUrl).not.toContain('plan=old');

    const evaluation = evaluateCustomSlotBuild(custom)!;
    expect(evaluation).not.toBeNull();
    const shareText = buildCustomSlotShareText(evaluation, custom, shareUrl);
    expect(shareText).toContain('【イカギア最安ナビ】部位ごとギア設計図');
    expect(shareText).toContain('スシ 1.3練習用★');
    expect(shareText).toContain('ゼロから最安分散 90個');
    expect(shareText).toContain(shareUrl);
  });
});
