// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SharedPhysicalGearPlan } from '../../../types/gear';
import {
  applyCraftedGearToOwnedBox,
  createOwnedGearItem,
  duplicateOwnedGearItem,
  loadOwnedGearsFromStorage,
  MAX_OWNED_GEARS,
  MAX_OWNED_GEAR_LABEL_LENGTH,
  OWNED_GEARS_STORAGE_KEY,
  ownedGearBoxToCandidates,
  sanitizeOwnedGearLabel,
  saveOwnedGearsToStorage,
  updateOwnedGearItem,
} from '../ownedGearBox';

describe('持ってるギア永続化＆作った！登録ヘルパー (ownedGearBox)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('1. createOwnedGearItem：空サブ(null)許容・ラベル空時の自動生成・ディープコピー・部位専用バリデーション', () => {
    const subs: [
      'swim_speed_up' | 'quick_super_jump' | null,
      'swim_speed_up' | 'quick_super_jump' | null,
      'swim_speed_up' | 'quick_super_jump' | null,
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
    expect(base.label).toBe('イカニン白T');
    expect(base.subs[2]).toBeNull();

    const duplicated = duplicateOwnedGearItem(updated, [updated.id], 3000);
    expect(duplicated.id).not.toBe(updated.id);
    expect(duplicated.label).toBe('イカニン黒T コピー');
    expect(duplicated.subs).toEqual(updated.subs);
  });

  it('3. loadOwnedGearsFromStorage / saveOwnedGearsToStorage：破損JSON・不正スキップ・30件上限・書き込み失敗', () => {
    window.localStorage.setItem(OWNED_GEARS_STORAGE_KEY, '{broken-json');
    expect(loadOwnedGearsFromStorage()).toEqual([]);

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
        validItem,
      ]),
    );
    const loaded = loadOwnedGearsFromStorage();
    expect(loaded).toHaveLength(1);
    expect(loaded[0]).toEqual(validItem);

    const candidates = ownedGearBoxToCandidates(loaded);
    expect(candidates).toHaveLength(1);
    expect(candidates[0].id).toBe(validItem.id);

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

  it('4. applyCraftedGearToOwnedBox：新規作成の追加・一部上書きギアの重複なし更新・上限30着エラー', () => {
    const newPhysicalGear: SharedPhysicalGearPlan = {
      id: 'mw-gear-1',
      slot: 'shoes',
      main: 'stealth_jump',
      mainOwned: true,
      subs: ['ink_resistance_up', 'quick_super_jump', 'sub_resistance_up'],
      usedByWeaponIds: ['mw-1', 'mw-2'],
      usedByWeaponLabels: ['スプラシューター', '.52ガロン'],
      isShared: true,
      mainChunkCost: 0,
      mainRecipe: {},
      subChunkCost: 30,
      subChunksByAbility: {
        ink_resistance_up: 10,
        quick_super_jump: 10,
        sub_resistance_up: 10,
      },
      totalChunkCost: 30,
      recommendedBrands: [],
      bestBrandScore: 0,
    };

    // 新規ギアで「作った！」→ 1件追加される
    const createdRes = applyCraftedGearToOwnedBox([], newPhysicalGear, 5000);
    expect(createdRes.ok).toBe(true);
    expect(createdRes.action).toBe('created');
    expect(createdRes.items).toHaveLength(1);
    expect(createdRes.item!.subs).toEqual(newPhysicalGear.subs);
    expect(createdRes.item!.label).toContain('兼用');

    // 一部上書きギアで「作った！」→ 増殖せず既存エントリが上書き更新される
    const existingPartial = createOwnedGearItem({
      slot: 'head',
      label: '育成中カムバ',
      main: 'comeback',
      subs: ['swim_speed_up', null, null],
      now: 1000,
    });
    const partialPhysicalGear: SharedPhysicalGearPlan = {
      ...newPhysicalGear,
      id: 'mw-gear-2',
      slot: 'head',
      main: 'comeback',
      subs: ['swim_speed_up', 'intensify_action', 'quick_super_jump'],
      ownedGearMatch: {
        ownedGearId: existingPartial.id,
        ownedGearLabel: existingPartial.label,
        matchType: 'partial_overwrite',
        keptSubs: ['swim_speed_up'],
        addedSubs: ['intensify_action', 'quick_super_jump'],
        savedChunksByOwnedGear: 10,
      },
    };

    const updatedRes = applyCraftedGearToOwnedBox(
      [existingPartial],
      partialPhysicalGear,
      6000,
    );
    expect(updatedRes.ok).toBe(true);
    expect(updatedRes.action).toBe('updated');
    expect(updatedRes.items).toHaveLength(1);
    expect(updatedRes.item!.id).toBe(existingPartial.id);
    expect(updatedRes.item!.label).toBe('育成中カムバ');
    expect(updatedRes.item!.subs).toEqual([
      'swim_speed_up',
      'intensify_action',
      'quick_super_jump',
    ]);
    expect(updatedRes.item!.updatedAt).toBe(6000);

    // 上限30着に達している場合は新規追加がエラーになる
    const fullBox = Array.from({ length: MAX_OWNED_GEARS }, (_, idx) =>
      createOwnedGearItem({
        slot: 'head',
        label: `既存${idx + 1}`,
        main: 'swim_speed_up',
        subs: [null, null, null],
        existingIds: [],
        now: 100 + idx,
      }),
    );
    const limitRes = applyCraftedGearToOwnedBox(fullBox, newPhysicalGear, 7000);
    expect(limitRes.ok).toBe(false);
    expect(limitRes.error).toContain('上限');
    expect(limitRes.items).toHaveLength(MAX_OWNED_GEARS);
  });
});
