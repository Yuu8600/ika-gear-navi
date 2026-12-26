/**
 * ゲソタウン買い時判定モジュール
 * - 同一オリジンの浄化済み静的JSON（data/gesotown.json）のみを参照する設計
 */
export {
  evaluateGesotownMatches,
  formatRemainingTimeJa,
  formatUpdatedAtJa,
} from './matcher';
export { useGesotownData, validateGesotownData } from './useGesotownData';
export { GesotownTab } from './GesotownTab';
export type { GesotownLoadStatus, UseGesotownDataResult } from './useGesotownData';
