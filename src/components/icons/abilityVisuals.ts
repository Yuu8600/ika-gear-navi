import type { AbilityId } from '../../types/gear';

export interface AbilityVisualTheme {
  /** 指定主色 (HEX) */
  primaryHex: string;
  /** 指定補助色 (HEX) */
  secondaryHex: string;
  /** タイル背景色 (HEX) */
  tileBgHex: string;
  /** タイル枠線色 (HEX) */
  tileBorderHex: string;
  /** ピクトグラム主色（明度の高い黄・黄緑系はライト背景でも潰れない濃色ストローク併用） */
  iconPrimaryHex: string;
  /** ピクトグラム補助色 */
  iconSecondaryHex: string;
  /** ラベル用高コントラスト文字色 */
  labelHex: string;
  /** ダークモノクロタイルか（イカニンジャ・ステルスジャンプ） */
  isDarkTile: boolean;
  /** ピクトグラムのモチーフ説明 */
  pictogramNote: string;
}

/**
 * 全26ギアパワーのイメージカラー＆コントラスト定義
 * - ライト基調UI上で視認性・色覚多様性・色被り回避を両立
 * - 黄色・黄緑系は濃い枠線＋濃色ストローク＋暗めラベルで白飛びを防止
 * - モノクロ2種（イカニンジャ・ステルスジャンプ）はダークスレート地＋白ピクトグラム
 */
