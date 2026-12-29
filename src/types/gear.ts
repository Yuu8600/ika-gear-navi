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

/** スプラトゥーン3 公式11武器ジャンル */
export type WeaponCategory =
  | 'シューター'
  | 'ブラスター'
  | 'ローラー'
  | 'フデ'
  | 'チャージャー'
  | 'スロッシャー'
  | 'スピナー'
  | 'マニューバー'
  | 'シェルター'
  | 'ストリンガー'
  | 'ワイパー';

/**
 * 実戦ブキプリセット
 */
export interface WeaponPreset {
  id: string;
  weaponNameJa: string;
  categoryJa: WeaponCategory;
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
 * - custom_slot: 1ブキ構成（1ブキの頭・服・足＋ワンタップ最安並び替え）
 * - multi_weapon: 複数ブキ兼用（2〜4ブキのギア被り可視化＆最小コスト最適化）
 * - free_gears: 自由ギア（単体ギアを好きなだけ追加・合算設計）
 */
export type BuildMode = 'custom_slot' | 'multi_weapon' | 'free_gears';

/** マイ構成（保存リスト）の対象モード */
export type SavedBuildMode = 'custom_slot' | 'free_gears';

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

/** 「ギアを自由につくる」モードの単体ギア定義（未設定枠 null 許容） */
export interface FreeGearItem {
  id: string;
  slot: GearSlot;
  label: string;
  main: AbilityId | null;
  mainOwned: boolean;
  subs: [CustomSlotSubEntry, CustomSlotSubEntry, CustomSlotSubEntry];
  /** 設計図側で「作成済み」チェックしたか */
  created: boolean;
}

/** 全4枠確定済みの単体ギア（評価・URLシェア用） */
export interface CompleteFreeGearItem {
  id: string;
  slot: GearSlot;
  label: string;
  main: AbilityId;
  mainOwned: boolean;
  subs: [
    CompleteCustomSlotSubEntry,
    CompleteCustomSlotSubEntry,
    CompleteCustomSlotSubEntry,
  ];
  created: boolean;
}

/** 未設定枠が残っている自由ギア1件のサマリー */
export interface FreeGearMissingEntry {
  id: string;
  index: number;
  slot: GearSlot;
  displayName: string;
  missingCount: number;
}

/** 自由ギアリスト全体の未設定枠サマリー（仕様A 保留ガード用） */
export interface FreeGearsMissingSummary {
  totalMissingSlots: number;
  missingItems: FreeGearMissingEntry[];
}

/** 自由ギア1件の評価結果 */
export interface FreeGearItemEvaluation {
  id: string;
  slot: GearSlot;
  label: string;
  displayName: string;
  created: boolean;
  slotEvaluation: CustomSlotEvaluation;
  /** 未作成かつ未完了（合算必要かけら・ゲソタウン照合の対象）か */
  isActiveTarget: boolean;
  /** このギア単体で追加必要なかけら内訳（メイン＋サブ） */
  gearChunksNeeded: Partial<Record<NormalAbilityId, number>>;
  /** このギア単体だけなら現在在庫（inventory）だけで今すぐ作れるか */
  canCraftNowWithInventory: boolean;
}

/** 自由ギアリスト全体の合算評価結果 */
export interface FreeGearsEvaluation {
  items: FreeGearItemEvaluation[];
  totalGearCount: number;
  activeGearCount: number;
  doneGearCount: number;
  /** 未作成・未完了ギアの必要かけら種別合計 */
  totalChunksNeeded: ChunkMap;
  /** 未作成・未完了ギアの必要かけら総数 */
  totalChunksNeededSum: number;
  remainingSubChunksSum: number;
  remainingMainChunksSum: number;
  savedByOwnedSubChunksSum: number;
  savedByOwnedMainChunksSum: number;
  shortageChunks: ChunkMap;
  totalShortageSum: number;
  allDone: boolean;
}

/** マイ構成（保存リスト）の共通ベース */
export interface SavedBuildBase {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
}

/** ブキ構成（頭・服・足3部位）の保存エントリ */
export interface SavedCustomSlotBuild extends SavedBuildBase {
  mode: 'custom_slot';
  customSlotBuild: CustomSlotBuildTarget;
}

/** 自由ギアリストの保存エントリ */
export interface SavedFreeGearsBuild extends SavedBuildBase {
  mode: 'free_gears';
  freeGears: FreeGearItem[];
}

/** マイ構成の判別可能ユニオン型 */
export type SavedBuildEntry = SavedCustomSlotBuild | SavedFreeGearsBuild;

/** マイ構成の保存・更新・削除等の実行結果 */
export interface SavedBuildOperationResult {
  ok: boolean;
  error?: string;
  entry?: SavedBuildEntry;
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

/** 複数ブキ兼用モードの1ブキエントリ（未設定枠 null 許容） */
export interface MultiWeaponEntry {
  id: string;
  label: string;
  presetId?: string;
  sourceSavedBuildId?: string;
  slots: Record<GearSlot, CustomGearSlotPlan>;
}

/** 全12枠確定済みの複数ブキ兼用エントリ */
export interface CompleteMultiWeaponEntry {
  id: string;
  label: string;
  presetId?: string;
  sourceSavedBuildId?: string;
  slots: Record<GearSlot, CompleteCustomGearSlotPlan>;
}

/** 未設定枠が残っている複数ブキエントリ1件のサマリー */
export interface MultiWeaponMissingEntry {
  id: string;
  index: number;
  label: string;
  missingCount: number;
  missingSlots: GearSlot[];
}

/** 複数ブキ兼用リスト全体の未設定枠サマリー */
export interface MultiWeaponMissingSummary {
  totalMissingSlots: number;
  missingEntries: MultiWeaponMissingEntry[];
}

/** 手持ちギアの供給元 */
export type OwnedGearSource = 'owned_box' | 'free_gear_created';

/** 手持ちギアボックスに手動登録する1着（空サブ枠 null 許容） */
export interface OwnedGearItem {
  id: string;
  slot: GearSlot;
  label: string;
  main: AbilityId;
  subs: [NormalAbilityId | null, NormalAbilityId | null, NormalAbilityId | null];
  createdAt: number;
  updatedAt: number;
}

/** 最適化エンジンへ渡す統合手持ちギア候補 */
export interface OwnedGearCandidate {
  id: string;
  slot: GearSlot;
  label: string;
  main: AbilityId;
  subs: [NormalAbilityId | null, NormalAbilityId | null, NormalAbilityId | null];
  source: OwnedGearSource;
}

/** 手持ちギアの流用種別（exact_reuse=追加0個そのまま使用, partial_overwrite=一部上書き・追加） */
export type OwnedGearMatchType = 'exact_reuse' | 'partial_overwrite';

/** 物理ギア1着に対する手持ちギア流用情報 */
export interface OwnedGearMatchInfo {
  ownedGearId: string;
  ownedGearLabel: string;
  source: OwnedGearSource;
  matchType: OwnedGearMatchType;
  keptSubs: NormalAbilityId[];
  addedSubs: NormalAbilityId[];
  savedChunksByOwnedGear: number;
}

/** 手持ちギアボックスの追加・更新・削除等の実行結果 */
export interface OwnedGearOperationResult {
  ok: boolean;
  error?: string;
  item?: OwnedGearItem;
}

/** 複数ブキ兼用最適化で算出された物理ギア1部位の設計図 */
export interface SharedPhysicalGearPlan {
  id: string;
  slot: GearSlot;
  main: AbilityId;
  mainOwned: boolean;
  subs: [NormalAbilityId, NormalAbilityId, NormalAbilityId];
  usedByWeaponIds: string[];
  usedByWeaponLabels: string[];
  isShared: boolean;
  mainChunkCost: number;
  mainRecipe: Partial<Record<NormalAbilityId, number>>;
  subChunkCost: number;
  subChunksByAbility: Partial<Record<NormalAbilityId, number>>;
  totalChunkCost: number;
  recommendedBrands: BrandRecommendation[];
  bestBrandScore: number;
  /** 手持ちギアと1対1マッチした際の流用情報 */
  ownedGearMatch?: OwnedGearMatchInfo;
}

/** 同部位・同メインなのに別ギアになったペアの「あと1〜2枠で統合可能」提案 */
export interface NearMissOverlapHint {
  slot: GearSlot;
  main: AbilityId;
  weaponLabels: [string, string];
  matchingSubCount: number;
  diffNeededCount: 1 | 2;
  diffPairs: Array<{ from: NormalAbilityId; to: NormalAbilityId }>;
  estimatedSavedChunks: number;
}

/** 複数ブキ兼用プランの選択種別 */
export type MultiWeaponPlanVariant = 'flexible' | 'strict';

/** 複数ブキ兼用アドバイザーの自動調整レベル */
export type MultiWeaponAdjustmentLevel =
  | 'lv1_slot_swap'
  | 'lv2_main_sub_swap'
  | 'lv3_sub_align'
  | 'lv4_owned_gear_align';

/** アドバイザーが適用・提案した1件の調整内容 */
export interface MultiWeaponAdjustment {
  /** 同一入力に対して決定論的に生成される一意ID（個別却下に利用） */
  id: string;
  level: MultiWeaponAdjustmentLevel;
  weaponId: string;
  weaponLabel: string;
  slot: GearSlot;
  /** Lv.1（部位スワップ）時の入替先スロット */
  swapTargetSlot?: GearSlot;
  summaryText: string;
  fromAbility: AbilityId;
  toAbility: AbilityId;
  estimatedSavedChunks: number;
  estimatedSavedGears: number;
  /** 個別却下可能か（Lv.2・Lv.3 は true、完全無劣化の Lv.1 は false） */
  rejectable: boolean;
}

/** 「まずこの1着から作る」優先順位ロードマップの1ステップ */
export interface CraftingRoadmapStep {
  stepNumber: number;
  gearId: string;
  priorityBadge: string;
  priorityReason: string;
  canCraftNowWithInventory: boolean;
  /** ブランド＋ドリンクによる実戦かけら節約ヒント（対象外は null） */
  practiceTip: string | null;
}

/** 複数ブキ兼用最適化の全体結果 */
export interface MultiWeaponOptimizationResult {
  weapons: CompleteMultiWeaponEntry[];
  physicalGears: SharedPhysicalGearPlan[];
  sharedGearCount: number;
  totalPhysicalGearCount: number;
  individualGearCount: number;
  savedGearCount: number;
  totalChunksNeeded: ChunkMap;
  totalChunksNeededSum: number;
  individualRawChunksSum: number;
  individualOptimizedChunksSum: number;
  savedChunksVsRaw: number;
  savedChunksVsIndividualOptimal: number;
  shortageChunks: ChunkMap;
  totalShortageSum: number;
  nearMissHints: NearMissOverlapHint[];
  /** この解で適用された自動調整（Lv.1〜Lv.4）の一覧 */
  appliedAdjustments: MultiWeaponAdjustment[];
  /** 手持ちギアとマッチした物理ギア総数 */
  ownedGearReusedCount: number;
  /** 追加0個でそのまま流用できる手持ちギア数 */
  ownedGearExactReuseCount: number;
  /** 手持ちギア流用によって削減されたかけら合計 */
  ownedGearSavedChunks: number;
}

/** 「理想そのまま（strict）」vs「使い回し優先（flexible）」の2プラン比較結果 */
export interface MultiWeaponPlanComparison {
  strictResult: MultiWeaponOptimizationResult;
  flexibleResult: MultiWeaponOptimizationResult;
  rejectedAdjustmentIds: string[];
  rejectedAdjustments: MultiWeaponAdjustment[];
  flexibleSavedGearsVsStrict: number;
  flexibleSavedChunksVsStrict: number;
  hasMeaningfulFlexibleGain: boolean;
}
