import { ABILITY_MAP, NORMAL_ABILITY_IDS } from '../../data';
import type {
  GearSlot,
  NormalAbilityId,
  OptimizeInput,
  WeaponPreset,
  WeaponTarget,
} from '../../types/gear';

const GEAR_SLOTS: readonly GearSlot[] = ['head', 'clothing', 'shoes'];
const NORMAL_ABILITY_SET = new Set<string>(NORMAL_ABILITY_IDS);

/**
 * OptimizeInput の厳密な入力バリデーション
 * 不正な入力には明示的な Error を投げる
 */
export function validateOptimizeInput(input: OptimizeInput): void {
  const { targets, options } = input;

  if (!Array.isArray(targets) || targets.length < 1 || targets.length > 3) {
    throw new Error(
      `ブキターゲットは 1〜3 件で指定してください（現在: ${Array.isArray(targets) ? targets.length : 0} 件）`,
    );
  }

  const seenWeaponIds = new Set<string>();

  for (const target of targets) {
    if (!target.weaponId || target.weaponId.trim().length === 0) {
      throw new Error('weaponId は空文字にできません');
    }
    if (seenWeaponIds.has(target.weaponId)) {
      throw new Error(`weaponId が重複しています: ${target.weaponId}`);
    }
    seenWeaponIds.add(target.weaponId);

    // メイン3部位の検証
    for (const slot of GEAR_SLOTS) {
      const mainId = target.main[slot];
      const master = ABILITY_MAP[mainId];
      if (!master) {
        throw new Error(
          `ブキ "${target.weaponId}" の ${slot} に無効なメインギアパワーIDが指定されています: ${String(mainId)}`,
        );
      }
      if (mainId === 'ability_doubler') {
        throw new Error(
          `ブキ "${target.weaponId}" にフェスT専用の追加ギアパワー倍化（ability_doubler）は指定できません`,
        );
      }
      if (master.allowedSlot !== 'any' && master.allowedSlot !== slot) {
        throw new Error(
          `ブキ "${target.weaponId}" の ${slot} に部位制約違反のメインが指定されています: ${master.nameJa} (${mainId})`,
        );
      }
    }

    // サブ枠（合計9）の検証
    let subTotal = 0;
    for (const [abilityId, count] of Object.entries(target.subCounts)) {
      if (count === undefined) continue;
      if (!NORMAL_ABILITY_SET.has(abilityId)) {
        throw new Error(
          `ブキ "${target.weaponId}" のサブに無効なギアパワーIDが指定されています: ${abilityId}`,
        );
      }
      if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) {
        throw new Error(
          `ブキ "${target.weaponId}" のサブ "${abilityId}" の個数が不正です: ${String(count)}`,
        );
      }
      subTotal += count;
    }

    if (subTotal !== 9) {
      throw new Error(
        `ブキ "${target.weaponId}" のサブギアパワー合計は 9 である必要があります（現在: ${subTotal}）`,
      );
    }
  }

  // 手持ちかけら在庫の検証
  if (options.inventory) {
    for (const [abilityId, amount] of Object.entries(options.inventory)) {
      if (amount === undefined) continue;
      if (!NORMAL_ABILITY_SET.has(abilityId)) {
        throw new Error(`在庫に無効なギアパワーIDが含まれています: ${abilityId}`);
      }
      if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) {
        throw new Error(`在庫 "${abilityId}" の数値が不正です: ${String(amount)}`);
      }
    }
  }
}

/**
 * WeaponPreset を WeaponTarget に変換するヘルパー
 */
export function presetToWeaponTarget(preset: WeaponPreset): WeaponTarget {
  return {
    weaponId: preset.id,
    nameJa: preset.weaponNameJa,
    main: { ...preset.main },
    subCounts: { ...(preset.subCounts as Partial<Record<NormalAbilityId, number>>) },
  };
}
