import type { WeaponPreset } from '../types/gear';

/**
 * 初心者向け実戦ブキプリセット（12ブキ）
 * - 定番の0.1お守り枠（安全靴・スパ短・サブ軽減・スペ減など）を適切に組み込み
 * - 複数ブキ兼用ギアの最適化テストにも使いやすい構成
 * - 各プリセットの subCounts 合計は厳密に 9 枠
 */
export const WEAPON_PRESETS: readonly WeaponPreset[] = [
  {
    id: 'splattershot',
    weaponNameJa: 'スプラシューター',
    categoryJa: 'シューター',
    role: 'front',
    description:
      '塗り・キル・スペシャルのバランスが最強の王道ブキ。カムバ＋ステジャの定番前衛構成。',
    main: {
      head: 'comeback',
      clothing: 'swim_speed_up',
      shoes: 'stealth_jump',
    },
    subCounts: {
      swim_speed_up: 2,
      intensify_action: 3,
      ink_resistance_up: 1,
      quick_super_jump: 1,
      sub_resistance_up: 1,
      special_saver: 1,
    },
  },
  {
    id: 'splattershot_jr',
    weaponNameJa: 'わかばシューター',
    categoryJa: 'シューター',
    role: 'mid',
    description:
      'インクタンクが1.1倍でスプラッシュボムを投げやすい。ラスパ＋サブ効率でボム回転率を上げる構成。',
    main: {
      head: 'last_ditch_effort',
      clothing: 'ink_saver_sub',
      shoes: 'swim_speed_up',
    },
    subCounts: {
      ink_saver_sub: 3,
      ink_recovery_up: 2,
      special_charge_up: 1,
      ink_resistance_up: 1,
      quick_super_jump: 1,
      sub_resistance_up: 1,
    },
  },
  {
    id: 'splash_o_matic',
    weaponNameJa: 'シャープマーカー',
    categoryJa: 'シューター',
    role: 'front',
    description:
      '弾ブレがなく扱いやすい精密シューター。イカ速とカニタンク回転率を重視した万能構成。',
    main: {
      head: 'comeback',
      clothing: 'swim_speed_up',
      shoes: 'stealth_jump',
    },
    subCounts: {
      swim_speed_up: 2,
      special_charge_up: 2,
      ink_saver_main: 2,
      ink_resistance_up: 1,
      quick_super_jump: 1,
      sub_resistance_up: 1,
    },
  },
  {
    id: '52_gal',
    weaponNameJa: '.52ガロン',
    categoryJa: 'シューター',
    role: 'front',
    description:
      '確定2発の高火力とシールドで対面が強い。ジャンプ撃ちのブレを抑えるアクション強化が鍵。',
    main: {
      head: 'comeback',
      clothing: 'swim_speed_up',
      shoes: 'stealth_jump',
    },
    subCounts: {
      intensify_action: 4,
      swim_speed_up: 2,
      ink_resistance_up: 1,
      quick_super_jump: 1,
      sub_resistance_up: 1,
    },
  },
  {
    id: 'n_zap85',
    weaponNameJa: 'N-ZAP85',
    categoryJa: 'シューター',
    role: 'mid',
    description:
      '軽快な動きとエナジースタンドで味方を支える定番サポート。スペ増でドリンクを素早く回す構成。',
    main: {
      head: 'last_ditch_effort',
      clothing: 'special_charge_up',
      shoes: 'stealth_jump',
    },
    subCounts: {
      special_charge_up: 3,
      swim_speed_up: 2,
      special_power_up: 1,
      ink_resistance_up: 1,
      quick_super_jump: 1,
      sub_resistance_up: 1,
    },
  },
  {
    id: 'splat_roller',
    weaponNameJa: 'スプラローラー',
    categoryJa: 'ローラー',
    role: 'front',
    description:
      '潜伏からの一撃が強力な近距離ブキ。イカニンジャで気配を消し、イカ速で距離を詰める王道構成。',
    main: {
      head: 'comeback',
      clothing: 'ninja_squid',
      shoes: 'stealth_jump',
    },
    subCounts: {
      swim_speed_up: 4,
      quick_respawn: 2,
      quick_super_jump: 1,
      sub_resistance_up: 1,
      ink_resistance_up: 1,
    },
  },
  {
    id: 'splat_dualies',
    weaponNameJa: 'スプラマニューバー',
    categoryJa: 'マニューバー',
    role: 'front',
    description:
      'スライドで弾をかわしながら戦う前衛ブキ。カムバ＋ステジャ＋復活短縮で前線維持力を高める構成。',
    main: {
      head: 'comeback',
      clothing: 'quick_respawn',
      shoes: 'stealth_jump',
    },
    subCounts: {
      quick_respawn: 3,
      swim_speed_up: 2,
      ink_saver_main: 1,
      ink_resistance_up: 1,
      quick_super_jump: 1,
      sub_resistance_up: 1,
    },
  },
  {
    id: 'heavy_splatling',
    weaponNameJa: 'バレルスピナー',
    categoryJa: 'スピナー',
    role: 'back',
    description:
      '長射程と高連射で前線を援護する後衛の入門ブキ。ヒト移動速度を積んで撃ち合い性能を底上げ。',
    main: {
      head: 'run_speed_up',
      clothing: 'run_speed_up',
      shoes: 'object_shredder',
    },
    subCounts: {
      run_speed_up: 3,
      ink_resistance_up: 2,
      swim_speed_up: 1,
      quick_super_jump: 1,
      sub_resistance_up: 1,
      special_saver: 1,
    },
  },
  {
    id: 'mini_splatling',
    weaponNameJa: 'スプラスピナー',
    categoryJa: 'スピナー',
    role: 'mid',
    description:
      'チャージが速く機動力の高い中衛スピナー。ヒト速・イカ速を両立しつつステジャで復帰を安定させる構成。',
    main: {
      head: 'run_speed_up',
      clothing: 'run_speed_up',
      shoes: 'stealth_jump',
    },
    subCounts: {
      run_speed_up: 3,
      swim_speed_up: 2,
      ink_resistance_up: 2,
      quick_super_jump: 1,
      sub_resistance_up: 1,
    },
  },
  {
    id: 'tri_slosher',
    weaponNameJa: 'ヒッセン',
    categoryJa: 'スロッシャー',
    role: 'front',
    description:
      '広い攻撃範囲で当てやすく初心者にも人気の近距離ブキ。イカニンジャ＋カムバで奇襲を仕掛ける構成。',
    main: {
      head: 'comeback',
      clothing: 'ninja_squid',
      shoes: 'stealth_jump',
    },
    subCounts: {
      swim_speed_up: 4,
      ink_saver_main: 2,
      ink_resistance_up: 1,
      quick_super_jump: 1,
      sub_resistance_up: 1,
    },
  },
  {
    id: 'custom_splattershot_jr',
    weaponNameJa: 'もみじシューター',
    categoryJa: 'シューター',
    role: 'mid',
    description:
      'トーピードとホップソナーで索敵・牽制に長けた支援ブキ。ラスパ＋サブ効率でトーピードを連投する構成。',
    main: {
      head: 'last_ditch_effort',
      clothing: 'ink_saver_sub',
      shoes: 'special_charge_up',
    },
    subCounts: {
      ink_saver_sub: 2,
      ink_recovery_up: 2,
      special_charge_up: 2,
      ink_resistance_up: 1,
      quick_super_jump: 1,
      sub_resistance_up: 1,
    },
  },
  {
    id: 'aerospray_mg',
    weaponNameJa: 'プロモデラーMG',
    categoryJa: 'シューター',
    role: 'mid',
    description:
      'トップクラスの塗り性能とサメライドで盤面を作るブキ。スペ増・イカ速で塗り広げと打開を両立。',
    main: {
      head: 'last_ditch_effort',
      clothing: 'special_charge_up',
      shoes: 'swim_speed_up',
    },
    subCounts: {
      special_charge_up: 3,
      swim_speed_up: 2,
      special_saver: 1,
      ink_resistance_up: 1,
      quick_super_jump: 1,
      sub_resistance_up: 1,
    },
  },
] as const;
