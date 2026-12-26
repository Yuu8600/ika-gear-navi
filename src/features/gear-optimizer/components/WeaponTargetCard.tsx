import { useState } from 'react';
import { ABILITY_MAP, NORMAL_ABILITY_IDS, WEAPON_PRESETS } from '../../../data';
import {
  AbilityBadge,
  InfoIcon,
  SlotIcon,
  SwapIcon,
  TrashIcon,
} from '../../../components';
import type { GearSlot, NormalAbilityId, WeaponRole } from '../../../types/gear';
import {
  getSubTotal,
  type EditableWeaponTarget,
  type IncompleteTargetInfo,
} from '../useGearPlanState';

const SLOT_LABELS: Record<GearSlot, string> = {
  head: 'アタマ',
  clothing: 'フク',
  shoes: 'クツ',
};

const ROLE_LABELS: Record<WeaponRole, string> = {
  front: '前衛',
  mid: '中衛',
  back: '後衛',
};

const ROLE_STYLES: Record<WeaponRole, string> = {
  front: 'bg-rose-50 text-rose-700 border-rose-200',
  mid: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  back: 'bg-amber-50 text-amber-800 border-amber-200',
};

const CLASSIC_OMAMORI_IDS: readonly NormalAbilityId[] = [
  'ink_resistance_up',
  'quick_super_jump',
  'sub_resistance_up',
  'special_saver',
];

interface WeaponTargetCardProps {
  target: EditableWeaponTarget;
  canRemove: boolean;
  incompleteInfo?: IncompleteTargetInfo;
  onOpenReplacePreset: () => void;
  onRemove: () => void;
  onOpenMainPicker: (slot: GearSlot) => void;
  onAddSub: (abilityId: NormalAbilityId) => void;
  onRemoveSub: (abilityId: NormalAbilityId) => void;
}

