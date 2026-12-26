import { ABILITY_MAP, NORMAL_ABILITY_IDS } from '../../../data';
import { AbilityBadge, ModalSheet } from '../../../components';
import type { NormalAbilityId } from '../../../types/gear';

interface InventoryModalProps {
  open: boolean;
  inventory: Partial<Record<NormalAbilityId, number>>;
  ver12PresetApplied: boolean;
  onApplyVer12: () => void;
  onReset: () => void;
  onChangeCount: (abilityId: NormalAbilityId, count: number) => void;
  onClose: () => void;
}

export function InventoryModal({
  open,
  inventory,
  ver12PresetApplied,
  onApplyVer12,
  onReset,
  onChangeCount,
  onClose,
}: InventoryModalProps) {
  return (
    <ModalSheet
      open={open}
      title="手持ちかけら設定"
      subtitle="入力した手持ち数を優先して不足かけらが最小になる設計図を計算します"
      onClose={onClose}
    >
      <div className="space-y-3">
        <div className="flex flex-col gap-2 rounded-xl border border-fuchsia-200 bg-fuchsia-50/70 p-3">
          <button
            type="button"
            onClick={onApplyVer12}
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-fuchsia-600 px-3 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-fuchsia-700 active:scale-[0.99]"
          >
            Ver.12配布かけら（全14種×各100個）をセット
          </button>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-fuchsia-900">
              {ver12PresetApplied
                ? '現在：Ver.12配布かけら適用中'
                : '各ギアパワーのかけら数を個別に調整できます'}
            </span>
            <button
              type="button"
              onClick={onReset}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              すべて0にリセット
            </button>
          </div>
        </div>

        <ul className="divide-y divide-slate-100">
          {NORMAL_ABILITY_IDS.map((abilityId) => {
            const count = inventory[abilityId] ?? 0;
            const master = ABILITY_MAP[abilityId];
            return (
              <li
                key={abilityId}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              >
                <div className="min-w-[116px]">
                  <AbilityBadge abilityId={abilityId} size="md" />
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={`${master.shortNameJa}を10減らす`}
                    onClick={() => onChangeCount(abilityId, count - 10)}
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 hover:bg-slate-100"
                  >
                    -10
                  </button>
                  <button
                    type="button"
                    aria-label={`${master.shortNameJa}を1減らす`}
                    onClick={() => onChangeCount(abilityId, count - 1)}
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 hover:bg-slate-100"
                  >
                    -1
                  </button>
                  <input
                    type="number"
                    min={0}
                    max={999}
                    inputMode="numeric"
                    aria-label={`${master.shortNameJa}の手持ちかけら数`}
                    value={count}
                    onChange={(e) => {
                      const val = Number.parseInt(e.target.value, 10);
                      onChangeCount(abilityId, Number.isNaN(val) ? 0 : val);
                    }}
                    className="h-[44px] w-14 rounded-lg border border-slate-300 bg-white text-center text-sm font-bold text-slate-900 focus:border-cyan-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label={`${master.shortNameJa}を1増やす`}
                    onClick={() => onChangeCount(abilityId, count + 1)}
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 hover:bg-slate-100"
                  >
                    +1
                  </button>
                  <button
                    type="button"
                    aria-label={`${master.shortNameJa}を10増やす`}
                    onClick={() => onChangeCount(abilityId, count + 10)}
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 hover:bg-slate-100"
                  >
                    +10
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </ModalSheet>
  );
}
