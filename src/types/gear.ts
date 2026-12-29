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

export interface CustomSlotSubEntry {
  abilityId: NormalAbilityId | null;
  owned: boolean;
}

export interface CustomGearSlotPlan {
  main: AbilityId | null;
  mainOwned: boolean;
  subs: [CustomSlotSubEntry, CustomSlotSubEntry, CustomSlotSubEntry];
}

/** 旧 ?splan= 互換デコード・内部変換用 */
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

/** 全12枠確定済みの1ブキ構成（旧 ?splan= 互換デコード用） */
export interface CompleteCustomSlotBuildTarget {
  label: string;
  presetId?: string;
  slots: Record<GearSlot, CompleteCustomGearSlotPlan>;
}

/** マイ構成（1〜4ブキセットの保存エントリ） */
export interface SavedBuildEntry {
  id: string;
  name: string;
  weapons: MultiWeaponEntry[];
  createdAt: number;
  updatedAt: number;
}

/** マイ構成の保存・更新・削除等の実行結果 */
export interface SavedBuildOperationResult {
  ok: boolean;
  error?: string;
  entry?: SavedBuildEntry;
}

/** ブキリストの1ブキエントリ（未設定枠 null 許容） */
export interface MultiWeaponEntry {
  id: string;
  label: string;
  presetId?: string;
  sourceSavedBuildId?: string;
  slots: Record<GearSlot, CustomGearSlotPlan>;
}

/** 全12枠確定済みの1ブキエントリ */
export interface CompleteMultiWeaponEntry {
  id: string;
  label: string;
  presetId?: string;
  sourceSavedBuildId?: string;
  slots: Record<GearSlot, CompleteCustomGearSlotPlan>;
}

/** 未設定枠が残っているブキエントリ1件のサマリー */
export interface MultiWeaponMissingEntry {
  id: string;
  index: number;
  label: string;
  missingCount: number;
  missingSlots: GearSlot[];
}

/** ブキリスト全体の未設定枠サマリー */
export interface MultiWeaponMissingSummary {
  totalMissingSlots: number;
  missingEntries: MultiWeaponMissingEntry[];
}

/** 持ってるギアに登録する1着（空サブ枠 null 許容） */
export interface OwnedGearItem {
  id: string;
  slot: GearSlot;
  label: string;
  main: AbilityId;
  subs: [NormalAbilityId | null, NormalAbilityId | null, NormalAbilityId | null];
  createdAt: number;
  updatedAt: number;
}

/** 最適化エンジンへ渡す持ってるギア候補 */
export interface OwnedGearCandidate {
  id: string;
  slot: GearSlot;
  label: string;
  main: AbilityId;
  subs: [NormalAbilityId | null, NormalAbilityId | null, NormalAbilityId | null];
}

/** 持ってるギアの流用種別（exact_reuse=追加0個そのまま使用, partial_overwrite=一部上書き・追加） */
export type OwnedGearMatchType = 'exact_reuse' | 'partial_overwrite';

/** 物理ギア1着に対する持ってるギア流用情報 */
export interface OwnedGearMatchInfo {
  ownedGearId: string;
  ownedGearLabel: string;
  matchType: OwnedGearMatchType;
  keptSubs: NormalAbilityId[];
  addedSubs: NormalAbilityId[];
  savedChunksByOwnedGear: number;
}

/** 持ってるギアの追加・更新・削除等の実行結果 */
export interface OwnedGearOperationResult {
  ok: boolean;
  error?: string;
  item?: OwnedGearItem;
  action?: 'created' | 'updated';
}

/** 最適化で算出された物理ギア1部位の設計図 */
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
  /** 持ってるギアと1対1マッチした際の流用情報 */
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

/** プランの選択種別（flexible=少し調整して安くする、strict=理想のまま作る） */
export type MultiWeaponPlanVariant = 'flexible' | 'strict';

/** 自動調整レベル */
export type MultiWeaponAdjustmentLevel =
  | 'lv1_slot_swap'
  | 'lv2_main_sub_swap'
  | 'lv3_sub_align'
  | 'lv4_owned_gear_align';

/** サブ1枠入れ替えの具体内容（ニアミス提案・手動オーバーレイ共通） */
export interface NearMissSubSwap {
  weaponId: string;
  weaponLabel: string;
  fromAbility: NormalAbilityId;
  toAbility: NormalAbilityId;
  /** 元ブキで2枠以上積んでいる（またはメイン同種の）パワーを1枠調整するか */
  touchesMultiStack: boolean;
}

/** 方式A：タブ1の元構成を変えずに設計図側へ重ねる非破壊オーバーレイ */
export interface AcceptedNearMissOverride {
  id: string;
  slot: GearSlot;
  main: AbilityId;
  weaponLabels: string[];
  swaps: NearMissSubSwap[];
  summaryText: string;
}

/** 実際に再最適化して算出した正確な実測値を持つワンタップ提案カード用型 */
export interface ActionableNearMissCandidate {
  id: string;
  slot: GearSlot;
  main: AbilityId;
  weaponIds: string[];
  weaponLabels: string[];
  swaps: NearMissSubSwap[];
  touchesMultiStack: boolean;
  beforeGearCount: number;
  afterGearCount: number;
  /** 実測の削減ギア数（>= 1） */
  savedGears: number;
  beforeChunksSum: number;
  afterChunksSum: number;
  /** 実測の節約かけら数（>= 0） */
  savedChunks: number;
  summaryText: string;
}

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
  /** 個別却下可能か（Lv.2〜Lv.4 は true、完全無劣化の Lv.1 は false） */
  rejectable: boolean;
  /** 複数積み（元2枠以上またはメイン同種）から1枠調整したか */
  touchesMultiStack?: boolean;
  /** 自動調整かユーザーの手動ニアミス採用か */
  source?: 'auto' | 'manual_near_miss';
}

/** 「まずこの1着から作る」優先順位ロードマップの1ステップ */
export interface CraftingRoadmapStep {
  stepNumber: number;
  gearId: string;
  priorityBadge: string;
  priorityReason: string;
  /** ブランド＋ドリンクによる実戦かけら節約ヒント（対象外は null） */
  practiceTip: string | null;
}

/** 1〜4ブキ最適化の全体結果 */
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
  nearMissHints: NearMissOverlapHint[];
  /** この解で適用された自動調整（Lv.1〜Lv.4）の一覧 */
  appliedAdjustments: MultiWeaponAdjustment[];
  /** 持ってるギアとマッチした物理ギア総数 */
  ownedGearReusedCount: number;
  /** 追加0個でそのまま流用できる持ってるギア数 */
  ownedGearExactReuseCount: number;
  /** 持ってるギア流用によって削減されたかけら合計 */
  ownedGearSavedChunks: number;
}

/** 「理想のまま作る（strict）」vs「少し調整して安くする（flexible）」の2プラン比較結果 */
export interface MultiWeaponPlanComparison {
  strictResult: MultiWeaponOptimizationResult;
  flexibleResult: MultiWeaponOptimizationResult;
  rejectedAdjustmentIds: string[];
  rejectedAdjustments: MultiWeaponAdjustment[];
  flexibleSavedGearsVsStrict: number;
  flexibleSavedChunksVsStrict: number;
  hasMeaningfulFlexibleGain: boolean;
  /** 現在の flexibleResult から、さらに1〜2枠のサブ入れ替えで実測1ギア以上削減できる追加候補（最大5件） */
  actionableNearMissCandidates: ActionableNearMissCandidate[];
  /** 現在 flexibleResult に適用中の手動非破壊オーバーレイ一覧 */
  appliedManualOverrides: AcceptedNearMissOverride[];
}
