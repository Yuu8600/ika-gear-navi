import { useState } from 'react';
import { ABILITY_MAP } from '../../../data';
import {
  AbilityBadge,
  CheckIcon,
  CopyIcon,
  PlusIcon,
  SlotIcon,
  TrashIcon,
} from '../../../components';
import type {
  AbilityId,
  FreeGearItem,
  GearSlot,
  NormalAbilityId,
} from '../../../types/gear';
import { evaluateSingleCustomSlot } from '../customSlotCost';
import { getFreeGearDisplayName, MAX_FREE_GEARS } from '../freeGearCost';
import {
  countSlotMissing,
  findFirstEmptyPosition,
  GearSlotInlineEditor,
  SLOT_LABELS,
  type ActiveSlotPosition,
} from './GearSlotInlineEditor';

const SLOTS: readonly GearSlot[] = ['head', 'clothing', 'shoes'];

interface FreeGearBuildSectionProps {
  items: readonly FreeGearItem[];
  selectedGearId: string | null;
  onSelectGear: (id: string | null) => void;
  onAddGear: (slot: GearSlot) => string | null;
  onDuplicateGear: (id: string) => string | null;
  onRemoveGear: (id: string) => void;
  onSetSlot: (id: string, slot: GearSlot) => void;
  onSetLabel: (id: string, label: string) => void;
  onSetMain: (id: string, abilityId: AbilityId | null) => void;
  onToggleMainOwned: (id: string) => void;
  onSetSub: (
    id: string,
    subIndex: 0 | 1 | 2,
    abilityId: NormalAbilityId | null,
  ) => void;
  onToggleSubOwned: (id: string, subIndex: 0 | 1 | 2) => void;
  onApplyMain13: (id: string) => void;
  onClearGear: (id: string) => void;
}

