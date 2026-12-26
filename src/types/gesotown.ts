import type { AbilityId, GearSlot } from './gear';

/**
 * 浄化済みゲソタウン商品アイテム（画像URL・公式著作物を完全除外）
 */
export interface SanitizedGesotownItem {
  id: string;
  source: 'pickup' | 'limited';
  gearNameJa: string;
  slot: GearSlot;
  brandId: string;
  mainAbilityId: AbilityId;
  additionalSlots: number;
  price: number;
  saleEndTime: string;
}

/**
 * public/data/gesotown.json のスキーマ定義
 */
export interface SanitizedGesotownData {
  schemaVersion: 1;
  fetchedAt: string;
  sourceName: 'Splatoon3.ink';
  pickupBrandId: string | null;
  pickupSaleEndTime: string | null;
  items: SanitizedGesotownItem[];
}

export type GesotownMatchRank = 'SS' | 'S' | 'A';

export interface MatchedTargetGearDetail {
  gearId: string;
  gearSignature: string;
  slot: GearSlot;
  main: AbilityId;
  usedByWeapons: string[];
  isShared: boolean;
  rank: GesotownMatchRank;
  matchedBrandScore: number;
  /** メイン一致時に節約できるメイン書き換えかけら数（45 または 0） */
  savedMainReplaceChunks: number;
  /** メイン未所持かどうか（false のときは未所持サブ厳選向けの A マッチのみ） */
  needsMain?: boolean;
}

export interface GesotownMatchItem {
  item: SanitizedGesotownItem;
  rank: GesotownMatchRank;
  hasSharedGearMatch: boolean;
  matchedGears: MatchedTargetGearDetail[];
  maxSavedMainChunks: number;
}

export interface EvaluateGesotownOptions {
  now?: Date;
  checkedGearSignatures?: readonly string[];
  /** 作成済みギアをマッチ対象から除外するか（デフォルト: true） */
  excludeCheckedGears?: boolean;
}

export interface GesotownEvaluationResult {
  matches: GesotownMatchItem[];
  otherItems: SanitizedGesotownItem[];
  expiredItems: SanitizedGesotownItem[];
  ssCount: number;
  sCount: number;
  aCount: number;
  /** ボトムナビ通知バッジ用（SS + S の件数） */
  highPriorityCount: number;
}
