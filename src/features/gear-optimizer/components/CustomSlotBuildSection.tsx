import { ABILITY_MAP } from '../../../data';
import { AbilityBadge, CheckIcon, SlotIcon, SwapIcon } from '../../../components';
import type {
  CustomSlotBuildEvaluation,
  CustomSlotBuildTarget,
  GearSlot,
} from '../../../types/gear';

const SLOT_LABELS: Record<GearSlot, string> = {
  head: 'アタマ',
  clothing: 'フク',
  shoes: 'クツ',
};

const SLOTS: readonly GearSlot[] = ['head', 'clothing', 'shoes'];

interface CustomSlotBuildSectionProps {
  build: CustomSlotBuildTarget;
  evaluation: CustomSlotBuildEvaluation;
  onOpenPresetPicker: () => void;
  onChangeLabel: (label: string) => void;
  onOpenMainPicker: (slot: GearSlot) => void;
  onToggleMainOwned: (slot: GearSlot) => void;
  onApplySameAsMain13: (slot: GearSlot) => void;
  onOpenSubPicker: (slot: GearSlot, subIndex: 0 | 1 | 2) => void;
  onToggleSubOwned: (slot: GearSlot, subIndex: 0 | 1 | 2) => void;
}

export function CustomSlotBuildSection({
  build,
  evaluation,
  onOpenPresetPicker,
  onChangeLabel,
  onOpenMainPicker,
  onToggleMainOwned,
  onApplySameAsMain13,
  onOpenSubPicker,
  onToggleSubOwned,
}: CustomSlotBuildSectionProps) {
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

      {/* STEP 2: 頭・服・足の3部位カード */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 px-0.5">
          <span className="rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide text-white">
            STEP 2
          </span>
          <h2 className="text-xs font-extrabold text-slate-800">
            各部位の理想と「所持済み」をチェック
          </h2>
        </div>

        {SLOTS.map((slot) => {
          const slotPlan = build.slots[slot];
          const slotEval = evaluation.slots[slot];
          const mainMaster = ABILITY_MAP[slotPlan.main];
          const isNormalMain = mainMaster.category === 'normal';

          return (
            <section
              key={slot}
              aria-label={`${SLOT_LABELS[slot]}の部位設定`}
              className={`rounded-2xl border bg-white p-3.5 shadow-xs ${
                slotEval.completed
                  ? 'border-emerald-300 bg-emerald-50/20'
                  : 'border-slate-200'
              }`}
            >
              {/* ヘッダー: 部位アイコン＋名前＋残りステータス */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                    <SlotIcon slot={slot} className="h-4 w-4" />
                  </span>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    {SLOT_LABELS[slot]}
                  </h3>
                </div>
                {slotEval.completed ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-extrabold text-emerald-800">
                    <CheckIcon className="h-3.5 w-3.5" />
                    完成済み
                  </span>
                ) : (
                  <span className="rounded-full bg-cyan-50 px-2.5 py-1 text-xs font-extrabold text-cyan-800 ring-1 ring-cyan-200">
                    あと {slotEval.remainingTotalCost}個
                  </span>
                )}
              </div>

              {/* メイン枠 ＋ メイン所持済みトグル */}
              <div className="mt-3 flex items-center justify-between gap-2.5 rounded-xl bg-slate-50 p-2.5 ring-1 ring-slate-200/70">
                <button
                  type="button"
                  onClick={() => onOpenMainPicker(slot)}
                  aria-label={`${SLOT_LABELS[slot]}のメインを変更`}
                  className="flex min-h-[72px] shrink-0 flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 transition hover:border-cyan-400"
                >
                  <AbilityBadge abilityId={slotPlan.main} variant="tile" />
                </button>

                <div className="min-w-0 flex-1 space-y-2">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={slotPlan.mainOwned}
                    aria-label={`${SLOT_LABELS[slot]}のメイン所持済み`}
                    onClick={() => onToggleMainOwned(slot)}
                    className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-bold transition ${
                      slotPlan.mainOwned
                        ? 'border-emerald-400 bg-emerald-50 text-emerald-900'
                        : 'border-amber-300 bg-amber-50 text-amber-950'
                    }`}
                  >
                    <span className="min-w-0">
                      {slotPlan.mainOwned
                        ? 'メイン所持済み（0個）'
                        : mainMaster.category === 'exclusive'
                          ? 'メイン書換（15×3個）'
                          : 'メイン書換（45個）'}
                    </span>
                    <span
                      className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                        slotPlan.mainOwned
                          ? 'bg-emerald-600 text-white'
                          : 'border border-amber-400 bg-white text-transparent'
                      }`}
                    >
                      <CheckIcon className="h-3.5 w-3.5" />
                    </span>
                  </button>

                  {/* メインと同じ1.3にするボタン */}
                  <div>
                    <button
                      type="button"
                      disabled={!isNormalMain}
                      onClick={() => onApplySameAsMain13(slot)}
                      className={`inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border px-2.5 text-xs font-bold transition ${
                        isNormalMain
                          ? 'border-cyan-300 bg-white text-cyan-800 hover:bg-cyan-50'
                          : 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                      }`}
                    >
                      メインと同じ1.3にする
                    </button>
                    {!isNormalMain ? (
                      <p className="mt-1 text-[10px] text-slate-500">
                        専用パワーはサブに付けられません
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>

              {/* 理想のサブ3枠（横3列・各タイル直下に「所持済」トグル） */}
              <div className="mt-3">
                <div className="mb-1.5 flex items-baseline justify-between gap-2">
                  <span className="text-xs font-bold text-slate-600">
                    理想のサブ3枠
                  </span>
                  <span className="text-[11px] text-slate-400">
                    タイルで変更 ／ 下で所持チェック
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {([0, 1, 2] as const).map((subIdx) => {
                    const entry = slotPlan.subs[subIdx];
                    const subShort = ABILITY_MAP[entry.abilityId].shortNameJa;
                    return (
                      <div
                        key={subIdx}
                        className="flex flex-col gap-1.5 rounded-xl border border-slate-200 bg-slate-50/60 p-1.5"
                      >
                        <button
                          type="button"
                          onClick={() => onOpenSubPicker(slot, subIdx)}
                          aria-label={`${SLOT_LABELS[slot]}のサブ${subIdx + 1}枠目を変更（現在${subShort}）`}
                          className="flex min-h-[66px] w-full items-center justify-center rounded-lg bg-white px-1 py-1.5 ring-1 ring-slate-200/70 transition hover:ring-cyan-400"
                        >
                          <AbilityBadge
                            abilityId={entry.abilityId}
                            variant="tile-sm"
                            className="w-full"
                          />
                        </button>
                        <button
                          type="button"
                          aria-pressed={entry.owned}
                          aria-label={`${SLOT_LABELS[slot]}のサブ${subIdx + 1}枠目（${subShort}）を所持済みにする`}
                          onClick={() => onToggleSubOwned(slot, subIdx)}
                          className={`inline-flex min-h-[44px] w-full items-center justify-center gap-1 rounded-lg border text-[11px] font-extrabold transition ${
                            entry.owned
                              ? 'border-emerald-500 bg-emerald-600 text-white shadow-xs'
                              : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {entry.owned ? <CheckIcon className="h-3.5 w-3.5" /> : null}
                          <span>所持済</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 下部コンパクト内訳＋上書きヒント */}
              <div className="mt-3 border-t border-slate-100 pt-2.5 text-[11px]">
                <p className="font-bold text-slate-700">
                  サブ残り：
                  <span className="text-cyan-700">{slotEval.remainingSubCost}個</span>
                  {slotEval.savedSubCost > 0 ? (
                    <span className="ml-1.5 text-emerald-700">
                      （所持済みで{slotEval.savedSubCost}個お得）
                    </span>
                  ) : null}
                </p>
                <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
                  ※ 不要なサブが付いていても直接上書きOK（追加費用なし・欠片1個返却）
                </p>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
