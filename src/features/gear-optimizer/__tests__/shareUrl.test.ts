import { describe, expect, it } from 'vitest';
import { ABILITIES, WEAPON_PRESETS } from '../../../data';
import type { NormalAbilityId } from '../../../types/gear';
import { optimizeGears, presetToWeaponTarget } from '../index';
import {
  buildBlueprintShareText,
  buildShareUrl,
  decodePlanFromQuery,
  encodePlanToQuery,
} from '../shareUrl';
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
});
