/**
 * ギアの部位
 */
export type GearSlot = 'head' | 'clothing' | 'shoes';

/**
 * 通常ギアパワー 14種
 */
export type NormalAbilityId =
  | 'ink_saver_main'
  | 'ink_saver_sub'
  | 'ink_recovery_up'
  | 'run_speed_up'
  | 'swim_speed_up'
  | 'special_charge_up'
  | 'special_saver'
  | 'special_power_up'
  | 'quick_respawn'
  | 'quick_super_jump'
  | 'sub_power_up'
  | 'ink_resistance_up'
  | 'sub_resistance_up'
  | 'intensify_action';

/**
 * 部位専用ギアパワー 12種（アタマ4・フク5・クツ3）
 */
export type ExclusiveAbilityId =
  // アタマ専用 (4)
  | 'opening_gambit'
  | 'last_ditch_effort'
  | 'tenacity'
  | 'comeback'
  // フク専用 (5)
  | 'ninja_squid'
  | 'haunt'
  | 'thermal_ink'
  | 'respawn_punisher'
  | 'ability_doubler'
  // クツ専用 (3)
  | 'stealth_jump'
  | 'object_shredder'
  | 'drop_roller';

/**
 * 全ギアパワーID 26種
 */
export type AbilityId = NormalAbilityId | ExclusiveAbilityId;

export type AbilityCategory = 'normal' | 'exclusive';

/**
 * 部位専用メインの書き換え用レシピ（指定通常ギアパワー3種 × 各15個）
 */
export type ExclusiveRecipe = readonly [
  NormalAbilityId,
  NormalAbilityId,
  NormalAbilityId,
];

/**
 * ギアパワーマスター定義
 */
export interface AbilityMaster {
  id: AbilityId;
  nameJa: string;
  /** バッジ用の2〜5文字略称 */
  shortNameJa: string;
  category: AbilityCategory;
  allowedSlot: GearSlot | 'any';
  /** バッジ配色用のカラー名トークン */
  colorToken: string;
  /** 初心者向け「なぜ0.1やこのパワーを積むのか」の一言解説 */
  onePointTip: string;
  /** 部位専用メインの書き換え用15個×3種の配列（通常パワー・フェスT専用の倍化は null） */
  exclusiveRecipe: ExclusiveRecipe | null;
}

/**
 * ブランドマスター定義（全21種）
 */
export interface BrandMaster {
  id: string;
  nameJa: string;
  favoredAbility: NormalAbilityId | null;
  unfavoredAbility: NormalAbilityId | null;
}

export type WeaponRole = 'front' | 'mid' | 'back';

/**
 * 初心者向け実戦ブキプリセット
 */
export interface WeaponPreset {
  id: string;
  weaponNameJa: string;
  categoryJa: string;
  role: WeaponRole;
  description: string;
  main: Record<GearSlot, AbilityId>;
  /** サブギアパワーの必要枠数（合計 9） */
  subCounts: Partial<Record<NormalAbilityId, number>>;
}

/**
 * メインギアパワーのコスト計上モード
 * - shop_or_gesotown: 店・ゲソタウンで希望メインをベース購入する前提（メイン変更かけら0）
 * - rewrite_all: 通常メイン45個、部位専用メイン15個×3種を物理ギアごとに計上
 */
export type MainCostMode = 'shop_or_gesotown' | 'rewrite_all';

/** 手持ちかけら数の入力マップ（未指定のパワーは0扱い） */
export type ChunkInventory = Partial<Record<NormalAbilityId, number>>;

/** 全14種の通常ギアパワーをキーに持つかけら集計マップ */
export type ChunkMap = Record<NormalAbilityId, number>;

/**
 * 最適化ソルバーへの入力：1ブキ分の目標ギア構成
 */
export interface WeaponTarget {
  weaponId: string;
  nameJa?: string;
  main: Record<GearSlot, AbilityId>;
  /** サブギアパワーの必要枠数（合計 9） */
  subCounts: Partial<Record<NormalAbilityId, number>>;
}

