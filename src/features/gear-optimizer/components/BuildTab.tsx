import { IntroGuideCard } from '../../../components';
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
import { MultiWeaponBuildSection } from './MultiWeaponBuildSection';

interface BuildTabProps {
  weaponEntries: readonly MultiWeaponEntry[];
  comparison: MultiWeaponPlanComparison | null;
  planVariant: MultiWeaponPlanVariant;
  activeResult: MultiWeaponOptimizationResult | null;
  ownedGearCount: number;
  savedBuildsCount: number;
  activeSavedBuild: SavedBuildEntry | null;
  isActiveSavedBuildDirty: boolean;
  showIntroGuide: boolean;
  isCustomized: boolean;
  onRunDemo: () => void;
  onDismissIntroGuide: () => void;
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
  onChangeWeaponLabel: (id: string, label: string) => void;
  onSetWeaponSlotMain: (
    id: string,
    slot: GearSlot,
    abilityId: AbilityId | null,
  ) => void;
  onToggleWeaponSlotMainOwned: (id: string, slot: GearSlot) => void;
  onSetWeaponSlotSub: (
    id: string,
    slot: GearSlot,
    subIndex: 0 | 1 | 2,
    abilityId: NormalAbilityId | null,
  ) => void;
  onToggleWeaponSlotSubOwned: (
    id: string,
    slot: GearSlot,
    subIndex: 0 | 1 | 2,
  ) => void;
  onApplyWeaponSlotMain13: (id: string, slot: GearSlot) => void;
  onClearWeaponSlot: (id: string, slot: GearSlot) => void;
}

export function BuildTab({
  weaponEntries,
  comparison,
  planVariant,
  activeResult,
  ownedGearCount,
  savedBuildsCount,
  activeSavedBuild,
  isActiveSavedBuildDirty,
  showIntroGuide,
  isCustomized,
  onRunDemo,
  onDismissIntroGuide,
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
  onChangeWeaponLabel,
  onSetWeaponSlotMain,
  onToggleWeaponSlotMainOwned,
  onSetWeaponSlotSub,
  onToggleWeaponSlotSubOwned,
  onApplyWeaponSlotMain13,
  onClearWeaponSlot,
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

      <MultiWeaponBuildSection
        entries={weaponEntries}
        comparison={comparison}
        planVariant={planVariant}
        result={activeResult}
        ownedGearCount={ownedGearCount}
        savedBuildsCount={savedBuildsCount}
        activeSavedBuild={activeSavedBuild}
        isActiveSavedBuildDirty={isActiveSavedBuildDirty}
        onOpenSavedBuilds={onOpenSavedBuilds}
        onOpenSaveBuild={onOpenSaveBuild}
        onOverwriteSavedBuild={onOverwriteSavedBuild}
        onOpenSaveBuildAsAlias={onOpenSaveBuildAsAlias}
        onDetachActiveSavedBuild={onDetachActiveSavedBuild}
        onSelectPlanVariant={onSelectPlanVariant}
        onOpenOwnedGearBox={onOpenOwnedGearBox}
        onOpenPresetPicker={onOpenPresetPicker}
        onAddEmptyWeapon={onAddEmptyWeapon}
        onRemoveWeapon={onRemoveWeapon}
        onChangeLabel={onChangeWeaponLabel}
        onSetMain={onSetWeaponSlotMain}
        onToggleMainOwned={onToggleWeaponSlotMainOwned}
        onSetSub={onSetWeaponSlotSub}
        onToggleSubOwned={onToggleWeaponSlotSubOwned}
        onApplyMain13={onApplyWeaponSlotMain13}
        onClearSlot={onClearWeaponSlot}
      />
    </div>
  );
}
