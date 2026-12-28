import { ABILITIES, ABILITY_MAP } from '../../../data';
import { AbilityBadge, CheckIcon } from '../../../components';
import type {
  AbilityId,
  CustomGearSlotPlan,
  GearSlot,
  NormalAbilityId,
} from '../../../types/gear';

export const SLOT_LABELS: Record<GearSlot, string> = {
  head: 'アタマ',
  clothing: 'フク',
  shoes: 'クツ',
};

const NORMAL_ABILITIES = ABILITIES.filter((a) => a.category === 'normal');

export type ActiveSlotPosition = 'main' | 0 | 1 | 2;

export function isPositionEmpty(
  plan: CustomGearSlotPlan,
  pos: ActiveSlotPosition,
): boolean {
  return pos === 'main' ? plan.main === null : plan.subs[pos].abilityId === null;
}

export function findFirstEmptyPosition(
  plan: CustomGearSlotPlan,
): ActiveSlotPosition | null {
  if (plan.main === null) return 'main';
  for (const idx of [0, 1, 2] as const) {
    if (plan.subs[idx].abilityId === null) return idx;
  }
  return null;
}

export function findNextEmptyPositionAfterPick(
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

export function countSlotMissing(plan: CustomGearSlotPlan): number {
  let count = plan.main === null ? 1 : 0;
  for (const sub of plan.subs) {
    if (sub.abilityId === null) count++;
  }
  return count;
}

interface GearSlotInlineEditorProps {
  slot: GearSlot;
  plan: CustomGearSlotPlan;
  activePosition: ActiveSlotPosition | null;
  isComplete: boolean;
  onChangeActivePosition: (pos: ActiveSlotPosition | null) => void;
  onSetMain: (abilityId: AbilityId | null) => void;
  onToggleMainOwned: () => void;
  onSetSub: (subIndex: 0 | 1 | 2, abilityId: NormalAbilityId | null) => void;
  onToggleSubOwned: (subIndex: 0 | 1 | 2) => void;
  /** 複数ブキ兼用モードなど、サブの所持済みトグルを非表示にする場合 true */
  hideSubOwnedToggle?: boolean;
}

/**
 * 「ブキ構成をつくる」「ギアを自由につくる」共通の
 * 4スロット（MAIN + SUB 1〜3）＋独立「所持済」トグル＋常設ギアアイコンピッカー
 */
export function GearSlotInlineEditor({
  slot,
  plan,
  activePosition,
  isComplete,
  onChangeActivePosition,
  onSetMain,
  onToggleMainOwned,
  onSetSub,
  onToggleSubOwned,
  hideSubOwnedToggle = false,
}: GearSlotInlineEditorProps) {
  const effectiveActivePosition: ActiveSlotPosition | null =
    activePosition !== null && isPositionEmpty(plan, activePosition)
      ? activePosition
      : null;

  const slotLabel = SLOT_LABELS[slot];
  const mainMaster = plan.main ? ABILITY_MAP[plan.main] : null;
  const exclusiveOptionsForMain = ABILITIES.filter(
    (a) =>
      a.category === 'exclusive' &&
      a.allowedSlot === slot &&
      a.id !== 'ability_doubler',
  );

  const handleTapMainSlot = () => {
    if (plan.main !== null) {
      onSetMain(null);
    }
    onChangeActivePosition('main');
  };

  const handleTapSubSlot = (subIndex: 0 | 1 | 2) => {
    if (plan.subs[subIndex].abilityId !== null) {
      onSetSub(subIndex, null);
    }
    onChangeActivePosition(subIndex);
  };

  const handlePickAbility = (abilityId: AbilityId) => {
    if (effectiveActivePosition === null) return;
    if (effectiveActivePosition === 'main') {
      onSetMain(abilityId);
      onChangeActivePosition(findNextEmptyPositionAfterPick(plan, 'main'));
    } else {
      onSetSub(effectiveActivePosition, abilityId as NormalAbilityId);
      onChangeActivePosition(
        findNextEmptyPositionAfterPick(plan, effectiveActivePosition),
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
    <>
      {/* 4スロット（1行4列：MAIN + SUB 1〜3） */}
      <div className="mt-3 grid grid-cols-4 gap-1.5">
        {/* MAIN スロット */}
        <div className="flex flex-col gap-1.5">
          <button
            type="button"
            onClick={handleTapMainSlot}
            aria-current={effectiveActivePosition === 'main' ? 'step' : undefined}
            aria-label={
              plan.main
                ? `${slotLabel}のメイン（${ABILITY_MAP[plan.main].shortNameJa}）を外して選び直す`
                : `${slotLabel}のメインを選択中にする`
            }
            className={`relative flex min-h-[84px] w-full flex-col items-center justify-center rounded-xl border px-1 py-1.5 transition active:scale-[0.98] ${
              effectiveActivePosition === 'main'
                ? 'border-2 border-cyan-500 bg-cyan-50 shadow-sm ring-2 ring-cyan-400/50'
                : plan.main
                  ? 'border-slate-200 bg-white hover:border-cyan-400'
                  : 'border-dashed border-amber-300 bg-amber-50/40 hover:border-cyan-400'
            }`}
          >
            <span
              className={`mb-1 text-[9px] font-extrabold leading-none ${
                effectiveActivePosition === 'main'
                  ? 'rounded-full bg-cyan-600 px-1.5 py-0.5 text-white shadow-xs'
                  : 'text-slate-400'
              }`}
            >
              {effectiveActivePosition === 'main' ? '選択中' : 'MAIN'}
            </span>
            {plan.main ? (
              <AbilityBadge
                abilityId={plan.main}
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
            aria-checked={plan.mainOwned}
            aria-label={`${slotLabel}のメイン所持済み`}
            disabled={plan.main === null}
            onClick={onToggleMainOwned}
            className={`inline-flex min-h-[44px] w-full flex-col items-center justify-center rounded-lg border px-1 text-[10px] leading-tight font-extrabold transition active:scale-[0.98] ${
              plan.main === null
                ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 active:scale-100'
                : plan.mainOwned
                  ? 'border-emerald-500 bg-emerald-600 text-white shadow-xs'
                  : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
            }`}
          >
            {plan.main === null ? (
              <span>所持済</span>
            ) : plan.mainOwned ? (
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
          const entry = plan.subs[subIdx];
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
                    ? `${slotLabel}のサブ${subIdx + 1}枠目（${subShort}）を外して選び直す`
                    : `${slotLabel}のサブ${subIdx + 1}枠目を選択中にする`
                }
                className={`relative flex min-h-[84px] w-full flex-col items-center justify-center rounded-xl border px-1 py-1.5 transition active:scale-[0.98] ${
                  isHighlighted
                    ? 'border-2 border-cyan-500 bg-cyan-50 shadow-sm ring-2 ring-cyan-400/50'
                    : entry.abilityId
                      ? 'border-slate-200 bg-white hover:border-cyan-400'
                      : 'border-dashed border-amber-300 bg-amber-50/40 hover:border-cyan-400'
                }`}
              >
                <span
                  className={`mb-1 text-[9px] font-extrabold leading-none ${
                    isHighlighted
                      ? 'rounded-full bg-cyan-600 px-1.5 py-0.5 text-white shadow-xs'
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

              {!hideSubOwnedToggle ? (
                <button
                  type="button"
                  aria-pressed={entry.owned}
                  aria-label={`${slotLabel}のサブ${subIdx + 1}枠目${subShort ? `（${subShort}）` : ''}を所持済みにする`}
                  disabled={entry.abilityId === null}
                  onClick={() => onToggleSubOwned(subIdx)}
                  className={`inline-flex min-h-[44px] w-full items-center justify-center gap-0.5 rounded-lg border px-1 text-[10px] font-extrabold transition active:scale-[0.98] ${
                    entry.abilityId === null
                      ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 active:scale-100'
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
              ) : null}
            </div>
          );
        })}
      </div>

      {/* 補足ヒント */}
      <p className="mt-2 text-[10px] leading-relaxed text-slate-500">
        {isComplete
          ? '※ 不要なサブが付いていても直接上書きOK（追加費用なし・欠片1個返却）'
          : `※ ${slotLabel}の${activePositionLabel ?? '空き枠'}に入れるギアパワーを下からタップしてください`}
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
                {slotLabel}専用パワー（メイン限定）
              </p>
              <div className="grid grid-cols-4 gap-1.5">
                {exclusiveOptionsForMain.map((ability) => (
                  <button
                    key={ability.id}
                    type="button"
                    onClick={() => handlePickAbility(ability.id)}
                    aria-label={`${ability.nameJa}を${slotLabel}のメインに設定`}
                    className="flex min-h-[64px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white px-1 py-1.5 transition hover:border-cyan-400 hover:bg-cyan-50/40 active:scale-[0.97]"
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
                    aria-label={`${ability.nameJa}を${slotLabel}のメインに設定`}
                    className="flex min-h-[64px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white px-1 py-1.5 transition hover:border-cyan-400 hover:bg-cyan-50/40 active:scale-[0.97]"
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
                  aria-label={`${ability.nameJa}を${slotLabel}のサブ${effectiveActivePosition + 1}枠目に設定`}
                  className="flex min-h-[64px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white px-1 py-1.5 transition hover:border-cyan-400 hover:bg-cyan-50/40 active:scale-[0.97]"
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
            <div aria-hidden="true" className="grid grid-cols-4 gap-1.5 opacity-45">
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
    </>
  );
}
