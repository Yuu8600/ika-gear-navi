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
import { evaluateBrandsForAbilities } from '../brand';
import { getMainChunkCostSum, getSubChunkBreakdown } from '../cost';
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
const SLOT_ORDER = { head: 0, clothing: 1, shoes: 2 } as const;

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

  // 設計図のサブ・要書換メインに登場する全パワー種別を安定順で保持（0個になっても消さない）
  const allBlueprintAbilityIds = (() => {
    const present = new Set<NormalAbilityId>();
    for (const gear of activeResult.physicalGears) {
      for (const s of gear.subs) present.add(s);
      for (const id of Object.keys(gear.mainRecipe) as NormalAbilityId[]) {
        present.add(id);
      }
    }
    return NORMAL_ABILITY_IDS.filter((id) => present.has(id));
  })();

  const stepByGearId = new Map(roadmap.map((s) => [s.gearId, s]));

  // 手持ちギアの所持変化に依存しない固有優先順でカードを並べる（タップでカード位置がワープしない）
  const stableOrderedGears = [...activeResult.physicalGears].sort((a, b) => {
    if (b.usedByWeaponIds.length !== a.usedByWeaponIds.length) {
      return b.usedByWeaponIds.length - a.usedByWeaponIds.length;
    }
    const aHot = highPriorityGearIds.has(a.id) ? 1 : 0;
    const bHot = highPriorityGearIds.has(b.id) ? 1 : 0;
    if (bHot !== aHot) return bHot - aHot;
    const aBase =
      getSubChunkBreakdown(a.subs).sum +
      (!a.mainOwned && !a.ownedGearMatch
        ? getMainChunkCostSum(a.main, 'rewrite_all')
        : 0);
    const bBase =
      getSubChunkBreakdown(b.subs).sum +
      (!b.mainOwned && !b.ownedGearMatch
        ? getMainChunkCostSum(b.main, 'rewrite_all')
        : 0);
    if (aBase !== bBase) return aBase - bBase;
    return SLOT_ORDER[a.slot] - SLOT_ORDER[b.slot];
  });

  const exactGearCount = stableOrderedGears.filter(
    (g) => g.ownedGearMatch?.matchType === 'exact_reuse',
  ).length;
  const workableGearCount = stableOrderedGears.length - exactGearCount;
  const isMultiWeapon = activeResult.weapons.length >= 2;
  const showTwoPlanComparison = comparison.hasOptimizationGain;
  const effectivePlanVariant: MultiWeaponPlanVariant = showTwoPlanComparison
    ? planVariant
    : 'optimized';
  const hasAnyLv1SlotSwaps = optimizedResult.slotSwaps.length > 0;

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
              className={`flex min-h-[112px] flex-col justify-between rounded-xl border-2 p-2.5 text-left transition active:scale-[0.98] ${
                planVariant === 'optimized'
                  ? 'border-cyan-500 bg-cyan-50/70 shadow-xs ring-2 ring-cyan-300/50'
                  : 'border-slate-200 bg-slate-50/60 hover:border-cyan-300'
              }`}
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="text-xs font-extrabold whitespace-nowrap text-slate-900">
                    カケラ最小
                  </span>
                  <span className="rounded-full bg-fuchsia-600 px-1.5 py-0.5 text-[9px] font-extrabold whitespace-nowrap text-white">
                    おすすめ
                  </span>
                </div>
                <p className="mt-1.5 text-base font-extrabold tabular-nums text-cyan-800">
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
                <p className="min-h-[14px] truncate text-[10px] font-extrabold tabular-nums text-emerald-700">
                  {comparison.savedGearsVsAsEntered > 0 ||
                  comparison.savedChunksVsAsEntered > 0
                    ? `そのまま作成より${
                        comparison.savedGearsVsAsEntered > 0
                          ? ` -${comparison.savedGearsVsAsEntered}ギア`
                          : ''
                      }${
                        comparison.savedGearsVsAsEntered > 0 &&
                        comparison.savedChunksVsAsEntered > 0
                          ? '・'
                          : ' '
                      }${
                        comparison.savedChunksVsAsEntered > 0
                          ? `-${comparison.savedChunksVsAsEntered}個`
                          : ''
                      }お得`
                    : '部位入れ替えで兼用'}
                </p>
                <span className="inline-block rounded bg-white px-1.5 py-0.5 text-[9px] font-bold whitespace-nowrap text-emerald-800 ring-1 ring-emerald-200">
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
              className={`flex min-h-[112px] flex-col justify-between rounded-xl border-2 p-2.5 text-left transition active:scale-[0.98] ${
                planVariant === 'as_entered'
                  ? 'border-cyan-500 bg-cyan-50/70 shadow-xs ring-2 ring-cyan-300/50'
                  : 'border-slate-200 bg-slate-50/60 hover:border-cyan-300'
              }`}
            >
              <div>
                <span className="text-xs font-extrabold whitespace-nowrap text-slate-900">
                  そのまま作成
                </span>
                <p className="mt-1.5 text-base font-extrabold tabular-nums text-slate-800">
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
                <p className="min-h-[14px] truncate text-[10px] font-bold text-slate-600">
                  入力どおりに作成
                </p>
                <span className="inline-block rounded bg-white px-1.5 py-0.5 text-[9px] font-bold whitespace-nowrap text-slate-600 ring-1 ring-slate-200">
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

        {/* 固定1行ステータスバー（節約効果／持ってるギア流用を同じ枠内で差し替え、高さ不変） */}
        <div
          className={`mt-2.5 flex min-h-[38px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-extrabold tabular-nums ${
            activeResult.ownedGearReusedCount > 0
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : effectivePlanVariant === 'optimized' &&
                  comparison.savedChunksVsAsEntered > 0
                ? 'border-cyan-200 bg-cyan-50/60 text-cyan-950'
                : 'border-slate-200 bg-slate-50/80 text-slate-700'
          }`}
        >
          {activeResult.ownedGearReusedCount > 0 ? (
            <span className="flex min-w-0 items-center gap-1.5 truncate">
              <CheckIcon className="h-4 w-4 shrink-0 text-emerald-600" />
              <span className="truncate">
                持ってるギア {activeResult.ownedGearReusedCount}着を流用（-
                {activeResult.ownedGearSavedChunks}個お得
                {activeResult.ownedGearExactReuseCount > 0
                  ? `・うち${activeResult.ownedGearExactReuseCount}着は追加0個`
                  : ''}
                ）
              </span>
            </span>
          ) : effectivePlanVariant === 'optimized' &&
            comparison.savedChunksVsAsEntered > 0 ? (
            <>
              <span className="truncate">カケラ最小・節約効果（性能そのまま）</span>
              <span className="shrink-0 whitespace-nowrap text-emerald-700">
                -{comparison.savedChunksVsAsEntered}個お得
              </span>
            </>
          ) : (
            <span className="truncate text-[11px] font-bold text-slate-600">
              {showTwoPlanComparison
                ? '入力どおりの構成（下のサブ枠タップで所持済を差し引き）'
                : '性能そのまま・すでにカケラ最小の構成です'}
            </span>
          )}
        </div>

        {/* Lv.1（通常メインの0GP差部位スワップ）の安心お知らせ（存在する構成では両プランで枠維持） */}
        {hasAnyLv1SlotSwaps ? (
          <div
            className={`mt-2.5 min-h-[54px] rounded-xl border p-2.5 text-[11px] ${
              effectivePlanVariant === 'optimized'
                ? 'border-emerald-200 bg-emerald-50/60 text-emerald-950'
                : 'border-slate-200 bg-slate-50/70 text-slate-600'
            }`}
          >
            {effectivePlanVariant === 'optimized' ? (
              <>
                <p className="font-extrabold text-emerald-900">
                  ✨ 性能そのまま（0GP差）の部位入れ替え
                </p>
                <ul className="mt-1 space-y-1">
                  {optimizedResult.slotSwaps.map((swap) => (
                    <li key={swap.id} className="leading-relaxed font-semibold">
                      ・{swap.summaryText}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="leading-relaxed font-semibold">
                ※「カケラ最小」を選ぶと、通常メインの部位入れ替え（0GP差）でさらに使い回せます
              </p>
            )}
          </div>
        ) : null}

        {/* この設計図で必要なかけら内訳（0個になってもチップを消さず行数固定） */}
        <div
          aria-label="この設計図で必要なかけら"
          className="mt-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-slate-800">
              この設計図で必要なかけら
            </span>
            <span
              className={`text-xs font-extrabold tabular-nums whitespace-nowrap ${
                activeResult.totalChunksNeededSum === 0
                  ? 'text-emerald-700'
                  : 'text-cyan-700'
              }`}
            >
              合計 {activeResult.totalChunksNeededSum}個
            </span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {allBlueprintAbilityIds.map((id) => {
              const needed = activeResult.totalChunksNeeded[id] ?? 0;
              return (
                <AbilityBadge
                  key={id}
                  abilityId={id}
                  size="sm"
                  dimmed={needed === 0}
                  countBadge={needed === 0 ? '✓0' : `${needed}`}
                />
              );
            })}
          </div>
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

      {/* 4. 「まずこの1着から作る」優先順位ロードマップ ＆ 作るギア詳細カード一覧（位置固定・高さ統一） */}
      <section aria-label="まずこの1着から作る優先ロードマップ" className="space-y-3">
        <div className="space-y-1 px-0.5">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-xs font-extrabold text-slate-900">
              まずこの1着から作る（優先順位ロードマップ）
            </h2>
            <span className="text-[10px] font-bold tabular-nums whitespace-nowrap text-slate-500">
              作業 {workableGearCount}着
              {exactGearCount > 0 ? ` ／ 準備OK ${exactGearCount}着` : ''}
            </span>
          </div>
          <p className="text-[11px] font-medium text-slate-500">
            ※ タップしたサブは自動で「持ってるギア」に保存されます
          </p>
        </div>

        {/* すべてのギアカードを固有優先順でその場更新（0→1→2→3枠所持でカード位置・高さが変わらない） */}
        {(() => {
          let workStepSeq = 0;
          return stableOrderedGears.map((gear) => {
            const step = stepByGearId.get(gear.id);
            const mainMaster = ABILITY_MAP[gear.main];
            const ownedMatch = gear.ownedGearMatch;
            const isReady = ownedMatch?.matchType === 'exact_reuse';
            const displayStepNumber = isReady ? 0 : ++workStepSeq;
            const subStates = buildBlueprintSubSlotStates(gear);
            const displayBrands =
              gear.recommendedBrands.length > 0
                ? gear.recommendedBrands.slice(0, 2)
                : evaluateBrandsForAbilities(gear.subs).recommendedBrands.slice(
                    0,
                    2,
                  );

            const statusLineText = isReady
              ? `持ってるギア「${ownedMatch?.ownedGearLabel ?? ''}」をそのまま使用（追加0個）`
              : ownedMatch
                ? `ベース：「${ownedMatch.ownedGearLabel}」流用中（-${ownedMatch.savedChunksByOwnedGear}個節約）`
                : (step?.priorityReason ?? `必要かけら ${gear.totalChunkCost}個で仕上げられます`);

            return (
              <article
                key={gear.id}
                className={`rounded-2xl border-2 p-3.5 shadow-xs transition-colors ${
                  isReady
                    ? 'border-emerald-400 bg-emerald-50/40'
                    : displayStepNumber === 1
                      ? 'border-cyan-400 bg-white ring-1 ring-cyan-200/70'
                      : ownedMatch
                        ? 'border-sky-300 bg-white'
                        : gear.isShared
                          ? 'border-emerald-300 bg-white'
                          : 'border-slate-200 bg-white'
                }`}
              >
                {/* ヘッダー行（固定1行・高さ不変） */}
                <div
                  className={`mb-2 flex items-center justify-between gap-1.5 border-b pb-2 ${
                    isReady ? 'border-emerald-200/80' : 'border-slate-100'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    {isReady ? (
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-emerald-600 px-2 py-0.5 text-[10px] font-extrabold whitespace-nowrap text-white">
                        <CheckIcon className="h-3 w-3" />
                        準備OK・そのまま使用
                      </span>
                    ) : (
                      <>
                        <span
                          className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-extrabold tracking-wide whitespace-nowrap text-white ${
                            displayStepNumber === 1
                              ? 'bg-cyan-600'
                              : 'bg-slate-700'
                          }`}
                        >
                          STEP {displayStepNumber}
                        </span>
                        {step ? (
                          <span className="truncate rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-extrabold whitespace-nowrap text-emerald-800 ring-1 ring-emerald-200">
                            {step.priorityBadge}
                          </span>
                        ) : null}
                      </>
                    )}
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-extrabold tabular-nums whitespace-nowrap ${
                      isReady
                        ? 'bg-emerald-600 text-white'
                        : 'bg-cyan-50 text-cyan-800 ring-1 ring-cyan-200'
                    }`}
                  >
                    {isReady ? '追加 0個' : `計 ${gear.totalChunkCost}個`}
                  </span>
                </div>

                {/* 固定1行ステータス／理由行（手持ち流用時も行を増やさず差し替え） */}
                <p
                  className={`mb-2 min-h-[18px] truncate text-[11px] font-bold ${
                    isReady
                      ? 'text-emerald-900'
                      : ownedMatch
                        ? 'text-sky-900'
                        : 'text-slate-600'
                  }`}
                >
                  {statusLineText}
                </p>

                {/* 部位・兼用・使用ブキ行 */}
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                        <SlotIcon slot={gear.slot} className="h-4 w-4" />
                      </span>
                      <h3 className="text-sm font-extrabold whitespace-nowrap text-slate-900">
                        {SLOT_LABELS[gear.slot]}
                      </h3>
                      {gear.isShared ? (
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-extrabold whitespace-nowrap text-white">
                          <ShareStarIcon className="h-3 w-3" />
                          <span>{gear.usedByWeaponIds.length}ブキ兼用</span>
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold whitespace-nowrap text-slate-600">
                          専用
                        </span>
                      )}
                    </div>
                    <p className="mt-1 truncate text-[11px] font-semibold text-slate-600">
                      使用：{gear.usedByWeaponLabels.join(' / ')}
                    </p>
                  </div>
                </div>

                {/* メイン（静的）＋サブ3枠インタラクティブタイル（すべて border-2 統一） */}
                <div
                  className={`mt-2.5 space-y-1.5 rounded-xl border p-2.5 ${
                    isReady
                      ? 'border-emerald-200 bg-white/90'
                      : 'border-slate-200/80 bg-slate-50/80'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="w-[78px] shrink-0 text-center text-[10px] font-bold whitespace-nowrap text-slate-400">
                      メイン
                    </span>
                    <span className="w-3.5 shrink-0" aria-hidden="true" />
                    <div className="flex min-w-0 flex-1 items-center gap-1 text-[11px] leading-none font-bold whitespace-nowrap text-cyan-700">
                      <span
                        aria-hidden="true"
                        className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border-[1.5px] border-cyan-600 text-cyan-700"
                      >
                        <CheckIcon className="h-2 w-2" />
                      </span>
                      <span>サブ（所持済をタップ）</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <div
                      className={`flex w-[78px] shrink-0 flex-col items-center rounded-xl border px-1.5 py-2 ${
                        isReady
                          ? 'border-emerald-200/80 bg-emerald-50/50'
                          : 'border-slate-200/80 bg-slate-100/80'
                      }`}
                    >
                      <span
                        className={`mb-1 text-[9px] font-extrabold whitespace-nowrap ${
                          isReady ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {gear.mainOwned ? 'MAIN 所持' : 'MAIN 要書換'}
                      </span>
                      <AbilityBadge abilityId={gear.main} variant="tile" />
                    </div>

                    <span
                      className="w-3.5 shrink-0 text-center text-sm font-extrabold text-slate-300"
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
                            onClick={() =>
                              onToggleGearSubOwned(gear, slotState.index)
                            }
                            className={`relative flex min-h-[64px] min-w-0 flex-col items-center justify-between rounded-xl border-2 px-1 py-1.5 transition-[background-color,border-color,box-shadow,transform] ${
                              slotState.isOwned
                                ? 'border-emerald-500 bg-emerald-50/80 shadow-none hover:bg-emerald-100/70 active:translate-y-[1px]'
                                : 'border-slate-300 bg-white shadow-[0_2px_0_0_rgba(148,163,184,0.45)] hover:border-cyan-400 hover:bg-cyan-50/30 active:translate-y-[1px] active:shadow-none'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              data-check-state={
                                slotState.isOwned ? 'checked' : 'unchecked'
                              }
                              className={`absolute -top-1.5 -right-1.5 inline-flex h-4 w-4 items-center justify-center rounded-full border-2 transition-colors ${
                                slotState.isOwned
                                  ? 'border-emerald-600 bg-emerald-600 text-white shadow-2xs'
                                  : 'border-slate-300 bg-white text-slate-300'
                              }`}
                            >
                              <CheckIcon className="h-2.5 w-2.5" />
                            </span>
                            <AbilityBadge
                              abilityId={slotState.abilityId}
                              variant="tile-sm"
                              className="w-full"
                            />
                            <span
                              className={`mt-1 text-[10px] leading-none font-extrabold tabular-nums whitespace-nowrap ${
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
                </div>

                {/* メイン要書換レシピ（未所持メイン時のみ） */}
                {!gear.mainOwned ? (
                  <div className="mt-2 rounded-lg bg-amber-50/80 px-2.5 py-2 text-[11px] ring-1 ring-amber-200">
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

                {/* おすすめブランド ＋ 実戦ヒント（固定高さ構造でサブタップ時に縮まない） */}
                <div
                  className={`mt-2.5 space-y-1.5 border-t pt-2 ${
                    isReady ? 'border-emerald-200/70' : 'border-slate-100'
                  }`}
                >
                  <div className="flex min-h-[24px] items-center gap-1.5">
                    <span className="shrink-0 text-[10px] font-bold whitespace-nowrap text-slate-500">
                      おすすめブランド:
                    </span>
                    <div className="flex min-w-0 items-center gap-1">
                      {displayBrands.length > 0 ? (
                        displayBrands.map((brand) => (
                          <span
                            key={brand.brandId}
                            className={`shrink-0 rounded-lg px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap ring-1 ${
                              isReady
                                ? 'bg-white/70 text-slate-500 ring-slate-200'
                                : 'bg-amber-50 text-amber-900 ring-amber-200'
                            }`}
                          >
                            {brand.brandNameJa} (+{brand.score})
                          </span>
                        ))
                      ) : (
                        <span className="text-[10px] font-semibold text-slate-400">
                          傾向なし
                        </span>
                      )}
                    </div>
                  </div>

                  <p
                    className={`flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] leading-snug font-semibold ring-1 ${
                      isReady
                        ? 'bg-emerald-100/60 text-emerald-900 ring-emerald-200'
                        : step?.practiceTip
                          ? 'bg-cyan-50/70 text-cyan-950 ring-cyan-200/70'
                          : 'bg-slate-50 text-slate-600 ring-slate-200/70'
                    }`}
                  >
                    <InfoIcon
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isReady
                          ? 'text-emerald-600'
                          : step?.practiceTip
                            ? 'text-cyan-600'
                            : 'text-slate-400'
                      }`}
                    />
                    <span className="line-clamp-2">
                      {isReady
                        ? 'すべてのサブが所持済です（各サブ枠をタップで解除できます）'
                        : step?.practiceTip
                          ? step.practiceTip
                          : 'もう付いているサブ枠をタップすると、必要かけらから即座に差し引けます'}
                    </span>
                  </p>
                </div>

                {/* 下部固定アクション枠（未完成＝作った！ボタン ／ 完成＝同高さの登録済みステータス） */}
                <div
                  className={`mt-3 border-t pt-2.5 ${
                    isReady ? 'border-emerald-200/70' : 'border-slate-100'
                  }`}
                >
                  {isReady ? (
                    <div className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-white/90 px-3 text-xs font-extrabold text-emerald-800">
                      <CheckIcon className="h-4 w-4 shrink-0 text-emerald-600" />
                      <span>持ってるギアに登録済み（そのまま使えます）</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onMarkGearCrafted(gear)}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-extrabold whitespace-nowrap text-white shadow-xs transition hover:bg-emerald-700 active:scale-[0.98]"
                    >
                      <CheckIcon className="h-4 w-4 shrink-0" />
                      <span>
                        {ownedMatch
                          ? '上書き完了！（持ってるギアを更新）'
                          : '作った！（持ってるギアに登録）'}
                      </span>
                    </button>
                  )}
                </div>
              </article>
            );
          });
        })()}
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