/**
 * 最適化オプション
 */
export interface OptimizeOptions {
  mainCostMode: MainCostMode;
  inventory?: ChunkInventory;
  /** 複数ブキ間のギア共有を許可するか（デフォルト: true） */
  allowSharing?: boolean;
}

/**
 * 最適化ソルバーの入力全体
 */
export interface OptimizeInput {
  targets: WeaponTarget[];
  options: OptimizeOptions;
}

/**
 * 物理ギアに対するブランド推薦エントリ
 */
export interface BrandRecommendation {
  brandId: string;
  brandNameJa: string;
  score: number;
  favoredMatches: number;
  unfavoredMatches: number;
}

/**
 * 最適化ソルバーの出力：実際に作成する物理ギア1部位の設計図
 */
export interface PhysicalGearPlan {
  /** 設計図内ユニークID（例: "head-1"） */
  id: string;
  slot: GearSlot;
  main: AbilityId;
  /** 安定した順序（NORMAL_ABILITY_IDS順）でソートされたサブギアパワー3枠 */
  subs: [NormalAbilityId, NormalAbilityId, NormalAbilityId];
  /** この物理ギアを着用するブキの weaponId 一覧（入力順） */
  usedByWeapons: string[];
  /** このギアのサブ3枠にかかるかけら数合計 */
  subChunkCost: number;
  /** このギアのメインにかかるかけら数合計（shop_or_gesotown時は0、rewrite_all時は45） */
  mainChunkCost: number;
  /** このギアにかかるかけら種別ごとの内訳（メイン＋サブ） */
  chunkBreakdown: Partial<Record<NormalAbilityId, number>>;
  /** 正のスコアを持つブランド推薦リスト（スコア降順） */
  recommendedBrands: BrandRecommendation[];
  /** このギアの最高ブランド相性スコア（正のブランドがなければ 0） */
  bestBrandScore: number;
  /**
   * ゲソタウン買い時判定でメイン一致（SS/S）を対象とするか（未指定時は true 扱い）
   * custom_slot モードでメイン所持済みの部位のみ false を渡す
   */
  needsMain?: boolean;
}

/**
 * 各ブキターゲットに対する物理ギア割り当て
 */
export interface WeaponGearAssignment {
  weaponId: string;
  gearIds: Record<GearSlot, string>;
}

/**
 * 最適化ソルバーの全体出力結果
 */
export interface OptimizationResult {
  gears: PhysicalGearPlan[];
  assignments: WeaponGearAssignment[];
  /** 全物理ギアのメイン＋サブ必要かけら数（種別ごと） */
  totalChunksNeeded: ChunkMap;
  /** 必要かけら総数 */
  totalChunksNeededSum: number;
  /** 手持ちかけらを差し引いた不足かけら数（種別ごと） */
  shortageChunks: ChunkMap;
  /** 不足かけら総数 */
  totalShortageSum: number;
  /** 作成する物理ギア総数 */
  totalGearCount: number;
  /** 全物理ギアの最高ブランド相性スコア合計 */
  brandScoreSum: number;
  /** 共有なし・同一サブを1ギアに固めた（AAA/BBB/CCC型）ベースライン必要かけら総数 */
  uniformBaselineChunksSum: number;
  /** 共有なし・分散配置のみ最適化したときの必要かけら総数 */
  noSharingOptimalChunksSum: number;
  /** 統一ベースラインに対する節約かけら数 */
  savedVsUniform: number;
  /** 共有なし分散最適に対する節約かけら数 */
  savedVsNoSharing: number;
}

/**
 * 作成モード
 * - optimal: おまかせ最安・兼用（1〜3ブキ分散＆共有）
 * - custom_slot: 部位ごとに作る（1.3構成・所持済み差分コスト計算）
 */
