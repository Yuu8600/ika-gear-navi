import { NORMAL_ABILITY_IDS } from '../../../data';
import { AbilityBadge, ModalSheet } from '../../../components';
import type { GearSlot, NormalAbilityId } from '../../../types/gear';

const SLOT_LABELS: Record<GearSlot, string> = {
  head: 'アタマ',
  clothing: 'フク',
  shoes: 'クツ',
};

interface SubAbilityPickerModalProps {
  open: boolean;
  slot: GearSlot | null;
  subIndex: 0 | 1 | 2 | null;
  currentAbilityId: NormalAbilityId | null;
  onSelect: (abilityId: NormalAbilityId) => void;
  onClose: () => void;
}

export function SubAbilityPickerModal({
  open,
  slot,
  subIndex,
  currentAbilityId,
  onSelect,
  onClose,
}: SubAbilityPickerModalProps) {
  if (!slot || subIndex === null) return null;

  return (
    <ModalSheet
      open={open}
      title={`${SLOT_LABELS[slot]}のサブ${subIndex + 1}枠目を選択`}
      subtitle="通常ギアパワー14種から理想のサブパワーを選んでください"
      onClose={onClose}
    >
      <div className="grid grid-cols-4 gap-2">
        {NORMAL_ABILITY_IDS.map((abilityId) => {
          const selected = abilityId === currentAbilityId;
          return (
            <button
              key={abilityId}
              type="button"
              onClick={() => {
                onSelect(abilityId);
                onClose();
              }}
              className={`flex min-h-[64px] min-w-[44px] items-center justify-center rounded-xl border px-1 py-2 transition ${
                selected
                  ? 'border-cyan-500 bg-cyan-50/70 ring-1 ring-cyan-400'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <AbilityBadge
                abilityId={abilityId}
                variant="tile-sm"
                className="w-full"
              />
            </button>
          );
        })}
      </div>
    </ModalSheet>
  );
}
