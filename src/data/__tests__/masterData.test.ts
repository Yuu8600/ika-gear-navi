import { describe, expect, it } from 'vitest';
import {
  ABILITIES,
  ABILITY_MAP,
  BRANDS,
  NORMAL_ABILITY_IDS,
  WEAPON_CATEGORIES,
  WEAPON_PRESETS,
} from '../index';
import type { GearSlot, NormalAbilityId } from '../../types/gear';

const NORMAL_ID_SET = new Set<string>(NORMAL_ABILITY_IDS);
const GEAR_SLOTS: readonly GearSlot[] = ['head', 'clothing', 'shoes'];

describe('マスターデータ整合性検証', () => {
  describe('ギアパワーマスター (ABILITIES)', () => {
    it('通常14種・部位専用12種の計26種であり、IDが重複しないこと', () => {
      const normalAbilities = ABILITIES.filter((a) => a.category === 'normal');
      const exclusiveAbilities = ABILITIES.filter((a) => a.category === 'exclusive');

      expect(ABILITIES).toHaveLength(26);
      expect(normalAbilities).toHaveLength(14);
      expect(exclusiveAbilities).toHaveLength(12);

      const uniqueIds = new Set(ABILITIES.map((a) => a.id));
      expect(uniqueIds.size).toBe(26);

      // 部位別の専用ギアパワー内訳（アタマ4・フク5・クツ3）
      expect(exclusiveAbilities.filter((a) => a.allowedSlot === 'head')).toHaveLength(4);
      expect(exclusiveAbilities.filter((a) => a.allowedSlot === 'clothing')).toHaveLength(5);
      expect(exclusiveAbilities.filter((a) => a.allowedSlot === 'shoes')).toHaveLength(3);

      // 通常ギアパワーはすべて全部位装着可能
      for (const ability of normalAbilities) {
        expect(ability.allowedSlot).toBe('any');
        expect(NORMAL_ID_SET.has(ability.id)).toBe(true);
      }
    });

    it('付け替え可能な部位専用メイン11種の exclusiveRecipe が異なる3種の有効な通常ギアパワーIDで構成されていること', () => {
      const normalAbilities = ABILITIES.filter((a) => a.category === 'normal');
      for (const ability of normalAbilities) {
        expect(ability.exclusiveRecipe).toBeNull();
      }

      const abilityDoubler = ABILITY_MAP.ability_doubler;
      expect(abilityDoubler).toBeDefined();
      expect(abilityDoubler.exclusiveRecipe).toBeNull();

      const replaceableExclusives = ABILITIES.filter(
        (a) => a.category === 'exclusive' && a.id !== 'ability_doubler',
      );
      expect(replaceableExclusives).toHaveLength(11);

      for (const ability of replaceableExclusives) {
        expect(ability.exclusiveRecipe).not.toBeNull();
        const recipe = ability.exclusiveRecipe!;
        expect(recipe).toHaveLength(3);

        // すべて有効な通常ギアパワーIDであること
        for (const ingredientId of recipe) {
          expect(NORMAL_ID_SET.has(ingredientId)).toBe(true);
        }

        // 3種すべて異なること
        expect(new Set(recipe).size).toBe(3);
      }
    });
  });

  describe('ブランドマスター (BRANDS)', () => {
    it('全21ブランドあり、ID重複がなく、favoredAbility / unfavoredAbility が有効な通常ギアパワーIDまたは中立の null であること', () => {
      expect(BRANDS).toHaveLength(21);

      const uniqueIds = new Set(BRANDS.map((b) => b.id));
      expect(uniqueIds.size).toBe(21);

      const neutralBrands = BRANDS.filter(
        (b) => b.favoredAbility === null && b.unfavoredAbility === null,
      );
      const biasedBrands = BRANDS.filter(
        (b) => b.favoredAbility !== null && b.unfavoredAbility !== null,
      );

      expect(neutralBrands).toHaveLength(3);
      expect(biasedBrands).toHaveLength(18);
      expect(neutralBrands.map((b) => b.nameJa).sort()).toEqual(
        ['amiibo', 'アタリメイド', 'クマサン商会'].sort(),
      );

      for (const brand of biasedBrands) {
        expect(NORMAL_ID_SET.has(brand.favoredAbility!)).toBe(true);
        expect(NORMAL_ID_SET.has(brand.unfavoredAbility!)).toBe(true);
        expect(brand.favoredAbility).not.toBe(brand.unfavoredAbility);
      }
    });
  });

  describe('ブキプリセット (WEAPON_PRESETS)', () => {
    it('全160通常ブキ（11ジャンル）が揃い、ID・ブキ名重複がなく、メイン3枠の部位制約とサブ合計9枠をすべて満たすこと', () => {
      expect(WEAPON_PRESETS).toHaveLength(160);

      const uniqueIds = new Set(WEAPON_PRESETS.map((p) => p.id));
      expect(uniqueIds.size).toBe(160);

      const uniqueNames = new Set(WEAPON_PRESETS.map((p) => p.weaponNameJa));
      expect(uniqueNames.size).toBe(160);

      // 公式11武器ジャンル別件数の検証
      expect(WEAPON_CATEGORIES).toHaveLength(11);
      const countsByCategory = Object.fromEntries(
        WEAPON_CATEGORIES.map((cat) => [
          cat,
          WEAPON_PRESETS.filter((p) => p.categoryJa === cat).length,
        ]),
      );
      expect(countsByCategory).toEqual({
        シューター: 36,
        ブラスター: 16,
        ローラー: 13,
        フデ: 8,
        チャージャー: 18,
        スロッシャー: 14,
        スピナー: 14,
        マニューバー: 15,
        シェルター: 10,
        ストリンガー: 8,
        ワイパー: 8,
      });

      for (const preset of WEAPON_PRESETS) {
        // メイン3枠の部位制約検証（ability_doubler 除外含む）
        for (const slot of GEAR_SLOTS) {
          const mainAbilityId = preset.main[slot];
          expect(mainAbilityId, `${preset.id} に ability_doubler が含まれています`).not.toBe(
            'ability_doubler',
          );
          const master = ABILITY_MAP[mainAbilityId];
          expect(master, `${preset.id} の ${slot} に無効なID: ${mainAbilityId}`).toBeDefined();
          expect(
            master.allowedSlot === 'any' || master.allowedSlot === slot,
            `${preset.id} の ${slot} に部位制約違反: ${mainAbilityId} (allowedSlot=${master.allowedSlot})`,
          ).toBe(true);
        }

        // サブ枠の有効性・正の整数・合計9枠の検証
        let subTotal = 0;
        for (const [abilityId, count] of Object.entries(preset.subCounts) as [
          NormalAbilityId,
          number | undefined,
        ][]) {
          expect(
            NORMAL_ID_SET.has(abilityId),
            `${preset.id} のサブに無効なID: ${abilityId}`,
          ).toBe(true);
          expect(typeof count).toBe('number');
          expect(Number.isInteger(count)).toBe(true);
          expect(count!).toBeGreaterThan(0);
          subTotal += count!;
        }

        expect(subTotal, `${preset.id} のサブ合計が9ではありません`).toBe(9);
      }
    });
  });
});
