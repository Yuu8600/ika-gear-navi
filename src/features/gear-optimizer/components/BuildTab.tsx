import {
  BookmarkIcon,
  CheckIcon,
  CloseIcon,
  IntroGuideCard,
} from '../../../components';
import type {
  AbilityId,
  BuildMode,
  CustomSlotBuildTarget,
  CustomSlotSubOptimizationResult,
  FreeGearItem,
  GearSlot,
  MultiWeaponEntry,
  MultiWeaponOptimizationResult,
  MultiWeaponPlanComparison,
  MultiWeaponPlanVariant,
  NormalAbilityId,
  SavedBuildEntry,
} from '../../../types/gear';
import type { CustomSlotSubOptimizationSnapshot } from '../useGearPlanState';
import { CustomSlotBuildSection } from './CustomSlotBuildSection';
import { FreeGearBuildSection } from './FreeGearBuildSection';
import { MultiWeaponBuildSection } from './MultiWeaponBuildSection';

interface BuildTabProps {
  buildMode: BuildMode;
  customSlotBuild: CustomSlotBuildTarget;
  selectedCustomSlot: GearSlot;
  customSlotSubOptimization: CustomSlotSubOptimizationResult | null;
  subOptimizationSnapshot: CustomSlotSubOptimizationSnapshot | null;
  multiWeaponEntries: readonly MultiWeaponEntry[];
  multiWeaponComparison: MultiWeaponPlanComparison | null;
  multiWeaponPlanVariant: MultiWeaponPlanVariant;
  multiWeaponResult: MultiWeaponOptimizationResult | null;
  ownedGearPoolCount: number;
  savedCustomBuildsCount: number;
  freeGears: readonly FreeGearItem[];
  selectedFreeGearId: string | null;
  savedBuildsCount: number;
  activeSavedBuild: SavedBuildEntry | null;
  isActiveSavedBuildDirty: boolean;
  showIntroGuide: boolean;
  isCustomized: boolean;
  onChangeBuildMode: (mode: BuildMode) => void;
  onSelectCustomSlot: (slot: GearSlot) => void;
  onSelectFreeGear: (id: string | null) => void;
  onRunDemo: () => void;
  onDismissIntroGuide: () => void;
  onOpenSavedBuilds: () => void;
  onOpenSaveBuild: () => void;
  onOverwriteSavedBuild: () => void;
  onOpenSaveBuildAsAlias: () => void;
  onDetachActiveSavedBuild: () => void;
  // ブキ構成をつくる（custom_slot）モード用
  onOpenCustomSlotPresetPicker: () => void;
  onChangeCustomSlotLabel: (label: string) => void;
  onSetCustomSlotMain: (slot: GearSlot, abilityId: AbilityId | null) => void;
  onToggleCustomSlotMainOwned: (slot: GearSlot) => void;
  onApplySameAsMain13: (slot: GearSlot) => void;
  onSetCustomSlotSub: (
    slot: GearSlot,
    subIndex: 0 | 1 | 2,
    abilityId: NormalAbilityId | null,
  ) => void;
  onToggleCustomSlotSubOwned: (slot: GearSlot, subIndex: 0 | 1 | 2) => void;
  onClearCustomSlot: (slot: GearSlot) => void;
  onApplyOptimizedCustomSlotSubs: () => void;
  onRevertOptimizedCustomSlotSubs: () => void;
  // 複数ブキ兼用（multi_weapon）モード用
  onSelectMultiWeaponPlanVariant: (variant: MultiWeaponPlanVariant) => void;
  onOpenOwnedGearBox: () => void;
  onOpenMultiWeaponPresetPicker: () => void;
  onOpenMultiWeaponSavedImportPicker: () => void;
  onRemoveMultiWeapon: (id: string) => void;
  onSetMultiWeaponLabel: (id: string, label: string) => void;
  onSetMultiWeaponSlotMain: (
    id: string,
    slot: GearSlot,
    abilityId: AbilityId | null,
  ) => void;
  onToggleMultiWeaponSlotMainOwned: (id: string, slot: GearSlot) => void;
  onSetMultiWeaponSlotSub: (
    id: string,
    slot: GearSlot,
    subIndex: 0 | 1 | 2,
    abilityId: NormalAbilityId | null,
  ) => void;
  onToggleMultiWeaponSlotSubOwned: (
    id: string,
    slot: GearSlot,
    subIndex: 0 | 1 | 2,
  ) => void;
  onApplyMultiWeaponSlotMain13: (id: string, slot: GearSlot) => void;
  onClearMultiWeaponSlot: (id: string, slot: GearSlot) => void;
  // ギアを自由につくる（free_gears）モード用
  onAddFreeGear: (slot: GearSlot) => string | null;
  onDuplicateFreeGear: (id: string) => string | null;
  onRemoveFreeGear: (id: string) => void;
  onSetFreeGearSlot: (id: string, slot: GearSlot) => void;
  onSetFreeGearLabel: (id: string, label: string) => void;
  onSetFreeGearMain: (id: string, abilityId: AbilityId | null) => void;
  onToggleFreeGearMainOwned: (id: string) => void;
  onSetFreeGearSub: (
    id: string,
    subIndex: 0 | 1 | 2,
    abilityId: NormalAbilityId | null,
  ) => void;
  onToggleFreeGearSubOwned: (id: string, subIndex: 0 | 1 | 2) => void;
  onApplyFreeGearMain13: (id: string) => void;
  onClearFreeGear: (id: string) => void;
}

