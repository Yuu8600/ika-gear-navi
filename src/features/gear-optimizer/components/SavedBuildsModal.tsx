import { useMemo, useState } from 'react';
import {
  AbilityBadge,
  CheckIcon,
  CloseIcon,
  CopyIcon,
  EditPencilIcon,
  ModalSheet,
  TrashIcon,
} from '../../../components';
import type {
  SavedBuildEntry,
  SavedBuildMode,
  SavedBuildOperationResult,
} from '../../../types/gear';
import { isCustomSlotBuildComplete } from '../customSlotCost';
import { isFreeGearsComplete } from '../freeGearCost';
import {
  formatSavedBuildTimestampJa,
  MAX_SAVED_BUILD_NAME_LENGTH,
  MAX_SAVED_BUILDS,
} from '../savedBuilds';

type ModeFilter = 'all' | SavedBuildMode;

function normalizeSearch(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[\u3041-\u3096]/g, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) + 0x60),
    );
}

interface SavedBuildsModalProps {
  open: boolean;
  savedBuilds: readonly SavedBuildEntry[];
  activeSavedIdByMode: Record<SavedBuildMode, string | null>;
  dirtySavedBuildByMode: Record<SavedBuildMode, SavedBuildEntry | null>;
  onLoadBuild: (id: string) => void;
  onRenameBuild: (id: string, nextName: string) => SavedBuildOperationResult;
  onDuplicateBuild: (id: string) => SavedBuildOperationResult;
  onDeleteBuild: (id: string) => SavedBuildOperationResult;
  onClose: () => void;
}