export const ABILITY_VISUALS: Record<AbilityId, AbilityVisualTheme> = {
  // ===== 通常ギアパワー（14種） =====
  ink_saver_main: {
    primaryHex: '#EAB308',
    secondaryHex: '#6366F1',
    tileBgHex: '#FEF9C3',
    tileBorderHex: '#CA8A04',
    iconPrimaryHex: '#A16207',
    iconSecondaryHex: '#4F46E5',
    labelHex: '#713F12',
    isDarkTile: false,
    pictogramNote: '目盛り付き縦タンク＋小さな滴',
  },
  ink_saver_sub: {
    primaryHex: '#2563EB',
    secondaryHex: '#93C5FD',
    tileBgHex: '#EFF6FF',
    tileBorderHex: '#2563EB',
    iconPrimaryHex: '#1D4ED8',
    iconSecondaryHex: '#60A5FA',
    labelHex: '#1E3A8A',
    isDarkTile: false,
    pictogramNote: 'ボムシルエット＋残量バー',
  },
  ink_recovery_up: {
    primaryHex: '#65A30D',
    secondaryHex: '#F97316',
    tileBgHex: '#ECFCCB',
    tileBorderHex: '#65A30D',
    iconPrimaryHex: '#4D7C0F',
    iconSecondaryHex: '#EA580C',
    labelHex: '#365314',
    isDarkTile: false,
    pictogramNote: 'タンクゲージ＋上向き回復矢印',
  },
  run_speed_up: {
    primaryHex: '#EC4899',
    secondaryHex: '#9333EA',
    tileBgHex: '#FDF2F8',
    tileBorderHex: '#DB2777',
    iconPrimaryHex: '#DB2777',
    iconSecondaryHex: '#9333EA',
    labelHex: '#831843',
    isDarkTile: false,
    pictogramNote: '走る人の汎用ピクトグラム＋スピード風線',
  },
  swim_speed_up: {
    primaryHex: '#E11D48',
    secondaryHex: '#FDA4AF',
    tileBgHex: '#FFF1F2',
    tileBorderHex: '#E11D48',
    iconPrimaryHex: '#BE123C',
    iconSecondaryHex: '#FB7185',
    labelHex: '#881337',
    isDarkTile: false,
    pictogramNote: '流れる波＋鋭い右向き二重矢印',
  },
  special_charge_up: {
    primaryHex: '#06B6D4',
    secondaryHex: '#F97316',
    tileBgHex: '#ECFEFF',
    tileBorderHex: '#0891B2',
    iconPrimaryHex: '#0891B2',
    iconSecondaryHex: '#EA580C',
    labelHex: '#164E63',
    isDarkTile: false,
    pictogramNote: '円形チャージメーター＋上向き矢印',
  },
  special_saver: {
    primaryHex: '#14B8A6',
    secondaryHex: '#FACC15',
    tileBgHex: '#F0FDFA',
    tileBorderHex: '#0D9488',
    iconPrimaryHex: '#0F766E',
    iconSecondaryHex: '#CA8A04',
    labelHex: '#134E4A',
    isDarkTile: false,
    pictogramNote: 'ゲージ＋下向き減少を防ぐ小さな盾',
  },
  special_power_up: {
    primaryHex: '#16A34A',
    secondaryHex: '#F97316',
    tileBgHex: '#F0FDF4',
    tileBorderHex: '#16A34A',
    iconPrimaryHex: '#15803D',
    iconSecondaryHex: '#EA580C',
    labelHex: '#14532D',
    isDarkTile: false,
    pictogramNote: 'スパーク星＋拡大上向き矢印',
  },
  quick_respawn: {
    primaryHex: '#84CC16',
    secondaryHex: '#7C3AED',
    tileBgHex: '#F7FEE7',
    tileBorderHex: '#65A30D',
    iconPrimaryHex: '#4D7C0F',
    iconSecondaryHex: '#7C3AED',
    labelHex: '#365314',
    isDarkTile: false,
    pictogramNote: 'ストップウォッチ＋早送り矢印',
  },
  quick_super_jump: {
    primaryHex: '#F97316',
    secondaryHex: '#7C3AED',
    tileBgHex: '#FFF7ED',
    tileBorderHex: '#EA580C',
    iconPrimaryHex: '#EA580C',
    iconSecondaryHex: '#7C3AED',
    labelHex: '#7C2D12',
    isDarkTile: false,
    pictogramNote: '放物線ジャンプ軌跡矢印＋加速線',
  },
  sub_power_up: {
    primaryHex: '#10B981',
    secondaryHex: '#F97316',
    tileBgHex: '#ECFDF5',
    tileBorderHex: '#059669',
    iconPrimaryHex: '#047857',
    iconSecondaryHex: '#EA580C',
    labelHex: '#064E3B',
    isDarkTile: false,
    pictogramNote: 'ボムシルエット＋飛距離上向き矢印',
  },
  ink_resistance_up: {
    primaryHex: '#EA580C',
    secondaryHex: '#6B21A8',
    tileBgHex: '#FFEDD5',
    tileBorderHex: '#C2410C',
    iconPrimaryHex: '#C2410C',
    iconSecondaryHex: '#6B21A8',
    labelHex: '#7C2D12',
    isDarkTile: false,
    pictogramNote: 'スニーカーシルエット＋足元を守る盾',
  },
  sub_resistance_up: {
    primaryHex: '#6D28D9',
    secondaryHex: '#F59E0B',
    tileBgHex: '#F5F3FF',
    tileBorderHex: '#6D28D9',
    iconPrimaryHex: '#5B21B6',
    iconSecondaryHex: '#D97706',
    labelHex: '#4C1D95',
    isDarkTile: false,
    pictogramNote: 'ボムシルエット＋前面十字シールド',
  },
  intensify_action: {
    primaryHex: '#FACC15',
    secondaryHex: '#2563EB',
    tileBgHex: '#FEFCE8',
    tileBorderHex: '#CA8A04',
    iconPrimaryHex: '#A16207',
    iconSecondaryHex: '#2563EB',
    labelHex: '#713F12',
    isDarkTile: false,
    pictogramNote: '跳躍アーク矢印＋星マーク',
  },

  // ===== 部位専用ギアパワー（12種） =====
  // --- アタマ専用 (4) ---
  opening_gambit: {
    primaryHex: '#22C55E',
    secondaryHex: '#F97316',
    tileBgHex: '#DCFCE7',
    tileBorderHex: '#15803D',
    iconPrimaryHex: '#15803D',
    iconSecondaryHex: '#EA580C',
    labelHex: '#14532D',
    isDarkTile: false,
    pictogramNote: 'スタートフラッグ＋上向き加速矢印',
  },
  last_ditch_effort: {
    primaryHex: '#84CC16',
    secondaryHex: '#F97316',
    tileBgHex: '#ECFCCB',
    tileBorderHex: '#4D7C0F',
    iconPrimaryHex: '#4D7C0F',
    iconSecondaryHex: '#EA580C',
    labelHex: '#365314',
    isDarkTile: false,
    pictogramNote: '終盤セクター強調時計ダイヤル＋上向き矢印',
  },
  tenacity: {
    primaryHex: '#7C3AED',
    secondaryHex: '#84CC16',
    tileBgHex: '#F3E8FF',
    tileBorderHex: '#6D28D9',
    iconPrimaryHex: '#6D28D9',
    iconSecondaryHex: '#65A30D',
    labelHex: '#4C1D95',
    isDarkTile: false,
    pictogramNote: '逆風から立ち上がる強い上向き矢印＋星',
  },
  comeback: {
    primaryHex: '#A3E635',
    secondaryHex: '#F97316',
    tileBgHex: '#ECFCCB',
    tileBorderHex: '#4D7C0F',
    iconPrimaryHex: '#3F6212',
    iconSecondaryHex: '#EA580C',
    labelHex: '#365314',
    isDarkTile: false,
    pictogramNote: 'Uターン復帰矢印＋上向きブースト矢印',
  },

  // --- フク専用 (5) ---
  ninja_squid: {
    primaryHex: '#334155',
    secondaryHex: '#F8FAFC',
    tileBgHex: '#1E293B',
    tileBorderHex: '#0F172A',
    iconPrimaryHex: '#F8FAFC',
    iconSecondaryHex: '#94A3B8',
    labelHex: '#0F172A',
    isDarkTile: true,
    pictogramNote: '波線＋斜線入りの目（モノクロ隠密）',
  },
  haunt: {
    primaryHex: '#EC4899',
    secondaryHex: '#84CC16',
    tileBgHex: '#FCE7F3',
    tileBorderHex: '#BE185D',
    iconPrimaryHex: '#BE185D',
    iconSecondaryHex: '#65A30D',
    labelHex: '#831843',
    isDarkTile: false,
    pictogramNote: '照準クロスヘア＋カウンター矢印',
  },
  thermal_ink: {
    primaryHex: '#15803D',
    secondaryHex: '#A3E635',
    tileBgHex: '#DCFCE7',
    tileBorderHex: '#166534',
    iconPrimaryHex: '#166534',
    iconSecondaryHex: '#65A30D',
    labelHex: '#14532D',
    isDarkTile: false,
    pictogramNote: 'レーダー同心円＋中央検知ドット',
  },
  respawn_punisher: {
    primaryHex: '#7C3AED',
    secondaryHex: '#EA580C',
    tileBgHex: '#EDE9FE',
    tileBorderHex: '#5B21B6',
    iconPrimaryHex: '#5B21B6',
    iconSecondaryHex: '#C2410C',
    labelHex: '#4C1D95',
    isDarkTile: false,
    pictogramNote: '砂時計タイマー＋×ペナルティ印',
  },
  ability_doubler: {
    primaryHex: '#64748B',
    secondaryHex: '#22C55E',
    tileBgHex: '#F1F5F9',
    tileBorderHex: '#475569',
    iconPrimaryHex: '#334155',
    iconSecondaryHex: '#16A34A',
    labelHex: '#1E293B',
    isDarkTile: false,
    pictogramNote: '3ドット＋幾何学×2表現',
  },

  // --- クツ専用 (3) ---
  stealth_jump: {
    primaryHex: '#475569',
    secondaryHex: '#F1F5F9',
    tileBgHex: '#334155',
    tileBorderHex: '#0F172A',
    iconPrimaryHex: '#F1F5F9',
    iconSecondaryHex: '#CBD5E1',
    labelHex: '#0F172A',
    isDarkTile: true,
    pictogramNote: '着地マーカーリング＋斜線入りの目（モノクロ隠し着地）',
  },
  object_shredder: {
    primaryHex: '#84CC16',
    secondaryHex: '#9333EA',
    tileBgHex: '#ECFCCB',
    tileBorderHex: '#4D7C0F',
    iconPrimaryHex: '#4D7C0F',
    iconSecondaryHex: '#7E22CE',
    labelHex: '#365314',
    isDarkTile: false,
    pictogramNote: 'ひび割れ・砕けるブロック破壊マーク',
  },
  drop_roller: {
    primaryHex: '#F59E0B',
    secondaryHex: '#EA580C',
    tileBgHex: '#FEF3C7',
    tileBorderHex: '#B45309',
    iconPrimaryHex: '#B45309',
    iconSecondaryHex: '#C2410C',
    labelHex: '#78350F',
    isDarkTile: false,
    pictogramNote: '着地ポイント＋前転・回転矢印',
  },
};