export type BuildMode = 'optimal' | 'custom_slot';

export interface CustomSlotSubEntry {
  abilityId: NormalAbilityId | null;
  owned: boolean;
}

export interface CustomGearSlotPlan {
  main: AbilityId | null;
  mainOwned: boolean;
  subs: [CustomSlotSubEntry, CustomSlotSubEntry, CustomSlotSubEntry];
}

export interface CustomSlotBuildTarget {
  label: string;
  presetId?: string;
  slots: Record<GearSlot, CustomGearSlotPlan>;
}

/** 全枠確定済みのサブエントリ（計算・URLシェア用） */
export interface CompleteCustomSlotSubEntry {
  abilityId: NormalAbilityId;
  owned: boolean;
}

/** 全4枠確定済みの1部位構成 */
export interface CompleteCustomGearSlotPlan {
  main: AbilityId;
  mainOwned: boolean;
  subs: [
    CompleteCustomSlotSubEntry,
    CompleteCustomSlotSubEntry,
    CompleteCustomSlotSubEntry,
  ];
}

/** 全12枠確定済みの部位ごと構成（評価・URLシェア用） */
export interface CompleteCustomSlotBuildTarget {
  label: string;
  presetId?: string;
  slots: Record<GearSlot, CompleteCustomGearSlotPlan>;
}

/** 未設定枠のサマリー（案B 完了ガード用） */
export interface CustomSlotMissingSummary {
  missingCount: number;
  missingSlots: GearSlot[];
}

/** 「部位ごとに作る」モードの所持済固定・未所持サブ最安再配置結果 */
export interface CustomSlotSubOptimizationResult {
  optimizedTarget: CompleteCustomSlotBuildTarget;
  currentSubCostSum: number;
  optimizedSubCostSum: number;
  savedChunks: number;
  currentShortageSum: number;
  optimizedShortageSum: number;
  savedShortage: number;
  canOptimize: boolean;
}

/** 1部位内の1通常ギアパワーに対する追加かけら内訳 */
export interface CustomSubAbilityStepDetail {
  abilityId: NormalAbilityId;
  totalCount: number;
  ownedCount: number;
  remainingCount: number;
  /** 追加が必要な順番（例: 2個目・3個目 → [2, 3]） */
  stepOrdinals: number[];
  /** 各ステップのかけら数（例: [20, 30]） */
  stepCosts: number[];
  remainingCost: number;
  fromScratchCost: number;
  savedCost: number;
}

export interface CustomSlotEvaluation {
  slot: GearSlot;
  main: AbilityId;
  mainOwned: boolean;
  completed: boolean;
  remainingMainCost: number;
  fromScratchMainCost: number;
  savedMainCost: number;
  remainingMainBreakdown: Partial<Record<NormalAbilityId, number>>;
  remainingSubCost: number;
  fromScratchSubCost: number;
  savedSubCost: number;
  remainingSubBreakdown: Partial<Record<NormalAbilityId, number>>;
  subDetails: CustomSubAbilityStepDetail[];
  remainingTotalCost: number;
  recommendedBrands: BrandRecommendation[];
  bestBrandScore: number;
}

export interface CustomSlotBuildEvaluation {
  slots: Record<GearSlot, CustomSlotEvaluation>;
  totalChunksNeeded: ChunkMap;
  totalChunksNeededSum: number;
  remainingSubChunksSum: number;
  remainingMainChunksSum: number;
  fromScratchSubChunksSum: number;
  fromScratchMainChunksSum: number;
  fromScratchTotalChunksSum: number;
  savedByOwnedSubChunksSum: number;
  savedByOwnedMainChunksSum: number;
  shortageChunks: ChunkMap;
  totalShortageSum: number;
  completedSlotCount: number;
  allCompleted: boolean;
  optimalSubComparison: {
    customRemainingSubSum: number;
    customFromScratchSubSum: number;
    distributedFromScratchSubSum: number;
  };
}
