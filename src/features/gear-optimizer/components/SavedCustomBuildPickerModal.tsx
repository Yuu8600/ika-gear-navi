import { AbilityBadge, BookmarkIcon, ModalSheet } from '../../../components';
import type { SavedBuildEntry, SavedCustomSlotBuild } from '../../../types/gear';
import { isCustomSlotBuildComplete } from '../customSlotCost';
import { formatSavedBuildTimestampJa } from '../savedBuilds';

interface SavedCustomBuildPickerModalProps {
  open: boolean;
  savedBuilds: readonly SavedBuildEntry[];
  onSelectSavedBuild: (savedBuildId: string) => void;
  onClose: () => void;
}

/**
 * 「複数ブキ兼用」へ保存済み『1ブキ構成』を1タップで取り込む軽量ボトムシート
 */
export function SavedCustomBuildPickerModal({
  open,
  savedBuilds,
  onSelectSavedBuild,
  onClose,
}: SavedCustomBuildPickerModalProps) {
  const customSlotBuilds = savedBuilds.filter(
    (entry): entry is SavedCustomSlotBuild => entry.mode === 'custom_slot',
  );

  return (
    <ModalSheet
      open={open}
      title="マイ構成からブキを追加"
      subtitle="保存済みの「1ブキ構成」を取り込んで兼用計算に含められます"
      onClose={onClose}
    >
      {customSlotBuilds.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-center">
          <span className="mx-auto inline-flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-50 text-cyan-600 ring-1 ring-cyan-200">
            <BookmarkIcon className="h-5 w-5" />
          </span>
          <p className="mt-2.5 text-xs font-extrabold text-slate-800">
            保存済みの「1ブキ構成」がありません
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
            「1ブキ構成」で保存するとここから追加できます
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {customSlotBuilds.map((entry) => {
            const complete = isCustomSlotBuildComplete(entry.customSlotBuild);
            const slots = entry.customSlotBuild.slots;
            return (
              <button
                key={entry.id}
                type="button"
                onClick={() => {
                  onSelectSavedBuild(entry.id);
                  onClose();
                }}
                className="flex min-h-[44px] w-full flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-cyan-400 hover:bg-cyan-50/40 active:scale-[0.98]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-extrabold text-slate-900">
                    {entry.name}
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    {!complete ? (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-900">
                        未設定あり
                      </span>
                    ) : null}
                    <span className="text-[10px] font-semibold text-slate-400">
                      {formatSavedBuildTimestampJa(entry.updatedAt)}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(['head', 'clothing', 'shoes'] as const).map((slot) => {
                    const mainId = slots[slot].main;
                    return mainId ? (
                      <AbilityBadge key={slot} abilityId={mainId} size="sm" />
                    ) : (
                      <span
                        key={slot}
                        className="rounded-lg border border-dashed border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800"
                      >
                        未設定
                      </span>
                    );
                  })}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </ModalSheet>
  );
}
