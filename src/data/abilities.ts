import type { AbilityId, AbilityMaster, NormalAbilityId } from '../types/gear';

/** 部位専用メインの書き換えに必要な1種あたりのかけら数（3種 × 15 = 合計45個） */
export const EXCLUSIVE_RECIPE_CHUNKS_PER_ABILITY = 15;

/** 通常ギアパワーをメインに書き換える際に必要なかけら数 */
export const NORMAL_MAIN_REPLACE_CHUNKS = 45;

/**
 * 通常ギアパワーID一覧（14種）
 */
export const NORMAL_ABILITY_IDS: readonly NormalAbilityId[] = [
  'ink_saver_main',
  'ink_saver_sub',
  'ink_recovery_up',
  'run_speed_up',
  'swim_speed_up',
  'special_charge_up',
  'special_saver',
  'special_power_up',
  'quick_respawn',
  'quick_super_jump',
  'sub_power_up',
  'ink_resistance_up',
  'sub_resistance_up',
  'intensify_action',
] as const;

/**
 * スプラトゥーン3 全ギアパワーマスターデータ（通常14種＋部位専用12種＝全26種）
 */
export const ABILITIES: readonly AbilityMaster[] = [
  // ===== 通常ギアパワー（14種） =====
  {
    id: 'ink_saver_main',
    nameJa: 'インク効率アップ（メイン）',
    shortNameJa: 'メイン効率',
    category: 'normal',
    allowedSlot: 'any',
    colorToken: 'sky',
    onePointTip:
      'メインウェポンのインク消費を減らします。継戦力や塗り広げの安定感を上げたいときに有効です。',
    exclusiveRecipe: null,
  },
  {
    id: 'ink_saver_sub',
    nameJa: 'インク効率アップ（サブ）',
    shortNameJa: 'サブ効率',
    category: 'normal',
    allowedSlot: 'any',
    colorToken: 'blue',
    onePointTip:
      'ボムやシールドなどサブのインク消費を減らします。ボムを投げる回数が多いブキで強力です。',
    exclusiveRecipe: null,
  },
  {
    id: 'ink_recovery_up',
    nameJa: 'インク回復力アップ',
    shortNameJa: 'インク回復',
    category: 'normal',
    allowedSlot: 'any',
    colorToken: 'cyan',
    onePointTip:
      'インクの回復速度を上げます。メインとサブの両方をよく使うブキのテンポを改善できます。',
    exclusiveRecipe: null,
  },
  {
    id: 'run_speed_up',
    nameJa: 'ヒト移動速度アップ',
    shortNameJa: 'ヒト速',
    category: 'normal',
    allowedSlot: 'any',
    colorToken: 'emerald',
    onePointTip:
      '撃ち合い中やチャージ中の歩き速度を上げます。スピナー系やシューターの対面力強化に定番です。',
    exclusiveRecipe: null,
  },
  {
    id: 'swim_speed_up',
    nameJa: 'イカダッシュ速度アップ',
    shortNameJa: 'イカ速',
    category: 'normal',
    allowedSlot: 'any',
    colorToken: 'teal',
    onePointTip:
      'イカ潜伏中の移動を速くします。前線への復帰・詰め・逃げのすべてが強くなる万能パワーです。',
    exclusiveRecipe: null,
  },
  {
    id: 'special_charge_up',
    nameJa: 'スペシャル増加量アップ',
    shortNameJa: 'スペ増',
    category: 'normal',
    allowedSlot: 'any',
    colorToken: 'amber',
    onePointTip:
      '塗りによるスペシャルゲージの溜まりを速くします。強力なスペシャルを多く回したいブキに最適です。',
    exclusiveRecipe: null,
  },
  {
    id: 'special_saver',
    nameJa: 'スペシャル減少量ダウン',
    shortNameJa: 'スペ減',
    category: 'normal',
    allowedSlot: 'any',
    colorToken: 'orange',
    onePointTip:
      'やられた時のスペシャル減少を抑えます。0.1（サブ1枠）積むだけでも減少量が大きく和らぐ定番お守り枠です。',
    exclusiveRecipe: null,
  },
  {
    id: 'special_power_up',
    nameJa: 'スペシャル性能アップ',
    shortNameJa: 'スペ強',
    category: 'normal',
    allowedSlot: 'any',
    colorToken: 'yellow',
    onePointTip:
      'スペシャルの効果時間や範囲などを強化します。エナジースタンドやカニタンクなどの強みを伸ばせます。',
    exclusiveRecipe: null,
  },
  {
    id: 'quick_respawn',
    nameJa: '復活時間短縮',
    shortNameJa: '復活短縮',
    category: 'normal',
    allowedSlot: 'any',
    colorToken: 'rose',
    onePointTip:
      '通称「ゾンビ」。誰も倒せずやられた時の復活を速め、前線ブキの試行回数を増やします。',
    exclusiveRecipe: null,
  },
  {
    id: 'quick_super_jump',
    nameJa: 'スーパージャンプ時間短縮',
    shortNameJa: 'スパ短',
    category: 'normal',
    allowedSlot: 'any',
    colorToken: 'lime',
    onePointTip:
      '通称「ジャン短」。0.1積むだけで味方やリスポーンへのジャンプが大幅に速くなる必須級のお守り枠です。',
    exclusiveRecipe: null,
  },
  {
    id: 'sub_power_up',
    nameJa: 'サブ性能アップ',
    shortNameJa: 'サブ性能',
    category: 'normal',
    allowedSlot: 'any',
    colorToken: 'indigo',
    onePointTip:
      'ボムの飛距離やビーコンのジャンプ速度などサブの性能を強化します。遠投や支援重視の構成で活躍します。',
    exclusiveRecipe: null,
  },
  {
    id: 'ink_resistance_up',
    nameJa: '相手インク影響軽減',
    shortNameJa: '安全靴',
    category: 'normal',
    allowedSlot: 'any',
    colorToken: 'violet',
    onePointTip:
      '通称「安全靴」。0.1積むだけで相手インクを踏んだ直後のスリップダメージと足取られを防ぐ超定番のお守り枠です。',
    exclusiveRecipe: null,
  },
  {
    id: 'sub_resistance_up',
    nameJa: 'サブ影響軽減',
    shortNameJa: 'サブ軽減',
    category: 'normal',
    allowedSlot: 'any',
    colorToken: 'fuchsia',
    onePointTip:
      'ボム爆風のダメージやマーキング時間を軽減します。0.1で確定数がズレる場面が多く、お守りとして優秀です。',
    exclusiveRecipe: null,
  },
  {
    id: 'intensify_action',
    nameJa: 'アクション強化',
    shortNameJa: 'アク強',
    category: 'normal',
    allowedSlot: 'any',
    colorToken: 'pink',
    onePointTip:
      'ジャンプ撃ちの弾ブレ軽減とイカロール・イカノボリを強化します。シューターの対面安定に効果的です。',
    exclusiveRecipe: null,
  },

  // ===== 部位専用ギアパワー（12種：アタマ4・フク5・クツ3） =====
  // --- アタマ専用 (4) ---
  {
    id: 'opening_gambit',
    nameJa: 'スタートダッシュ',
    shortNameJa: 'スタダ',
    category: 'exclusive',
    allowedSlot: 'head',
    colorToken: 'emerald',
    onePointTip:
      '開幕30秒間、移動速度やアクションが大きく強化されます。キルやアシストで効果時間が延長されます。',
    exclusiveRecipe: ['run_speed_up', 'swim_speed_up', 'ink_resistance_up'],
  },
  {
    id: 'last_ditch_effort',
    nameJa: 'ラストスパート',
    shortNameJa: 'ラスパ',
    category: 'exclusive',
    allowedSlot: 'head',
    colorToken: 'sky',
    onePointTip:
      '残り30秒や相手カウントが進んだ終盤にインク効率・回復が大幅アップ。ボム重視や打開力で定番です。',
    exclusiveRecipe: ['ink_saver_main', 'ink_saver_sub', 'ink_recovery_up'],
  },
  {
    id: 'tenacity',
    nameJa: '逆境強化',
    shortNameJa: '逆境',
    category: 'exclusive',
    allowedSlot: 'head',
    colorToken: 'amber',
    onePointTip:
      '味方の人数が相手より少ない間、スペシャルゲージが自動で増加します。生存力の高い後衛向きです。',
    exclusiveRecipe: ['special_charge_up', 'special_saver', 'special_power_up'],
  },
  {
    id: 'comeback',
    nameJa: 'カムバック',
    shortNameJa: 'カムバ',
    category: 'exclusive',
    allowedSlot: 'head',
    colorToken: 'orange',
    onePointTip:
      '復帰後20秒間、インク効率・回復・ヒト速・イカ速・スペ増が一気に強化。前線ブキの王道アタマ枠です。',
    exclusiveRecipe: ['run_speed_up', 'swim_speed_up', 'special_charge_up'],
  },

  // --- フク専用 (5) ---
  {
    id: 'ninja_squid',
    nameJa: 'イカニンジャ',
    shortNameJa: 'イカニン',
    category: 'exclusive',
    allowedSlot: 'clothing',
    colorToken: 'slate',
    onePointTip:
      'イカ移動のしぶきを消して奇襲しやすくなります。イカ速が少し下がるためサブにイカ速を補うのが定番です。',
    exclusiveRecipe: ['ink_recovery_up', 'run_speed_up', 'swim_speed_up'],
  },
  {
    id: 'haunt',
    nameJa: 'リベンジ',
    shortNameJa: 'リベンジ',
    category: 'exclusive',
    allowedSlot: 'clothing',
    colorToken: 'red',
    onePointTip:
      '自分を倒した相手の位置が復活後に壁越しで見え、やり返すと相手にペナルティを与えます。',
    exclusiveRecipe: ['quick_respawn', 'sub_power_up', 'ink_resistance_up'],
  },
  {
    id: 'thermal_ink',
    nameJa: 'サーマルインク',
    shortNameJa: 'サーマル',
    category: 'exclusive',
    allowedSlot: 'clothing',
    colorToken: 'purple',
    onePointTip:
      'メインの弾を当てた相手を一定時間、壁越しにシルエット表示します。曲射や追撃に強くなります。',
    exclusiveRecipe: ['ink_saver_main', 'ink_saver_sub', 'intensify_action'],
  },
  {
    id: 'respawn_punisher',
    nameJa: '復活ペナルティアップ',
    shortNameJa: 'ペナアプ',
    category: 'exclusive',
    allowedSlot: 'clothing',
    colorToken: 'rose',
    onePointTip:
      '倒した相手の復活時間とスペシャル減少を増やしますが、自分がやられた時のペナルティも増えるハイリスク枠です。',
    exclusiveRecipe: ['special_saver', 'quick_respawn', 'sub_resistance_up'],
  },
  {
    id: 'ability_doubler',
    nameJa: '追加ギアパワー倍化',
    shortNameJa: '倍化',
    category: 'exclusive',
    allowedSlot: 'clothing',
    colorToken: 'zinc',
    onePointTip:
      'フェスT専用のギアパワーで、そのフクのサブギアパワー効果を2倍にします（かけらでの付け替え不可）。',
    exclusiveRecipe: null,
  },

  // --- クツ専用 (3) ---
  {
    id: 'stealth_jump',
    nameJa: 'ステルスジャンプ',
    shortNameJa: 'ステジャ',
    category: 'exclusive',
    allowedSlot: 'shoes',
    colorToken: 'lime',
    onePointTip:
      '離れた相手からスーパージャンプの着地マーカーが見えなくなります。前線復帰の安全度が劇的に上がります。',
    exclusiveRecipe: ['quick_super_jump', 'sub_resistance_up', 'intensify_action'],
  },
  {
    id: 'object_shredder',
    nameJa: '対物攻撃力アップ',
    shortNameJa: '対物',
    category: 'exclusive',
    allowedSlot: 'shoes',
    colorToken: 'yellow',
    onePointTip:
      'シールド・ホコバリア・グレートバリア・カニタンクなどプレイヤー以外の物体へのダメージを増やします。',
    exclusiveRecipe: ['ink_recovery_up', 'special_power_up', 'sub_power_up'],
  },
  {
    id: 'drop_roller',
    nameJa: '受け身術',
    shortNameJa: '受け身',
    category: 'exclusive',
    allowedSlot: 'shoes',
    colorToken: 'teal',
    onePointTip:
      'スーパージャンプ着地時に前転して回避し、直後の移動速度もアップします。ジェットパック復帰とも好相性です。',
    exclusiveRecipe: ['quick_super_jump', 'ink_resistance_up', 'intensify_action'],
  },
] as const;

export const ABILITY_MAP: Record<AbilityId, AbilityMaster> = Object.fromEntries(
  ABILITIES.map((ability) => [ability.id, ability]),
) as Record<AbilityId, AbilityMaster>;
