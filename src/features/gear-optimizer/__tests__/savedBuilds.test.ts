// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createDefaultMultiWeaponEntries,
  createMultiWeaponEntryFromPreset,
} from '../multiWeaponOptimizer';
import {
  cloneWeaponEntries,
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

describe('マイ構成（1〜4ブキセット）ロジック＆永続化 (savedBuilds)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('1. 作成・ディープコピー・名前サニタイズ・デフォルト名提案', () => {
    const oneWeapon = [createMultiWeaponEntryFromPreset('splattershot', 'mw-1')];
    expect(getDefaultSaveName(oneWeapon)).toBe('スプラシューター');

    const twoWeapons = createDefaultMultiWeaponEntries();
    expect(getDefaultSaveName(twoWeapons)).toBe('スプラシューター＋.52ガロン');

    expect(sanitizeSavedBuildName('   ', 'フォールバック')).toBe('フォールバック');
    expect(sanitizeSavedBuildName('あ'.repeat(60), 'x').length).toBe(
      MAX_SAVED_BUILD_NAME_LENGTH,
    );

    const saved = createSavedBuildEntry({
      name: '  ヤグラ用セット  ',
      weapons: twoWeapons,
      now: 1000,
    });
    expect(saved.name).toBe('ヤグラ用セット');
    expect(saved.weapons).toHaveLength(2);

    // 元の配列変更が保存済みに影響しないこと（ディープコピー）
    twoWeapons[0].label = '変更後';
    expect(saved.weapons[0].label).toBe('スプラシューター');
  });

  it('2. dirty判定・上書き更新・複製（40文字制限）', () => {
    const weapons = createDefaultMultiWeaponEntries();
    const saved = createSavedBuildEntry({
      name: 'テスト構成',
      weapons,
      now: 1000,
    });

    expect(isSavedBuildDirty(saved, weapons)).toBe(false);

    const edited = cloneWeaponEntries(weapons);
    edited[0].slots.head.main = 'last_ditch_effort';
    expect(isSavedBuildDirty(saved, edited)).toBe(true);

    const updated = updateSavedBuildPayload(saved, edited, 2000);
    expect(updated.updatedAt).toBe(2000);
    expect(isSavedBuildDirty(updated, edited)).toBe(false);

    const duplicated = duplicateSavedBuildEntry(updated, [updated.id], 3000);
    expect(duplicated.id).not.toBe(updated.id);
    expect(duplicated.name).toBe('テスト構成 のコピー');
    expect(duplicated.weapons).toHaveLength(2);
  });

  it('3. 旧 v1 形式（mode: custom_slot）の1ブキ自動移行 ＆ 旧 free_gears の安全スキップ', () => {
    const preset = createMultiWeaponEntryFromPreset('52_gal', 'mw-1');
    const legacyPayload = {
      version: 1,
      entries: [
        {
          id: 'legacy-custom-1',
          name: '旧スシ構成',
          mode: 'custom_slot',
          customSlotBuild: {
            label: preset.label,
            presetId: preset.presetId,
            slots: preset.slots,
          },
          createdAt: 1000,
          updatedAt: 2000,
        },
        {
          id: 'legacy-free-1',
          name: '旧自由ギア',
          mode: 'free_gears',
          freeGears: [],
          createdAt: 1000,
          updatedAt: 3000,
        },
        {
          id: 'broken-entry',
          name: '',
        },
      ],
    };

    window.localStorage.setItem(
      SAVED_BUILDS_STORAGE_KEY,
      JSON.stringify(legacyPayload),
    );

    const loaded = loadSavedBuildsFromStorage();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].id).toBe('legacy-custom-1');
    expect(loaded[0].name).toBe('旧スシ構成');
    expect(loaded[0].weapons).toHaveLength(1);
    expect(loaded[0].weapons[0].label).toBe(preset.label);
  });

  it('4. 30件上限＆書き込み例外ハンドリング', () => {
    const baseWeapons = [createMultiWeaponEntryFromPreset('splattershot', 'mw-1')];
    const many = Array.from({ length: MAX_SAVED_BUILDS + 5 }, (_, idx) =>
      createSavedBuildEntry({
        name: `構成${idx + 1}`,
        weapons: baseWeapons,
        existingIds: [],
        now: 1000 + idx,
      }),
    );

    const res = saveSavedBuildsToStorage(many);
    expect(res.ok).toBe(true);
    expect(loadSavedBuildsFromStorage()).toHaveLength(MAX_SAVED_BUILDS);

    const spy = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('QuotaExceededError');
      });
    const failed = saveSavedBuildsToStorage(many.slice(0, 1));
    expect(failed.ok).toBe(false);
    expect(failed.error).toBeTruthy();
    spy.mockRestore();
  });
});
