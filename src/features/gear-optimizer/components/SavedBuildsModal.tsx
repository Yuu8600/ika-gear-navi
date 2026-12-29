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
  SavedBuildOperationResult,
} from '../../../types/gear';
import { isMultiWeaponEntriesComplete } from '../multiWeaponOptimizer';
import {
  formatSavedBuildTimestampJa,
  MAX_SAVED_BUILD_NAME_LENGTH,
  MAX_SAVED_BUILDS,
} from '../savedBuilds';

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
  activeSavedBuildId: string | null;
  dirtySavedBuild: SavedBuildEntry | null;
  onLoadBuild: (id: string) => void;
  onRenameBuild: (id: string, nextName: string) => SavedBuildOperationResult;
  onDuplicateBuild: (id: string) => SavedBuildOperationResult;
  onDeleteBuild: (id: string) => SavedBuildOperationResult;
  onClose: () => void;
}

export function SavedBuildsModal({
  open,
  savedBuilds,
  activeSavedBuildId,
  dirtySavedBuild,
  onLoadBuild,
  onRenameBuild,
  onDuplicateBuild,
  onDeleteBuild,
  onClose,
}: SavedBuildsModalProps) {
  const [query, setQuery] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmLoadId, setConfirmLoadId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const filteredBuilds = useMemo(() => {
    const q = normalizeSearch(query);
    if (!q) return savedBuilds;
    return savedBuilds.filter((entry) => {
      if (normalizeSearch(entry.name).includes(q)) return true;
      return entry.weapons.some((w) => normalizeSearch(w.label).includes(q));
    });
  }, [query, savedBuilds]);

  const isAtLimit = savedBuilds.length >= MAX_SAVED_BUILDS;

  const handleRequestLoad = (entry: SavedBuildEntry) => {
    setActionError(null);
    setConfirmDeleteId(null);
    if (dirtySavedBuild && dirtySavedBuild.id !== entry.id) {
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
    setActionError(null);
    const res = onDeleteBuild(id);
    if (!res.ok) {
      setActionError(res.error ?? '削除に失敗しました。');
      return;
    }
    setConfirmDeleteId(null);
  };

  return (
    <ModalSheet
      open={open}
      title="マイ構成"
      subtitle={`保存済み ${savedBuilds.length} / ${MAX_SAVED_BUILDS}件（1〜4ブキセット）`}
      onClose={onClose}
    >
      <div className="space-y-3">
        {/* 検索欄 */}
        {savedBuilds.length > 0 ? (
          <div className="relative">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="構成名・ブキ名で絞り込み..."
              aria-label="マイ構成を検索"
              className="h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 pr-10 text-sm font-bold text-slate-900 focus:border-cyan-500 focus:outline-none"
            />
            {query ? (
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

        {savedBuilds.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
            <p className="text-xs font-extrabold text-slate-800">
              まだ保存された構成がありません
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
              「保存」ボタンから、よく使う1〜4ブキのセットを最大{MAX_SAVED_BUILDS}件まで保存できます。
            </p>
          </div>
        ) : filteredBuilds.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center">
            <p className="text-xs font-bold text-slate-600">
              「{query}」に一致する構成がありません
            </p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {filteredBuilds.map((entry) => {
              const isActive = activeSavedBuildId === entry.id;
              const isIncomplete = !isMultiWeaponEntriesComplete(entry.weapons);
              const isRenaming = renamingId === entry.id;
              const isConfirmDelete = confirmDeleteId === entry.id;
              const isConfirmLoad = confirmLoadId === entry.id;
              const firstWeapon = entry.weapons[0];

              return (
                <li
                  key={entry.id}
                  className={`rounded-2xl border p-3 transition ${
                    isActive
                      ? 'border-cyan-400 bg-cyan-50/40 ring-1 ring-cyan-200'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  {/* 上段：バッジ・構成名・更新日時 */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md bg-cyan-100 px-1.5 py-0.5 text-[10px] font-extrabold text-cyan-800">
                          {entry.weapons.length}ブキ
                        </span>
                        {isActive ? (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-800">
                            <CheckIcon className="h-3 w-3" />
                            編集中
                          </span>
                        ) : null}
                        {isIncomplete ? (
                          <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-900">
                            途中保存
                          </span>
                        ) : null}
                        <span className="text-[10px] font-semibold text-slate-400">
                          {formatSavedBuildTimestampJa(entry.updatedAt)}
                        </span>
                      </div>

                      {isRenaming ? (
                        <div className="mt-1.5 flex items-center gap-1.5">
                          <input
                            type="text"
                            maxLength={MAX_SAVED_BUILD_NAME_LENGTH}
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            aria-label="新しい構成名"
                            className="h-[44px] min-w-0 flex-1 rounded-xl border border-cyan-400 bg-white px-2.5 text-xs font-bold text-slate-900 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleSubmitRename(entry.id)}
                            className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl bg-cyan-600 px-3 text-xs font-extrabold text-white hover:bg-cyan-700"
                          >
                            決定
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingId(null)}
                            className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
                          >
                            中止
                          </button>
                        </div>
                      ) : (
                        <>
                          <h3 className="mt-1 truncate text-sm font-extrabold text-slate-900">
                            {entry.name}
                          </h3>
                          <p className="mt-0.5 truncate text-[11px] font-semibold text-slate-500">
                            {entry.weapons
                              .map((w, idx) => w.label.trim() || `ブキ #${idx + 1}`)
                              .join(' / ')}
                          </p>
                        </>
                      )}
                    </div>
                  </div>

                  {/* 先頭ブキのメイン3枠ミニプレビュー */}
                  {firstWeapon ? (
                    <div className="mt-2 grid grid-cols-3 gap-1.5">
                      {(['head', 'clothing', 'shoes'] as const).map((slot) => {
                        const mainId = firstWeapon.slots[slot].main;
                        return (
                          <div
                            key={slot}
                            className="flex items-center justify-center rounded-lg border border-slate-200/80 bg-slate-50/70 px-1 py-1"
                          >
                            {mainId ? (
                              <AbilityBadge
                                abilityId={mainId}
                                variant="tile-sm"
                                className="w-full"
                              />
                            ) : (
                              <span className="flex h-[40px] w-full items-center justify-center rounded border border-dashed border-amber-300 bg-amber-50/40 text-[10px] font-bold text-amber-700">
                                未
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : null}

                  {/* 未保存変更の上書き確認 */}
                  {isConfirmLoad ? (
                    <div
                      role="status"
                      className="mt-2.5 rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-950"
                    >
                      <p className="font-bold">
                        編集中「{dirtySavedBuild?.name}」の未保存の変更は破棄されます。読み込みますか？
                      </p>
                      <div className="mt-2 grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleConfirmLoad(entry.id)}
                          className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-cyan-600 px-2 text-xs font-extrabold text-white hover:bg-cyan-700"
                        >
                          破棄して読み込む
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

                  {/* 2段階削除確認 */}
                  {isConfirmDelete ? (
                    <div
                      role="status"
                      className="mt-2.5 rounded-xl border border-rose-300 bg-rose-50 p-2.5 text-xs text-rose-950"
                    >
                      <p className="font-bold">
                        「{entry.name}」を削除しますか？（元に戻せません）
                      </p>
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

                  {/* アクションボタン行 */}
                  <div className="mt-2.5 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleRequestLoad(entry)}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-cyan-600 px-3 text-xs font-extrabold text-white shadow-xs transition hover:bg-cyan-700 active:scale-[0.98]"
                    >
                      読み込む
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStartRename(entry)}
                      aria-label={`「${entry.name}」の名前を変更`}
                      className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 transition hover:border-cyan-400 hover:bg-cyan-50"
                    >
                      <EditPencilIcon className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={isAtLimit}
                      onClick={() => handleDuplicate(entry.id)}
                      aria-label={`「${entry.name}」を複製`}
                      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border transition ${
                        isAtLimit
                          ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-300'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-cyan-400 hover:bg-cyan-50'
                      }`}
                    >
                      <CopyIcon className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmLoadId(null);
                        setRenamingId(null);
                        setConfirmDeleteId(entry.id);
                      }}
                      aria-label={`「${entry.name}」を削除`}
                      className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-rose-600 transition hover:border-rose-300 hover:bg-rose-50"
                    >
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </ModalSheet>
  );
}
