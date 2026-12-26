import type { BrandMaster } from '../types/gear';

/**
 * スプラトゥーン3 全21ブランドマスターデータ
 * （傾向あり18ブランド ＋ 中立3ブランド：アタリメイド・クマサン商会・amiibo）
 */
export const BRANDS: readonly BrandMaster[] = [
  {
    id: 'squidforce',
    nameJa: 'バトロイカ',
    favoredAbility: 'ink_resistance_up',
    unfavoredAbility: 'ink_saver_main',
  },
  {
    id: 'zink',
    nameJa: 'アイロニック',
    favoredAbility: 'quick_super_jump',
    unfavoredAbility: 'quick_respawn',
  },
  {
    id: 'krak_on',
    nameJa: 'クラーゲス',
    favoredAbility: 'swim_speed_up',
    unfavoredAbility: 'sub_resistance_up',
  },
  {
    id: 'rockenberg',
    nameJa: 'ロッケンベルグ',
    favoredAbility: 'run_speed_up',
    unfavoredAbility: 'swim_speed_up',
  },
  {
    id: 'zekko',
    nameJa: 'エゾッコ',
    favoredAbility: 'special_saver',
    unfavoredAbility: 'special_charge_up',
  },
  {
    id: 'forge',
    nameJa: 'フォーリマ',
    favoredAbility: 'special_power_up',
    unfavoredAbility: 'ink_saver_sub',
  },
  {
    id: 'firefin',
    nameJa: 'ホッコリー',
    favoredAbility: 'ink_saver_sub',
    unfavoredAbility: 'ink_recovery_up',
  },
  {
    id: 'skalop',
    nameJa: 'ホタックス',
    favoredAbility: 'quick_respawn',
    unfavoredAbility: 'special_saver',
  },
  {
    id: 'splash_mob',
    nameJa: 'ジモン',
    favoredAbility: 'ink_saver_main',
    unfavoredAbility: 'run_speed_up',
  },
  {
    id: 'inkline',
    nameJa: 'シグレニ',
    favoredAbility: 'sub_resistance_up',
    unfavoredAbility: 'intensify_action',
  },
  {
    id: 'tentatek',
    nameJa: 'アロメ',
    favoredAbility: 'ink_recovery_up',
    unfavoredAbility: 'quick_super_jump',
  },
  {
    id: 'takoroka',
    nameJa: 'ヤコ',
    favoredAbility: 'special_charge_up',
    unfavoredAbility: 'special_power_up',
  },
  {
    id: 'annaki',
    nameJa: 'アナアキ',
    favoredAbility: 'ink_saver_sub',
    unfavoredAbility: 'special_saver',
  },
  {
    id: 'enperry',
    nameJa: 'エンペリー',
    favoredAbility: 'sub_power_up',
    unfavoredAbility: 'ink_resistance_up',
  },
  {
    id: 'toni_kensa',
    nameJa: 'タタキケンサキ',
    favoredAbility: 'ink_saver_main',
    unfavoredAbility: 'sub_power_up',
  },
  {
    id: 'barazushi',
    nameJa: 'バラズシ',
    favoredAbility: 'intensify_action',
    unfavoredAbility: 'sub_power_up',
  },
  {
    id: 'emberz',
    nameJa: 'シチリン',
    favoredAbility: 'intensify_action',
    unfavoredAbility: 'special_charge_up',
  },
  {
    id: 'z_f',
    nameJa: 'エゾッコリー',
    favoredAbility: 'special_saver',
    unfavoredAbility: 'ink_recovery_up',
  },
  // 中立3ブランド（傾向なし）
  {
    id: 'cuttlegear',
    nameJa: 'アタリメイド',
    favoredAbility: null,
    unfavoredAbility: null,
  },
  {
    id: 'grizzco',
    nameJa: 'クマサン商会',
    favoredAbility: null,
    unfavoredAbility: null,
  },
  {
    id: 'amiibo',
    nameJa: 'amiibo',
    favoredAbility: null,
    unfavoredAbility: null,
  },
] as const;

export const BRAND_MAP: Record<string, BrandMaster> = Object.fromEntries(
  BRANDS.map((brand) => [brand.id, brand]),
);
