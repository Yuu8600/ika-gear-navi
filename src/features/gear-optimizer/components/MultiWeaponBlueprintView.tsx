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
  ActionableNearMissCandidate,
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
  onRejectAdjustment: (adjustmentId: string) => void;
  onRestoreAdjustment: (adjustmentId: string) => void;
  onResetRejectedAdjustments: () => void;
  onApplyNearMissCandidate: (candidate: ActionableNearMissCandidate) => void;
  onRevertNearMissOverride: (overrideId: string) => void;
  onMarkGearCrafted: (gear: SharedPhysicalGearPlan) => void;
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
  onRejectAdjustment,
  onRestoreAdjustment,
  onResetRejectedAdjustments,
  onApplyNearMissCandidate,
  onRevertNearMissOverride,
  onMarkGearCrafted,
  onOpenSaveBuild,
  onGoToBuildTab,
  onNotify,
}: MultiWeaponBlueprintViewProps) {
  const activeResult = comparison
    ? planVariant === 'strict'
      ? comparison.strictResult
      : comparison.flexibleResult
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

  const { strictResult, flexibleResult, rejectedAdjustments } = comparison;
  const flexAdjustableCount = flexibleResult.appliedAdjustments.filter(
    (a) => a.rejectable,
  ).length;
  const strictLv1Count = strictResult.appliedAdjustments.length;

  const neededList = NORMAL_ABILITY_IDS.filter(
    (id) => activeResult.totalChunksNeeded[id] > 0,
  );

  const gearById = new Map(activeResult.physicalGears.map((g) => [g.id, g]));
  const exactRoadmapSteps = roadmap.filter((s) => s.stepNumber === 0);
  const workRoadmapSteps = roadmap.filter((s) => s.stepNumber > 0);
  const workableGearCount = workRoadmapSteps.length;
  const isMultiWeapon = activeResult.weapons.length >= 2;
  const showTwoPlanComparison =
    comparison.hasMeaningfulFlexibleGain ||
    comparison.appliedManualOverrides.length > 0 ||
    rejectedAdjustments.length > 0;
  const actionableCandidates = comparison.actionableNearMissCandidates;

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
      planVariant,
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
      {/* 1. 2プラン比較カード または 1ブキシンプルサマリー */}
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
            {/* 左：少し調整して安くする（おすすめ） */}
            <button
              type="button"
              role="radio"
              aria-checked={planVariant === 'flexible'}
              onClick={() => onSelectPlanVariant('flexible')}
              className={`flex min-h-[112px] flex-col justify-between rounded-xl border p-2.5 text-left transition active:scale-[0.98] ${
                planVariant === 'flexible'
                  ? 'border-2 border-cyan-500 bg-cyan-50/70 shadow-xs ring-2 ring-cyan-300/50'
                  : 'border-slate-200 bg-slate-50/60 hover:border-cyan-300'
              }`}
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="text-[11px] font-extrabold text-slate-900">
                    少し調整して安くする
                  </span>
                  <span className="rounded-full bg-fuchsia-600 px-1.5 py-0.5 text-[9px] font-extrabold text-white">
                    おすすめ
                  </span>
                </div>
                <p className="mt-1.5 text-base font-extrabold text-cyan-800">
                  {Math.max(
                    0,
                    flexibleResult.totalPhysicalGearCount -
                      flexibleResult.ownedGearExactReuseCount,
                  )}
                  <span className="text-[11px] font-bold">ギア</span>
                  <span className="mx-1 text-xs text-slate-400">/</span>
                  {flexibleResult.totalChunksNeededSum}
                  <span className="text-[11px] font-bold">個</span>
                </p>
              </div>

              <div className="mt-1.5 space-y-0.5">
                {comparison.hasMeaningfulFlexibleGain ? (
                  <p className="text-[10px] font-extrabold text-emerald-700">
                    理想比
                    {comparison.flexibleSavedGearsVsStrict > 0
                      ? ` -${comparison.flexibleSavedGearsVsStrict}ギア・`
                      : ' '}
                    -{comparison.flexibleSavedChunksVsStrict}個お得
                  </p>
                ) : (
                  <p className="text-[10px] font-bold text-slate-500">
                    {isMultiWeapon
                      ? `個別比 -${flexibleResult.savedGearCount}ギア削減`
                      : '最安構成'}
                  </p>
                )}
                <span className="inline-block rounded bg-white px-1.5 py-0.5 text-[9px] font-bold text-slate-700 ring-1 ring-slate-200">
                  {flexAdjustableCount > 0
                    ? `サブ等 ${flexAdjustableCount}件を調整`
                    : '変更なし'}
                </span>
              </div>
            </button>

            {/* 右：理想のまま作る */}
            <button
              type="button"
              role="radio"
              aria-checked={planVariant === 'strict'}
              onClick={() => onSelectPlanVariant('strict')}
              className={`flex min-h-[112px] flex-col justify-between rounded-xl border p-2.5 text-left transition active:scale-[0.98] ${
                planVariant === 'strict'
                  ? 'border-2 border-cyan-500 bg-cyan-50/70 shadow-xs ring-2 ring-cyan-300/50'
                  : 'border-slate-200 bg-slate-50/60 hover:border-cyan-300'
              }`}
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="text-[11px] font-extrabold text-slate-900">
                    理想のまま作る
                  </span>
                  <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[9px] font-extrabold text-slate-700">
                    妥協ゼロ
                  </span>
                </div>
                <p className="mt-1.5 text-base font-extrabold text-slate-800">
                  {Math.max(
                    0,
                    strictResult.totalPhysicalGearCount -
                      strictResult.ownedGearExactReuseCount,
                  )}
                  <span className="text-[11px] font-bold">ギア</span>
                  <span className="mx-1 text-xs text-slate-400">/</span>
                  {strictResult.totalChunksNeededSum}
                  <span className="text-[11px] font-bold">個</span>
                </p>
              </div>

              <div className="mt-1.5 space-y-0.5">
                <p className="text-[10px] font-bold text-slate-600">
                  {isMultiWeapon
                    ? `個別比 -${strictResult.savedGearCount}ギア削減`
                    : 'サブ調整なし'}
                </p>
                <span className="inline-block rounded bg-white px-1.5 py-0.5 text-[9px] font-bold text-slate-600 ring-1 ring-slate-200">
                  {strictLv1Count > 0 ? '部位入替のみ(0GP差)' : '変更なし'}
                </span>
              </div>
            </button>
          </div>
        ) : (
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
        )}

        {/* 節約ハイライト（元構成比） */}
        {activeResult.savedChunksVsRaw > 0 ? (
          <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl bg-cyan-50/60 px-3 py-2 text-xs font-extrabold text-cyan-950 ring-1 ring-cyan-200/70">
            <span>最安配置・節約効果</span>
            <span className="text-emerald-700">
              -{activeResult.savedChunksVsRaw}個お得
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

        {/* すでに妥協ゼロ最安の案内（同値時・2ブキ以上） */}
        {isMultiWeapon && !showTwoPlanComparison ? (
          <div className="mt-2 space-y-1.5">
            <div className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-[11px] font-bold text-emerald-800">
              <CheckIcon className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>すでに理想のまま最安の使い回しです</span>
            </div>
            {actionableCandidates.length > 0 ? (
              <p className="rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-[11px] font-bold text-amber-950">
                💡 下の「あと少しで兼用できる候補（{actionableCandidates.length}件）」から、サブ1〜2枠入れ替えでさらに安くする案をワンタップでお試しできます
              </p>
            ) : null}
          </div>
        ) : null}

        {/* 2. 「どこを寄せたか」差分パネル（調整または却下済みがあるとき） */}
        {(activeResult.appliedAdjustments.length > 0 ||
          (planVariant === 'flexible' && rejectedAdjustments.length > 0)) ? (
          <section
            aria-label="自動調整の差分パネル"
            className="mt-3 space-y-2 rounded-xl border border-fuchsia-200/80 bg-fuchsia-50/40 p-2.5"
          >
            <div>
              <p className="text-[11px] font-extrabold text-fuchsia-950">
                {planVariant === 'flexible'
                  ? 'どこを調整したか（元構成はそのまま保護）'
                  : '性能そのまま（0GP差）の部位スワップ'}
              </p>
              <p className="mt-0.5 text-[10px] font-semibold text-slate-500">
                ※ タブ1の元のブキ構成は変更されません
              </p>
            </div>

            {activeResult.appliedAdjustments.length > 0 ? (
              <ul className="space-y-2">
                {activeResult.appliedAdjustments.map((adj) => {
                  const isManual = adj.source === 'manual_near_miss';
                  return (
                    <li
                      key={adj.id}
                      className="rounded-xl border border-white bg-white p-2.5 text-xs shadow-2xs ring-1 ring-slate-200/70"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <div className="flex flex-wrap items-center gap-1">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                              isManual
                                ? 'bg-cyan-600 text-white'
                                : adj.level === 'lv1_slot_swap'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : adj.level === 'lv2_main_sub_swap'
                                    ? 'bg-cyan-100 text-cyan-800'
                                    : adj.level === 'lv4_owned_gear_align'
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-fuchsia-100 text-fuchsia-800'
                            }`}
                          >
                            {isManual
                              ? '選んだ入れ替え'
                              : adj.level === 'lv1_slot_swap'
                                ? '✨ 性能そのまま（0GP差）'
                                : adj.level === 'lv2_main_sub_swap'
                                  ? '等価入替（1GP差）'
                                  : adj.level === 'lv4_owned_gear_align'
                                    ? '✨ 持ってるギア無料流用'
                                    : 'サブ1枠寄せ'}
                          </span>
                          {adj.touchesMultiStack ? (
                            <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-900">
                              ※複数積みから1枠調整
                            </span>
                          ) : null}
                        </div>
                        {(adj.estimatedSavedGears > 0 ||
                          adj.estimatedSavedChunks > 0) ? (
                          <span className="text-[10px] font-extrabold text-emerald-700">
                            {adj.estimatedSavedGears > 0
                              ? `-${adj.estimatedSavedGears}ギア`
                              : ''}
                            {adj.estimatedSavedGears > 0 &&
                            adj.estimatedSavedChunks > 0
                              ? ' / '
                              : ''}
                            {adj.estimatedSavedChunks > 0
                              ? `-${adj.estimatedSavedChunks}個`
                              : ''}
                          </span>
                        ) : null}
                      </div>

                      <p className="mt-1.5 text-[11px] leading-relaxed font-bold text-slate-800">
                        {adj.summaryText}
                      </p>

                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          <AbilityBadge abilityId={adj.fromAbility} size="sm" />
                          <span className="text-[10px] font-extrabold text-slate-400">
                            →
                          </span>
                          <AbilityBadge abilityId={adj.toAbility} size="sm" />
                        </div>

                        {isManual ? (
                          <button
                            type="button"
                            onClick={() => onRevertNearMissOverride(adj.id)}
                            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-cyan-300 bg-cyan-50 px-3 text-[11px] font-extrabold text-cyan-800 transition hover:bg-cyan-100 active:scale-[0.98]"
                          >
                            元に戻す
                          </button>
                        ) : adj.rejectable ? (
                          <button
                            type="button"
                            onClick={() => onRejectAdjustment(adj.id)}
                            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-slate-50 px-3 text-[11px] font-extrabold text-slate-700 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 active:scale-[0.98]"
                          >
                            この変更をやめる
                          </button>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : null}

            {/* 却下済みの変更リスト（元に戻す） */}
            {planVariant === 'flexible' && rejectedAdjustments.length > 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white/90 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-extrabold text-slate-600">
                    却下した変更（{rejectedAdjustments.length}件）
                  </span>
                  {rejectedAdjustments.length >= 2 ? (
                    <button
                      type="button"
                      onClick={onResetRejectedAdjustments}
                      className="text-[10px] font-extrabold text-cyan-700 underline underline-offset-2"
                    >
                      すべて元に戻す
                    </button>
                  ) : null}
                </div>
                <ul className="mt-1.5 space-y-1.5">
                  {rejectedAdjustments.map((adj) => (
                    <li
                      key={adj.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1.5"
                    >
                      <span className="min-w-0 text-[11px] font-semibold text-slate-600 line-through">
                        {adj.summaryText}
                      </span>
                      <button
                        type="button"
                        onClick={() => onRestoreAdjustment(adj.id)}
                        className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl border border-cyan-300 bg-cyan-50 px-2.5 text-[11px] font-extrabold text-cyan-800 transition hover:bg-cyan-100 active:scale-[0.98]"
                      >
                        元に戻す
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>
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

      {/* 4. 実測値つき・ワンタップ「あと少しで兼用できる候補」セクション */}
      {actionableCandidates.length > 0 ? (
        <section
          aria-label="あと少しで兼用できる候補"
          className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 shadow-xs"
        >
          <h2 className="text-xs font-extrabold text-amber-950">
            💡 あと少しで兼用できる候補（{actionableCandidates.length}件）
          </h2>
          <p className="mt-0.5 text-[11px] leading-relaxed text-amber-900/90">
            サブを1〜2枠入れ替えるとギア数を減らせます。元のブキ構成は変えずにお試しでき、いつでも元に戻せます。
          </p>
          <ul className="mt-2.5 space-y-2.5">
            {actionableCandidates.map((cand) => (
              <li
                key={cand.id}
                className="rounded-xl border border-amber-200 bg-white p-3 text-xs shadow-2xs"
              >
                {/* ヘッダー行 */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <SlotIcon
                    slot={cand.slot}
                    className="h-4 w-4 shrink-0 text-amber-700"
                  />
                  <AbilityBadge abilityId={cand.main} size="sm" />
                  <span className="min-w-0 flex-1 text-[11px] font-extrabold text-slate-900">
                    {cand.weaponLabels.join('・')} を1個に統合
                  </span>
                </div>

                {/* Before → After */}
                <div className="mt-2 space-y-1.5">
                  {cand.swaps.map((swap, sIdx) => (
                    <div
                      key={sIdx}
                      className="flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-50 px-2 py-1.5 ring-1 ring-slate-200/80"
                    >
                      <span className="text-[11px] font-extrabold text-slate-800">
                        {swap.weaponLabel}：
                      </span>
                      <AbilityBadge abilityId={swap.fromAbility} size="sm" />
                      <span className="text-[10px] font-extrabold text-slate-400">
                        →
                      </span>
                      <AbilityBadge abilityId={swap.toAbility} size="sm" />
                      {swap.touchesMultiStack ? (
                        <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-900">
                          ※2枠以上積みから1枠調整
                        </span>
                      ) : null}
                    </div>
                  ))}
                </div>

                {/* 実測の節約ハイライト */}
                <div className="mt-2 flex flex-wrap items-center justify-between gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] font-extrabold text-emerald-900 ring-1 ring-emerald-200">
                  <span>
                    ギア数：{cand.beforeGearCount}個 → {cand.afterGearCount}個（-
                    {cand.savedGears}ギア）
                  </span>
                  <span className="text-emerald-700">
                    かけら：{cand.beforeChunksSum}個 → {cand.afterChunksSum}個
                    {cand.savedChunks > 0 ? `（-${cand.savedChunks}個お得！）` : ''}
                  </span>
                </div>

                {/* ワンタップ適用ボタン */}
                <button
                  type="button"
                  onClick={() => onApplyNearMissCandidate(cand)}
                  className="mt-2.5 inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-cyan-600 px-3 text-xs font-extrabold text-white shadow-xs transition hover:bg-cyan-700 active:scale-[0.98]"
                >
                  この入れ替えで兼用する
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* 5. 「まずこの1着から作る」優先順位ロードマップ ＆ 作るギア詳細カード一覧 */}
      <section aria-label="まずこの1着から作る優先ロードマップ" className="space-y-3">
        <div className="flex items-baseline justify-between gap-2 px-0.5">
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

        {/* 手持ちそのまま流用（準備OK・追加0個）カード */}
        {exactRoadmapSteps.map((step) => {
          const gear = gearById.get(step.gearId);
          if (!gear) return null;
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
                  {gear.subs.map((subId, sIdx) => (
                    <div
                      key={sIdx}
                      className="flex flex-col items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50/40 px-1 py-1.5"
                    >
                      <AbilityBadge
                        abilityId={subId}
                        variant="tile-sm"
                        countBadge="所持"
                        className="w-full"
                      />
                    </div>
                  ))}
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

          // partial_overwrite 用に各サブ枠が所持済か上書きかを判定
          const keptCounter = new Map<NormalAbilityId, number>();
          if (ownedMatch) {
            for (const k of ownedMatch.keptSubs) {
              keptCounter.set(k, (keptCounter.get(k) ?? 0) + 1);
            }
          }
          const subKeptFlags = gear.subs.map((subId) => {
            if (!ownedMatch) return false;
            const rem = keptCounter.get(subId) ?? 0;
            if (rem > 0) {
              keptCounter.set(subId, rem - 1);
              return true;
            }
            return false;
          });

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
                  {gear.subs.map((subId, sIdx) => {
                    const isKept = subKeptFlags[sIdx];
                    return (
                      <div
                        key={sIdx}
                        className={`flex flex-col items-center justify-center rounded-xl border px-1 py-1.5 ${
                          isKept
                            ? 'border-emerald-300 bg-emerald-50/60'
                            : ownedMatch
                              ? 'border-amber-300 bg-amber-50/40'
                              : 'border-slate-200 bg-white'
                        }`}
                      >
                        <AbilityBadge
                          abilityId={subId}
                          variant="tile-sm"
                          countBadge={
                            ownedMatch ? (isKept ? '所持済' : '上書き') : undefined
                          }
                          className="w-full"
                        />
                      </div>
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
