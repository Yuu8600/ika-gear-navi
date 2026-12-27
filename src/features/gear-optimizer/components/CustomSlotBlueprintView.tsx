import { useState } from 'react';
import { ABILITY_MAP, NORMAL_ABILITY_IDS } from '../../../data';
import {
  AbilityBadge,
  BookmarkIcon,
  CheckIcon,
  ChevronDownIcon,
  ChunkHexIcon,
  CopyIcon,
  LinkIcon,
  SlotIcon,
} from '../../../components';
import type {
  CustomSlotBuildEvaluation,
  CustomSlotBuildTarget,
  CustomSlotMissingSummary,
  GearSlot,
  NormalAbilityId,
} from '../../../types/gear';
import { isCustomSlotBuildComplete } from '../customSlotCost';
import {
  buildCustomSlotShareText,
  buildCustomSlotShareUrl,
  copyTextToClipboard,
} from '../shareUrl';

const SLOT_LABELS: Record<GearSlot, string> = {
  head: 'アタマ',
  clothing: 'フク',
  shoes: 'クツ',
};

const SLOTS: readonly GearSlot[] = ['head', 'clothing', 'shoes'];

interface CustomSlotBlueprintViewProps {
  build: CustomSlotBuildTarget;
  evaluation: CustomSlotBuildEvaluation | null;
  missingSummary: CustomSlotMissingSummary;
  inventory: Partial<Record<NormalAbilityId, number>>;
  onOpenInventory: () => void;
  onGoToBuildSlot: (slot: GearSlot) => void;
  onOpenSaveBuild: () => void;
}