export function WeaponTargetCard({
  target,
  canRemove,
  incompleteInfo,
  onOpenReplacePreset,
  onRemove,
  onOpenMainPicker,
  onAddSub,
  onRemoveSub,
}: WeaponTargetCardProps) {
  const [selectedTipId, setSelectedTipId] = useState<NormalAbilityId | null>(null);

  const preset = WEAPON_PRESETS.find((p) => p.id === target.presetId);
  const subTotal = getSubTotal(target.subCounts);
  const isFull = subTotal >= 9;

  // 9スロット視覚表示用のフラット配列（NORMAL_ABILITY_IDS順）
  const selectedSlots: NormalAbilityId[] = [];
  for (const id of NORMAL_ABILITY_IDS) {
    const count = target.subCounts[id] ?? 0;
    for (let i = 0; i < count; i++) {
      selectedSlots.push(id);
    }
  }
  const emptySlotCount = Math.max(0, 9 - selectedSlots.length);

  return (
    <section
      aria-label={`ブキ目標: ${target.label}`}
      className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs"
    >
      {/* ヘッダー */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="truncate text-base font-bold text-slate-900">
            {target.label}
          </h3>
          {preset ? (
            <span
              className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[11px] font-bold ${ROLE_STYLES[preset.role]}`}
            >
              {ROLE_LABELS[preset.role]}
            </span>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onOpenReplacePreset}
            className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <SwapIcon className="h-3.5 w-3.5" />
            <span>変更</span>
          </button>
          {canRemove ? (
            <button
              type="button"
              onClick={onRemove}
              aria-label={`${target.label}を削除`}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100"
            >
              <TrashIcon className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      </div>

      {/* STEP 2: メイン・サブ調整 */}
      <div className="mt-3 border-t border-slate-100 pt-3">
        <div className="mb-2 flex items-center gap-2">
          <span className="rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide text-white">
            STEP 2
          </span>
          <span className="text-xs font-extrabold text-slate-800">
            メイン・サブを調整する
          </span>
        </div>

        {/* メイン3枠（大きめカラータイル） */}
        <div className="mb-1.5 flex items-baseline justify-between gap-2">
          <p className="text-xs font-bold text-slate-600">メインギアパワー</p>
          <span className="text-[11px] text-slate-400">各枠をタップして変更</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {(['head', 'clothing', 'shoes'] as const).map((slot) => (
            <button
              key={slot}
              type="button"
              onClick={() => onOpenMainPicker(slot)}
              aria-label={`${target.label}の${SLOT_LABELS[slot]}メインを変更`}
              className="flex min-h-[88px] flex-col items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 px-1.5 py-2 transition hover:border-cyan-400 hover:bg-cyan-50/40 active:scale-[0.98]"
            >
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500">
                <SlotIcon slot={slot} className="h-3.5 w-3.5" />
                {SLOT_LABELS[slot]}
              </span>
              <AbilityBadge
                abilityId={target.main[slot]}
                variant="tile"
                className="w-full"
              />
            </button>
          ))}
        </div>
      </div>

      {/* サブ9枠エディタ */}
      <div className="mt-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-bold text-slate-600">サブギアパワー（9枠）</p>
            <p className="text-[11px] text-slate-400">
              選択中の枠をタップで削除 ／ 下のタイルをタップで追加
            </p>
          </div>
          <span
            className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${
              subTotal === 9
                ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                : 'bg-amber-50 text-amber-800 ring-1 ring-amber-300'
            }`}
          >
            {subTotal}/9
          </span>
        </div>

        {incompleteInfo ? (
          <div
            role="status"
            className="mt-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900"
          >
            {incompleteInfo.message}
          </div>
        ) : null}

        {/* 9スロット視覚表示（コンパクトカラータイル） */}
        <div className="mt-2 grid grid-cols-5 gap-1.5">
          {selectedSlots.map((abilityId, index) => (
            <button
              key={`${abilityId}-${index}`}
              type="button"
              onClick={() => onRemoveSub(abilityId)}
              aria-label={`${target.label}のサブから${ABILITY_MAP[abilityId].shortNameJa}を1枠削除`}
              className="flex min-h-[58px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white px-0.5 py-1.5 transition hover:border-rose-300 hover:bg-rose-50/50 active:scale-[0.97]"
            >
              <AbilityBadge
                abilityId={abilityId}
                variant="tile-sm"
                showRemoveBadge
                className="w-full"
              />
            </button>
          ))}
          {Array.from({ length: emptySlotCount }).map((_, idx) => (
            <div
              key={`empty-${idx}`}
              className="flex min-h-[58px] items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/60 text-[10px] font-medium text-slate-400"
            >
              空き枠
            </div>
          ))}
        </div>

        {/* ＋サブパワーを追加グリッド（通常14種 正方形タイルグリッド） */}
        <div className="mt-3">
          <div className="mb-1.5 flex items-center justify-between">
            <p className="text-xs font-bold text-slate-500">＋ サブパワーを追加</p>
            {isFull ? (
              <span className="text-[11px] text-slate-500">
                9/9選択済み（上の枠をタップで削除）
              </span>
            ) : null}
          </div>
          <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-5">
            {NORMAL_ABILITY_IDS.map((abilityId) => {
              const count = target.subCounts[abilityId] ?? 0;
              return (
                <button
                  key={abilityId}
                  type="button"
                  disabled={isFull}
                  onClick={() => onAddSub(abilityId)}
                  aria-label={`${target.label}に${ABILITY_MAP[abilityId].shortNameJa}を1枠追加`}
                  className={`flex min-h-[60px] min-w-[44px] items-center justify-center rounded-xl border px-1 py-1.5 transition ${
                    isFull
                      ? 'cursor-not-allowed border-slate-100 bg-slate-50 opacity-50'
                      : 'border-slate-200 bg-white hover:border-cyan-400 hover:bg-cyan-50/40 active:scale-[0.97]'
                  }`}
                >
                  <AbilityBadge
                    abilityId={abilityId}
                    variant="tile-sm"
                    countBadge={count > 0 ? `×${count}` : undefined}
                    className="w-full"
                  />
                </button>
              );
            })}
          </div>
        </div>

        {/* 定番0.1お守り・一言解説 */}
        <div className="mt-3 rounded-xl border border-cyan-100 bg-cyan-50/50 p-2.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-cyan-900">
            <InfoIcon className="h-4 w-4 shrink-0 text-cyan-600" />
            <span>定番0.1お守り解説（タップで理由を見る）</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {CLASSIC_OMAMORI_IDS.map((id) => {
              const active = selectedTipId === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSelectedTipId(active ? null : id)}
                  className={`inline-flex min-h-[44px] items-center rounded-xl border px-2 transition ${
                    active
                      ? 'border-cyan-500 bg-white ring-1 ring-cyan-400'
                      : 'border-cyan-200/80 bg-white/80 hover:bg-white'
                  }`}
                >
                  <AbilityBadge
                    abilityId={id}
                    size="sm"
                    className="border-0 bg-transparent px-0 py-0"
                  />
                </button>
              );
            })}
          </div>
          {selectedTipId ? (
            <p className="mt-2 rounded-lg bg-white px-2.5 py-2 text-xs leading-relaxed text-slate-700 ring-1 ring-cyan-100">
              <span className="font-bold text-slate-900">
                {ABILITY_MAP[selectedTipId].nameJa}：
              </span>
              {ABILITY_MAP[selectedTipId].onePointTip}
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
