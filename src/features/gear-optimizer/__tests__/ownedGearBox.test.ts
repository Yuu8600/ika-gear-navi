// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SharedPhysicalGearPlan } from '../../../types/gear';
import {
  applyCraftedGearToOwnedBox,
  buildBlueprintSubSlotStates,
  createOwnedGearItem,
  duplicateOwnedGearItem,
  loadOwnedGearsFromStorage,
  MAX_OWNED_GEARS,
  MAX_OWNED_GEAR_LABEL_LENGTH,
  OWNED_GEARS_STORAGE_KEY,
  ownedGearBoxToCandidates,
  sanitizeOwnedGearLabel,
  saveOwnedGearsToStorage,
  toggleBlueprintSubOwnedInBox,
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

  it('5. buildBlueprintSubSlotStates：重複サブ時の所持割当と増分コスト（0/10/20/30）がスプラ3仕様どおりであること', () => {
    // [イカ速, イカ速, 安全靴] で イカ速1枠所持済 → [済/0, 未/20, 未/10]
    const states = buildBlueprintSubSlotStates({
      subs: ['swim_speed_up', 'swim_speed_up', 'ink_resistance_up'],
      ownedGearMatch: {
        ownedGearId: 'o-1',
        ownedGearLabel: 'テスト靴',
        matchType: 'partial_overwrite',
        keptSubs: ['swim_speed_up'],
        addedSubs: ['swim_speed_up', 'ink_resistance_up'],
        savedChunksByOwnedGear: 10,
      },
    });
    expect(states).toEqual([
      { index: 0, abilityId: 'swim_speed_up', isOwned: true, incrementalChunkCost: 0 },
      { index: 1, abilityId: 'swim_speed_up', isOwned: false, incrementalChunkCost: 20 },
      { index: 2, abilityId: 'ink_resistance_up', isOwned: false, incrementalChunkCost: 10 },
    ]);

    // 1.3構成（同種3枠）で所持0→1→2→3の増分コスト合計が 60→50→30→0
    const s0 = buildBlueprintSubSlotStates({
      subs: ['swim_speed_up', 'swim_speed_up', 'swim_speed_up'],
    });
    expect(s0.map((s) => s.incrementalChunkCost)).toEqual([10, 20, 30]);

    const s2 = buildBlueprintSubSlotStates({
      subs: ['swim_speed_up', 'swim_speed_up', 'swim_speed_up'],
      ownedGearMatch: {
        ownedGearId: 'o-1',
        ownedGearLabel: 'テスト',
        matchType: 'partial_overwrite',
        keptSubs: ['swim_speed_up', 'swim_speed_up'],
        addedSubs: ['swim_speed_up'],
        savedChunksByOwnedGear: 30,
      },
    });
    expect(s2.map((s) => [s.isOwned, s.incrementalChunkCost])).toEqual([
      [true, 0],
      [true, 0],
      [false, 30],
    ]);
  });

  it('6. toggleBlueprintSubOwnedInBox：自動作成・空枠追加・不要サブ上書き・自動削除・手動ギア保護・上限30着・永続化互換', () => {
    const baseGear: SharedPhysicalGearPlan = {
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

    // ① 新規ギアの1枠目タップ → autoCreatedFromBlueprint: true で自動追加
    const res1 = toggleBlueprintSubOwnedInBox([], baseGear, 0, 1000);
    expect(res1.ok).toBe(true);
    expect(res1.action).toBe('marked_owned');
    expect(res1.completedGear).toBe(false);
    expect(res1.items).toHaveLength(1);
    expect(res1.items[0].autoCreatedFromBlueprint).toBe(true);
    expect(res1.items[0].subs).toEqual(['ink_resistance_up', null, null]);
    expect(res1.items[0].preferredGearKey).toBeTruthy();

    // LocalStorage 往復で autoCreatedFromBlueprint と preferredGearKey が保持されること
    saveOwnedGearsToStorage(res1.items);
    const reloaded = loadOwnedGearsFromStorage();
    expect(reloaded).toHaveLength(1);
    expect(reloaded[0].autoCreatedFromBlueprint).toBe(true);
    expect(reloaded[0].preferredGearKey).toBe(res1.items[0].preferredGearKey);

    // ② 同じギアの2枠目タップ → 増殖せず既存エントリの空枠に入る
    const matchedAfter1: SharedPhysicalGearPlan = {
      ...baseGear,
      ownedGearMatch: {
        ownedGearId: res1.items[0].id,
        ownedGearLabel: res1.items[0].label,
        matchType: 'partial_overwrite',
        keptSubs: ['ink_resistance_up'],
        addedSubs: ['quick_super_jump', 'sub_resistance_up'],
        savedChunksByOwnedGear: 10,
      },
    };
    const res2 = toggleBlueprintSubOwnedInBox(res1.items, matchedAfter1, 1, 2000);
    expect(res2.ok).toBe(true);
    expect(res2.items).toHaveLength(1);
    expect(res2.items[0].subs).toEqual([
      'ink_resistance_up',
      'quick_super_jump',
      null,
    ]);
    expect(res2.completedGear).toBe(false);

    // ③ 3枠目タップ → completedGear: true
    const matchedAfter2: SharedPhysicalGearPlan = {
      ...baseGear,
      ownedGearMatch: {
        ownedGearId: res1.items[0].id,
        ownedGearLabel: res1.items[0].label,
        matchType: 'partial_overwrite',
        keptSubs: ['ink_resistance_up', 'quick_super_jump'],
        addedSubs: ['sub_resistance_up'],
        savedChunksByOwnedGear: 20,
      },
    };
    const res3 = toggleBlueprintSubOwnedInBox(res2.items, matchedAfter2, 2, 3000);
    expect(res3.ok).toBe(true);
    expect(res3.completedGear).toBe(true);
    expect(res3.items[0].subs).toEqual([
      'ink_resistance_up',
      'quick_super_jump',
      'sub_resistance_up',
    ]);

    // ④ 自動作成ギアの最後の1枠を解除 → 全 null になり自動削除される
    const unmarkLast = toggleBlueprintSubOwnedInBox(
      res1.items,
      matchedAfter1,
      0,
      4000,
    );
    expect(unmarkLast.ok).toBe(true);
    expect(unmarkLast.action).toBe('unmarked_owned');
    expect(unmarkLast.items).toHaveLength(0);

    // ⑤ 空枠のない手動ギア（不要サブ付き）で未所持枠タップ → 不要サブ枠だけ上書きされ keptSubs は壊れない
    const manualFull = createOwnedGearItem({
      slot: 'shoes',
      label: '手動登録ステジャ',
      main: 'stealth_jump',
      subs: ['ink_resistance_up', 'run_speed_up', 'special_saver'],
      now: 1000,
    });
    const matchedManualFull: SharedPhysicalGearPlan = {
      ...baseGear,
      ownedGearMatch: {
        ownedGearId: manualFull.id,
        ownedGearLabel: manualFull.label,
        matchType: 'partial_overwrite',
        keptSubs: ['ink_resistance_up'],
        addedSubs: ['quick_super_jump', 'sub_resistance_up'],
        savedChunksByOwnedGear: 10,
      },
    };
    const resOverwrite = toggleBlueprintSubOwnedInBox(
      [manualFull],
      matchedManualFull,
      1,
      5000,
    );
    expect(resOverwrite.ok).toBe(true);
    expect(resOverwrite.items[0].subs).toEqual([
      'ink_resistance_up',
      'quick_super_jump',
      'special_saver',
    ]);

    // ⑥ 手動登録ギアの全枠を解除しても削除されず [null, null, null] で保持される
    const manualOne = createOwnedGearItem({
      slot: 'shoes',
      label: '手動1枠ギア',
      main: 'stealth_jump',
      subs: ['ink_resistance_up', null, null],
      now: 1000,
    });
    const matchedManualOne: SharedPhysicalGearPlan = {
      ...baseGear,
      ownedGearMatch: {
        ownedGearId: manualOne.id,
        ownedGearLabel: manualOne.label,
        matchType: 'partial_overwrite',
        keptSubs: ['ink_resistance_up'],
        addedSubs: ['quick_super_jump', 'sub_resistance_up'],
        savedChunksByOwnedGear: 10,
      },
    };
    const resManualUnmark = toggleBlueprintSubOwnedInBox(
      [manualOne],
      matchedManualOne,
      0,
      6000,
    );
    expect(resManualUnmark.ok).toBe(true);
    expect(resManualUnmark.items).toHaveLength(1);
    expect(resManualUnmark.items[0].subs).toEqual([null, null, null]);

    // ⑦ 上限30着到達時に新規ギアをタップすると安全にエラーを返す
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
    const limitRes = toggleBlueprintSubOwnedInBox(fullBox, baseGear, 0, 7000);
    expect(limitRes.ok).toBe(false);
    expect(limitRes.error).toContain('30着');
    expect(limitRes.items).toHaveLength(MAX_OWNED_GEARS);
  });
});