export function CustomSlotBlueprintView({
  build,
  evaluation,
  missingSummary,
  inventory,
  onOpenInventory,
  onGoToBuildSlot,
  onOpenSaveBuild,
}: CustomSlotBlueprintViewProps) {
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);

  if (!evaluation || !isCustomSlotBuildComplete(build)) {
    const firstMissingSlot = missingSummary.missingSlots[0] ?? 'head';
    return (
      <section
        role="status"
        className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-center shadow-xs"
      >
        <p className="text-sm font-extrabold text-amber-950">
          すべてのギア枠（頭・服・足）を設定すると設計図が計算されます
        </p>
        <p className="mt-2 text-xs font-bold text-amber-900">
          未設定の枠があと {missingSummary.missingCount} 枠あります
        </p>
        {missingSummary.missingSlots.length > 0 ? (
          <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5">
            {missingSummary.missingSlots.map((slot) => (
              <span
                key={slot}
                className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-extrabold text-amber-900 ring-1 ring-amber-300"
              >
                <SlotIcon slot={slot} className="h-3.5 w-3.5" />
                <span>{SLOT_LABELS[slot]}</span>
              </span>
            ))}
          </div>
        ) : null}
        <button
          type="button"
          onClick={() => onGoToBuildSlot(firstMissingSlot)}
          className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-cyan-600 px-5 text-xs font-extrabold text-white shadow-xs transition hover:bg-cyan-700"
        >
          ① つくる に戻って設定する
        </button>
      </section>
    );
  }

  const savedByOwnedTotal =
    evaluation.savedByOwnedSubChunksSum + evaluation.savedByOwnedMainChunksSum;
  const shortageList = NORMAL_ABILITY_IDS.filter(
    (id) => evaluation.shortageChunks[id] > 0,
  );
  const neededList = NORMAL_ABILITY_IDS.filter(
    (id) => evaluation.totalChunksNeeded[id] > 0,
  );

  const cmp = evaluation.optimalSubComparison;
  const diffVsDistributed = cmp.customRemainingSubSum - cmp.distributedFromScratchSubSum;

  const comparisonAdvice =
    diffVsDistributed < 0
      ? `所持済みギアを引き継ぐことで、ゼロから最安分散で作るより ${Math.abs(diffVsDistributed)}個 安く仕上がります！`
      : diffVsDistributed === 0
        ? '所持分の引き継ぎにより、ゼロから最安分散で作る場合と同じかけら数で完成します。'
        : `ゼロから分散配置で作るとサブかけらを ${diffVsDistributed}個 抑えられます（見た目の揃いやすさ重視なら今のまま進めてOKです）。`;

  const handleCopyUrl = async () => {
    const url = buildCustomSlotShareUrl(build);
    const ok = await copyTextToClipboard(url);
    setCopyFeedback(
      ok ? '共有URLをコピーしました！' : 'コピーに失敗しました（ブラウザ設定をご確認ください）',
    );
  };

  const handleCopyText = async () => {
    const url = buildCustomSlotShareUrl(build);
    const text = buildCustomSlotShareText(evaluation, build, url);
    const ok = await copyTextToClipboard(text);
    setCopyFeedback(
      ok
        ? '設計図テキストをコピーしました！'
        : 'コピーに失敗しました（ブラウザ設定をご確認ください）',
    );
  };

  return (
    <div className="space-y-4">
      {/* 差分コストサマリーカード */}
      <section className="rounded-2xl border border-cyan-200 bg-white p-4 shadow-xs">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="rounded-md bg-cyan-50 px-2 py-0.5 text-[11px] font-extrabold text-cyan-800 ring-1 ring-cyan-200">
            部位ごと設計（差分計算）
          </span>
          <span className="truncate text-xs font-bold text-slate-700">
            {build.label}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl bg-cyan-50/70 p-3">
            <p className="text-[11px] font-bold text-cyan-900">あと必要かけら総数</p>
            <p className="mt-1 text-xl font-extrabold text-cyan-700">
              {evaluation.totalChunksNeededSum}
              <span className="ml-0.5 text-xs font-bold">個</span>
            </p>
            <p className="mt-0.5 text-[10px] font-semibold text-slate-600">
              完了：{evaluation.completedSlotCount}/3部位
            </p>
          </div>

          <div className="rounded-xl bg-emerald-50/70 p-3">
            <p className="text-[11px] font-bold text-emerald-900">所持済みで節約</p>
            <p className="mt-1 text-xl font-extrabold text-emerald-700">
              {savedByOwnedTotal}
              <span className="ml-0.5 text-xs font-bold">個</span>
            </p>
            <p className="mt-0.5 text-[10px] font-semibold text-emerald-800">
              サブ {evaluation.savedByOwnedSubChunksSum} / メイン{' '}
              {evaluation.savedByOwnedMainChunksSum}
            </p>
          </div>
        </div>

        {/* 手持ちかけら充足ステータス */}
        <div className="mt-3">
          {evaluation.allCompleted ? (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-bold text-emerald-800">
              <CheckIcon className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>3部位すべて完成済みです！</span>
            </div>
          ) : evaluation.totalShortageSum === 0 ? (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-bold text-emerald-800">
              <CheckIcon className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>手持ちかけらだけで今すぐ完成できます！</span>
            </div>
          ) : (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-bold text-amber-950">
                    不足かけら合計：{evaluation.totalShortageSum}個
                  </span>
                  <p className="mt-0.5 text-[11px] text-amber-900/80">
                    Ver.12配布かけら（全14種×各100個）を1タップで反映できます
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenInventory}
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl bg-white px-3 text-xs font-bold text-cyan-700 ring-1 ring-cyan-200 hover:bg-cyan-50"
                >
                  <ChunkHexIcon className="h-3.5 w-3.5" />
                  <span>手持ちかけらを設定</span>
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {shortageList.map((id) => (
                  <AbilityBadge
                    key={id}
                    abilityId={id}
                    size="sm"
                    countBadge={`-${evaluation.shortageChunks[id]}`}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 参考比較ボックス（サブかけら比較） */}
        <div
          aria-label="分散配置との参考比較"
          className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
        >
          <p className="font-extrabold text-slate-800">
            サブかけら参考比較（同じ効果の9枠）
          </p>
          <dl className="mt-2 space-y-1 text-[11px]">
            <div className="flex items-center justify-between">
              <dt className="text-slate-600">今の構成（所持引き継ぎ）</dt>
              <dd className="font-extrabold text-cyan-700">
                残り {cmp.customRemainingSubSum}個
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-600">同じ構成をゼロから作る場合</dt>
              <dd className="font-bold text-slate-700">
                {cmp.customFromScratchSubSum}個
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-600">同じ効果を分散配置で作る場合（ゼロから）</dt>
              <dd className="font-bold text-fuchsia-700">
                {cmp.distributedFromScratchSubSum}個
              </dd>
            </div>
          </dl>
          <p className="mt-2 rounded-lg bg-white px-2.5 py-1.5 text-[11px] leading-relaxed font-semibold text-slate-700 ring-1 ring-slate-200/70">
            {comparisonAdvice}
          </p>
        </div>

        {/* 折りたたみ詳細: 種別ごとの必要かけら内訳 */}
        {neededList.length > 0 ? (
          <div className="mt-3 border-t border-slate-100 pt-2">
            <button
              type="button"
              onClick={() => setBreakdownOpen((v) => !v)}
              aria-expanded={breakdownOpen}
              className="flex min-h-[44px] w-full items-center justify-between rounded-xl px-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <span>種別ごとの追加必要かけら内訳（必要数 vs 手持ち数）</span>
              <ChevronDownIcon
                className={`h-4 w-4 text-slate-500 transition-transform ${
                  breakdownOpen ? 'rotate-180' : ''
                }`}
              />
            </button>
            {breakdownOpen ? (
              <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/50 px-3">
                {neededList.map((id) => {
                  const needed = evaluation.totalChunksNeeded[id];
                  const owned = inventory[id] ?? 0;
                  const shortage = evaluation.shortageChunks[id];
                  return (
                    <li
                      key={id}
                      className="flex items-center justify-between gap-2 py-2 text-xs"
                    >
                      <AbilityBadge abilityId={id} size="sm" />
                      <div className="flex items-center gap-2 font-semibold">
                        <span className="text-slate-700">必要 {needed}</span>
                        <span className="text-slate-400">/</span>
                        <span className="text-slate-600">手持ち {owned}</span>
                        {shortage > 0 ? (
                          <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[11px] font-bold text-rose-700">
                            不足 {shortage}
                          </span>
                        ) : (
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-bold text-emerald-700">
                            OK
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
        ) : null}

        {/* 共有・マイ構成保存ボタン */}
        <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void handleCopyUrl()}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-cyan-300 bg-cyan-50 px-3 text-xs font-bold text-cyan-800 transition hover:bg-cyan-100"
            >
              <LinkIcon className="h-4 w-4 shrink-0" />
              <span>URLをコピー</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyText()}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 transition hover:bg-slate-50"
            >
              <CopyIcon className="h-4 w-4 shrink-0" />
              <span>テキストでコピー</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onOpenSaveBuild}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-extrabold text-slate-800 transition hover:border-cyan-400 hover:bg-cyan-50"
          >
            <BookmarkIcon className="h-4 w-4 shrink-0 text-cyan-600" />
            <span>マイ構成に保存</span>
          </button>
          {copyFeedback ? (
            <p
              role="status"
              className="mt-2 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-center text-xs font-bold text-emerald-800 ring-1 ring-emerald-200"
            >
              {copyFeedback}
            </p>
          ) : null}
        </div>
      </section>

      {/* 3部位の仕上げ手順カード */}
      <section aria-label="部位ごとの仕上げ手順" className="space-y-3">
        {SLOTS.map((slot) => {
          const plan = build.slots[slot];
          const ev = evaluation.slots[slot];
          const mainMaster = ABILITY_MAP[plan.main];
          const topBrands = ev.recommendedBrands.slice(0, 3);

          return (
            <article
              key={slot}
              className={`rounded-2xl border bg-white p-3.5 shadow-xs ${
                ev.completed
                  ? 'border-emerald-300 bg-emerald-50/20'
                  : 'border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                    <SlotIcon slot={slot} className="h-4 w-4" />
                  </span>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    {SLOT_LABELS[slot]}
                  </h3>
                </div>
                {ev.completed ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-extrabold text-emerald-800">
                    <CheckIcon className="h-3.5 w-3.5" />
                    完成済み
                  </span>
                ) : (
                  <span className="rounded-full bg-cyan-50 px-2.5 py-0.5 text-xs font-extrabold text-cyan-800 ring-1 ring-cyan-200">
                    残り {ev.remainingTotalCost}個
                  </span>
                )}
              </div>

              {/* メイン＋サブ3枠タイル */}
              <div className="mt-3 flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/80 p-2.5">
                <div className="flex shrink-0 flex-col items-center rounded-xl border border-slate-200 bg-white px-2.5 py-2">
                  <span className="mb-1 text-[9px] font-extrabold text-slate-400">
                    {plan.mainOwned ? 'MAIN 所持' : 'MAIN 要書換'}
                  </span>
                  <AbilityBadge abilityId={plan.main} variant="tile" />
                </div>

                <span className="shrink-0 text-sm font-extrabold text-slate-300" aria-hidden="true">
                  ＋
                </span>

                <div className="grid min-w-0 flex-1 grid-cols-3 gap-1.5">
                  {plan.subs.map((entry, idx) => (
                    <div
                      key={idx}
                      className={`flex flex-col items-center justify-center rounded-xl border px-1 py-1.5 ${
                        entry.owned
                          ? 'border-emerald-300 bg-emerald-50/60'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <AbilityBadge
                        abilityId={entry.abilityId}
                        variant="tile-sm"
                        countBadge={entry.owned ? '所持' : undefined}
                        className="w-full"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* 追加かけら内訳 */}
              <div className="mt-2.5 space-y-1.5 text-xs">
                {!plan.mainOwned ? (
                  <div className="rounded-lg bg-amber-50/80 px-2.5 py-2 text-[11px] ring-1 ring-amber-200">
                    <p className="font-bold text-amber-950">
                      メイン書換：{mainMaster.shortNameJa}（{ev.remainingMainCost}個）
                    </p>
                    {mainMaster.exclusiveRecipe ? (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1">
                        {mainMaster.exclusiveRecipe.map((ing) => (
                          <AbilityBadge
                            key={ing}
                            abilityId={ing}
                            size="sm"
                            countBadge="15"
                          />
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {ev.subDetails.some((d) => d.remainingCost > 0) ? (
                  <ul className="space-y-1 rounded-lg bg-slate-50 px-2.5 py-2 text-[11px] text-slate-700">
                    {ev.subDetails
                      .filter((d) => d.remainingCost > 0)
                      .map((detail) => {
                        const stepExpr = detail.stepOrdinals
                          .map((ord, i) => `${ord}個目(${detail.stepCosts[i]})`)
                          .join('＋');
                        return (
                          <li key={detail.abilityId} className="font-semibold">
                            <span className="font-extrabold text-slate-900">
                              {ABILITY_MAP[detail.abilityId].shortNameJa}：
                            </span>
                            {stepExpr}＝
                            <span className="font-extrabold text-cyan-700">
                              計{detail.remainingCost}個
                            </span>
                          </li>
                        );
                      })}
                  </ul>
                ) : null}
              </div>

              {/* 未所持サブ相性のおすすめブランド */}
              {topBrands.length > 0 ? (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2">
                  <span className="text-[11px] font-bold text-slate-500">
                    未所持サブ向けブランド:
                  </span>
                  {topBrands.map((brand) => (
                    <span
                      key={brand.brandId}
                      className="rounded-lg bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-900 ring-1 ring-amber-200"
                    >
                      {brand.brandNameJa} (+{brand.score})
                    </span>
                  ))}
                </div>
              ) : null}
            </article>
          );
        })}
      </section>
    </div>
  );
}
