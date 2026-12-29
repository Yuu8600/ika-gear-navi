import { useMemo, useState } from 'react';
import { ABILITY_MAP } from '../../../data';
import {
  ABILITY_VISUALS,
  AbilityBadge,
  AbilitySymbolIcon,
  BookmarkIcon,
  CheckIcon,
  CloseIcon,
  EditPencilIcon,
  PlusIcon,
  SlotIcon,
  TrashIcon,
} from '../../../components';
import type {
  AbilityId,
  GearSlot,
  MultiWeaponEntry,
  MultiWeaponOptimizationResult,
  MultiWeaponPlanComparison,
  MultiWeaponPlanVariant,
  NormalAbilityId,
  SavedBuildEntry,
} from '../../../types/gear';
import {
  isCustomSlotComplete,
  isMultiWeaponEntryComplete,
  MAX_MULTI_WEAPONS,
} from '../multiWeaponOptimizer';
import {
  countSlotMissing,
  findFirstEmptyPosition,
  GearSlotInlineEditor,
  SLOT_LABELS,
  type ActiveSlotPosition,
} from './GearSlotInlineEditor';

const SLOTS: readonly GearSlot[] = ['head', 'clothing', 'shoes'];

interface MultiWeaponBuildSectionProps {
  entries: readonly MultiWeaponEntry[];
  comparison: MultiWeaponPlanComparison | null;
  planVariant: MultiWeaponPlanVariant;
  result: MultiWeaponOptimizationResult | null;
  ownedGearCount: number;
  savedBuildsCount: number;
  activeSavedBuild: SavedBuildEntry | null;
  isActiveSavedBuildDirty: boolean;
  onOpenSavedBuilds: () => void;
  onOpenSaveBuild: () => void;
  onOverwriteSavedBuild: () => void;
  onOpenSaveBuildAsAlias: () => void;
  onDetachActiveSavedBuild: () => void;
  onSelectPlanVariant: (variant: MultiWeaponPlanVariant) => void;
  onOpenOwnedGearBox: () => void;
  onOpenPresetPicker: () => void;
  onAddEmptyWeapon: () => string | null;
  onRemoveWeapon: (id: string) => void;
  onChangeLabel: (id: string, label: string) => void;
  onSetMain: (id: string, slot: GearSlot, abilityId: AbilityId | null) => void;
  onToggleMainOwned: (id: string, slot: GearSlot) => void;
  onSetSub: (
    id: string,
    slot: GearSlot,
    subIndex: 0 | 1 | 2,
    abilityId: NormalAbilityId | null,
  ) => void;
  onToggleSubOwned: (id: string, slot: GearSlot, subIndex: 0 | 1 | 2) => void;
  onApplyMain13: (id: string, slot: GearSlot) => void;
  onClearSlot: (id: string, slot: GearSlot) => void;
}