export function BuildTab({
  buildMode,
  customSlotBuild,
  selectedCustomSlot,
  customSlotSubOptimization,
  subOptimizationSnapshot,
  multiWeaponEntries,
  multiWeaponComparison,
  multiWeaponPlanVariant,
  multiWeaponResult,
  ownedGearPoolCount,
  savedCustomBuildsCount,
  freeGears,
  selectedFreeGearId,
  savedBuildsCount,
  activeSavedBuild,
  isActiveSavedBuildDirty,
  showIntroGuide,
  isCustomized,
  onChangeBuildMode,
  onSelectCustomSlot,
  onSelectFreeGear,
  onRunDemo,
  onDismissIntroGuide,
  onOpenSavedBuilds,
  onOpenSaveBuild,
  onOverwriteSavedBuild,
  onOpenSaveBuildAsAlias,
  onDetachActiveSavedBuild,
  onOpenCustomSlotPresetPicker,
  onChangeCustomSlotLabel,
  onSetCustomSlotMain,
  onToggleCustomSlotMainOwned,
  onApplySameAsMain13,
  onSetCustomSlotSub,
  onToggleCustomSlotSubOwned,
  onClearCustomSlot,
  onApplyOptimizedCustomSlotSubs,
  onRevertOptimizedCustomSlotSubs,
  onSelectMultiWeaponPlanVariant,
  onOpenOwnedGearBox,
  onOpenMultiWeaponPresetPicker,
  onOpenMultiWeaponSavedImportPicker,
  onRemoveMultiWeapon,
  onSetMultiWeaponLabel,
  onSetMultiWeaponSlotMain,
  onToggleMultiWeaponSlotMainOwned,
  onSetMultiWeaponSlotSub,
  onToggleMultiWeaponSlotSubOwned,
  onApplyMultiWeaponSlotMain13,
  onClearMultiWeaponSlot,
  onAddFreeGear,
  onDuplicateFreeGear,
  onRemoveFreeGear,
  onSetFreeGearSlot,
  onSetFreeGearLabel,
  onSetFreeGearMain,
  onToggleFreeGearMainOwned,
  onSetFreeGearSub,
  onToggleFreeGearSubOwned,
  onApplyFreeGearMain13,
  onClearFreeGear,
}: BuildTabProps) {
  return (
    <div className="space-y-4">
      {/* 折りたたみ式の導入ガイドカード */}
      {showIntroGuide ? (
        <IntroGuideCard
          isCustomized={isCustomized}
          onRunDemo={onRunDemo}
          onDismiss={onDismissIntroGuide}
        />
      ) : null}

      {/* 上部コントロールパネル：3モード切替 ＋ マイ構成バー ＋ 編集中ストリップを統合 */}
      <section
        aria-label="作成モード・マイ構成パネル"
        className="rounded-2xl border border-slate-200 bg-white p-2.5 shadow-xs"
      >
        <div
          className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100/80 p-1"
          role="tablist"
          aria-label="作成モード"
        >
          <button
            type="button"
            role="tab"
            aria-selected={buildMode === 'multi_weapon'}
            onClick={() => onChangeBuildMode('multi_weapon')}
            className={`min-h-[48px] rounded-lg px-1 py-1.5 text-[11px] font-extrabold leading-snug whitespace-nowrap transition active:scale-[0.98] ${
              buildMode === 'multi_weapon'
                ? 'bg-cyan-600 text-white shadow-xs'
                : 'text-slate-700 hover:bg-white/70'
            }`}
          >
            複数ブキ兼用
            <span
              className={`mt-0.5 block text-[9px] font-medium ${
                buildMode === 'multi_weapon' ? 'text-cyan-100' : 'text-slate-500'
              }`}
            >
              2〜4ブキ節約
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={buildMode === 'custom_slot'}
            onClick={() => onChangeBuildMode('custom_slot')}
            className={`min-h-[48px] rounded-lg px-1 py-1.5 text-[11px] font-extrabold leading-snug whitespace-nowrap transition active:scale-[0.98] ${
              buildMode === 'custom_slot'
                ? 'bg-cyan-600 text-white shadow-xs'
                : 'text-slate-700 hover:bg-white/70'
            }`}
          >
            1ブキ構成
            <span
              className={`mt-0.5 block text-[9px] font-medium ${
                buildMode === 'custom_slot' ? 'text-cyan-100' : 'text-slate-500'
              }`}
            >
              頭・服・足
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={buildMode === 'free_gears'}
            onClick={() => onChangeBuildMode('free_gears')}
            className={`min-h-[48px] rounded-lg px-1 py-1.5 text-[11px] font-extrabold leading-snug whitespace-nowrap transition active:scale-[0.98] ${
              buildMode === 'free_gears'
                ? 'bg-cyan-600 text-white shadow-xs'
                : 'text-slate-700 hover:bg-white/70'
            }`}
          >
            自由ギア
            <span
              className={`mt-0.5 block text-[9px] font-medium ${
                buildMode === 'free_gears' ? 'text-cyan-100' : 'text-slate-500'
              }`}
            >
              単体まとめ
            </span>
          </button>
        </div>

        {/* マイ構成ツールバー */}
        {buildMode === 'multi_weapon' ? (
          <div
            aria-label="マイ構成操作バー"
            className="mt-2.5 border-t border-slate-100 pt-2.5"
          >
            <button
              type="button"
              onClick={onOpenSavedBuilds}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-extrabold text-slate-800 transition hover:border-cyan-400 hover:bg-cyan-50 active:scale-[0.98]"
            >
              <BookmarkIcon className="h-4 w-4 shrink-0 text-cyan-600" />
              <span>マイ構成（{savedBuildsCount}件）</span>
            </button>
          </div>
        ) : (
          <div
            aria-label="マイ構成操作バー"
            className="mt-2.5 grid grid-cols-2 gap-2 border-t border-slate-100 pt-2.5"
          >
            <button
              type="button"
              onClick={onOpenSavedBuilds}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-extrabold text-slate-800 transition hover:border-cyan-400 hover:bg-cyan-50 active:scale-[0.98]"
            >
              <BookmarkIcon className="h-4 w-4 shrink-0 text-cyan-600" />
              <span>マイ構成（{savedBuildsCount}件）</span>
            </button>
            <button
              type="button"
              disabled={buildMode === 'free_gears' && freeGears.length === 0}
              onClick={onOpenSaveBuild}
              className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-extrabold transition active:scale-[0.98] ${
                buildMode === 'free_gears' && freeGears.length === 0
                  ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 active:scale-100'
                  : 'border-cyan-300 bg-cyan-50 text-cyan-800 hover:bg-cyan-100'
              }`}
            >
              <span>いまの構成を保存</span>
            </button>
          </div>
        )}

        {/* 編集中ストリップ（保存済み構成を開いているときのみ） */}
        {activeSavedBuild ? (
          <div className="mt-2.5 rounded-xl border border-cyan-200/80 bg-cyan-50/60 p-2">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5 pl-1">
                <span className="truncate text-xs font-extrabold text-slate-900">
                  編集中：{activeSavedBuild.name}
                </span>
                {isActiveSavedBuildDirty ? (
                  <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-900 ring-1 ring-amber-300">
                    未保存の変更あり
                  </span>
                ) : (
                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                    <CheckIcon className="h-3 w-3" />
                    保存済み
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onDetachActiveSavedBuild}
                aria-label="編集中の紐付けを解除"
                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-white hover:text-slate-800 active:scale-[0.96]"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={
                  !isActiveSavedBuildDirty ||
                  (buildMode === 'free_gears' && freeGears.length === 0)
                }
                onClick={onOverwriteSavedBuild}
                className={`inline-flex min-h-[44px] items-center justify-center rounded-xl px-2 text-xs font-extrabold transition active:scale-[0.98] ${
                  isActiveSavedBuildDirty &&
                  !(buildMode === 'free_gears' && freeGears.length === 0)
                    ? 'bg-cyan-600 text-white shadow-xs hover:bg-cyan-700'
                    : 'cursor-not-allowed border border-slate-200 bg-white text-slate-400 active:scale-100'
                }`}
              >
                {isActiveSavedBuildDirty ? '上書き保存' : '保存済み'}
              </button>
              <button
                type="button"
                disabled={buildMode === 'free_gears' && freeGears.length === 0}
                onClick={onOpenSaveBuildAsAlias}
                className={`inline-flex min-h-[44px] items-center justify-center rounded-xl border px-2 text-xs font-bold transition active:scale-[0.98] ${
                  buildMode === 'free_gears' && freeGears.length === 0
                    ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 active:scale-100'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                別名で保存
              </button>
            </div>
          </div>
        ) : null}
      </section>

      {buildMode === 'custom_slot' ? (
        <CustomSlotBuildSection
          build={customSlotBuild}
          selectedSlot={selectedCustomSlot}
          subOptimization={customSlotSubOptimization}
          subOptimizationSnapshot={subOptimizationSnapshot}
          onSelectSlot={onSelectCustomSlot}
          onOpenPresetPicker={onOpenCustomSlotPresetPicker}
          onChangeLabel={onChangeCustomSlotLabel}
          onSetMain={onSetCustomSlotMain}
          onToggleMainOwned={onToggleCustomSlotMainOwned}
          onApplySameAsMain13={onApplySameAsMain13}
          onSetSub={onSetCustomSlotSub}
          onToggleSubOwned={onToggleCustomSlotSubOwned}
          onClearSlot={onClearCustomSlot}
          onApplyOptimizedSubs={onApplyOptimizedCustomSlotSubs}
          onRevertOptimizedSubs={onRevertOptimizedCustomSlotSubs}
        />
      ) : buildMode === 'multi_weapon' ? (
        <MultiWeaponBuildSection
          entries={multiWeaponEntries}
          comparison={multiWeaponComparison}
          planVariant={multiWeaponPlanVariant}
          result={multiWeaponResult}
          ownedGearPoolCount={ownedGearPoolCount}
          savedCustomBuildsCount={savedCustomBuildsCount}
          onSelectPlanVariant={onSelectMultiWeaponPlanVariant}
          onOpenOwnedGearBox={onOpenOwnedGearBox}
          onOpenPresetPicker={onOpenMultiWeaponPresetPicker}
          onOpenSavedImportPicker={onOpenMultiWeaponSavedImportPicker}
          onRemoveWeapon={onRemoveMultiWeapon}
          onChangeLabel={onSetMultiWeaponLabel}
          onSetMain={onSetMultiWeaponSlotMain}
          onToggleMainOwned={onToggleMultiWeaponSlotMainOwned}
          onSetSub={onSetMultiWeaponSlotSub}
          onToggleSubOwned={onToggleMultiWeaponSlotSubOwned}
          onApplyMain13={onApplyMultiWeaponSlotMain13}
          onClearSlot={onClearMultiWeaponSlot}
        />
      ) : (
        <FreeGearBuildSection
          items={freeGears}
          selectedGearId={selectedFreeGearId}
          onSelectGear={onSelectFreeGear}
          onAddGear={onAddFreeGear}
          onDuplicateGear={onDuplicateFreeGear}
          onRemoveGear={onRemoveFreeGear}
          onSetSlot={onSetFreeGearSlot}
          onSetLabel={onSetFreeGearLabel}
          onSetMain={onSetFreeGearMain}
          onToggleMainOwned={onToggleFreeGearMainOwned}
          onSetSub={onSetFreeGearSub}
          onToggleSubOwned={onToggleFreeGearSubOwned}
          onApplyMain13={onApplyFreeGearMain13}
          onClearGear={onClearFreeGear}
        />
      )}
    </div>
  );
}
