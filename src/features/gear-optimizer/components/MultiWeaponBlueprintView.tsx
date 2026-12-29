import { useMemo } from 'react';
import { ABILITY_MAP, NORMAL_ABILITY_IDS } from '../../../data';
import {
  AbilityBadge,
  BookmarkIcon,
  CheckIcon,
  CopyIcon,
  InfoIcon,
  LinkIcon,
  ShareStarIcon,
  SlotIcon,
} from '../../../components';
import type {
  MultiWeaponEntry,
  MultiWeaponMissingSummary,
  MultiWeaponPlanComparison,
  MultiWeaponPlanVariant,
  NormalAbilityId,
  SharedPhysicalGearPlan,
} from '../../../types/gear';
import {
  isMultiWeaponEntriesComplete,
  MIN_MULTI_WEAPONS,
  rankPhysicalGearsForCrafting,
} from '../multiWeaponOptimizer';
import { buildBlueprintSubSlotStates } from '../ownedGearBox';
import {
  buildMultiWeaponShareText,
  buildMultiWeaponShareUrl,
  copyTextToClipboard,
} from '../shareUrl';
import { SLOT_LABELS } from './GearSlotInlineEditor';

interface MultiWeaponBlueprintViewProps {
  entries: readonly MultiWeaponEntry[];
  comparison: MultiWeaponPlanComparison | null;
  planVariant: MultiWeaponPlanVariant;
  highPriorityGearIds: ReadonlySet<string>;
  missingSummary: MultiWeaponMissingSummary;
  onSelectPlanVariant: (variant: MultiWeaponPlanVariant) => void;
  onMarkGearCrafted: (gear: SharedPhysicalGearPlan) => void;
  onToggleGearSubOwned: (
    gear: SharedPhysicalGearPlan,
    subIndex: 0 | 1 | 2,
  ) => void;
  onOpenSaveBuild: () => void;
  onGoToBuildTab: () => void;
  onNotify: (message: string) => void;
}

const CIRCLED_NUMS = ['①', '②', '③', '④'] as const;

