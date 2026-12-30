import { useMemo, useState } from 'react';
import { WEAPON_CATEGORIES, WEAPON_PRESETS } from '../../../data';
import { AbilityBadge, CloseIcon, ModalSheet } from '../../../components';
import type { WeaponCategory } from '../../../types/gear';

type CategoryFilter = 'all' | WeaponCategory;

/** ひらがなをカタカナへ統一し、大小文字を無視した検索用正規化 */
function normalizeSearchText(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[\u3041-\u3096]/g, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) + 0x60),
    );
}

interface PresetPickerModalProps {
  open: boolean;
  title: string;
  onSelectPreset: (presetId: string) => void;
  onClose: () => void;
}

export function PresetPickerModal({
  open,
  title,
  onSelectPreset,
  onClose,
}: PresetPickerModalProps) {
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [query, setQuery] = useState('');

  const categoryCounts = useMemo(() => {
    const counts: Record<WeaponCategory, number> = {
      シューター: 0,
      ブラスター: 0,
      ローラー: 0,
      フデ: 0,
      チャージャー: 0,
      スロッシャー: 0,
      スピナー: 0,
      マニューバー: 0,
      シェルター: 0,
      ストリンガー: 0,
      ワイパー: 0,
    };
    for (const preset of WEAPON_PRESETS) {
      counts[preset.categoryJa]++;
    }
    return counts;
  }, []);

  const filteredPresets = useMemo(() => {
    const normalizedQuery = normalizeSearchText(query);
    return WEAPON_PRESETS.filter((preset) => {
      if (categoryFilter !== 'all' && preset.categoryJa !== categoryFilter) {
        return false;
      }
      if (!normalizedQuery) return true;
      const target = normalizeSearchText(
        `${preset.weaponNameJa} ${preset.categoryJa}`,
      );
      return target.includes(normalizedQuery);
    });
  }, [categoryFilter, query]);

  return (
    <ModalSheet
      open={open}
      title={title}
      subtitle={`全${WEAPON_PRESETS.length}ブキのおすすめ実戦構成（サブ9枠・0.1お守り込み）から選べます`}
      onClose={onClose}
    >
      <div className="space-y-3">
        {/* ブキ名キーワード検索 */}
        <div className="relative">
          <label htmlFor="preset-search" className="sr-only">
            ブキ名で検索
          </label>
          <input
            id="preset-search"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ブキ名で検索（例：スプラ、リッター、煌）"
            className="h-[44px] w-full rounded-xl border border-slate-300 bg-white pr-10 pl-3 text-xs font-bold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-cyan-500 focus:outline-none"
          />
          {query.length > 0 ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="検索をクリア"
              className="absolute top-0 right-0 inline-flex h-[44px] w-[44px] items-center justify-center text-slate-400 hover:text-slate-700"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        {/* 武器ジャンル絞り込み（すべて＋公式11ジャンル） */}
        <div
          className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1.5"
          role="tablist"
          aria-label="武器ジャンル絞り込み"
        >
          <button
            type="button"
            role="tab"
            aria-selected={categoryFilter === 'all'}
            onClick={() => setCategoryFilter('all')}
            className={`min-h-[44px] rounded-lg px-1.5 text-[11px] font-bold transition ${
              categoryFilter === 'all'
                ? 'bg-white text-cyan-700 shadow-xs ring-1 ring-cyan-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            すべて
            <span className="ml-0.5 text-[10px] font-semibold tabular-nums opacity-75">
              ({WEAPON_PRESETS.length})
            </span>
          </button>

          {WEAPON_CATEGORIES.map((category) => {
            const active = categoryFilter === category;
            return (
              <button
                key={category}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategoryFilter(category)}
                className={`min-h-[44px] rounded-lg px-1 text-[11px] font-bold leading-tight transition ${
                  active
                    ? 'bg-white text-cyan-700 shadow-xs ring-1 ring-cyan-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span className="block truncate">{category}</span>
                <span className="text-[10px] font-semibold tabular-nums opacity-75">
                  ({categoryCounts[category]})
                </span>
              </button>
            );
          })}
        </div>

        {/* 該当件数ステータス（固定高さでリセットボタン有無による縦ズレを防止） */}
        <div className="flex min-h-[24px] items-center justify-between px-0.5 text-[11px] font-bold tabular-nums text-slate-500">
          <span className="whitespace-nowrap">
            該当 {filteredPresets.length}件 / 全{WEAPON_PRESETS.length}ブキ
          </span>
          {categoryFilter !== 'all' || query.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                setCategoryFilter('all');
                setQuery('');
              }}
              className="whitespace-nowrap text-cyan-700 underline underline-offset-2 hover:text-cyan-800"
            >
              絞り込みをリセット
            </button>
          ) : null}
        </div>

        {/* プリセット一覧 */}
        {filteredPresets.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-center">
            <p className="text-xs font-bold text-slate-700">
              条件に一致するブキが見つかりませんでした
            </p>
            <button
              type="button"
              onClick={() => {
                setCategoryFilter('all');
                setQuery('');
              }}
              className="mt-3 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-cyan-600 px-4 text-xs font-bold text-white hover:bg-cyan-700"
            >
              すべて表示に戻す
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {filteredPresets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  onSelectPreset(preset.id);
                  onClose();
                }}
                className="flex min-h-[44px] w-full flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-cyan-400 hover:bg-cyan-50/40"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900">
                    {preset.weaponNameJa}
                  </span>
                  <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                    {preset.categoryJa}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-slate-600">
                  {preset.description}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <AbilityBadge abilityId={preset.main.head} size="sm" />
                  <AbilityBadge abilityId={preset.main.clothing} size="sm" />
                  <AbilityBadge abilityId={preset.main.shoes} size="sm" />
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </ModalSheet>
  );
}
