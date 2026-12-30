import { ABILITY_MAP } from '../data';
import type { AbilityId } from '../types/gear';
import { ABILITY_VISUALS, AbilitySymbolIcon } from './icons';

export type AbilityBadgeVariant = 'pill' | 'tile' | 'tile-sm';

interface AbilityBadgeProps {
  abilityId: AbilityId;
  variant?: AbilityBadgeVariant;
  /** pill 時のサイズ指定（後方互換） */
  size?: 'sm' | 'md';
  countBadge?: string;
  /** サブ削除スロット用：右上に小さな × バッジを表示 */
  showRemoveBadge?: boolean;
  /** 必要数0個など完了済み表示用（寸法を維持したまま淡く表示） */
  dimmed?: boolean;
  className?: string;
}

/**
 * ギアパワーを「イメージカラー2色テーマ＋汎用ピクトグラムSVG＋短い日本語ラベル」で表示する共通コンポーネント
 * - variant="tile": 44pxアイコン枠＋直下ラベル（メイン枠・ゲソタウン主役・メイン選択モーダル用）
 * - variant="tile-sm": 36pxアイコン枠＋直下ラベル（サブ9枠・サブ3枠・14種ピッカーグリッド用）
 * - variant="pill": 横並びインラインチップ（不足かけら・レシピ・ブランド相性・手持ちかけら行用）
 */
export function AbilityBadge({
  abilityId,
  variant = 'pill',
  size = 'md',
  countBadge,
  showRemoveBadge = false,
  dimmed = false,
  className = '',
}: AbilityBadgeProps) {
  const master = ABILITY_MAP[abilityId];
  const theme = ABILITY_VISUALS[abilityId];
  const isExclusive = master.category === 'exclusive';

  if (variant === 'tile' || variant === 'tile-sm') {
    const isLarge = variant === 'tile';
    return (
      <span
        title={master.nameJa}
        className={`inline-flex flex-col items-center justify-center gap-1 select-none ${className}`}
      >
        <span
          style={{
            backgroundColor: theme.tileBgHex,
            borderColor: theme.tileBorderHex,
          }}
          className={`relative inline-flex shrink-0 items-center justify-center border-2 shadow-xs ${
            isLarge ? 'h-11 w-11 rounded-xl' : 'h-9 w-9 rounded-lg'
          } ${isExclusive ? 'ring-2 ring-slate-900/15 ring-offset-1' : ''}`}
        >
          <AbilitySymbolIcon
            abilityId={abilityId}
            className={isLarge ? 'h-7 w-7' : 'h-[22px] w-[22px]'}
          />

          {/* 部位専用マーク（通常14種と一目で識別） */}
          {isExclusive ? (
            <span
              aria-hidden="true"
              className={`absolute -top-1.5 -left-1.5 inline-flex items-center justify-center rounded-md px-1 font-extrabold leading-none shadow-xs ${
                theme.isDarkTile
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-slate-900 text-white'
              } ${isLarge ? 'h-4 text-[9px]' : 'h-3.5 text-[8px]'}`}
            >
              専
            </span>
          ) : null}

          {/* 個数バッジ（×2 等） */}
          {countBadge ? (
            <span className="absolute -top-1.5 -right-1.5 inline-flex h-4 min-w-[18px] items-center justify-center rounded-full bg-slate-900 px-1 text-[9px] leading-none font-extrabold text-white shadow-xs">
              {countBadge}
            </span>
          ) : null}

          {/* 削除マーク（サブ9枠タップ削除用） */}
          {showRemoveBadge ? (
            <span
              aria-hidden="true"
              className="absolute -top-1.5 -right-1.5 inline-flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-[10px] leading-none font-extrabold text-white shadow-xs"
            >
              ×
            </span>
          ) : null}
        </span>

        <span
          style={{ color: theme.labelHex }}
          className={`max-w-full truncate text-center font-bold leading-tight ${
            isLarge ? 'text-[11px]' : 'text-[10px]'
          }`}
        >
          {master.shortNameJa}
        </span>
      </span>
    );
  }

  // variant === 'pill'
  const isSmall = size === 'sm';
  return (
    <span
      title={master.nameJa}
      style={{
        backgroundColor: theme.isDarkTile ? '#F1F5F9' : theme.tileBgHex,
        borderColor: theme.tileBorderHex,
        color: theme.labelHex,
      }}
      className={`inline-flex items-center gap-1.5 rounded-lg border font-bold leading-none ${
        isSmall ? 'px-1.5 py-1 text-[11px]' : 'px-2 py-1.5 text-xs'
      } ${dimmed ? 'opacity-55' : ''} ${className}`}
    >
      <span
        style={{
          backgroundColor: theme.tileBgHex,
          borderColor: theme.tileBorderHex,
        }}
        className={`relative inline-flex shrink-0 items-center justify-center rounded-md border ${
          isSmall ? 'h-5 w-5' : 'h-6 w-6'
        }`}
      >
        <AbilitySymbolIcon
          abilityId={abilityId}
          className={isSmall ? 'h-3.5 w-3.5' : 'h-4 w-4'}
        />
      </span>
      <span className="truncate">{master.shortNameJa}</span>
      {countBadge ? (
        <span
          className={`ml-0.5 min-w-[22px] rounded px-1 py-0.5 text-center text-[10px] font-extrabold tabular-nums ring-1 ${
            dimmed
              ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
              : 'bg-white/90 text-slate-800 ring-slate-200'
          }`}
        >
          {countBadge}
        </span>
      ) : null}
    </span>
  );
}
