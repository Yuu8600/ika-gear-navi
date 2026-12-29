// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FreeGearItem, NormalAbilityId } from '../../../types/gear';
import {
  buildEffectiveOwnedGearPool,
  createOwnedGearItem,
  duplicateOwnedGearItem,
  loadOwnedGearsFromStorage,
  MAX_OWNED_GEARS,
  MAX_OWNED_GEAR_LABEL_LENGTH,
  OWNED_GEARS_STORAGE_KEY,
  sanitizeOwnedGearLabel,
  saveOwnedGearsToStorage,
  updateOwnedGearItem,
} from '../ownedGearBox';

describe('手持ちギアボックス永続化＆自動連携プール (ownedGearBox)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('1. createOwnedGearItem：空サブ(null)許容・ラベル空時の自動生成・ディープコピー・部位専用バリデーション', () => {
    const subs: [
      NormalAbilityId | null,
      NormalAbilityId | null,
      NormalAbilityId | null,
    ] = ['swim_speed_up', null, null];

    const created = createOwnedGearItem({
      slot: 'head',
      label: '   ',
      main: 'comeback',
      subs,
      now: 1700000000000,
    });

    expect(created.id).toBe('owned-1700000000000-1');
    expect(created.slot).toBe('head');
    expect(created.label).toBe('アタマ（カムバ）');
    expect(created.main).toBe('comeback');
    expect(created.subs).toEqual(['swim_speed_up', null, null]);

    // 元の配列変更が反映されないこと（ディープコピー）
    subs[1] = 'quick_super_jump';
    expect(created.subs).toEqual(['swim_speed_up', null, null]);

    // 部位制約違反（shoes に comeback）はエラー
    expect(() =>
      createOwnedGearItem({
        slot: 'shoes',
        label: '不正ギア',
        main: 'comeback',
        subs: [null, null, null],
      }),
    ).toThrow();

    // ability_doubler（フェスT専用）はエラー
    expect(() =>
      createOwnedGearItem({
        slot: 'clothing',
        label: 'フェスT',
        main: 'ability_doubler',
        subs: [null, null, null],
      }),
    ).toThrow();
  });

  it('2. updateOwnedGearItem / duplicateOwnedGearItem / sanitizeOwnedGearLabel（30文字上限）', () => {
    const longLabel = 'あ'.repeat(50);
    expect(
      sanitizeOwnedGearLabel(longLabel, 'swim_speed_up', 'shoes').length,
    ).toBe(MAX_OWNED_GEAR_LABEL_LENGTH);

    const base = createOwnedGearItem({
      slot: 'clothing',
      label: 'イカニン白T',
      main: 'ninja_squid',
      subs: ['swim_speed_up', 'intensify_action', null],
      now: 1000,
    });

    const updated = updateOwnedGearItem(
      base,
      {
        label: 'イカニン黒T',
        subs: ['swim_speed_up', 'intensify_action', 'quick_super_jump'],
      },
      2000,
    );
    expect(updated.label).toBe('イカニン黒T');
    expect(updated.subs).toEqual([
      'swim_speed_up',
      'intensify_action',
      'quick_super_jump',
    ]);
    expect(updated.updatedAt).toBe(2000);
    // 元オブジェクト不変
    expect(base.label).toBe('イカニン白T');
    expect(base.subs[2]).toBeNull();

    const duplicated = duplicateOwnedGearItem(updated, [updated.id], 3000);
    expect(duplicated.id).not.toBe(updated.id);
    expect(duplicated.label).toBe('イカニン黒T コピー');
    expect(duplicated.subs).toEqual(updated.subs);
  });

  it('3. loadOwnedGearsFromStorage / saveOwnedGearsToStorage：破損JSON・不正エントリの個別スキップ・30件上限・書き込み失敗ハンドリング', () => {
    // 破損JSONは空配列フォールバック
    window.localStorage.setItem(OWNED_GEARS_STORAGE_KEY, '{broken-json');
    expect(loadOwnedGearsFromStorage()).toEqual([]);

    // 正常1件＋不正エントリ混在 → 正常な1件だけ安全復元
    const validItem = createOwnedGearItem({
      slot: 'shoes',
      label: 'ステジャン靴',
      main: 'stealth_jump',
      subs: ['ink_resistance_up', null, 'quick_super_jump'],
      now: 1234,
    });
    window.localStorage.setItem(
      OWNED_GEARS_STORAGE_KEY,
      JSON.stringify([
        validItem,
        { id: 'bad-slot', slot: 'hat', label: 'x', main: 'comeback', subs: [null, null, null], createdAt: 1, updatedAt: 1 },
        { id: 'bad-main', slot: 'shoes', label: 'x', main: 'comeback', subs: [null, null, null], createdAt: 1, updatedAt: 1 },
        { id: 'bad-sub', slot: 'shoes', label: 'x', main: 'stealth_jump', subs: ['unknown_sub', null, null], createdAt: 1, updatedAt: 1 },
        validItem, // 重複IDはスキップ
      ]),
    );
    const loaded = loadOwnedGearsFromStorage();
    expect(loaded).toHaveLength(1);
    expect(loaded[0]).toEqual(validItem);

    // 30件上限
    const many = Array.from({ length: MAX_OWNED_GEARS + 5 }, (_, idx) =>
      createOwnedGearItem({
        slot: 'head',
        label: `ギア${idx + 1}`,
        main: 'swim_speed_up',
        subs: [null, null, null],
        existingIds: [],
        now: 1000 + idx,
      }),
    );
    const saveRes = saveOwnedGearsToStorage(many);
    expect(saveRes.ok).toBe(true);
    expect(loadOwnedGearsFromStorage()).toHaveLength(MAX_OWNED_GEARS);

    // QuotaExceededError 等の書き込み例外は ok: false で返却
    const spy = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('QuotaExceededError');
      });
    const failedRes = saveOwnedGearsToStorage([validItem]);
    expect(failedRes.ok).toBe(false);
    expect(failedRes.error).toBeTruthy();
    spy.mockRestore();
  });

  it('4. buildEffectiveOwnedGearPool：手動登録＋自由ギア(created:true)の自動合算・未作成除外・完全重複排除', () => {
    const manualHead = createOwnedGearItem({
      slot: 'head',
      label: 'カムバ頭',
      main: 'comeback',
      subs: ['swim_speed_up', 'intensify_action', null],
      now: 1000,
    });

    const freeGears: FreeGearItem[] = [
      // created: true → 自動連携に含まれる
      {
        id: 'fg-1',
        slot: 'shoes',
        label: 'ステジャン汎用靴',
        main: 'stealth_jump',
        mainOwned: true,
        subs: [
          { abilityId: 'ink_resistance_up', owned: true },
          { abilityId: 'quick_super_jump', owned: true },
          { abilityId: 'sub_resistance_up', owned: true },
        ],
        created: true,
      },
      // created: false → 除外される
      {
        id: 'fg-2',
        slot: 'clothing',
        label: '未作成フク',
        main: 'ninja_squid',
        mainOwned: false,
        subs: [
          { abilityId: 'swim_speed_up', owned: false },
          { abilityId: 'swim_speed_up', owned: false },
          { abilityId: 'swim_speed_up', owned: false },
        ],
        created: false,
      },
      // 手動登録と同一構成・同一ラベル → 重複排除される
      {
        id: 'fg-3',
        slot: 'head',
        label: 'カムバ頭',
        main: 'comeback',
        mainOwned: true,
        subs: [
          { abilityId: 'intensify_action', owned: true },
          { abilityId: 'swim_speed_up', owned: true },
          { abilityId: null, owned: false },
        ],
        created: true,
      },
    ];

    const pool = buildEffectiveOwnedGearPool([manualHead], freeGears);
    expect(pool).toHaveLength(2);
    expect(pool[0].source).toBe('owned_box');
    expect(pool[0].id).toBe(manualHead.id);
    expect(pool[1].source).toBe('free_gear_created');
    expect(pool[1].id).toBe('free:fg-1');
    expect(pool[1].label).toBe('ステジャン汎用靴');
  });
});