export function FreeGearBuildSection({
  items,
  selectedGearId,
  onSelectGear,
  onAddGear,
  onDuplicateGear,
  onRemoveGear,
  onSetSlot,
  onSetLabel,
  onSetMain,
  onToggleMainOwned,
  onSetSub,
  onToggleSubOwned,
  onApplyMain13,
  onClearGear,
}: FreeGearBuildSectionProps) {
  const effectiveSelectedItem =
    items.find((item) => item.id === selectedGearId) ?? items[0] ?? null;
  const effectiveSelectedId = effectiveSelectedItem?.id ?? null;

  const [prevSelectedId, setPrevSelectedId] = useState<string | null>(
    effectiveSelectedId,
  );
  const [activePosition, setActivePosition] = useState<ActiveSlotPosition | null>(
    () => (effectiveSelectedItem ? findFirstEmptyPosition(effectiveSelectedItem) : null),
  );

  if (prevSelectedId !== effectiveSelectedId) {
    setPrevSelectedId(effectiveSelectedId);
    setActivePosition(
      effectiveSelectedItem ? findFirstEmptyPosition(effectiveSelectedItem) : null,
    );
  }

  const isAtLimit = items.length >= MAX_FREE_GEARS;
  const selectedIndex = effectiveSelectedItem
    ? items.findIndex((i) => i.id === effectiveSelectedItem.id)
    : -1;
  const selectedEval = effectiveSelectedItem
    ? evaluateSingleCustomSlot(effectiveSelectedItem.slot, effectiveSelectedItem)
    : null;
  const mainMaster = effectiveSelectedItem?.main
    ? ABILITY_MAP[effectiveSelectedItem.main]
    : null;
  const isNormalMain = mainMaster?.category === 'normal';

  const handleAdd = (slot: GearSlot) => {
    const newId = onAddGear(slot);
    if (newId) {
      onSelectGear(newId);
      setPrevSelectedId(newId);
      setActivePosition('main');
    }
  };

  const handleDuplicate = () => {
    if (!effectiveSelectedItem) return;
    const newId = onDuplicateGear(effectiveSelectedItem.id);
    if (newId) {
      onSelectGear(newId);
      setPrevSelectedId(newId);
      setActivePosition(findFirstEmptyPosition(effectiveSelectedItem));
    }
  };

  const handleRemove = () => {
    if (!effectiveSelectedItem) return;
    const idx = items.findIndex((i) => i.id === effectiveSelectedItem.id);
    const nextItem = items[idx + 1] ?? items[idx - 1] ?? null;
    onRemoveGear(effectiveSelectedItem.id);
    onSelectGear(nextItem?.id ?? null);
  };

  const handleChangeSlot = (nextSlot: GearSlot) => {
    if (!effectiveSelectedItem || effectiveSelectedItem.slot === nextSlot) return;
    const curMain = effectiveSelectedItem.main;
    const mainWillClear =
      curMain !== null &&
      ABILITY_MAP[curMain].allowedSlot !== 'any' &&
      ABILITY_MAP[curMain].allowedSlot !== nextSlot;
    onSetSlot(effectiveSelectedItem.id, nextSlot);
    if (mainWillClear) {
      setActivePosition('main');
    }
  };

  const handleClear = () => {
    if (!effectiveSelectedItem) return;
    onClearGear(effectiveSelectedItem.id);
    setActivePosition('main');
  };

  const handleApply13 = () => {
    if (!effectiveSelectedItem || !isNormalMain) return;
    onApplyMain13(effectiveSelectedItem.id);
    setActivePosition(null);
  };

  return (
    <div className="space-y-4">
      {/* ギア追加ヘッダー */}
      <section className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-cyan-600 px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide text-white">
              自由追加
            </span>
            <h2 className="text-xs font-extrabold text-slate-800">
              欲しい単体ギアを追加
            </h2>
          </div>
          <span className="text-xs font-extrabold text-slate-600">
            登録ギア {items.length} / {MAX_FREE_GEARS}
          </span>
        </div>

        <div className="mt-2.5 grid grid-cols-3 gap-1.5">
          {SLOTS.map((slot) => (
            <button
              key={slot}
              type="button"
              disabled={isAtLimit}
              onClick={() => handleAdd(slot)}
              className={`inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border px-2 text-xs font-extrabold transition active:scale-[0.98] ${
                isAtLimit
                  ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 active:scale-100'
                  : 'border-cyan-300 bg-cyan-50/80 text-cyan-800 hover:bg-cyan-100'
              }`}
            >
              <PlusIcon className="h-3.5 w-3.5 shrink-0" />
              <SlotIcon slot={slot} className="h-3.5 w-3.5 shrink-0" />
              <span>{SLOT_LABELS[slot]}</span>
            </button>
          ))}
        </div>
        {isAtLimit ? (
          <p className="mt-1.5 text-[10px] font-semibold text-amber-800">
            登録上限（{MAX_FREE_GEARS}ギア）に達しています
          </p>
        ) : null}
      </section>

      {/* 選択中ギアエディタ枠 */}
      <section
        aria-label="選択中ギアエディタ"
        className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs"
      >
        {!effectiveSelectedItem ? (
          <div className="py-6 text-center">
            <p className="text-sm font-extrabold text-slate-800">
              まずは上のボタンから作りたいギアを追加してください
            </p>
            <p className="mt-1 text-xs text-slate-500">
              アタマ・フク・クツを好きな組み合わせで何個でもまとめて設計できます
            </p>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                  <SlotIcon slot={effectiveSelectedItem.slot} className="h-3.5 w-3.5" />
                </span>
                <h2 className="truncate text-xs font-extrabold text-slate-900">
                  編集中：{getFreeGearDisplayName(effectiveSelectedItem, selectedIndex)}
                </h2>
              </div>

              {effectiveSelectedItem.created ? (
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-extrabold text-emerald-800">
                  <CheckIcon className="h-3 w-3" />
                  作成済
                </span>
              ) : selectedEval ? (
                selectedEval.completed ? (
                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-extrabold text-emerald-800">
                    <CheckIcon className="h-3 w-3" />
                    完成済み
                  </span>
                ) : (
                  <span className="shrink-0 rounded-full bg-cyan-50 px-2 py-0.5 text-[11px] font-extrabold text-cyan-800 ring-1 ring-cyan-200">
                    あと {selectedEval.remainingTotalCost}個
                  </span>
                )
              ) : (
                <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-extrabold text-amber-900">
                  未設定 {countSlotMissing(effectiveSelectedItem)}枠
                </span>
              )}
            </div>

            {/* 部位切替ピル */}
            <div
              role="radiogroup"
              aria-label="ギアの部位を変更"
              className="mt-2.5 grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1"
            >
              {SLOTS.map((slot) => {
                const isSelected = effectiveSelectedItem.slot === slot;
                return (
                  <button
                    key={slot}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => handleChangeSlot(slot)}
                    className={`flex min-h-[44px] items-center justify-center gap-1 rounded-lg px-2 text-xs font-extrabold transition ${
                      isSelected
                        ? 'bg-white text-cyan-700 shadow-xs ring-1 ring-cyan-200'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <SlotIcon slot={slot} className="h-3.5 w-3.5 shrink-0" />
                    <span>{SLOT_LABELS[slot]}</span>
                  </button>
                );
              })}
            </div>

            {/* 任意メモ入力 */}
            <div className="mt-2.5">
              <label
                htmlFor="free-gear-label"
                className="block text-[11px] font-bold text-slate-500"
              >
                ギアのメモ（任意・例：汎用ステジャクツ / スピナー用ヒト速1.3）
              </label>
              <input
                id="free-gear-label"
                type="text"
                maxLength={40}
                value={effectiveSelectedItem.label}
                onChange={(e) => onSetLabel(effectiveSelectedItem.id, e.target.value)}
                placeholder="未入力でもOK（例：汎用ステジャクツ）"
                className="mt-1 h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-900 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            {/* 操作行（2x2グリッドで375pxでもゆとり確保） */}
            <div className="mt-2.5 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={!isNormalMain}
                onClick={handleApply13}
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
                onClick={handleClear}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-amber-200 bg-amber-50/70 px-2 text-xs font-bold text-amber-900 transition hover:bg-amber-100 active:scale-[0.98]"
              >
                このギアをクリア
              </button>
              <button
                type="button"
                disabled={isAtLimit}
                onClick={handleDuplicate}
                className={`inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border px-2 text-xs font-bold transition active:scale-[0.98] ${
                  isAtLimit
                    ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 active:scale-100'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <CopyIcon className="h-3.5 w-3.5 shrink-0" />
                <span>複製</span>
              </button>
              <button
                type="button"
                onClick={handleRemove}
                className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-rose-200 bg-rose-50/70 px-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100 active:scale-[0.98]"
              >
                <TrashIcon className="h-3.5 w-3.5 shrink-0" />
                <span>削除</span>
              </button>
            </div>
            {!isNormalMain ? (
              <p className="mt-1 text-[10px] text-slate-500">
                {effectiveSelectedItem.main === null
                  ? '※ メインに通常パワーを選ぶと1.3一括設定が使えます'
                  : '※ 専用パワーはサブに付けられません'}
              </p>
            ) : null}

            <GearSlotInlineEditor
              slot={effectiveSelectedItem.slot}
              plan={effectiveSelectedItem}
              activePosition={activePosition}
              isComplete={selectedEval !== null}
              onChangeActivePosition={setActivePosition}
              onSetMain={(abilityId) =>
                onSetMain(effectiveSelectedItem.id, abilityId)
              }
              onToggleMainOwned={() => onToggleMainOwned(effectiveSelectedItem.id)}
              onSetSub={(subIndex, abilityId) =>
                onSetSub(effectiveSelectedItem.id, subIndex, abilityId)
              }
              onToggleSubOwned={(subIndex) =>
                onToggleSubOwned(effectiveSelectedItem.id, subIndex)
              }
            />
          </>
        )}
      </section>

      {/* 枠外下：登録済みギア一覧（リアルタイム更新） */}
      <section
        aria-label="登録済みギア一覧"
        className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs"
      >
        <div className="mb-2.5 flex items-baseline justify-between gap-2">
          <h2 className="text-xs font-extrabold text-slate-800">
            登録済みギア一覧（{items.length}件）
          </h2>
          <span className="text-[11px] text-slate-400">
            タップで編集ギアを切替
          </span>
        </div>

        {items.length === 0 ? (
          <p className="rounded-xl bg-slate-50 px-3 py-4 text-center text-xs font-semibold text-slate-500">
            まだギアが登録されていません
          </p>
        ) : (
          <div className="space-y-2">
            {items.map((item, idx) => {
              const displayName = getFreeGearDisplayName(item, idx);
              const itemEval = evaluateSingleCustomSlot(item.slot, item);
              const missingCount = countSlotMissing(item);
              const isEditing = item.id === effectiveSelectedId;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectGear(item.id)}
                  aria-label={`${displayName}を編集`}
                  className={`block min-h-[64px] w-full rounded-xl border p-2.5 text-left transition ${
                    isEditing
                      ? 'border-cyan-400 bg-cyan-50/40 ring-1 ring-cyan-300'
                      : 'border-slate-200 bg-slate-50/60 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-white text-slate-700 ring-1 ring-slate-200">
                        <SlotIcon slot={item.slot} className="h-3.5 w-3.5" />
                      </span>
                      <span className="truncate text-xs font-extrabold text-slate-900">
                        {displayName}
                      </span>
                      {isEditing ? (
                        <span className="shrink-0 rounded bg-cyan-600 px-1.5 py-0.5 text-[9px] font-extrabold text-white">
                          編集中
                        </span>
                      ) : null}
                    </div>

                    {item.created ? (
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                        <CheckIcon className="h-3 w-3" />
                        作成済
                      </span>
                    ) : itemEval ? (
                      itemEval.completed ? (
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                          <CheckIcon className="h-3 w-3" />
                          完成済
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[10px] font-extrabold text-cyan-800 ring-1 ring-cyan-200">
                          あと {itemEval.remainingTotalCost}個
                        </span>
                      )
                    ) : (
                      <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-900">
                        未設定 {missingCount}枠
                      </span>
                    )}
                  </div>

                  {/* メイン1枠 ＋ サブ3枠のコンパクト横並び */}
                  <div className="mt-2 flex items-center gap-1.5">
                    <div className="relative flex w-[68px] shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white px-1 py-1">
                      {item.main ? (
                        <>
                          <AbilityBadge
                            abilityId={item.main}
                            variant="tile-sm"
                            className="w-full"
                          />
                          {item.mainOwned ? (
                            <span
                              aria-label="メイン所持済"
                              className="absolute -top-1 -right-1 inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-white shadow-xs"
                            >
                              <CheckIcon className="h-2.5 w-2.5" />
                            </span>
                          ) : null}
                        </>
                      ) : (
                        <span className="flex h-[48px] w-full items-center justify-center rounded border border-dashed border-amber-300 bg-amber-50/40 text-[10px] font-bold text-amber-700">
                          未
                        </span>
                      )}
                    </div>

                    <span
                      aria-hidden="true"
                      className="shrink-0 text-xs font-extrabold text-slate-300"
                    >
                      ＋
                    </span>

                    <div className="grid min-w-0 flex-1 grid-cols-3 gap-1">
                      {item.subs.map((entry, sIdx) => (
                        <div
                          key={sIdx}
                          className="relative flex items-center justify-center rounded-lg border border-slate-200 bg-white px-0.5 py-1"
                        >
                          {entry.abilityId ? (
                            <>
                              <AbilityBadge
                                abilityId={entry.abilityId}
                                variant="tile-sm"
                                className="w-full"
                              />
                              {entry.owned ? (
                                <span
                                  aria-label={`サブ${sIdx + 1}所持済`}
                                  className="absolute -top-1 -right-1 inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-white shadow-xs"
                                >
                                  <CheckIcon className="h-2.5 w-2.5" />
                                </span>
                              ) : null}
                            </>
                          ) : (
                            <span className="flex h-[48px] w-full items-center justify-center rounded border border-dashed border-amber-300 bg-amber-50/40 text-[10px] font-bold text-amber-700">
                              未
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
