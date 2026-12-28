/**
 * ギア最適化モジュール（純粋関数・React非依存）
 * - かけら最小コストの分散配置アルゴリズム
 * - 複数ブキ兼用ギア設計図の自動生成
 */
export { optimizeGears } from './solver';
export {
  calculateShortage,
  computeUniformBaselineChunks,
  createEmptyChunkMap,
  createVer12Inventory,
  distributeSubsRoundRobin,
  getMainChunkBreakdown,
  getMainChunkCostSum,
  getSubChunkBreakdown,
  minBalancedSubCost,
  subCountToChunks,
} from './cost';
export {
  evaluateBrandsForAbilities,
  evaluateGearBrands,
  getBestBrandScoreByIndices,
} from './brand';
export {
  createCustomSlotBuildFromPreset,
  createDefaultCustomSlotBuild,
  customSlotToPhysicalPlans,
  evaluateCustomSlotBuild,
  evaluateSingleCustomSlot,
  getMissingCustomSlotSummary,
  isCustomSlotBuildComplete,
  isCustomSlotComplete,
  optimizeCustomSlotSubs,
} from './customSlotCost';
export {
  createDefaultFreeGears,
  evaluateFreeGears,
  freeGearsToPhysicalPlans,
  getFreeGearDisplayName,
  getMissingFreeGearsSummary,
  isFreeGearItemComplete,
  isFreeGearsComplete,
  MAX_FREE_GEARS,
} from './freeGearCost';
export {
  cloneCustomSlotBuild,
  cloneFreeGears,
  createSavedBuildEntry,
  duplicateSavedBuildEntry,
  formatSavedBuildTimestampJa,
  generateSavedBuildId,
  getDefaultSaveName,
  isSavedBuildDirty,
  loadSavedBuildsFromStorage,
  MAX_SAVED_BUILD_NAME_LENGTH,
  MAX_SAVED_BUILDS,
  sanitizeSavedBuildName,
  SAVED_BUILDS_STORAGE_KEY,
  saveSavedBuildsToStorage,
  sortSavedBuildsByUpdatedDesc,
  updateSavedBuildPayload,
} from './savedBuilds';
export { presetToWeaponTarget, validateOptimizeInput } from './validation';

export type {
  BrandRecommendation,
  BuildMode,
  ChunkInventory,
  ChunkMap,
  CompleteCustomGearSlotPlan,
  CompleteCustomSlotBuildTarget,
  CompleteCustomSlotSubEntry,
  CompleteFreeGearItem,
  CustomGearSlotPlan,
  CustomSlotBuildEvaluation,
  CustomSlotBuildTarget,
  CustomSlotEvaluation,
  CustomSlotMissingSummary,
  CustomSlotSubEntry,
  CustomSlotSubOptimizationResult,
  CustomSubAbilityStepDetail,
  FreeGearItem,
  FreeGearItemEvaluation,
  FreeGearMissingEntry,
  FreeGearsEvaluation,
  FreeGearsMissingSummary,
  MainCostMode,
  OptimizationResult,
  OptimizeInput,
  OptimizeOptions,
  PhysicalGearPlan,
  SavedBuildBase,
  SavedBuildEntry,
  SavedBuildOperationResult,
  SavedCustomSlotBuild,
  SavedFreeGearsBuild,
  WeaponGearAssignment,
  WeaponTarget,
} from '../../types/gear';