export function MultiWeaponBlueprintView({
  entries,
  comparison,
  planVariant,
  highPriorityGearIds,
  missingSummary,
  onSelectPlanVariant,
  onMarkGearCrafted,
  onToggleGearSubOwned,
  onOpenSaveBuild,
  onGoToBuildTab,
  onNotify,
}: MultiWeaponBlueprintViewProps) {
  const activeResult = comparison
    ? !comparison.hasOptimizationGain
      ? comparison.optimizedResult
      : planVariant === 'as_entered'
        ? comparison.asEnteredResult
        : comparison.optimizedResult
    : null;

  const roadmap = useMemo(
    () =>
      activeResult
        ? rankPhysicalGearsForCrafting(
            activeResult.physicalGears,
            highPriorityGearIds,
          )
        : [],
    [activeResult, highPriorityGearIds],
  );

  // ガード：0ブキ
  if (entries.length < MIN_MULTI_WEAPONS) {
    return (
      <section
        role="status"
        className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-center shadow-xs"
      >
        <p className="text-sm font-extrabold text-amber-950">
          まずは使いたいブキを1本以上選んでください
        </p>
        <p className="mt-1.5 text-xs text-amber-900">
          1〜4本のブキを選ぶだけで、最安のギア設計図と作る順番を自動計算します
        </p>
        <button
          type="button"
          onClick={onGoToBuildTab}
          className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-cyan-600 px-5 text-xs font-extrabold text-white shadow-xs transition hover:bg-cyan-700 active:scale-[0.98]"
        >
          ① ブキを選ぶ に戻る
        </button>
      </section>
    );
  }

  // ガード：未設定枠あり
  if (!comparison || !activeResult || !isMultiWeaponEntriesComplete(entries)) {
    return (
      <section
        role="status"
        className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-center shadow-xs"
      >
        <p className="text-sm font-extrabold text-amber-950">
          すべてのブキの全12枠を設定すると設計図が計算されます
        </p>
        <p className="mt-2 text-xs font-bold text-amber-900">
          未設定の枠があと {missingSummary.totalMissingSlots} 枠あります
        </p>
        {missingSummary.missingEntries.length > 0 ? (
          <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5">
            {missingSummary.missingEntries.map((m) => (
              <span
                key={m.id}
                className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-extrabold text-amber-900 ring-1 ring-amber-300"
              >
                <span>{m.label}</span>
                <span className="text-[10px] text-amber-700">
                  (未{m.missingCount})
                </span>
              </span>
            ))}
          </div>
        ) : null}
        <button
          type="button"
          onClick={onGoToBuildTab}
          className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-cyan-600 px-5 text-xs font-extrabold text-white shadow-xs transition hover:bg-cyan-700 active:scale-[0.98]"
        >
          ① ブキを選ぶ に戻って設定する
        </button>
      </section>
    );
  }

  const { optimizedResult, asEnteredResult } = comparison;

  const neededList = NORMAL_ABILITY_IDS.filter(
    (id) => activeResult.totalChunksNeeded[id] > 0,
  );

  const gearById = new Map(activeResult.physicalGears.map((g) => [g.id, g]));
  const exactRoadmapSteps = roadmap.filter((s) => s.stepNumber === 0);
  const workRoadmapSteps = roadmap.filter((s) => s.stepNumber > 0);
  const workableGearCount = workRoadmapSteps.length;
  const isMultiWeapon = activeResult.weapons.length >= 2;
  const showTwoPlanComparison = comparison.hasOptimizationGain;
  const effectivePlanVariant: MultiWeaponPlanVariant = showTwoPlanComparison
    ? planVariant
    : 'optimized';

  const handleCopyUrl = async () => {
    const url = buildMultiWeaponShareUrl(entries);
    const ok = await copyTextToClipboard(url);
    onNotify(
      ok
        ? '共有URLをコピーしました！'
        : 'コピーに失敗しました（ブラウザ設定をご確認ください）',
    );
  };

  const handleCopyText = async () => {
    const url = buildMultiWeaponShareUrl(entries);
    const text = buildMultiWeaponShareText(activeResult, url, {
      planVariant: effectivePlanVariant,
      roadmap,
    });
    const ok = await copyTextToClipboard(text);
    onNotify(
      ok
        ? '設計図テキストをコピーしました！'
        : 'コピーに失敗しました（ブラウザ設定をご確認ください）',
    );
  };

  return (
    <div className="space-y-4">
      {/* 1. 2プラン比較カード（カケラ最小 vs そのまま作成） または 同値時単一サマリー */}
      <section
        aria-label={showTwoPlanComparison ? '2プラン比較' : '設計図サマリー'}
        className="rounded-2xl border border-cyan-200 bg-white p-3.5 shadow-xs"
      >
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <span className="rounded-md bg-cyan-50 px-2 py-0.5 text-[11px] font-extrabold text-cyan-800 ring-1 ring-cyan-200">
            ギア設計図（{activeResult.weapons.length}ブキ）
          </span>
          {showTwoPlanComparison ? (
            <span className="text-[11px] font-bold text-slate-500">
              タップでプラン切替
            </span>
          ) : null}
        </div>

        {showTwoPlanComparison ? (
          <div
            className="grid grid-cols-2 gap-2"
            role="radiogroup"
            aria-label="プラン選択"
          >
            {/* 左：カケラ最小（おすすめ） */}
            <button
              type="button"
              role="radio"
              aria-checked={planVariant === 'optimized'}
              onClick={() => onSelectPlanVariant('optimized')}
              className={`flex min-h-[112px] flex-col justify-between rounded-xl border p-2.5 text-left transition active:scale-[0.98] ${
                planVariant === 'optimized'
                  ? 'border-2 border-cyan-500 bg-cyan-50/70 shadow-xs ring-2 ring-cyan-300/50'
                  : 'border-slate-200 bg-slate-50/60 hover:border-cyan-300'
              }`}
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="text-xs font-extrabold text-slate-900">
                    カケラ最小
                  </span>
                  <span className="rounded-full bg-fuchsia-600 px-1.5 py-0.5 text-[9px] font-extrabold text-white">
                    おすすめ
                  </span>
                </div>
                <p className="mt-1.5 text-base font-extrabold text-cyan-800">
                  {Math.max(
                    0,
                    optimizedResult.totalPhysicalGearCount -
                      optimizedResult.ownedGearExactReuseCount,
                  )}
                  <span className="text-[11px] font-bold">ギア</span>
                  <span className="mx-1 text-xs text-slate-400">/</span>
                  {optimizedResult.totalChunksNeededSum}
                  <span className="text-[11px] font-bold">個</span>
                </p>
              </div>

              <div className="mt-1.5 space-y-0.5">
                {comparison.savedGearsVsAsEntered > 0 ||
                comparison.savedChunksVsAsEntered > 0 ? (
                  <p className="text-[10px] font-extrabold text-emerald-700">
                    そのまま作成より
                    {comparison.savedGearsVsAsEntered > 0
                      ? ` -${comparison.savedGearsVsAsEntered}ギア`
                      : ''}
                    {comparison.savedGearsVsAsEntered > 0 &&
                    comparison.savedChunksVsAsEntered > 0
                      ? '・'
                      : ' '}
                    {comparison.savedChunksVsAsEntered > 0
                      ? `-${comparison.savedChunksVsAsEntered}個`
                      : ''}
                    お得
                  </p>
                ) : null}
                <span className="inline-block rounded bg-white px-1.5 py-0.5 text-[9px] font-bold text-emerald-800 ring-1 ring-emerald-200">
                  性能そのまま（0GP差）
                </span>
              </div>
            </button>

            {/* 右：そのまま作成 */}
            <button
              type="button"
              role="radio"
              aria-checked={planVariant === 'as_entered'}
              onClick={() => onSelectPlanVariant('as_entered')}
              className={`flex min-h-[112px] flex-col justify-between rounded-xl border p-2.5 text-left transition active:scale-[0.98] ${
                planVariant === 'as_entered'
                  ? 'border-2 border-cyan-500 bg-cyan-50/70 shadow-xs ring-2 ring-cyan-300/50'
                  : 'border-slate-200 bg-slate-50/60 hover:border-cyan-300'
              }`}
            >
              <div>
                <span className="text-xs font-extrabold text-slate-900">
                  そのまま作成
                </span>
                <p className="mt-1.5 text-base font-extrabold text-slate-800">
                  {Math.max(
                    0,
                    asEnteredResult.totalPhysicalGearCount -
                      asEnteredResult.ownedGearExactReuseCount,
                  )}
                  <span className="text-[11px] font-bold">ギア</span>
                  <span className="mx-1 text-xs text-slate-400">/</span>
                  {asEnteredResult.totalChunksNeededSum}
                  <span className="text-[11px] font-bold">個</span>
                </p>
              </div>

              <div className="mt-1.5 space-y-0.5">
                <p className="text-[10px] font-bold text-slate-600">
                  入力どおりに作成
                </p>
                <span className="inline-block rounded bg-white px-1.5 py-0.5 text-[9px] font-bold text-slate-600 ring-1 ring-slate-200">
                  配置変更なし
                </span>
              </div>
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200/80">
                <p className="text-[11px] font-bold text-slate-500">作るギア</p>
                <p className="mt-0.5 text-xl font-extrabold text-slate-900">
                  {workableGearCount}
                  <span className="ml-0.5 text-xs font-bold text-slate-600">
                    個
                  </span>
                </p>
              </div>
              <div className="rounded-xl bg-cyan-50/70 p-3 ring-1 ring-cyan-200/80">
                <p className="text-[11px] font-bold text-cyan-800">必要かけら合計</p>
                <p className="mt-0.5 text-xl font-extrabold text-cyan-950">
                  {activeResult.totalChunksNeededSum}
                  <span className="ml-0.5 text-xs font-bold text-cyan-800">
                    個
                  </span>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-[11px] font-bold text-emerald-800">
              <CheckIcon className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>すでにカケラ最小の構成です</span>
            </div>
          </div>
        )}

        {/* 節約ハイライト（カケラ最小で差があるとき） */}
        {effectivePlanVariant === 'optimized' &&
        comparison.savedChunksVsAsEntered > 0 ? (
          <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl bg-cyan-50/60 px-3 py-2 text-xs font-extrabold text-cyan-950 ring-1 ring-cyan-200/70">
            <span>カケラ最小・節約効果（性能そのまま）</span>
            <span className="text-emerald-700">
              -{comparison.savedChunksVsAsEntered}個お得
            </span>
          </div>
        ) : null}

        {/* 持ってるギア流用ハイライト */}
        {activeResult.ownedGearReusedCount > 0 ? (
          <div className="mt-2 flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-extrabold text-emerald-900">
            <CheckIcon className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              持ってるギア {activeResult.ownedGearReusedCount}着を流用（-
              {activeResult.ownedGearSavedChunks}個お得
              {activeResult.ownedGearExactReuseCount > 0
                ? `・うち${activeResult.ownedGearExactReuseCount}着は追加0個`
                : ''}
              ）
            </span>
          </div>
        ) : null}

        {/* Lv.1（通常メインの0GP差部位スワップ）の安心お知らせ */}
        {effectivePlanVariant === 'optimized' &&
        activeResult.slotSwaps.length > 0 ? (
          <div className="mt-2.5 rounded-xl border border-emerald-200 bg-emerald-50/60 p-2.5 text-[11px] text-emerald-950">
            <p className="font-extrabold text-emerald-900">
              ✨ 性能そのまま（0GP差）の部位入れ替え
            </p>
            <ul className="mt-1 space-y-1">
              {activeResult.slotSwaps.map((swap) => (
                <li key={swap.id} className="leading-relaxed font-semibold">
                  ・{swap.summaryText}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {/* この設計図で必要なかけら内訳（種別ミニタイル） */}
        <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-slate-800">
              この設計図で必要なかけら
            </span>
            <span className="text-xs font-extrabold text-cyan-700">
              合計 {activeResult.totalChunksNeededSum}個
            </span>
          </div>
          {neededList.length === 0 ? (
            <div className="mt-2 flex items-center gap-1.5 text-xs font-bold text-emerald-700">
              <CheckIcon className="h-4 w-4 shrink-0" />
              <span>すべてのギアが持ってるギアで揃っています（追加 0個）</span>
            </div>
          ) : (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {neededList.map((id) => (
                <AbilityBadge
                  key={id}
                  abilityId={id}
                  size="sm"
                  countBadge={`${activeResult.totalChunksNeeded[id]}`}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 3. 使い回しマトリクス表（2ブキ以上のときのみ表示） */}
      {isMultiWeapon ? (
        <section
          aria-label="ギア使い回しマトリクス"
          className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs"
        >
        <h2 className="text-xs font-extrabold text-slate-900">
          どのギアをどのブキで使うか（使い回し表）
        </h2>
        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[10px] font-bold text-slate-600">
          {activeResult.weapons.map((w, idx) => (
            <span key={w.id}>
              {CIRCLED_NUMS[idx]} {w.label}
            </span>
          ))}
        </div>

        <table className="mt-2.5 w-full table-fixed border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-[10px] font-extrabold text-slate-500">
              <th className="w-[46%] py-1.5 text-left">作るギア</th>
              {activeResult.weapons.map((w, idx) => (
                <th key={w.id} title={w.label} className="py-1.5 text-center">
                  <span className="block text-xs text-cyan-700">
                    {CIRCLED_NUMS[idx]}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {activeResult.physicalGears.map((gear) => (
              <tr key={gear.id}>
                <td className="py-2 pr-1">
                  <div className="flex items-center gap-1">
                    <SlotIcon
                      slot={gear.slot}
                      className="h-3.5 w-3.5 shrink-0 text-slate-600"
                    />
                    <span className="truncate text-[11px] font-extrabold text-slate-900">
                      {ABILITY_MAP[gear.main].shortNameJa}
                    </span>
                    {gear.ownedGearMatch?.matchType === 'exact_reuse' ? (
                      <span className="shrink-0 rounded bg-emerald-600 px-1 py-0.5 text-[9px] font-extrabold text-white">
                        手持ちOK
                      </span>
                    ) : gear.ownedGearMatch?.matchType === 'partial_overwrite' ? (
                      <span className="shrink-0 rounded bg-sky-100 px-1 py-0.5 text-[9px] font-extrabold text-sky-800">
                        手持ち上書き
                      </span>
                    ) : gear.isShared ? (
                      <span className="shrink-0 rounded bg-emerald-100 px-1 py-0.5 text-[9px] font-extrabold text-emerald-800">
                        兼用
                      </span>
                    ) : (
                      <span className="shrink-0 rounded bg-slate-100 px-1 py-0.5 text-[9px] font-bold text-slate-500">
                        専用
                      </span>
                    )}
                  </div>
                </td>
                {activeResult.weapons.map((w) => {
                  const used = gear.usedByWeaponIds.includes(w.id);
                  return (
                    <td key={w.id} className="py-2 text-center">
                      {used ? (
                        <span
                          aria-label={`${w.label}で使用`}
                          className={`inline-block h-3.5 w-3.5 rounded-full ${
                            gear.isShared ? 'bg-emerald-500' : 'bg-cyan-600'
                          }`}
                        />
                      ) : (
                        <span aria-hidden="true" className="text-slate-300">
                          —
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      ) : null}

      {/* 4. 「まずこの1着から作る」優先順位ロードマップ ＆ 作るギア詳細カード一覧 */}
      <section aria-label="まずこの1着から作る優先ロードマップ" className="space-y-3">
        <div className="space-y-1 px-0.5">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-xs font-extrabold text-slate-900">
              まずこの1着から作る（優先順位ロードマップ）
            </h2>
            <span className="text-[10px] font-bold text-slate-500">
              作業 {workRoadmapSteps.length}着
              {exactRoadmapSteps.length > 0
                ? ` ／ 準備OK ${exactRoadmapSteps.length}着`
                : ''}
            </span>
          </div>
          <p className="rounded-xl bg-cyan-50/70 px-2.5 py-1.5 text-[11px] leading-snug font-bold text-cyan-950 ring-1 ring-cyan-200/70">
            💡 もう付いているサブをタップすると、必要かけらから即座に差し引かれます（自動で「持ってるギア」に保存）
          </p>
        </div>

        {/* 手持ちそのまま流用（準備OK・追加0個）カード */}
        {exactRoadmapSteps.map((step) => {
          const gear = gearById.get(step.gearId);
          if (!gear) return null;
          const subStates = buildBlueprintSubSlotStates(gear);
          return (
            <article
              key={gear.id}
              className="rounded-2xl border-2 border-emerald-400 bg-emerald-50/40 p-3.5 shadow-xs"
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5 border-b border-emerald-200/80 pb-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-0.5 rounded-md bg-emerald-600 px-2 py-0.5 text-[10px] font-extrabold text-white">
                    <CheckIcon className="h-3 w-3" />
                    準備OK・そのまま使用
                  </span>
                  {gear.isShared ? (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-white px-2 py-0.5 text-[10px] font-extrabold text-emerald-800 ring-1 ring-emerald-300">
                      <ShareStarIcon className="h-3 w-3" />
                      {gear.usedByWeaponIds.length}ブキ兼用
                    </span>
                  ) : null}
                </div>
                <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-xs font-extrabold text-white">
                  追加 0個
                </span>
              </div>
              <p className="mb-2 text-[11px] font-bold text-emerald-900">
                {step.priorityReason}
              </p>
              <p className="text-[11px] font-semibold text-slate-600">
                使用：{gear.usedByWeaponLabels.join(' / ')}
              </p>
              <div className="mt-2.5 flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-white/90 p-2.5">
                <div className="flex shrink-0 flex-col items-center rounded-xl border border-emerald-200 bg-emerald-50/40 px-2.5 py-2">
                  <span className="mb-1 text-[9px] font-extrabold text-emerald-700">
                    手持ち MAIN
                  </span>
                  <AbilityBadge abilityId={gear.main} variant="tile" />
                </div>
                <span className="shrink-0 text-sm font-extrabold text-slate-300" aria-hidden="true">
                  ＋
                </span>
                <div className="grid min-w-0 flex-1 grid-cols-3 gap-1.5">
                  {subStates.map((slotState) => {
                    const subMaster = ABILITY_MAP[slotState.abilityId];
                    return (
                      <button
                        key={slotState.index}
                        type="button"
                        aria-pressed={slotState.isOwned}
                        aria-label={`${SLOT_LABELS[gear.slot]}のサブ${slotState.index + 1} ${subMaster.nameJa}（所持済・タップで解除）`}
                        onClick={() => onToggleGearSubOwned(gear, slotState.index)}
                        className="relative flex min-h-[64px] flex-col items-center justify-between rounded-xl border-2 border-emerald-500 bg-emerald-50 px-1 py-1.5 transition hover:bg-emerald-100/70 active:scale-[0.97]"
                      >
                        <span
                          aria-hidden="true"
                          className="absolute -top-1.5 -right-1.5 inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-white shadow-2xs"
                        >
                          <CheckIcon className="h-2.5 w-2.5" />
                        </span>
                        <AbilityBadge
                          abilityId={slotState.abilityId}
                          variant="tile-sm"
                          className="w-full"
                        />
                        <span className="mt-1 text-[10px] leading-none font-extrabold text-emerald-800">
                          所持済
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </article>
          );
        })}

        {/* 作業が必要なギア（STEP 1〜：手持ち一部上書き ＋ 新規作成） */}
        {workRoadmapSteps.map((step) => {
          const gear = gearById.get(step.gearId);
          if (!gear) return null;
          const mainMaster = ABILITY_MAP[gear.main];
          const topBrands = gear.recommendedBrands.slice(0, 3);
          const ownedMatch = gear.ownedGearMatch;
          const subStates = buildBlueprintSubSlotStates(gear);

          return (
            <article
              key={gear.id}
              className={`rounded-2xl border bg-white p-3.5 shadow-xs ${
                step.stepNumber === 1
                  ? 'border-cyan-400 ring-1 ring-cyan-200/70'
                  : ownedMatch
                    ? 'border-sky-300'
                    : gear.isShared
                      ? 'border-emerald-300'
                      : 'border-slate-200'
              }`}
            >
              {/* STEP 優先順位ヘッダー */}
              <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-100 pb-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-white ${
                      step.stepNumber === 1 ? 'bg-cyan-600' : 'bg-slate-700'
                    }`}
                  >
                    STEP {step.stepNumber}
                  </span>
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800 ring-1 ring-emerald-200">
                    {step.priorityBadge}
                  </span>
                </div>
                <span className="shrink-0 rounded-full bg-cyan-50 px-2.5 py-0.5 text-xs font-extrabold text-cyan-800 ring-1 ring-cyan-200">
                  計 {gear.totalChunkCost}個
                </span>
              </div>

              <p className="mb-2 text-[11px] font-semibold text-slate-600">
                {step.priorityReason}
              </p>

              {ownedMatch ? (
                <div className="mb-2 rounded-lg border border-sky-200 bg-sky-50/80 px-2.5 py-1.5 text-[11px] font-extrabold text-sky-900">
                  ベースにする持ってるギア：「{ownedMatch.ownedGearLabel}」（-
                  {ownedMatch.savedChunksByOwnedGear}個節約）
                </div>
              ) : null}

              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                      <SlotIcon slot={gear.slot} className="h-4 w-4" />
                    </span>
                    <h3 className="text-sm font-extrabold text-slate-900">
                      {SLOT_LABELS[gear.slot]}
                    </h3>
                    {gear.isShared ? (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-extrabold text-white">
                        <ShareStarIcon className="h-3 w-3" />
                        <span>{gear.usedByWeaponIds.length}ブキ兼用</span>
                      </span>
                    ) : (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                        専用
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] font-semibold text-slate-600">
                    使用：{gear.usedByWeaponLabels.join(' / ')}
                  </p>
                </div>
              </div>

              {/* メイン＋サブ3枠タイル */}
              <div className="mt-2.5 flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/80 p-2.5">
                <div className="flex shrink-0 flex-col items-center rounded-xl border border-slate-200 bg-white px-2.5 py-2">
                  <span className="mb-1 text-[9px] font-extrabold text-slate-400">
                    {ownedMatch
                      ? '手持ち MAIN'
                      : gear.mainOwned
                        ? 'MAIN 所持'
                        : 'MAIN 要書換'}
                  </span>
                  <AbilityBadge abilityId={gear.main} variant="tile" />
                </div>

                <span
                  className="shrink-0 text-sm font-extrabold text-slate-300"
                  aria-hidden="true"
                >
                  ＋
                </span>

                <div className="grid min-w-0 flex-1 grid-cols-3 gap-1.5">
                  {subStates.map((slotState) => {
                    const subMaster = ABILITY_MAP[slotState.abilityId];
                    return (
                      <button
                        key={slotState.index}
                        type="button"
                        aria-pressed={slotState.isOwned}
                        aria-label={`${SLOT_LABELS[gear.slot]}のサブ${slotState.index + 1} ${subMaster.nameJa}（${
                          slotState.isOwned
                            ? '所持済・タップで解除'
                            : `未所持・+${slotState.incrementalChunkCost}個・タップで所持済にする`
                        }）`}
                        onClick={() => onToggleGearSubOwned(gear, slotState.index)}
                        className={`relative flex min-h-[64px] flex-col items-center justify-between rounded-xl px-1 py-1.5 transition active:scale-[0.97] ${
                          slotState.isOwned
                            ? 'border-2 border-emerald-500 bg-emerald-50 hover:bg-emerald-100/70'
                            : 'border border-slate-300 bg-white shadow-2xs hover:border-cyan-400 hover:bg-cyan-50/40'
                        }`}
                      >
                        {slotState.isOwned ? (
                          <span
                            aria-hidden="true"
                            className="absolute -top-1.5 -right-1.5 inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-white shadow-2xs"
                          >
                            <CheckIcon className="h-2.5 w-2.5" />
                          </span>
                        ) : null}
                        <AbilityBadge
                          abilityId={slotState.abilityId}
                          variant="tile-sm"
                          className="w-full"
                        />
                        <span
                          className={`mt-1 text-[10px] leading-none font-extrabold ${
                            slotState.isOwned
                              ? 'text-emerald-800'
                              : 'text-cyan-800'
                          }`}
                        >
                          {slotState.isOwned
                            ? '所持済'
                            : `+${slotState.incrementalChunkCost}個`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* かけら内訳 */}
              <div className="mt-2.5 space-y-1.5 text-xs">
                {!gear.mainOwned ? (
                  <div className="rounded-lg bg-amber-50/80 px-2.5 py-2 text-[11px] ring-1 ring-amber-200">
                    <p className="font-bold text-amber-950">
                      メイン書換：{mainMaster.shortNameJa}（{gear.mainChunkCost}個）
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

                <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-50 px-2.5 py-2 text-[11px]">
                  <span className="font-bold text-slate-500">
                    サブ（計{gear.subChunkCost}個）:
                  </span>
                  {(
                    Object.entries(gear.subChunksByAbility) as [
                      NormalAbilityId,
                      number,
                    ][]
                  ).map(([abilityId, cost]) => (
                    <AbilityBadge
                      key={abilityId}
                      abilityId={abilityId}
                      size="sm"
                      countBadge={`${cost}`}
                    />
                  ))}
                </div>
              </div>

              {/* おすすめブランド ＋ 実戦かけら節約ヒント */}
              {topBrands.length > 0 ? (
                <div className="mt-2.5 space-y-1.5 border-t border-slate-100 pt-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-bold text-slate-500">
                      おすすめブランド:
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
                  {step.practiceTip ? (
                    <p className="flex items-start gap-1.5 rounded-lg bg-cyan-50/70 px-2.5 py-1.5 text-[11px] leading-relaxed font-semibold text-cyan-950 ring-1 ring-cyan-200/70">
                      <InfoIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-600" />
                      <span>{step.practiceTip}</span>
                    </p>
                  ) : null}
                </div>
              ) : null}

              {/* 「作った！」ボタン（持ってるギアへ直接登録 or 一部上書き更新） */}
              <div className="mt-3 border-t border-slate-100 pt-2.5">
                <button
                  type="button"
                  onClick={() => onMarkGearCrafted(gear)}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-extrabold text-white shadow-xs transition hover:bg-emerald-700 active:scale-[0.98]"
                >
                  <CheckIcon className="h-4 w-4 shrink-0" />
                  <span>
                    {ownedMatch
                      ? '上書き完了！（持ってるギアを更新）'
                      : '作った！（持ってるギアに登録）'}
                  </span>
                </button>
              </div>
            </article>
          );
        })}
      </section>

      {/* 6. 共有・保存アクション行（下部） */}
      <section
        aria-label="設計図の保存と共有"
        className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs"
      >
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={onOpenSaveBuild}
            className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-slate-300 bg-slate-50 px-2 text-[11px] font-extrabold text-slate-800 transition hover:border-cyan-400 hover:bg-cyan-50 active:scale-[0.98]"
          >
            <BookmarkIcon className="h-3.5 w-3.5 shrink-0 text-cyan-600" />
            <span>マイ構成に保存</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCopyUrl()}
            className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-cyan-300 bg-cyan-50 px-2 text-[11px] font-extrabold text-cyan-800 transition hover:bg-cyan-100 active:scale-[0.98]"
          >
            <LinkIcon className="h-3.5 w-3.5 shrink-0" />
            <span>URLをコピー</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCopyText()}
            className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-slate-300 bg-white px-2 text-[11px] font-extrabold text-slate-800 transition hover:bg-slate-50 active:scale-[0.98]"
          >
            <CopyIcon className="h-3.5 w-3.5 shrink-0" />
            <span>テキストコピー</span>
          </button>
        </div>
      </section>
    </div>
  );
}
