import { ABILITY_MAP } from '../data';
import type { AbilityId } from '../types/gear';
import { AbilitySymbolIcon } from './icons';

/**
 * ライト基調の高コントラスト配色トークンマップ（Tailwind v4 静的クラス）
 * 色だけに依存せず、必ず AbilitySymbolIcon + shortNameJa と併記して使用する
 */
const COLOR_TOKEN_STYLES: Record<
  string,
  { badge: string; iconWrap: string }
> = {
  sky: {
    badge: 'bg-sky-50 text-sky-900 border-sky-300',
    iconWrap: 'bg-sky-600 text-white',
  },
  blue: {
    badge: 'bg-blue-50 text-blue-900 border-blue-300',
    iconWrap: 'bg-blue-600 text-white',
  },
  cyan: {
    badge: 'bg-cyan-50 text-cyan-900 border-cyan-300',
    iconWrap: 'bg-cyan-600 text-white',
  },
  emerald: {
    badge: 'bg-emerald-50 text-emerald-900 border-emerald-300',
    iconWrap: 'bg-emerald-600 text-white',
  },
  teal: {
    badge: 'bg-teal-50 text-teal-900 border-teal-300',
    iconWrap: 'bg-teal-600 text-white',
  },
  amber: {
    badge: 'bg-amber-50 text-amber-950 border-amber-300',
    iconWrap: 'bg-amber-600 text-white',
  },
  orange: {
    badge: 'bg-orange-50 text-orange-950 border-orange-300',
    iconWrap: 'bg-orange-600 text-white',
  },
  yellow: {
    badge: 'bg-yellow-50 text-yellow-950 border-yellow-400',
    iconWrap: 'bg-yellow-600 text-white',
  },
  rose: {
    badge: 'bg-rose-50 text-rose-900 border-rose-300',
    iconWrap: 'bg-rose-600 text-white',
  },
  lime: {
    badge: 'bg-lime-50 text-lime-950 border-lime-400',
    iconWrap: 'bg-lime-700 text-white',
  },
  indigo: {
    badge: 'bg-indigo-50 text-indigo-900 border-indigo-300',
    iconWrap: 'bg-indigo-600 text-white',
  },
  violet: {
    badge: 'bg-violet-50 text-violet-900 border-violet-300',
    iconWrap: 'bg-violet-600 text-white',
  },
  fuchsia: {
    badge: 'bg-fuchsia-50 text-fuchsia-900 border-fuchsia-300',
    iconWrap: 'bg-fuchsia-600 text-white',
  },
  pink: {
    badge: 'bg-pink-50 text-pink-900 border-pink-300',
    iconWrap: 'bg-pink-600 text-white',
  },
  slate: {
    badge: 'bg-slate-100 text-slate-900 border-slate-300',
    iconWrap: 'bg-slate-700 text-white',
  },
  red: {
    badge: 'bg-red-50 text-red-900 border-red-300',
    iconWrap: 'bg-red-600 text-white',
  },
  purple: {
    badge: 'bg-purple-50 text-purple-900 border-purple-300',
    iconWrap: 'bg-purple-600 text-white',
  },
  zinc: {
    badge: 'bg-zinc-100 text-zinc-900 border-zinc-300',
    iconWrap: 'bg-zinc-700 text-white',
  },
};

interface AbilityBadgeProps {
  abilityId: AbilityId;
  size?: 'sm' | 'md';
  countBadge?: string;
  className?: string;
}

/**
 * ギアパワーを「高コントラスト配色＋自作SVG記号＋短い日本語ラベル」で表示する共通バッジ
 */
export function AbilityBadge({
  abilityId,
  size = 'md',
  countBadge,
  className = '',
}: AbilityBadgeProps) {
  const master = ABILITY_MAP[abilityId];
  const style = COLOR_TOKEN_STYLES[master.colorToken] ?? COLOR_TOKEN_STYLES.slate;

  const isSmall = size === 'sm';

  return (
    <span
      title={master.nameJa}
      className={`inline-flex items-center gap-1.5 rounded-lg border font-semibold leading-none ${style.badge} ${
        isSmall ? 'px-1.5 py-1 text-[11px]' : 'px-2 py-1.5 text-xs'
      } ${className}`}
    >
      <span
        className={`inline-flex shrink-0 items-center justify-center rounded-md ${style.iconWrap} ${
          isSmall ? 'h-4 w-4' : 'h-5 w-5'
        }`}
      >
        <AbilitySymbolIcon
          abilityId={abilityId}
          className={isSmall ? 'h-3 w-3' : 'h-3.5 w-3.5'}
        />
      </span>
      <span className="truncate">{master.shortNameJa}</span>
      {countBadge ? (
        <span className="ml-0.5 rounded bg-white/80 px-1 py-0.5 text-[10px] font-bold text-slate-800">
          {countBadge}
        </span>
      ) : null}
    </span>
  );
}
