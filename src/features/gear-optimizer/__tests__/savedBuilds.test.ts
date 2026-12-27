// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  CustomSlotBuildTarget,
  SavedCustomSlotBuild,
  SavedFreeGearsBuild,
} from '../../../types/gear';
import { createDefaultCustomSlotBuild } from '../customSlotCost';
import { createDefaultFreeGears } from '../freeGearCost';
import {
  createSavedBuildEntry,
  duplicateSavedBuildEntry,
  getDefaultSaveName,
  isSavedBuildDirty,
  loadSavedBuildsFromStorage,
  MAX_SAVED_BUILD_NAME_LENGTH,
  MAX_SAVED_BUILDS,
  sanitizeSavedBuildName,
  SAVED_BUILDS_STORAGE_KEY,
  saveSavedBuildsToStorage,
  updateSavedBuildPayload,
} from '../savedBuilds';

describe('マイ構成（保存リスト）ロジック・永続化 (savedBuilds)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('両モード（custom_slot / free_gears）の新規作成とディープコピー独立性が保たれること', () => {
    const custom = createDefaultCustomSlotBuild();
    const free = createDefaultFreeGears();

    const savedCustom = createSavedBuildEntry({
      mode: 'custom_slot',
      name: '  ヤグラスシ構成  ',
      customSlotBuild: custom,
      now: 1000,
    }) as SavedCustomSlotBuild;

    const savedFree = createSavedBuildEntry({
      mode: 'free_gears',
      name: '',
      freeGears: free,
      existingIds: [savedCustom.id],
      now: 2000,
    }) as SavedFreeGearsBuild;

    expect(savedCustom.name).toBe('ヤグラスシ構成');
    expect(savedCustom.createdAt).toBe(1000);
    expect(savedFree.name).toBe(getDefaultSaveName('free_gears', custom, free));
    expect(savedFree.id).not.toBe(savedCustom.id);

    // 元オブジェクトを変更しても保存済みエントリに漏れないこと（ディープコピー検証）
    custom.label = '書き換え後';
    custom.slots.head.subs[0].owned = true;
    free[0].label = '別ラベル';
    free[0].created = true;

    expect(savedCustom.customSlotBuild.label).toBe('スプラシューター');
    expect(savedCustom.customSlotBuild.slots.head.subs[0].owned).toBe(false);
    expect(savedFree.freeGears[0].label).toBe('汎用ステジャ');
    expect(savedFree.freeGears[0].created).toBe(false);
  });

  it('isSavedBuildDirty が未変更・サブ1枠・owned・created・ラベル変更を厳密に検出すること', () => {
    const custom = createDefaultCustomSlotBuild();
    const free = createDefaultFreeGears();

    const savedCustom = createSavedBuildEntry({
      mode: 'custom_slot',
      name: 'スシ',
      customSlotBuild: custom,
      now: 1000,
    });
    const savedFree = createSavedBuildEntry({
      mode: 'free_gears',
      name: '自由セット',
      freeGears: free,
      now: 1000,
    });

    // 未変更は false
    expect(isSavedBuildDirty(savedCustom, custom, free)).toBe(false);
    expect(isSavedBuildDirty(savedFree, custom, free)).toBe(false);

    // custom_slot: サブの owned 変更 → true
    const customOwnedChanged = createDefaultCustomSlotBuild();
    customOwnedChanged.slots.clothing.subs[2].owned = true;
    expect(isSavedBuildDirty(savedCustom, customOwnedChanged, free)).toBe(true);

    // custom_slot: ラベル変更 → true
    const customLabelChanged = createDefaultCustomSlotBuild();
    customLabelChanged.label = '別名スシ';
    expect(isSavedBuildDirty(savedCustom, customLabelChanged, free)).toBe(true);

    // free_gears: created フラグ変更 → true
    const freeCreatedChanged = createDefaultFreeGears();
    freeCreatedChanged[1].created = true;
    expect(isSavedBuildDirty(savedFree, custom, freeCreatedChanged)).toBe(true);

    // free_gears: サブ1枠変更 → true
    const freeSubChanged = createDefaultFreeGears();
    freeSubChanged[0].subs[0].abilityId = 'swim_speed_up';
    expect(isSavedBuildDirty(savedFree, custom, freeSubChanged)).toBe(true);
  });

  it('上書き保存・複製（40文字制限含む）・サニタイズが正しく動作すること', () => {
    const longName = 'あ'.repeat(45);
    expect(sanitizeSavedBuildName(longName, 'fallback')).toHaveLength(
      MAX_SAVED_BUILD_NAME_LENGTH,
    );
    expect(sanitizeSavedBuildName('   ', 'デフォルト名')).toBe('デフォルト名');

    const custom = createDefaultCustomSlotBuild();
    const entry = createSavedBuildEntry({
      mode: 'custom_slot',
      name: 'あ'.repeat(40),
      customSlotBuild: custom,
      now: 1000,
    });

    const updatedCustom = createDefaultCustomSlotBuild();
    updatedCustom.slots.head.mainOwned = false;
    const overwritten = updateSavedBuildPayload(
      entry,
      { mode: 'custom_slot', customSlotBuild: updatedCustom },
      5000,
    ) as SavedCustomSlotBuild;

    expect(overwritten.id).toBe(entry.id);
    expect(overwritten.createdAt).toBe(1000);
    expect(overwritten.updatedAt).toBe(5000);
    expect(overwritten.customSlotBuild.slots.head.mainOwned).toBe(false);

    // 40文字の構成を複製しても 40文字以内に収まり「 のコピー」が付くこと
    const copy = duplicateSavedBuildEntry(overwritten, [overwritten.id], 6000);
    expect(copy.id).not.toBe(overwritten.id);
    expect(copy.name.length).toBeLessThanOrEqual(MAX_SAVED_BUILD_NAME_LENGTH);
    expect(copy.name.endsWith(' のコピー')).toBe(true);
  });

  it('破損JSON・不正エントリ混入時の個別スキップ復元、null枠途中構成の復元、上限30件・書込例外処理が安全に機能すること', () => {
    // 破損JSON → 空配列
    window.localStorage.setItem(SAVED_BUILDS_STORAGE_KEY, '{broken');
    expect(loadSavedBuildsFromStorage()).toEqual([]);

    // 正常（null枠含む途中構成）＋不正エントリ混在 → 有効分のみ復元
    const wipCustom: CustomSlotBuildTarget = createDefaultCustomSlotBuild();
    wipCustom.slots.head.main = null;
    wipCustom.slots.head.mainOwned = false;
    wipCustom.slots.head.subs[0] = { abilityId: null, owned: false };

    const validEntry = createSavedBuildEntry({
      mode: 'custom_slot',
      name: '途中保存スシ',
      customSlotBuild: wipCustom,
      now: 2000,
    });
    const badEntry = {
      id: 'bad-1',
      name: '不正データ',
      mode: 'custom_slot',
      createdAt: 1000,
      updatedAt: 1000,
      customSlotBuild: {
        label: '倍化混入',
        slots: {
          head: { main: 'ability_doubler', mainOwned: true, subs: [] },
        },
      },
    };

    window.localStorage.setItem(
      SAVED_BUILDS_STORAGE_KEY,
      JSON.stringify({ version: 1, entries: [badEntry, validEntry] }),
    );
    const loaded = loadSavedBuildsFromStorage();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].name).toBe('途中保存スシ');
    expect(
      (loaded[0] as SavedCustomSlotBuild).customSlotBuild.slots.head.main,
    ).toBeNull();

    // 上限30件を超える配列を保存しても30件までに制限されること
    const many = Array.from({ length: MAX_SAVED_BUILDS + 5 }, (_, idx) =>
      createSavedBuildEntry({
        mode: 'custom_slot',
        name: `構成${idx + 1}`,
        customSlotBuild: createDefaultCustomSlotBuild(),
        existingIds: [`saved-${idx}`],
        now: 10000 + idx,
      }),
    );
    const saveRes = saveSavedBuildsToStorage(many);
    expect(saveRes.ok).toBe(true);
    expect(loadSavedBuildsFromStorage()).toHaveLength(MAX_SAVED_BUILDS);

    // QuotaExceededError 等の書込例外時は握りつぶさず { ok: false, error } を返すこと
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });
    const failedRes = saveSavedBuildsToStorage([validEntry]);
    expect(failedRes.ok).toBe(false);
    expect(failedRes.error).toContain('保存容量');
  });
});
