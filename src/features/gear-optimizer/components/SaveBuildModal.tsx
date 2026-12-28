import { useState } from 'react';
import { AbilityBadge, BookmarkIcon, ModalSheet } from '../../../components';
import type {
  CustomSlotBuildTarget,
  FreeGearItem,
  SavedBuildMode,
  SavedBuildOperationResult,
} from '../../../types/gear';
import { isCustomSlotBuildComplete } from '../customSlotCost';
import { getFreeGearDisplayName, isFreeGearsComplete } from '../freeGearCost';
import {
  MAX_SAVED_BUILD_NAME_LENGTH,
  MAX_SAVED_BUILDS,
} from '../savedBuilds';

interface SaveBuildModalProps {
  open: boolean;
  mode: SavedBuildMode;
  initialName: string;
  isSharedPreview?: boolean;
  savedBuildsCount: number;
  customSlotBuild: CustomSlotBuildTarget;
  freeGears: readonly FreeGearItem[];
  onSave: (name: string) => SavedBuildOperationResult;
  onClose: () => void;
}

export function SaveBuildModal({
  open,
  mode,
  initialName,
  isSharedPreview = false,
  savedBuildsCount,
  customSlotBuild,
  freeGears,
  onSave,
  onClose,
}: SaveBuildModalProps) {
  const [name, setName] = useState(initialName);
  const [prevOpen, setPrevOpen] = useState(open);
  const [prevInitialName, setPrevInitialName] = useState(initialName);
  const [error, setError] = useState<string | null>(null);

  if (open !== prevOpen || (open && initialName !== prevInitialName)) {
    setPrevOpen(open);
    setPrevInitialName(initialName);
    if (open) {
      setName(initialName);
      setError(null);
    }
  }

  const isAtLimit = savedBuildsCount >= MAX_SAVED_BUILDS;
  const isFreeGearsEmpty = mode === 'free_gears' && freeGears.length === 0;
  const hasIncompleteSlots =
    mode === 'custom_slot'
      ? !isCustomSlotBuildComplete(customSlotBuild)
      : freeGears.length > 0 && !isFreeGearsComplete(freeGears);

  const canSubmit = !isAtLimit && !isFreeGearsEmpty;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    const res = onSave(name);
    if (res.ok) {
      onClose();
    } else {
      setError(res.error ?? '保存に失敗しました。');
    }
  };

  return (
    <ModalSheet
      open={open}
      title="マイ構成に保存"
      subtitle={
        isSharedPreview
          ? '共有URLの構成をマイ構成リストへ新規ストックします（作業データは変更されません）'
          : '名前を付けてブラウザ内に保存します（最大30件）'
      }
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* モードバッジ＆概要プレビュー */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <div className="flex items-center justify-between gap-2">
            <span
              className={`rounded-md px-2 py-0.5 text-[11px] font-extrabold ${
                mode === 'custom_slot'
                  ? 'bg-cyan-100 text-cyan-800'
                  : 'bg-fuchsia-100 text-fuchsia-800'
              }`}
            >
              {mode === 'custom_slot' ? 'ブキ構成' : '自由ギア'}
            </span>
            <span className="text-[11px] font-bold text-slate-500">
              保存数 {savedBuildsCount} / {MAX_SAVED_BUILDS}
            </span>
          </div>

          {mode === 'custom_slot' ? (
            <div className="mt-2.5 grid grid-cols-3 gap-1.5">
              {(['head', 'clothing', 'shoes'] as const).map((slot) => {
                const mainId = customSlotBuild.slots[slot].main;
                return (
                  <div
                    key={slot}
                    className="flex items-center justify-center rounded-lg border border-slate-200 bg-white px-1 py-1.5"
                  >
                    {mainId ? (
                      <AbilityBadge
                        abilityId={mainId}
                        variant="tile-sm"
                        className="w-full"
                      />
                    ) : (
                      <span className="flex h-[48px] w-full items-center justify-center rounded border border-dashed border-amber-300 bg-amber-50/40 text-[10px] font-bold text-amber-700">
                        未
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="mt-2.5 space-y-2">
              <p className="text-xs font-bold text-slate-700">
                全{freeGears.length}ギア
                {freeGears.length > 0
                  ? `（先頭：${getFreeGearDisplayName(freeGears[0], 0)}）`
                  : ''}
              </p>
              {freeGears.length > 0 ? (
                <div className="grid grid-cols-3 gap-1.5">
                  {freeGears.slice(0, 3).map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-center rounded-lg border border-slate-200 bg-white px-1 py-1.5"
                    >
                      {item.main ? (
                        <AbilityBadge
                          abilityId={item.main}
                          variant="tile-sm"
                          className="w-full"
                        />
                      ) : (
                        <span className="flex h-[48px] w-full items-center justify-center rounded border border-dashed border-amber-300 bg-amber-50/40 text-[10px] font-bold text-amber-700">
                          未
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          )}
        </div>

        {/* 構成名入力 */}
        <div>
          <div className="flex items-baseline justify-between gap-2">
            <label
              htmlFor="saved-build-name"
              className="text-xs font-extrabold text-slate-700"
            >
              保存する構成名
            </label>
            <span className="text-[11px] font-bold text-slate-400">
              {name.length} / {MAX_SAVED_BUILD_NAME_LENGTH}
            </span>
          </div>
          <input
            id="saved-build-name"
            type="text"
            maxLength={MAX_SAVED_BUILD_NAME_LENGTH}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="例：スシ ヤグラ用 / 汎用ステジャまとめ"
            className="mt-1 h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-900 focus:border-cyan-500 focus:outline-none"
          />
        </div>

        {hasIncompleteSlots ? (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900">
            ※未設定の枠も含めて途中保存されます
          </p>
        ) : null}

        {isAtLimit ? (
          <p
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800"
          >
            保存上限（{MAX_SAVED_BUILDS}件）に達しています。不要な構成を削除してから保存してください
          </p>
        ) : null}

        {error ? (
          <p
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800"
          >
            {error}
          </p>
        ) : null}

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            キャンセル
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-extrabold transition ${
              canSubmit
                ? 'bg-cyan-600 text-white shadow-xs hover:bg-cyan-700'
                : 'cursor-not-allowed bg-slate-200 text-slate-400'
            }`}
          >
            <BookmarkIcon className="h-4 w-4 shrink-0" />
            <span>保存する</span>
          </button>
        </div>
      </form>
    </ModalSheet>
  );
}