export function SavedBuildsModal({
  open,
  savedBuilds,
  activeSavedIdByMode,
  dirtySavedBuildByMode,
  onLoadBuild,
  onRenameBuild,
  onDuplicateBuild,
  onDeleteBuild,
  onClose,
}: SavedBuildsModalProps) {
  const [modeFilter, setModeFilter] = useState<ModeFilter>('all');
  const [query, setQuery] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmLoadId, setConfirmLoadId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const customSlotCount = useMemo(
    () => savedBuilds.filter((b) => b.mode === 'custom_slot').length,
    [savedBuilds],
  );
  const freeGearsCount = useMemo(
    () => savedBuilds.filter((b) => b.mode === 'free_gears').length,
    [savedBuilds],
  );

  const filteredBuilds = useMemo(() => {
    const q = normalizeSearch(query);
    return savedBuilds.filter((entry) => {
      if (modeFilter !== 'all' && entry.mode !== modeFilter) return false;
      if (!q) return true;
      return normalizeSearch(entry.name).includes(q);
    });
  }, [modeFilter, query, savedBuilds]);

  const isAtLimit = savedBuilds.length >= MAX_SAVED_BUILDS;

  const handleRequestLoad = (entry: SavedBuildEntry) => {
    setActionError(null);
    setConfirmDeleteId(null);
    const dirtyInTargetMode = dirtySavedBuildByMode[entry.mode];
    if (dirtyInTargetMode) {
      setConfirmLoadId(entry.id);
      return;
    }
    onLoadBuild(entry.id);
    onClose();
  };

  const handleConfirmLoad = (id: string) => {
    setConfirmLoadId(null);
    onLoadBuild(id);
    onClose();
  };

  const handleStartRename = (entry: SavedBuildEntry) => {
    setActionError(null);
    setConfirmDeleteId(null);
    setConfirmLoadId(null);
    setRenamingId(entry.id);
    setRenameDraft(entry.name);
  };

  const handleSubmitRename = (id: string) => {
    const res = onRenameBuild(id, renameDraft);
    if (!res.ok) {
      setActionError(res.error ?? '名前変更に失敗しました。');
      return;
    }
    setRenamingId(null);
    setActionError(null);
  };

  const handleDuplicate = (id: string) => {
    setActionError(null);
    setConfirmDeleteId(null);
    setConfirmLoadId(null);
    const res = onDuplicateBuild(id);
    if (!res.ok) {
      setActionError(res.error ?? '複製に失敗しました。');
    }
  };

  const handleConfirmDelete = (id: string) => {
    const res = onDeleteBuild(id);
    if (!res.ok) {
      setActionError(res.error ?? '削除に失敗しました。');
      return;
    }
    setConfirmDeleteId(null);
    setActionError(null);
  };

  return (
    <ModalSheet
      open={open}
      title="マイ構成"
      subtitle={`保存済み ${savedBuilds.length} / ${MAX_SAVED_BUILDS}件（更新が新しい順）`}
      onClose={onClose}
    >
      <div className="space-y-3">
        {/* モード別フィルタタブ */}
        <div
          className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1"
          role="tablist"
          aria-label="保存構成のモード絞り込み"
        >
          {(
            [
              { id: 'all' as const, label: `すべて（${savedBuilds.length}）` },
              { id: 'custom_slot' as const, label: `ブキ構成（${customSlotCount}）` },
              { id: 'free_gears' as const, label: `自由ギア（${freeGearsCount}）` },
            ] as const
          ).map((tab) => {
            const active = modeFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setModeFilter(tab.id)}
                className={`min-h-[44px] rounded-lg px-1 text-[11px] font-extrabold transition ${
                  active
                    ? 'bg-white text-cyan-700 shadow-xs ring-1 ring-cyan-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* キーワード検索（1件以上保存されているときのみ表示） */}
        {savedBuilds.length > 0 ? (
          <div className="relative">
            <label htmlFor="saved-builds-search" className="sr-only">
              保存構成名で検索
            </label>
            <input
              id="saved-builds-search"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="構成名で検索"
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
        ) : null}

        {actionError ? (
          <p
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800"
          >
            {actionError}
          </p>
        ) : null}

        {/* 一覧 or 空状態 */}
        {savedBuilds.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center">
            <p className="text-xs leading-relaxed font-bold text-slate-700">
              まだ保存された構成がありません。「いまの構成を保存」ボタンから理想のギア構成をストックできます。
            </p>
          </div>
        ) : filteredBuilds.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 text-center">
            <p className="text-xs font-bold text-slate-700">
              条件に一致する保存構成が見つかりませんでした
            </p>
            <button
              type="button"
              onClick={() => {
                setModeFilter('all');
                setQuery('');
              }}
              className="mt-3 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-cyan-600 px-4 text-xs font-bold text-white hover:bg-cyan-700"
            >
              絞り込みをリセット
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredBuilds.map((entry) => {
              const isActive = activeSavedIdByMode[entry.mode] === entry.id;
              const isIncomplete =
                entry.mode === 'custom_slot'
                  ? !isCustomSlotBuildComplete(entry.customSlotBuild)
                  : !isFreeGearsComplete(entry.freeGears);
              const isRenaming = renamingId === entry.id;
              const isConfirmingDelete = confirmDeleteId === entry.id;
              const isConfirmingLoad = confirmLoadId === entry.id;
              const dirtyTarget = dirtySavedBuildByMode[entry.mode];

              const createdCount =
                entry.mode === 'free_gears'
                  ? entry.freeGears.filter((g) => g.created).length
                  : 0;

              return (
                <article
                  key={entry.id}
                  className={`rounded-2xl border p-3 shadow-xs ${
                    isActive
                      ? 'border-cyan-400 bg-cyan-50/30 ring-1 ring-cyan-200'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  {/* バッジ＋更新日時 */}
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1">
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold ${
                          entry.mode === 'custom_slot'
                            ? 'bg-cyan-100 text-cyan-800'
                            : 'bg-fuchsia-100 text-fuchsia-800'
                        }`}
                      >
                        {entry.mode === 'custom_slot' ? 'ブキ構成' : '自由ギア'}
                      </span>
                      {isActive ? (
                        <span className="rounded-md bg-cyan-600 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                          編集中
                        </span>
                      ) : null}
                      {isIncomplete ? (
                        <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-900">
                          未設定あり
                        </span>
                      ) : null}
                    </div>
                    <span className="text-[10px] font-semibold text-slate-400">
                      {formatSavedBuildTimestampJa(entry.updatedAt)}
                    </span>
                  </div>

                  {/* 構成名 or インライン名前変更 */}
                  {isRenaming ? (
                    <div className="mt-2 space-y-2">
                      <input
                        type="text"
                        aria-label="新しい構成名"
                        maxLength={MAX_SAVED_BUILD_NAME_LENGTH}
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        className="h-[44px] w-full rounded-xl border border-cyan-400 bg-white px-3 text-xs font-bold text-slate-900 focus:outline-none"
                      />
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleSubmitRename(entry.id)}
                          className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-cyan-600 px-2 text-xs font-extrabold text-white hover:bg-cyan-700"
                        >
                          <CheckIcon className="h-3.5 w-3.5" />
                          <span>確定</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenamingId(null)}
                          className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                        >
                          キャンセル
                        </button>
                      </div>
                    </div>
                  ) : (
                    <h3 className="mt-1.5 truncate text-sm font-extrabold text-slate-900">
                      {entry.name}
                    </h3>
                  )}

                  {/* 視覚プレビュー */}
                  {entry.mode === 'custom_slot' ? (
                    <div className="mt-2 grid grid-cols-3 gap-1.5">
                      {(['head', 'clothing', 'shoes'] as const).map((slot) => {
                        const mainId = entry.customSlotBuild.slots[slot].main;
                        return (
                          <div
                            key={slot}
                            className="flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50/60 px-1 py-1"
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
                    <div className="mt-2 space-y-1.5">
                      <p className="text-[11px] font-bold text-slate-600">
                        全{entry.freeGears.length}ギア（作成済{createdCount}）
                      </p>
                      <div className="grid grid-cols-3 gap-1.5">
                        {entry.freeGears.slice(0, 3).map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50/60 px-1 py-1"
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
                    </div>
                  )}

                  {/* 未保存ガード確認（読み込み時） */}
                  {isConfirmingLoad && dirtyTarget ? (
                    <div
                      role="status"
                      className="mt-2.5 rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-950"
                    >
                      <p className="font-bold">
                        現在編集中の「{dirtyTarget.name}
                        」に未保存の変更があります。上書きせずに読み込みますか？
                      </p>
                      <div className="mt-2 grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleConfirmLoad(entry.id)}
                          className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-cyan-600 px-2 text-xs font-extrabold text-white hover:bg-cyan-700"
                        >
                          このまま読み込む
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmLoadId(null)}
                          className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                        >
                          キャンセル
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {/* 削除2段階確認 */}
                  {isConfirmingDelete ? (
                    <div
                      role="status"
                      className="mt-2.5 rounded-xl border border-rose-300 bg-rose-50 p-2.5 text-xs text-rose-950"
                    >
                      <p className="font-bold">本当に削除しますか？</p>
                      <div className="mt-2 grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleConfirmDelete(entry.id)}
                          className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-rose-600 px-2 text-xs font-extrabold text-white hover:bg-rose-700"
                        >
                          削除する
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                        >
                          キャンセル
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {/* アクション行 */}
                  <div className="mt-2.5 space-y-1.5">
                    <button
                      type="button"
                      onClick={() => handleRequestLoad(entry)}
                      className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-cyan-600 px-3 text-xs font-extrabold text-white shadow-xs transition hover:bg-cyan-700"
                    >
                      読み込む
                    </button>
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleStartRename(entry)}
                        aria-label={`${entry.name}の名前変更`}
                        className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                      >
                        <EditPencilIcon className="h-3.5 w-3.5 shrink-0" />
                        <span>名前変更</span>
                      </button>
                      <button
                        type="button"
                        disabled={isAtLimit}
                        onClick={() => handleDuplicate(entry.id)}
                        aria-label={`${entry.name}を複製`}
                        className={`inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border px-1.5 text-[11px] font-bold transition ${
                          isAtLimit
                            ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <CopyIcon className="h-3.5 w-3.5 shrink-0" />
                        <span>複製</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmLoadId(null);
                          setRenamingId(null);
                          setConfirmDeleteId(entry.id);
                        }}
                        aria-label={`${entry.name}を削除`}
                        className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-rose-200 bg-rose-50/70 px-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                      >
                        <TrashIcon className="h-3.5 w-3.5 shrink-0" />
                        <span>削除</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </ModalSheet>
  );
}
