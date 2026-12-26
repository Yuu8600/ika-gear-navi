import { ABILITIES, ABILITY_MAP } from '../../../data';
import { AbilityBadge, ModalSheet } from '../../../components';
import type { AbilityId, GearSlot } from '../../../types/gear';

const SLOT_LABELS: Record<GearSlot, string> = {
  head: 'アタマ',
  clothing: 'フク',
  shoes: 'クツ',
};

interface MainAbilityPickerModalProps {
  open: boolean;
  slot: GearSlot | null;
  currentAbilityId: AbilityId | null;
  onSelect: (abilityId: AbilityId) => void;
  onClose: () => void;
}

export function MainAbilityPickerModal({
  open,
  slot,
  currentAbilityId,
  onSelect,
  onClose,
}: MainAbilityPickerModalProps) {
  if (!slot) return null;

  const exclusiveOptions = ABILITIES.filter(
    (a) =>
      a.category === 'exclusive' &&
      a.allowedSlot === slot &&
      a.id !== 'ability_doubler',
  );
  const normalOptions = ABILITIES.filter((a) => a.category === 'normal');

  return (
    <ModalSheet
      open={open}
      title={`${SLOT_LABELS[slot]}のメインギアパワーを選択`}
      subtitle="この部位に装着可能なパワーのみ表示しています"
      onClose={onClose}
    >
      <div className="space-y-5">
        <section>
          <h3 className="mb-2 text-xs font-bold tracking-wide text-slate-500">
            {SLOT_LABELS[slot]}専用パワー（メイン限定）
          </h3>
          <div className="space-y-2">
            {exclusiveOptions.map((ability) => {
              const selected = ability.id === currentAbilityId;
              return (
                <button
                  key={ability.id}
                  type="button"
                  onClick={() => {
                    onSelect(ability.id);
                    onClose();
                  }}
                  className={`flex min-h-[44px] w-full flex-col gap-1.5 rounded-xl border p-3 text-left transition ${
                    selected
                      ? 'border-cyan-500 bg-cyan-50/70 ring-1 ring-cyan-400'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <AbilityBadge abilityId={ability.id} />
                    <span className="truncate text-xs font-medium text-slate-500">
                      {ability.nameJa}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-600">
                    {ability.onePointTip}
                  </p>
                  {ability.exclusiveRecipe ? (
                    <div className="flex flex-wrap items-center gap-1 pt-0.5 text-[11px] text-slate-500">
                      <span className="font-semibold text-slate-600">
                        書換レシピ(各15):
                      </span>
                      {ability.exclusiveRecipe.map((ing) => (
                        <span
                          key={ing}
                          className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700"
                        >
                          {ABILITY_MAP[ing].shortNameJa}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </button>
              );
            })}
          </div>
        </section>

        <section>
          <h3 className="mb-2 text-xs font-bold tracking-wide text-slate-500">
            通常ギアパワー（14種）
          </h3>
          <div className="grid grid-cols-2 gap-2">
            {normalOptions.map((ability) => {
              const selected = ability.id === currentAbilityId;
              return (
                <button
                  key={ability.id}
                  type="button"
                  onClick={() => {
                    onSelect(ability.id);
                    onClose();
                  }}
                  className={`flex min-h-[44px] items-center justify-start rounded-xl border px-2.5 py-2 text-left transition ${
                    selected
                      ? 'border-cyan-500 bg-cyan-50/70 ring-1 ring-cyan-400'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <AbilityBadge abilityId={ability.id} size="sm" />
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </ModalSheet>
  );
}
