import { useState } from 'react';
import { ABILITIES, ABILITY_MAP } from '../../../data';
import { AbilityBadge, CheckIcon, SlotIcon, SwapIcon } from '../../../components';
import type {
  AbilityId,
  CustomGearSlotPlan,
  CustomSlotBuildTarget,
  CustomSlotSubOptimizationResult,
  GearSlot,
  NormalAbilityId,
} from '../../../types/gear';
import {
  evaluateSingleCustomSlot,
  isCustomSlotComplete,
} from '../customSlotCost';
import type { CustomSlotSubOptimizationSnapshot } from '../useGearPlanState';

const SLOT_LABELS: Record<GearSlot, string> = {
  head: 'アタマ',
  clothing: 'フク',
  shoes: 'クツ',
};

const SLOTS: readonly GearSlot[] = ['head', 'clothing', 'shoes'];
const NORMAL_ABILITIES = ABILITIES.filter((a) => a.category === 'normal');

type ActiveSlotPosition = 'main' | 0 | 1 | 2;

function isPositionEmpty(
  plan: CustomGearSlotPlan,
  pos: ActiveSlotPosition,
): boolean {
  return pos === 'main' ? plan.main === null : plan.subs[pos].abilityId === null;
}

function findFirstEmptyPosition(
  plan: CustomGearSlotPlan,
): ActiveSlotPosition | null {
  if (plan.main === null) return 'main';
  for (const idx of [0, 1, 2] as const) {
    if (plan.subs[idx].abilityId === null) return idx;
  }
  return null;
}

function findNextEmptyPositionAfterPick(
  plan: CustomGearSlotPlan,
  filledPos: ActiveSlotPosition,
): ActiveSlotPosition | null {
  if (filledPos === 'main') {
    for (const idx of [0, 1, 2] as const) {
      if (plan.subs[idx].abilityId === null) return idx;
    }
    return null;
  }

  for (let i = filledPos + 1; i < 3; i++) {
    const idx = i as 0 | 1 | 2;
    if (plan.subs[idx].abilityId === null) return idx;
  }
  if (plan.main === null) return 'main';
  for (let i = 0; i < filledPos; i++) {
    const idx = i as 0 | 1 | 2;
    if (plan.subs[idx].abilityId === null) return idx;
  }
  return null;
}

function countSlotMissing(plan: CustomGearSlotPlan): number {
  let count = plan.main === null ? 1 : 0;
  for (const sub of plan.subs) {
    if (sub.abilityId === null) count++;
  }
  return count;
}

interface CustomSlotBuildSectionProps {
  build: CustomSlotBuildTarget;
  selectedSlot: GearSlot;
  subOptimization: CustomSlotSubOptimizationResult | null;
  subOptimizationSnapshot: CustomSlotSubOptimizationSnapshot | null;
  onSelectSlot: (slot: GearSlot) => void;
  onOpenPresetPicker: () => void;
  onChangeLabel: (label: string) => void;
  onSetMain: (slot: GearSlot, abilityId: AbilityId | null) => void;
  onToggleMainOwned: (slot: GearSlot) => void;
  onSetSub: (
    slot: GearSlot,
    subIndex: 0 | 1 | 2,
    abilityId: NormalAbilityId | null,
  ) => void;
  onToggleSubOwned: (slot: GearSlot, subIndex: 0 | 1 | 2) => void;
  onApplySameAsMain13: (slot: GearSlot) => void;
  onClearSlot: (slot: GearSlot) => void;
  onApplyOptimizedSubs: () => void;
  onRevertOptimizedSubs: () => void;
}