export function MultiWeaponBuildSection({
  entries,
  comparison,
  planVariant,
  result,
  ownedGearCount,
  savedBuildsCount,
  activeSavedBuild,
  isActiveSavedBuildDirty,
  onOpenSavedBuilds,
  onOpenSaveBuild,
  onOverwriteSavedBuild,
  onOpenSaveBuildAsAlias,
  onDetachActiveSavedBuild,
  onSelectPlanVariant,
  onOpenOwnedGearBox,
  onOpenPresetPicker,
  onAddEmptyWeapon,
  onRemoveWeapon,
  onChangeLabel,
  onSetMain,
  onToggleMainOwned,
  onSetSub,
  onToggleSubOwned,
  onApplyMain13,
  onClearSlot,
}: MultiWeaponBuildSectionProps) {
  const [editingWeaponId, setEditingWeaponId] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<GearSlot>('head');
  const [activePosition, setActivePosition] = useState<ActiveSlotPosition | null>(
    null,
  );

  const isAtLimit = entries.length >= MAX_MULTI_WEAPONS;

  // 未設定枠があるブキがあれば自動で開いて誘導する
  const firstIncompleteEntry = entries.find((e) => !isMultiWeaponEntryComplete(e));
  const effectiveEditingId =
    editingWeaponId && entries.some((e) => e.id === editingWeaponId)
      ? editingWeaponId
      : firstIncompleteEntry?.id ?? null;

  const editingEntry =
    entries.find((e) => e.id === effectiveEditingId) ?? null;

  const handleToggleEdit = (entry: MultiWeaponEntry) => {
    if (effectiveEditingId === entry.id && isMultiWeaponEntryComplete(entry)) {
      setEditingWeaponId(null);
      setActivePosition(null);
      return;
    }
    const firstMissingSlot =
      SLOTS.find((s) => !isCustomSlotComplete(entry.slots[s])) ?? 'head';
    setEditingWeaponId(entry.id);
    setSelectedSlot(firstMissingSlot);
    setActivePosition(findFirstEmptyPosition(entry.slots[firstMissingSlot]));
  };

  const handleSelectSlot = (slot: GearSlot) => {
    setSelectedSlot(slot);
    if (editingEntry) {
      setActivePosition(findFirstEmptyPosition(editingEntry.slots[slot]));
    }
  };

  // 部位ごとのメイン被りサマリー（2ブキ以上）
  const mainOverlapSummary = useMemo(() => {
    if (entries.length < 2) return [];
    const items: Array<{ slot: GearSlot; main: AbilityId; count: number }> = [];
    for (const slot of SLOTS) {
      const counts = new Map<AbilityId, number>();
      for (const entry of entries) {
        const m = entry.slots[slot].main;
        if (!m) continue;
        counts.set(m, (counts.get(m) ?? 0) + 1);
      }
      for (const [main, count] of counts.entries()) {
        if (count >= 2) {
          items.push({ slot, main, count });
        }
      }
    }
    return items;
  }, [entries]);

  const showTwoPlanMiniComparison =
    comparison !== null &&
    (comparison.hasMeaningfulFlexibleGain ||
      comparison.appliedManualOverrides.length > 0 ||
      comparison.rejectedAdjustments.length > 0);

  const actionableNearMissCount =
    comparison?.actionableNearMissCandidates.length ?? 0;
  const maxActionableSavedGears =
    comparison && comparison.actionableNearMissCandidates.length > 0
      ? Math.max(
          ...comparison.actionableNearMissCandidates.map((c) => c.savedGears),
        )
      : 0;
  const maxActionableSavedChunks =
    comparison && comparison.actionableNearMissCandidates.length > 0
      ? Math.max(
          ...comparison.actionableNearMissCandidates.map((c) => c.savedChunks),
        )
      : 0;

  const workGearCount = result
    ? Math.max(0, result.totalPhysicalGearCount - result.ownedGearExactReuseCount)
    : 0;

  return (
    <div className="space-y-3.5">
      {/* 対象ブキセクション（1〜4本） */}
      <section
        aria-label="使うブキを選ぶ"
        className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <h2 className="text-xs font-extrabold text-slate-900">
              使うブキを選ぶ（1〜{MAX_MULTI_WEAPONS}本）
            </h2>
            <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-600">
              {entries.length} / {MAX_MULTI_WEAPONS}
            </span>
          </div>

          {/* 控えめなマイ構成ボタン群 */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onOpenSavedBuilds}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-bold text-slate-700 transition hover:border-cyan-400 hover:bg-cyan-50 active:scale-[0.98]"
            >
              <BookmarkIcon className="h-3.5 w-3.5 shrink-0 text-cyan-600" />
              <span>マイ構成({savedBuildsCount})</span>
            </button>
            <button
              type="button"
              disabled={entries.length === 0}
              onClick={onOpenSaveBuild}
              className={`inline-flex min-h-[44px] items-center rounded-xl border px-2.5 text-[11px] font-bold transition active:scale-[0.98] ${
                entries.length === 0
                  ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 active:scale-100'
                  : 'border-cyan-300 bg-cyan-50 text-cyan-800 hover:bg-cyan-100'
              }`}
            >
              保存
            </button>
          </div>
        </div>

        {/* 編集中ストリップ（マイ構成を開いているときのみコンパクト表示） */}
        {activeSavedBuild ? (
          <div className="mt-2 rounded-xl border border-cyan-200/80 bg-cyan-50/60 p-2">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5 pl-1">
                <span className="truncate text-[11px] font-extrabold text-slate-900">
                  編集中：{activeSavedBuild.name}
                </span>
                {isActiveSavedBuildDirty ? (
                  <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-900 ring-1 ring-amber-300">
                    未保存の変更あり
                  </span>
                ) : (
                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-800">
                    <CheckIcon className="h-3 w-3" />
                    保存済み
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onDetachActiveSavedBuild}
                aria-label="編集中の紐付けを解除"
                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-white hover:text-slate-800"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={!isActiveSavedBuildDirty || entries.length === 0}
                onClick={onOverwriteSavedBuild}
                className={`inline-flex min-h-[44px] items-center justify-center rounded-xl px-2 text-xs font-extrabold transition active:scale-[0.98] ${
                  isActiveSavedBuildDirty && entries.length > 0
                    ? 'bg-cyan-600 text-white shadow-xs hover:bg-cyan-700'
                    : 'cursor-not-allowed border border-slate-200 bg-white text-slate-400 active:scale-100'
                }`}
              >
                {isActiveSavedBuildDirty ? '上書き保存' : '保存済み'}
              </button>
              <button
                type="button"
                disabled={entries.length === 0}
                onClick={onOpenSaveBuildAsAlias}
                className={`inline-flex min-h-[44px] items-center justify-center rounded-xl border px-2 text-xs font-bold transition active:scale-[0.98] ${
                  entries.length === 0
                    ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 active:scale-100'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                別名で保存
              </button>
            </div>
          </div>
        ) : null}

        {/* ブキカード一覧 */}
        {entries.length === 0 ? (
          <div className="mt-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center">
            <p className="text-xs font-bold text-slate-700">
              下のボタンから使いたいブキを1〜4本追加してください
            </p>
          </div>
        ) : (
          <div className="mt-2.5 space-y-2">
            {entries.map((entry, idx) => {
              const isEditing = effectiveEditingId === entry.id;
              const totalMissing =
                countSlotMissing(entry.slots.head) +
                countSlotMissing(entry.slots.clothing) +
                countSlotMissing(entry.slots.shoes);
              const displayLabel = entry.label.trim() || `ブキ #${idx + 1}`;

              return (
                <div
                  key={entry.id}
                  className={`rounded-xl border transition ${
                    isEditing
                      ? 'border-cyan-400 bg-cyan-50/30 ring-1 ring-cyan-200'
                      : 'border-slate-200 bg-slate-50/60'
                  }`}
                >
                  <div className="p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-cyan-600 text-[10px] font-extrabold text-white">
                          {idx + 1}
                        </span>
                        <span className="truncate text-xs font-extrabold text-slate-900">
                          {displayLabel}
                        </span>
                        {totalMissing > 0 ? (
                          <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-900">
                            未設定 {totalMissing}枠
                          </span>
                        ) : null}
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleToggleEdit(entry)}
                          aria-expanded={isEditing}
                          aria-label={`${displayLabel}を編集`}
                          className={`inline-flex min-h-[44px] items-center gap-1 rounded-xl border px-2.5 text-xs font-bold transition active:scale-[0.98] ${
                            isEditing
                              ? 'border-cyan-500 bg-cyan-600 text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-cyan-400'
                          }`}
                        >
                          <EditPencilIcon className="h-3.5 w-3.5 shrink-0" />
                          <span>{isEditing ? '閉じる' : '編集'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (editingWeaponId === entry.id) {
                              setEditingWeaponId(null);
                            }
                            onRemoveWeapon(entry.id);
                          }}
                          aria-label={`${displayLabel}を削除`}
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-rose-200 bg-rose-50/70 text-rose-700 transition hover:bg-rose-100 active:scale-[0.98]"
                        >
                          <TrashIcon className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* 3部位コンパクトプレビュー（上段：メイン四角アイコン＋名称 ／ 下段：サブ小丸アイコン3つ） */}
                    <div className="mt-2 grid grid-cols-3 gap-1.5">
                      {SLOTS.map((slot) => {
                        const slotPlan = entry.slots[slot];
                        const mainId = slotPlan.main;
                        const mainMaster = mainId ? ABILITY_MAP[mainId] : null;
                        const mainTheme = mainId ? ABILITY_VISUALS[mainId] : null;

                        return (
                          <div
                            key={slot}
                            className="min-w-0 rounded-lg border border-slate-200 bg-white px-1.5 py-1.5"
                          >
                            {/* 上段：メイン（部位アイコン＋角丸四角アイコン＋略称） */}
                            <div
                              title={
                                mainMaster
                                  ? `${SLOT_LABELS[slot]}メイン: ${mainMaster.nameJa}`
                                  : `${SLOT_LABELS[slot]}メイン: 未設定`
                              }
                              className="flex min-w-0 items-center gap-1"
                            >
                              <SlotIcon
                                slot={slot}
                                className="h-3 w-3 shrink-0 text-slate-400"
                              />
                              {mainId && mainMaster && mainTheme ? (
                                <>
                                  <span
                                    style={{
                                      backgroundColor: mainTheme.tileBgHex,
                                      borderColor: mainTheme.tileBorderHex,
                                    }}
                                    className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border shadow-2xs"
                                  >
                                    <AbilitySymbolIcon
                                      abilityId={mainId}
                                      className="h-3.5 w-3.5"
                                    />
                                  </span>
                                  <span
                                    style={{ color: mainTheme.labelHex }}
                                    className="min-w-0 truncate text-[10px] leading-none font-extrabold"
                                  >
                                    {mainMaster.shortNameJa}
                                  </span>
                                </>
                              ) : (
                                <span className="truncate text-[10px] font-bold text-amber-700">
                                  未設定
                                </span>
                              )}
                            </div>

                            {/* 下段：サブ（極小ラベル＋小丸アイコン3つ） */}
                            <div className="mt-1 flex items-center justify-between gap-1 border-t border-slate-100 pt-1">
                              <span className="shrink-0 text-[8px] leading-none font-bold text-slate-400">
                                サブ
                              </span>
                              <div className="flex items-center gap-1">
                                {slotPlan.subs.map((sub, sIdx) => {
                                  if (!sub.abilityId) {
                                    return (
                                      <span
                                        key={sIdx}
                                        role="img"
                                        aria-label={`${SLOT_LABELS[slot]}のサブ${sIdx + 1}: 未設定`}
                                        title={`${SLOT_LABELS[slot]}サブ${sIdx + 1}: 未設定`}
                                        className="inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border border-dashed border-amber-300 bg-amber-50"
                                      />
                                    );
                                  }
                                  const subMaster = ABILITY_MAP[sub.abilityId];
                                  const subTheme = ABILITY_VISUALS[sub.abilityId];
                                  return (
                                    <span
                                      key={sIdx}
                                      role="img"
                                      aria-label={`${SLOT_LABELS[slot]}のサブ${sIdx + 1}: ${subMaster.nameJa}`}
                                      title={`${SLOT_LABELS[slot]}サブ${sIdx + 1}: ${subMaster.nameJa}`}
                                      style={{
                                        backgroundColor: subTheme.tileBgHex,
                                        borderColor: subTheme.tileBorderHex,
                                      }}
                                      className="inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border"
                                    >
                                      <AbilitySymbolIcon
                                        abilityId={sub.abilityId}
                                        className="h-3 w-3"
                                      />
                                    </span>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* 折りたたみクイック調整エディタ */}
                  {isEditing ? (
                    <div className="border-t border-cyan-200/80 bg-white p-3">
                      <div className="mb-2.5">
                        <label
                          htmlFor={`mw-label-${entry.id}`}
                          className="block text-[11px] font-bold text-slate-500"
                        >
                          ブキ名ラベル
                        </label>
                        <input
                          id={`mw-label-${entry.id}`}
                          type="text"
                          maxLength={40}
                          value={entry.label}
                          onChange={(e) => onChangeLabel(entry.id, e.target.value)}
                          placeholder="ブキ名を入力"
                          className="mt-1 h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-900 focus:border-cyan-500 focus:outline-none"
                        />
                      </div>

                      {/* 3部位タブ */}
                      <div
                        role="tablist"
                        aria-label={`${displayLabel}の編集部位`}
                        className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1"
                      >
                        {SLOTS.map((slot) => {
                          const active = selectedSlot === slot;
                          const hasMissing = !isCustomSlotComplete(entry.slots[slot]);
                          return (
                            <button
                              key={slot}
                              type="button"
                              role="tab"
                              aria-selected={active}
                              onClick={() => handleSelectSlot(slot)}
                              className={`flex min-h-[44px] items-center justify-center gap-1 rounded-lg px-2 text-xs font-extrabold transition ${
                                active
                                  ? 'bg-white text-cyan-700 shadow-xs ring-1 ring-cyan-200'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              <SlotIcon slot={slot} className="h-3.5 w-3.5 shrink-0" />
                              <span>{SLOT_LABELS[slot]}</span>
                              {hasMissing ? (
                                <span
                                  aria-label="未設定あり"
                                  className="h-2 w-2 shrink-0 rounded-full bg-amber-500"
                                />
                              ) : null}
                            </button>
                          );
                        })}
                      </div>

                      {/* 1.3一括 / クリア */}
                      {(() => {
                        const plan = entry.slots[selectedSlot];
                        const mainMaster = plan.main ? ABILITY_MAP[plan.main] : null;
                        const isNormalMain = mainMaster?.category === 'normal';
                        return (
                          <>
                            <div className="mt-2 grid grid-cols-2 gap-1.5">
                              <button
                                type="button"
                                disabled={!isNormalMain}
                                onClick={() => {
                                  onApplyMain13(entry.id, selectedSlot);
                                  setActivePosition(null);
                                }}
                                className={`inline-flex min-h-[44px] items-center justify-center rounded-xl border px-2 text-xs font-bold transition active:scale-[0.98] ${
                                  isNormalMain
                                    ? 'border-cyan-300 bg-cyan-50/70 text-cyan-800 hover:bg-cyan-100'
                                    : 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 active:scale-100'
                                }`}
                              >
                                メインと同じ1.3にする
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  onClearSlot(entry.id, selectedSlot);
                                  setActivePosition('main');
                                }}
                                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-rose-200 bg-rose-50/70 px-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100 active:scale-[0.98]"
                              >
                                この部位をクリア
                              </button>
                            </div>

                            <GearSlotInlineEditor
                              slot={selectedSlot}
                              plan={plan}
                              activePosition={activePosition}
                              isComplete={isCustomSlotComplete(plan)}
                              hideSubOwnedToggle
                              onChangeActivePosition={setActivePosition}
                              onSetMain={(abilityId) =>
                                onSetMain(entry.id, selectedSlot, abilityId)
                              }
                              onToggleMainOwned={() =>
                                onToggleMainOwned(entry.id, selectedSlot)
                              }
                              onSetSub={(subIndex, abilityId) =>
                                onSetSub(entry.id, selectedSlot, subIndex, abilityId)
                              }
                              onToggleSubOwned={(subIndex) =>
                                onToggleSubOwned(entry.id, selectedSlot, subIndex)
                              }
                            />
                          </>
                        );
                      })()}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
        {/* ブキ追加ボタン（カード末尾：全160種追加 ＋ 小さく空の構成を追加） */}
        <div className="mt-3 space-y-1.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isAtLimit}
              onClick={onOpenPresetPicker}
              className={`inline-flex min-h-[44px] min-w-0 flex-1 items-center justify-center gap-1 rounded-xl border px-2.5 text-xs font-extrabold transition active:scale-[0.98] ${
                isAtLimit
                  ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 active:scale-100'
                  : 'border-cyan-300 bg-cyan-50 text-cyan-800 hover:bg-cyan-100'
              }`}
            >
              <PlusIcon className="h-4 w-4 shrink-0" />
              <span className="truncate">
                {isAtLimit
                  ? `登録上限（${MAX_MULTI_WEAPONS}本）`
                  : 'ブキを追加（全160種）'}
              </span>
            </button>
            <button
              type="button"
              disabled={isAtLimit}
              aria-label="空の構成を追加"
              onClick={() => {
                const newId = onAddEmptyWeapon();
                if (newId) {
                  setEditingWeaponId(newId);
                  setSelectedSlot('head');
                  setActivePosition('main');
                }
              }}
              className={`inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl border px-2.5 text-[11px] font-bold whitespace-nowrap transition active:scale-[0.98] ${
                isAtLimit
                  ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 active:scale-100'
                  : 'border-slate-300 bg-white text-slate-700 hover:border-cyan-400 hover:bg-slate-50'
              }`}
            >
              ＋ 空の構成を追加
            </button>
          </div>
          {entries.length === 1 ? (
            <p className="px-0.5 text-[11px] font-semibold text-slate-500">
              もう1本追加すると、複数ブキの使い回し節約プランを自動計算します
            </p>
          ) : null}
        </div>
      </section>

      {/* 持ってるギア連携ストリップ（コンパクト1行） */}
      <section
        aria-label="持ってるギア連携"
        className={`flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 shadow-xs ${
          ownedGearCount > 0
            ? 'border-emerald-200 bg-emerald-50/70'
            : 'border-slate-200 bg-white'
        }`}
      >
        <div className="min-w-0 flex-1">
          {ownedGearCount === 0 ? (
            <p className="text-[11px] leading-snug font-bold text-slate-700">
              すでに持っているギアを登録すると、それを活かす最安プランを逆算します
            </p>
          ) : (
            <p className="text-[11px] leading-snug font-extrabold text-emerald-950">
              持ってるギア{' '}
              <span className="text-emerald-700">{ownedGearCount}着</span> を参照中
              {result && result.ownedGearReusedCount > 0 ? (
                <span className="ml-1 font-extrabold text-emerald-700">
                  （うち {result.ownedGearReusedCount}着を流用・-
                  {result.ownedGearSavedChunks}個お得）
                </span>
              ) : null}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onOpenOwnedGearBox}
          className={`inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl border px-3 text-xs font-extrabold transition active:scale-[0.98] ${
            ownedGearCount > 0
              ? 'border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50'
              : 'border-cyan-300 bg-cyan-50 text-cyan-800 hover:bg-cyan-100'
          }`}
        >
          {ownedGearCount > 0 ? '確認・編集' : '登録する'}
        </button>
      </section>

      {/* 枠外下：リアルタイム結果プレビュー */}
      <section
        aria-label="設計図プレビュー"
        className="rounded-2xl border border-cyan-200 bg-white p-3.5 shadow-xs"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-extrabold text-slate-900">
            {entries.length >= 2 ? '節約＆使い回しプレビュー' : '最安構成プレビュー'}
          </h2>
          {result ? (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
              <CheckIcon className="h-3 w-3" />
              計算完了
            </span>
          ) : null}
        </div>

        {entries.length === 0 ? (
          <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2.5 text-xs font-bold text-amber-950 ring-1 ring-amber-200">
            まずは使いたいブキを1本以上選んでください
          </p>
        ) : !result || !comparison ? (
          <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2.5 text-xs font-bold text-amber-950 ring-1 ring-amber-200">
            未設定の枠をすべて埋めると、最安の設計図が計算されます
          </p>
        ) : showTwoPlanMiniComparison ? (
          <div className="mt-2.5 space-y-2.5">
            {/* 2プランミニ比較（ワンタップ切替） */}
            <div
              className="grid grid-cols-2 gap-1.5"
              role="radiogroup"
              aria-label="プランミニ比較"
            >
              <button
                type="button"
                role="radio"
                aria-checked={planVariant === 'flexible'}
                onClick={() => onSelectPlanVariant('flexible')}
                className={`min-h-[72px] rounded-xl border p-2 text-left transition active:scale-[0.98] ${
                  planVariant === 'flexible'
                    ? 'border-2 border-cyan-500 bg-cyan-50/80 ring-1 ring-cyan-200'
                    : 'border-slate-200 bg-slate-50/70 hover:border-cyan-300'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-extrabold text-cyan-900">
                    少し調整して安くする
                  </span>
                  <span className="shrink-0 rounded bg-fuchsia-600 px-1 py-0.5 text-[8px] font-extrabold text-white">
                    おすすめ
                  </span>
                </div>
                <p className="mt-1 text-xs font-extrabold text-slate-900">
                  {Math.max(
                    0,
                    comparison.flexibleResult.totalPhysicalGearCount -
                      comparison.flexibleResult.ownedGearExactReuseCount,
                  )}
                  ギア・{comparison.flexibleResult.totalChunksNeededSum}個
                </p>
                <p className="mt-0.5 text-[10px] font-extrabold text-emerald-700">
                  {comparison.hasMeaningfulFlexibleGain
                    ? `理想比${
                        comparison.flexibleSavedGearsVsStrict > 0
                          ? ` -${comparison.flexibleSavedGearsVsStrict}ギア /`
                          : ''
                      } -${comparison.flexibleSavedChunksVsStrict}個`
                    : `${comparison.flexibleResult.savedGearCount}ギア削減`}
                </p>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={planVariant === 'strict'}
                onClick={() => onSelectPlanVariant('strict')}
                className={`min-h-[72px] rounded-xl border p-2 text-left transition active:scale-[0.98] ${
                  planVariant === 'strict'
                    ? 'border-2 border-cyan-500 bg-cyan-50/80 ring-1 ring-cyan-200'
                    : 'border-slate-200 bg-slate-50/70 hover:border-cyan-300'
                }`}
              >
                <span className="text-[10px] font-extrabold text-slate-700">
                  理想のまま作る
                </span>
                <p className="mt-1 text-xs font-extrabold text-slate-900">
                  {Math.max(
                    0,
                    comparison.strictResult.totalPhysicalGearCount -
                      comparison.strictResult.ownedGearExactReuseCount,
                  )}
                  ギア・{comparison.strictResult.totalChunksNeededSum}個
                </p>
                <p className="mt-0.5 text-[10px] font-semibold text-slate-500">
                  {entries.length >= 2
                    ? `妥協ゼロ（個別比 -${comparison.strictResult.savedGearCount}ギア）`
                    : 'サブ調整なし'}
                </p>
              </button>
            </div>

            {/* 選択中プランの削減ハイライト */}
            <div className="flex flex-wrap items-center justify-between gap-1 rounded-xl bg-emerald-50/80 px-2.5 py-2 text-[11px] font-extrabold text-emerald-900 ring-1 ring-emerald-200/80">
              <span>
                作るギア：{workGearCount}個
                {result.savedGearCount > 0
                  ? `（${result.savedGearCount}ギア削減！）`
                  : result.ownedGearExactReuseCount > 0
                    ? `（持ってるギア ${result.ownedGearExactReuseCount}着はそのまま）`
                    : ''}
              </span>
              {result.savedChunksVsRaw > 0 ? (
                <span className="text-emerald-700">
                  -{result.savedChunksVsRaw}個お得
                </span>
              ) : null}
            </div>

            {/* メイン被りサマリー（2ブキ以上） */}
            {entries.length >= 2 && mainOverlapSummary.length > 0 ? (
              <div className="rounded-xl bg-slate-50 p-2.5 ring-1 ring-slate-200/80">
                <p className="text-[11px] font-extrabold text-slate-700">
                  メイン被りサマリー
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {mainOverlapSummary.map((item) => (
                    <span
                      key={`${item.slot}-${item.main}`}
                      className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-bold text-slate-800 ring-1 ring-emerald-200"
                    >
                      <SlotIcon
                        slot={item.slot}
                        className="h-3.5 w-3.5 shrink-0 text-emerald-700"
                      />
                      <span className="text-[10px] text-slate-500">
                        {SLOT_LABELS[item.slot]}:
                      </span>
                      <AbilityBadge abilityId={item.main} size="sm" />
                      <span className="rounded bg-emerald-100 px-1 py-0.5 text-[10px] font-extrabold text-emerald-800">
                        {item.count}ブキ一致
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          /* 同値時または1ブキ調整なし：すっきり単一サマリー表示（おすすめバッジなし） */
          <div className="mt-2.5 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-slate-50 px-3 py-2 ring-1 ring-slate-200/80">
                <p className="text-[10px] font-bold text-slate-500">作るギア</p>
                <p className="mt-0.5 text-base font-extrabold text-slate-900">
                  {workGearCount}
                  <span className="ml-0.5 text-xs font-bold text-slate-600">
                    個
                  </span>
                </p>
              </div>
              <div className="rounded-xl bg-cyan-50/70 px-3 py-2 ring-1 ring-cyan-200/80">
                <p className="text-[10px] font-bold text-cyan-800">必要かけら</p>
                <p className="mt-0.5 text-base font-extrabold text-cyan-950">
                  {result.totalChunksNeededSum}
                  <span className="ml-0.5 text-xs font-bold text-cyan-800">
                    個
                  </span>
                </p>
              </div>
            </div>
            {entries.length >= 2 ? (
              <div className="flex items-center gap-1.5 rounded-xl bg-emerald-50/80 px-2.5 py-2 text-[11px] font-bold text-emerald-900 ring-1 ring-emerald-200/80">
                <CheckIcon className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                <span>すでに理想のまま最安の使い回しです</span>
              </div>
            ) : result.savedChunksVsRaw > 0 || result.ownedGearReusedCount > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-1 rounded-xl bg-emerald-50/80 px-2.5 py-2 text-[11px] font-extrabold text-emerald-900 ring-1 ring-emerald-200/80">
                <span>
                  最安分散
                  {result.ownedGearReusedCount > 0
                    ? `＋持ってるギア ${result.ownedGearReusedCount}着流用`
                    : ''}
                  で節約
                </span>
                <span className="text-emerald-700">
                  -{result.savedChunksVsRaw}個お得
                </span>
              </div>
            ) : null}
            {actionableNearMissCount > 0 ? (
              <p className="rounded-xl border border-amber-200 bg-amber-50/80 px-2.5 py-2 text-[11px] leading-snug font-bold text-amber-950">
                💡 サブを1〜2枠入れ替えると
                <span className="mx-0.5 font-extrabold text-emerald-700">
                  さらに最大 -{maxActionableSavedGears}ギア
                  {maxActionableSavedChunks > 0
                    ? `・-${maxActionableSavedChunks}個`
                    : ''}
                </span>
                節約できる候補が {actionableNearMissCount}件あります（② 設計図で試せます）
              </p>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}
