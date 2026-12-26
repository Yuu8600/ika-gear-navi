import { IntroGuideCard } from '../../../components';
import type {
  AbilityId,
  BuildMode,
  CustomSlotBuildTarget,
  CustomSlotSubOptimizationResult,
  FreeGearItem,
  GearSlot,
  NormalAbilityId,
} from '../../../types/gear';
import type { CustomSlotSubOptimizationSnapshot } from '../useGearPlanState';
import { CustomSlotBuildSection } from './CustomSlotBuildSection';
import { FreeGearBuildSection } from './FreeGearBuildSection';

interface BuildTabProps {
  buildMode: BuildMode;
  customSlotBuild: CustomSlotBuildTarget;
  selectedCustomSlot: GearSlot;
  customSlotSubOptimization: CustomSlotSubOptimizationResult | null;
  subOptimizationSnapshot: CustomSlotSubOptimizationSnapshot | null;
  freeGears: readonly FreeGearItem[];
  selectedFreeGearId: string | null;
  showIntroGuide: boolean;
  isCustomized: boolean;
  onChangeBuildMode: (mode: BuildMode) => void;
  onSelectCustomSlot: (slot: GearSlot) => void;
  onSelectFreeGear: (id: string | null) => void;
  onRunDemo: () => void;
  onDismissIntroGuide: () => void;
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
  freeGears,
  selectedFreeGearId,
  showIntroGuide,
  isCustomized,
  onChangeBuildMode,
  onSelectCustomSlot,
  onSelectFreeGear,
  onRunDemo,
  onDismissIntroGuide,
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

      {/* モード切替セグメントスイッチ（2本柱） */}
      <section
        aria-label="作成モード切替"
        className="rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs"
      >
        <div
          className="grid grid-cols-2 gap-1.5"
          role="tablist"
          aria-label="作成モード"
        >
          <button
            type="button"
            role="tab"
            aria-selected={buildMode === 'custom_slot'}
            onClick={() => onChangeBuildMode('custom_slot')}
            className={`min-h-[48px] rounded-xl px-2 py-2 text-xs font-extrabold leading-snug transition ${
              buildMode === 'custom_slot'
                ? 'bg-cyan-600 text-white shadow-xs'
                : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            ブキ構成をつくる
            <span
              className={`mt-0.5 block text-[10px] font-medium ${
                buildMode === 'custom_slot' ? 'text-cyan-100' : 'text-slate-500'
              }`}
            >
              1ブキの頭・服・足
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={buildMode === 'free_gears'}
            onClick={() => onChangeBuildMode('free_gears')}
            className={`min-h-[48px] rounded-xl px-2 py-2 text-xs font-extrabold leading-snug transition ${
              buildMode === 'free_gears'
                ? 'bg-cyan-600 text-white shadow-xs'
                : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            ギアを自由につくる
            <span
              className={`mt-0.5 block text-[10px] font-medium ${
                buildMode === 'free_gears' ? 'text-cyan-100' : 'text-slate-500'
              }`}
            >
              単体ギアを好きなだけ
            </span>
          </button>
        </div>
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