export function CustomSlotBuildSection({
  build,
  selectedSlot,
  subOptimization,
  subOptimizationSnapshot,
  onSelectSlot,
  onOpenPresetPicker,
  onChangeLabel,
  onSetMain,
  onToggleMainOwned,
  onSetSub,
  onToggleSubOwned,
  onApplySameAsMain13,
  onClearSlot,
  onApplyOptimizedSubs,
  onRevertOptimizedSubs,
}: CustomSlotBuildSectionProps) {
  const currentPlan = build.slots[selectedSlot];

  const [prevSlot, setPrevSlot] = useState<GearSlot>(selectedSlot);
  const [activePosition, setActivePosition] = useState<ActiveSlotPosition | null>(
    () => findFirstEmptyPosition(build.slots[selectedSlot]),
  );

  // タブ切替時（上部タブ・下部プレビュー行・設計図タブからの遷移）にハイライトを同期
  if (prevSlot !== selectedSlot) {
    setPrevSlot(selectedSlot);
    setActivePosition(findFirstEmptyPosition(build.slots[selectedSlot]));
  }

  // ハイライトは常に「空き枠」のみを対象とする（プリセット読込や1.3適用後は自動で null）
  const effectiveActivePosition: ActiveSlotPosition | null =
    activePosition !== null && isPositionEmpty(currentPlan, activePosition)
      ? activePosition
      : null;

  const currentSlotEval = evaluateSingleCustomSlot(selectedSlot, currentPlan);
  const mainMaster = currentPlan.main ? ABILITY_MAP[currentPlan.main] : null;
  const isNormalMain = mainMaster?.category === 'normal';

  const exclusiveOptionsForMain = ABILITIES.filter(
    (a) =>
      a.category === 'exclusive' &&
      a.allowedSlot === selectedSlot &&
      a.id !== 'ability_doubler',
  );

  const handleClearCurrentSlot = () => {
    onClearSlot(selectedSlot);
    setActivePosition('main');
  };

  const handleApply13 = () => {
    if (!isNormalMain) return;
    onApplySameAsMain13(selectedSlot);
    setActivePosition(null);
  };

  const handleTapMainSlot = () => {
    if (currentPlan.main !== null) {
      onSetMain(selectedSlot, null);
    }
    setActivePosition('main');
  };

  const handleTapSubSlot = (subIndex: 0 | 1 | 2) => {
    if (currentPlan.subs[subIndex].abilityId !== null) {
      onSetSub(selectedSlot, subIndex, null);
    }
    setActivePosition(subIndex);
  };

  const handlePickAbility = (abilityId: AbilityId) => {
    if (effectiveActivePosition === null) return;
    if (effectiveActivePosition === 'main') {
      onSetMain(selectedSlot, abilityId);
      setActivePosition(findNextEmptyPositionAfterPick(currentPlan, 'main'));
    } else {
      onSetSub(
        selectedSlot,
        effectiveActivePosition,
        abilityId as NormalAbilityId,
      );
      setActivePosition(
        findNextEmptyPositionAfterPick(currentPlan, effectiveActivePosition),
      );
    }
  };

  const activePositionLabel =
    effectiveActivePosition === 'main'
      ? 'メイン枠'
      : effectiveActivePosition !== null
        ? `サブ${effectiveActivePosition + 1}枠目`
        : null;

  return (
    <div className="space-y-4">
      {/* STEP 1: ブキ・構成名 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-cyan-600 px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide text-white">
              STEP 1
            </span>
            <h2 className="text-xs font-extrabold text-slate-800">
              構成名・プリセットから読み込み
            </h2>
          </div>
          <button
            type="button"
            onClick={onOpenPresetPicker}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl border border-cyan-300 bg-cyan-50 px-3 text-xs font-bold text-cyan-800 hover:bg-cyan-100"
          >
            <SwapIcon className="h-3.5 w-3.5" />
            <span>プリセット読込</span>
          </button>
        </div>

        <div className="mt-2.5">
          <label
            htmlFor="custom-slot-label"
            className="block text-[11px] font-bold text-slate-500"
          >
            構成名ラベル（例：スシ 1.3練習用）
          </label>
          <input
            id="custom-slot-label"
            type="text"
            maxLength={40}
            value={build.label}
            onChange={(e) => onChangeLabel(e.target.value)}
            placeholder="ブキ名やビルド名を入力"
            className="mt-1 h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-900 focus:border-cyan-500 focus:outline-none"
          />
        </div>
      </section>

      {/* STEP 2: 3タブ1枠エディタ ＋ 常設ギアアイコンピッカー */}
      <section
        aria-label="部位ごとギアエディタ"
        className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide text-white">
              STEP 2
            </span>
            <h2 className="text-xs font-extrabold text-slate-800">
              部位を選んでギア枠と所持済みを設定
            </h2>
          </div>
          {currentSlotEval ? (
            currentSlotEval.completed ? (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-extrabold text-emerald-800">
                <CheckIcon className="h-3 w-3" />
                完成済み
              </span>
            ) : (
              <span className="rounded-full bg-cyan-50 px-2 py-0.5 text-[11px] font-extrabold text-cyan-800 ring-1 ring-cyan-200">
                あと {currentSlotEval.remainingTotalCost}個
              </span>
            )
          ) : (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-extrabold text-amber-900">
              未設定 {countSlotMissing(currentPlan)}枠
            </span>
          )}
        </div>

        {/* 上部：頭・服・足の3部位タブ */}
        <div
          role="tablist"
          aria-label="編集する部位"
          className="mt-3 grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1"
        >
          {SLOTS.map((slot) => {
            const isSelected = selectedSlot === slot;
            const hasMissing = !isCustomSlotComplete(build.slots[slot]);
            return (
              <button
                key={slot}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => onSelectSlot(slot)}
                className={`relative flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-extrabold transition ${
                  isSelected
                    ? 'bg-white text-cyan-700 shadow-xs ring-1 ring-cyan-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <SlotIcon slot={slot} className="h-4 w-4 shrink-0" />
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

        {/* 操作行：左「メインと同じ1.3にする」 / 右「この部位をクリア」 */}
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!isNormalMain}
            onClick={handleApply13}
            className={`inline-flex min-h-[44px] items-center justify-center rounded-xl border px-2 text-xs font-bold transition ${
              isNormalMain
                ? 'border-cyan-300 bg-cyan-50/70 text-cyan-800 hover:bg-cyan-100'
                : 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
            }`}
          >
            メインと同じ1.3にする
          </button>
          <button
            type="button"
            onClick={handleClearCurrentSlot}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-rose-200 bg-rose-50/70 px-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100"
          >
            この部位をクリア
          </button>
        </div>
        {!isNormalMain ? (
          <p className="mt-1 text-[10px] text-slate-500">
            {currentPlan.main === null
              ? '※ メインに通常パワーを選ぶと1.3一括設定が使えます'
              : '※ 専用パワーはサブに付けられません'}
          </p>
        ) : null}

        {/* 選択中部位の4スロット（1行4列：MAIN + SUB 1〜3） */}
        <div className="mt-3 grid grid-cols-4 gap-1.5">
          {/* MAIN スロット */}
          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              onClick={handleTapMainSlot}
              aria-current={effectiveActivePosition === 'main' ? 'step' : undefined}
              aria-label={
                currentPlan.main
                  ? `${SLOT_LABELS[selectedSlot]}のメイン（${ABILITY_MAP[currentPlan.main].shortNameJa}）を外して選び直す`
                  : `${SLOT_LABELS[selectedSlot]}のメインを選択中にする`
              }
              className={`relative flex min-h-[82px] w-full flex-col items-center justify-center rounded-xl border px-1 py-1.5 transition ${
                effectiveActivePosition === 'main'
                  ? 'border-2 border-cyan-500 bg-cyan-50/70 ring-2 ring-cyan-300/60'
                  : currentPlan.main
                    ? 'border-slate-200 bg-white hover:border-cyan-400'
                    : 'border-dashed border-amber-300 bg-amber-50/40 hover:border-cyan-400'
              }`}
            >
              <span
                className={`mb-1 text-[9px] font-extrabold leading-none ${
                  effectiveActivePosition === 'main'
                    ? 'rounded bg-cyan-600 px-1 py-0.5 text-white'
                    : 'text-slate-400'
                }`}
              >
                {effectiveActivePosition === 'main' ? '選択中' : 'MAIN'}
              </span>
              {currentPlan.main ? (
                <AbilityBadge
                  abilityId={currentPlan.main}
                  variant="tile-sm"
                  className="w-full"
                />
              ) : (
                <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white text-[10px] font-bold text-slate-400">
                  未設定
                </span>
              )}
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={currentPlan.mainOwned}
              aria-label={`${SLOT_LABELS[selectedSlot]}のメイン所持済み`}
              disabled={currentPlan.main === null}
              onClick={() => onToggleMainOwned(selectedSlot)}
              className={`inline-flex min-h-[44px] w-full flex-col items-center justify-center rounded-lg border px-1 text-[10px] leading-tight font-extrabold transition ${
                currentPlan.main === null
                  ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                  : currentPlan.mainOwned
                    ? 'border-emerald-500 bg-emerald-600 text-white shadow-xs'
                    : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
              }`}
            >
              {currentPlan.main === null ? (
                <span>所持済</span>
              ) : currentPlan.mainOwned ? (
                <span className="inline-flex items-center gap-0.5">
                  <CheckIcon className="h-3 w-3 shrink-0" />
                  <span>所持済</span>
                </span>
              ) : (
                <>
                  <span>書換</span>
                  <span className="text-[9px] font-bold opacity-80">
                    {mainMaster?.category === 'exclusive' ? '15×3' : '45個'}
                  </span>
                </>
              )}
            </button>
          </div>

          {/* SUB 1〜3 スロット */}
          {([0, 1, 2] as const).map((subIdx) => {
            const entry = currentPlan.subs[subIdx];
            const isHighlighted = effectiveActivePosition === subIdx;
            const subShort = entry.abilityId
              ? ABILITY_MAP[entry.abilityId].shortNameJa
              : null;

            return (
              <div key={subIdx} className="flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={() => handleTapSubSlot(subIdx)}
                  aria-current={isHighlighted ? 'step' : undefined}
                  aria-label={
                    subShort
                      ? `${SLOT_LABELS[selectedSlot]}のサブ${subIdx + 1}枠目（${subShort}）を外して選び直す`
                      : `${SLOT_LABELS[selectedSlot]}のサブ${subIdx + 1}枠目を選択中にする`
                  }
                  className={`relative flex min-h-[82px] w-full flex-col items-center justify-center rounded-xl border px-1 py-1.5 transition ${
                    isHighlighted
                      ? 'border-2 border-cyan-500 bg-cyan-50/70 ring-2 ring-cyan-300/60'
                      : entry.abilityId
                        ? 'border-slate-200 bg-white hover:border-cyan-400'
                        : 'border-dashed border-amber-300 bg-amber-50/40 hover:border-cyan-400'
                  }`}
                >
                  <span
                    className={`mb-1 text-[9px] font-extrabold leading-none ${
                      isHighlighted
                        ? 'rounded bg-cyan-600 px-1 py-0.5 text-white'
                        : 'text-slate-400'
                    }`}
                  >
                    {isHighlighted ? '選択中' : `SUB ${subIdx + 1}`}
                  </span>
                  {entry.abilityId ? (
                    <AbilityBadge
                      abilityId={entry.abilityId}
                      variant="tile-sm"
                      className="w-full"
                    />
                  ) : (
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white text-[10px] font-bold text-slate-400">
                      未設定
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  aria-pressed={entry.owned}
                  aria-label={`${SLOT_LABELS[selectedSlot]}のサブ${subIdx + 1}枠目${subShort ? `（${subShort}）` : ''}を所持済みにする`}
                  disabled={entry.abilityId === null}
                  onClick={() => onToggleSubOwned(selectedSlot, subIdx)}
                  className={`inline-flex min-h-[44px] w-full items-center justify-center gap-0.5 rounded-lg border px-1 text-[10px] font-extrabold transition ${
                    entry.abilityId === null
                      ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                      : entry.owned
                        ? 'border-emerald-500 bg-emerald-600 text-white shadow-xs'
                        : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {entry.owned ? (
                    <CheckIcon className="h-3 w-3 shrink-0" />
                  ) : null}
                  <span>所持済</span>
                </button>
              </div>
            );
          })}
        </div>

        {/* 補足ヒント */}
        <p className="mt-2 text-[10px] leading-relaxed text-slate-500">
          {currentSlotEval
            ? '※ 不要なサブが付いていても直接上書きOK（追加費用なし・欠片1個返却）'
            : `※ ${SLOT_LABELS[selectedSlot]}の${activePositionLabel ?? '空き枠'}に入れるギアパワーを下からタップしてください`}
        </p>

        {/* 常設ギアアイコン選択エリア（モーダル不要） */}
        <div
          aria-label="ギアパワー選択エリア"
          className="mt-3 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5"
        >
          {effectiveActivePosition === 'main' ? (
            <div className="space-y-3">
              <div>
                <p className="mb-1.5 text-[11px] font-extrabold text-cyan-800">
                  {SLOT_LABELS[selectedSlot]}専用パワー（メイン限定）
                </p>
                <div className="grid grid-cols-4 gap-1.5">
                  {exclusiveOptionsForMain.map((ability) => (
                    <button
                      key={ability.id}
                      type="button"
                      onClick={() => handlePickAbility(ability.id)}
                      aria-label={`${ability.nameJa}を${SLOT_LABELS[selectedSlot]}のメインに設定`}
                      className="flex min-h-[64px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white px-1 py-1.5 transition hover:border-cyan-400 hover:bg-cyan-50/40"
                    >
                      <AbilityBadge
                        abilityId={ability.id}
                        variant="tile-sm"
                        className="w-full"
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-[11px] font-extrabold text-slate-700">
                  通常ギアパワー（14種）
                </p>
                <div className="grid grid-cols-4 gap-1.5">
                  {NORMAL_ABILITIES.map((ability) => (
                    <button
                      key={ability.id}
                      type="button"
                      onClick={() => handlePickAbility(ability.id)}
                      aria-label={`${ability.nameJa}を${SLOT_LABELS[selectedSlot]}のメインに設定`}
                      className="flex min-h-[64px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white px-1 py-1.5 transition hover:border-cyan-400 hover:bg-cyan-50/40"
                    >
                      <AbilityBadge
                        abilityId={ability.id}
                        variant="tile-sm"
                        className="w-full"
                      />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : effectiveActivePosition !== null ? (
            <div>
              <p className="mb-1.5 text-[11px] font-extrabold text-cyan-800">
                通常ギアパワー（14種・サブ{effectiveActivePosition + 1}枠目を選択中）
              </p>
              <div className="grid grid-cols-4 gap-1.5">
                {NORMAL_ABILITIES.map((ability) => (
                  <button
                    key={ability.id}
                    type="button"
                    onClick={() => handlePickAbility(ability.id)}
                    aria-label={`${ability.nameJa}を${SLOT_LABELS[selectedSlot]}のサブ${effectiveActivePosition + 1}枠目に設定`}
                    className="flex min-h-[64px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white px-1 py-1.5 transition hover:border-cyan-400 hover:bg-cyan-50/40"
                  >
                    <AbilityBadge
                      abilityId={ability.id}
                      variant="tile-sm"
                      className="w-full"
                    />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div>
              <p className="mb-2 rounded-lg bg-white px-2.5 py-2 text-center text-[11px] font-bold text-slate-600 ring-1 ring-slate-200">
                入れ替えたい枠を上でタップしてください（外して選び直せます）
              </p>
              <div
                aria-hidden="true"
                className="grid grid-cols-4 gap-1.5 opacity-45"
              >
                {NORMAL_ABILITIES.map((ability) => (
                  <button
                    key={ability.id}
                    type="button"
                    disabled
                    tabIndex={-1}
                    className="flex min-h-[64px] min-w-[44px] cursor-not-allowed items-center justify-center rounded-xl border border-slate-200 bg-white px-1 py-1.5"
                  >
                    <AbilityBadge
                      abilityId={ability.id}
                      variant="tile-sm"
                      className="w-full"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 枠外下：3ギアまとめプレビュー（リアルタイム更新） */}
      <section
        aria-label="3ギアまとめプレビュー"
        className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs"
      >
        <div className="mb-2.5 flex items-baseline justify-between gap-2">
          <h2 className="text-xs font-extrabold text-slate-800">
            3ギアまとめプレビュー
          </h2>
          <span className="text-[11px] text-slate-400">
            タップで編集部位を切替
          </span>
        </div>

        <div className="space-y-2">
          {SLOTS.map((slot) => {
            const plan = build.slots[slot];
            const slotEval = evaluateSingleCustomSlot(slot, plan);
            const missingCount = countSlotMissing(plan);
            const isEditing = selectedSlot === slot;

            return (
              <button
                key={slot}
                type="button"
                onClick={() => onSelectSlot(slot)}
                aria-label={`${SLOT_LABELS[slot]}のプレビュー（タップで編集）`}
                className={`block min-h-[64px] w-full rounded-xl border p-2.5 text-left transition ${
                  isEditing
                    ? 'border-cyan-400 bg-cyan-50/40 ring-1 ring-cyan-300'
                    : 'border-slate-200 bg-slate-50/60 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-white text-slate-700 ring-1 ring-slate-200">
                      <SlotIcon slot={slot} className="h-3.5 w-3.5" />
                    </span>
                    <span className="text-xs font-extrabold text-slate-900">
                      {SLOT_LABELS[slot]}
                    </span>
                    {isEditing ? (
                      <span className="rounded bg-cyan-600 px-1.5 py-0.5 text-[9px] font-extrabold text-white">
                        編集中
                      </span>
                    ) : null}
                  </div>

                  {slotEval ? (
                    slotEval.completed ? (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                        <CheckIcon className="h-3 w-3" />
                        完成済み
                      </span>
                    ) : (
                      <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-extrabold text-cyan-800 ring-1 ring-cyan-200">
                        あと {slotEval.remainingTotalCost}個
                      </span>
                    )
                  ) : (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-900">
                      未設定 {missingCount}枠
                    </span>
                  )}
                </div>

                {/* メイン1枠 ＋ サブ3枠のコンパクト横並び */}
                <div className="mt-2 flex items-center gap-1.5">
                  <div className="relative flex w-[68px] shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white px-1 py-1">
                    {plan.main ? (
                      <>
                        <AbilityBadge
                          abilityId={plan.main}
                          variant="tile-sm"
                          className="w-full"
                        />
                        {plan.mainOwned ? (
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
                    {plan.subs.map((entry, idx) => (
                      <div
                        key={idx}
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
                                aria-label={`サブ${idx + 1}所持済`}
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

        {/* サブ最安配置への並び替え＆元に戻す（所持済固定） */}
        <div className="mt-3 border-t border-slate-100 pt-3">
          {subOptimization === null ? (
            <p className="rounded-xl bg-slate-50 px-3 py-2 text-center text-[11px] font-semibold text-slate-500">
              全12枠を設定すると、サブの最安並び替えが使えます
            </p>
          ) : subOptimizationSnapshot !== null ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-2">
                <span className="inline-flex items-center gap-1 text-xs font-extrabold text-emerald-900">
                  <CheckIcon className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>
                    {subOptimizationSnapshot.savedChunks > 0
                      ? `最安配置を適用中（-${subOptimizationSnapshot.savedChunks}個）`
                      : `最安配置を適用中（不足 -${subOptimizationSnapshot.savedShortage}個）`}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={onRevertOptimizedSubs}
                  className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-extrabold text-slate-800 shadow-xs transition hover:bg-slate-50"
                >
                  元に戻す
                </button>
              </div>
              <p className="text-[10px] leading-relaxed text-slate-500">
                ※「所持済」の枠は固定して、未所持サブだけを並び替えます
              </p>
            </div>
          ) : subOptimization.canOptimize ? (
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={onApplyOptimizedSubs}
                className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-600 to-fuchsia-600 px-3 py-2 text-xs font-extrabold text-white shadow-xs transition hover:from-cyan-700 hover:to-fuchsia-700"
              >
                <SwapIcon className="h-4 w-4 shrink-0" />
                <span>
                  {subOptimization.savedChunks > 0
                    ? `サブを最安配置に並び替え（-${subOptimization.savedChunks}個）`
                    : `不足が最小になる配置に並び替え（不足 -${subOptimization.savedShortage}個）`}
                </span>
              </button>
              <p className="text-[10px] leading-relaxed text-slate-500">
                ※「所持済」の枠は固定して、未所持サブだけを並び替えます
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs font-extrabold text-emerald-800">
                <CheckIcon className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>すでにサブ最安配置です</span>
              </div>
              <p className="text-[10px] leading-relaxed text-slate-500">
                ※「所持済」の枠は固定して、未所持サブだけを並び替えます
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
