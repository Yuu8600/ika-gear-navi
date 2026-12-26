import { useState } from 'react';
import { ABILITY_MAP, NORMAL_ABILITY_IDS } from '../../../data';
import {
  AbilityBadge,
  CheckIcon,
  ChevronDownIcon,
  ChunkHexIcon,
  CopyIcon,
  LinkIcon,
  ShareStarIcon,
  SlotIcon,
} from '../../../components';
import type {
  GearSlot,
  MainCostMode,
  NormalAbilityId,
  OptimizationResult,
  PhysicalGearPlan,
} from '../../../types/gear';
import {
  buildBlueprintShareText,
  buildShareUrl,
  copyTextToClipboard,
} from '../shareUrl';
import {
  getGearSignature,
  type EditableWeaponTarget,
  type IncompleteTargetInfo,
} from '../useGearPlanState';

const SLOT_LABELS: Record<GearSlot, string> = {
  head: 'アタマ',
  clothing: 'フク',
  shoes: 'クツ',
};

interface BlueprintTabProps {
  result: OptimizationResult | null;
  targets: readonly EditableWeaponTarget[];
  targetCount: number;
  mainCostMode: MainCostMode;
  inventory: Partial<Record<NormalAbilityId, number>>;
  targetLabelMap: ReadonlyMap<string, string>;
  checkedGearSignatures: readonly string[];
  incompleteTargets: readonly IncompleteTargetInfo[];
  solverError: string | null;
  onToggleGearChecked: (signature: string) => void;
  onOpenInventory: () => void;
  onGoToBuildTab: () => void;
}

function PhysicalGearCard({
  gear,
  mainCostMode,
  targetLabelMap,
  checked,
  onToggleChecked,
}: {
  gear: PhysicalGearPlan;
  mainCostMode: MainCostMode;
  targetLabelMap: ReadonlyMap<string, string>;
  checked: boolean;
  onToggleChecked: () => void;
}) {
  const [recipeExpanded, setRecipeExpanded] = useState(false);

  const isShared = gear.usedByWeapons.length >= 2;
  const weaponNames = gear.usedByWeapons.map(
    (id) => targetLabelMap.get(id) ?? id,
  );
  const mainMaster = ABILITY_MAP[gear.main];
  const hasExclusiveRecipe = mainMaster.exclusiveRecipe !== null;
  const showRecipe =
    hasExclusiveRecipe && (mainCostMode === 'rewrite_all' || recipeExpanded);
  const topBrands = gear.recommendedBrands.slice(0, 3);

  return (
    <article
      className={`overflow-hidden rounded-2xl border bg-white shadow-xs transition ${
        checked
          ? 'border-emerald-300 bg-emerald-50/30'
          : isShared
            ? 'border-fuchsia-300'
            : 'border-slate-200'
      }`}
    >
      {/* 共有パーツ強調帯 */}
      {isShared ? (
        <div className="flex items-center gap-1.5 bg-fuchsia-600 px-3.5 py-1.5 text-xs font-bold text-white">
          <ShareStarIcon className="h-3.5 w-3.5 shrink-0 text-amber-300" />
          <span className="truncate">
            {gear.usedByWeapons.length}ブキ兼用（{weaponNames.join(' / ')}）
          </span>
        </div>
      ) : null}

      <div className="p-3.5">
        {/* ヘッダー: 部位 + 使用ブキ + 作成済みボタン */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                <SlotIcon slot={gear.slot} className="h-4 w-4" />
              </span>
              <span className="text-sm font-bold text-slate-900">
                {SLOT_LABELS[gear.slot]}
              </span>
              {checked ? (
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                  作成済み
                </span>
              ) : null}
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {weaponNames.map((name) => (
                <span
                  key={name}
                  className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
                    isShared
                      ? 'bg-fuchsia-50 text-fuchsia-800'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {name}
                </span>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleChecked}
            aria-pressed={checked}
            className={`inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl border px-3 text-xs font-bold transition ${
              checked
                ? 'border-emerald-500 bg-emerald-600 text-white hover:bg-emerald-700'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <CheckIcon className="h-4 w-4" />
            <span>{checked ? '完了' : '作成済み'}</span>
          </button>
        </div>

        {/* メイン1枠（大タイル）＋ サブ3枠（コンパクトタイル横並び） */}
        <div className="mt-3 rounded-xl border border-slate-200/80 bg-slate-50/80 p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
            <span className="font-bold text-slate-500">
              メイン1枠 ＋ サブ3枠（最安分散配置）
            </span>
            <div className="flex items-center gap-2">
              {gear.mainChunkCost > 0 ? (
                <span className="font-bold text-slate-700">
                  メイン書換 {gear.mainChunkCost}個
                </span>
              ) : (
                <span className="font-medium text-slate-500">メイン 0個</span>
              )}
              <span className="font-extrabold text-cyan-700">
                サブ計{gear.subChunkCost}個
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* メイン（大タイル） */}
            <div className="flex shrink-0 flex-col items-center rounded-xl border border-slate-200 bg-white px-2.5 py-2 shadow-xs">
              <span className="mb-1 text-[9px] font-extrabold tracking-wide text-slate-400">
                MAIN
              </span>
              <AbilityBadge abilityId={gear.main} variant="tile" />
            </div>

            {/* 区切り */}
            <span className="shrink-0 text-sm font-extrabold text-slate-300" aria-hidden="true">
              ＋
            </span>

            {/* サブ3枠（横並び） */}
            <div className="grid min-w-0 flex-1 grid-cols-3 gap-1.5">
              {gear.subs.map((subId, idx) => (
                <div
                  key={`${subId}-${idx}`}
                  className="flex items-center justify-center rounded-xl border border-slate-200 bg-white px-1 py-2"
                >
                  <AbilityBadge
                    abilityId={subId}
                    variant="tile-sm"
                    className="w-full"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* 部位専用メインの書き換えレシピ */}
          {hasExclusiveRecipe && mainCostMode === 'shop_or_gesotown' ? (
            <div className="mt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setRecipeExpanded((v) => !v)}
                className="inline-flex min-h-[36px] items-center gap-0.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
              >
                <span>専用メイン書換レシピ</span>
                <ChevronDownIcon
                  className={`h-3.5 w-3.5 transition-transform ${
                    recipeExpanded ? 'rotate-180' : ''
                  }`}
                />
              </button>
            </div>
          ) : null}

          {showRecipe && mainMaster.exclusiveRecipe ? (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-slate-200/80 pt-2 text-[11px]">
              <span className="font-bold text-slate-600">
                専用メイン書換（各15個）:
              </span>
              {mainMaster.exclusiveRecipe.map((ing) => (
                <AbilityBadge key={ing} abilityId={ing} size="sm" countBadge="15" />
              ))}
            </div>
          ) : null}
        </div>

        {/* おすすめブランド */}
        {topBrands.length > 0 ? (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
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
        ) : null}
      </div>
    </article>
  );
}

export function BlueprintTab({
  result,
  targets,
  targetCount,
  mainCostMode,
  inventory,
  targetLabelMap,
  checkedGearSignatures,
  incompleteTargets,
  solverError,
  onToggleGearChecked,
  onOpenInventory,
  onGoToBuildTab,
}: BlueprintTabProps) {
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);

  const handleCopyUrl = async () => {
    const url = buildShareUrl(targets, mainCostMode);
    const ok = await copyTextToClipboard(url);
    setCopyFeedback(
      ok ? '共有URLをコピーしました！' : 'コピーに失敗しました（ブラウザ設定をご確認ください）',
    );
  };

  const handleCopyText = async () => {
    if (!result) return;
    const url = buildShareUrl(targets, mainCostMode);
    const summaryText = buildBlueprintShareText(result, targets, mainCostMode, url);
    const ok = await copyTextToClipboard(summaryText);
    setCopyFeedback(
      ok
        ? '設計図テキストをコピーしました！'
        : 'コピーに失敗しました（ブラウザ設定をご確認ください）',
    );
  };

  if (!result) {
    return (
      <section className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-center">
        <p className="text-sm font-bold text-amber-950">
          設計図を作成するには、すべてのブキのサブ枠を 9/9 にしてください
        </p>
        {incompleteTargets.length > 0 ? (
          <ul className="mt-2 space-y-1 text-xs font-medium text-amber-900">
            {incompleteTargets.map((item) => (
              <li key={item.instanceId}>{item.message}</li>
            ))}
          </ul>
        ) : null}
        {solverError ? (
          <p className="mt-2 text-xs font-medium text-rose-700">{solverError}</p>
        ) : null}
        <button
          type="button"
          onClick={onGoToBuildTab}
          className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-cyan-600 px-5 text-sm font-bold text-white hover:bg-cyan-700"
        >
          「つくる」タブへ戻る
        </button>
      </section>
    );
  }

  const naiveGearCount = targetCount * 3;
  const isCompressed = targetCount >= 2 && result.totalGearCount < naiveGearCount;
  const shortageList = NORMAL_ABILITY_IDS.filter(
    (id) => result.shortageChunks[id] > 0,
  );
  const neededList = NORMAL_ABILITY_IDS.filter(
    (id) => result.totalChunksNeeded[id] > 0,
  );
  const checkedSet = new Set(checkedGearSignatures);

  return (
    <div className="space-y-4">
      {/* 節約サマリーカード */}
      <section className="rounded-2xl border border-cyan-200 bg-white p-4 shadow-xs">
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-[11px] font-bold text-slate-500">作成する物理ギア数</p>
            <p className="mt-1 text-xl font-extrabold text-slate-900">
              {isCompressed ? (
                <>
                  <span className="text-sm font-semibold text-slate-400 line-through">
                    {naiveGearCount}個
                  </span>{' '}
                  <span className="text-fuchsia-700">{result.totalGearCount}個</span>
                </>
              ) : (
                <span>{result.totalGearCount}個</span>
              )}
            </p>
            {isCompressed ? (
              <p className="mt-0.5 text-[11px] font-bold text-fuchsia-700">
                {naiveGearCount - result.totalGearCount}個圧縮に成功！
              </p>
            ) : null}
          </div>

          <div className="rounded-xl bg-cyan-50/70 p-3">
            <p className="text-[11px] font-bold text-cyan-900">必要かけら総数</p>
            <p className="mt-1 text-xl font-extrabold text-cyan-700">
              {result.totalChunksNeededSum}
              <span className="ml-0.5 text-xs font-bold">個</span>
            </p>
            <div className="mt-1 flex flex-wrap gap-1">
              {result.savedVsUniform > 0 ? (
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                  統一配置より -{result.savedVsUniform}個
                </span>
              ) : null}
              {targetCount >= 2 && result.savedVsNoSharing > 0 ? (
                <span className="rounded bg-fuchsia-100 px-1.5 py-0.5 text-[10px] font-bold text-fuchsia-800">
                  ブキ別々より -{result.savedVsNoSharing}個
                </span>
              ) : null}
            </div>
          </div>
        </div>

        {/* 手持ちかけら充足ステータス */}
        <div className="mt-3">
          {result.totalShortageSum === 0 ? (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-bold text-emerald-800">
              <CheckIcon className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>手持ちかけらだけで今すぐ完成できます！</span>
            </div>
          ) : (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-bold text-amber-950">
                    不足かけら合計：{result.totalShortageSum}個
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
                    countBadge={`-${result.shortageChunks[id]}`}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 折りたたみ詳細: 種別ごとの必要かけら内訳 */}
        <div className="mt-3 border-t border-slate-100 pt-2">
          <button
            type="button"
            onClick={() => setBreakdownOpen((v) => !v)}
            aria-expanded={breakdownOpen}
            className="flex min-h-[44px] w-full items-center justify-between rounded-xl px-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <span>種別ごとの必要かけら内訳（必要数 vs 手持ち数）</span>
            <ChevronDownIcon
              className={`h-4 w-4 text-slate-500 transition-transform ${
                breakdownOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
          {breakdownOpen ? (
            <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/50 px-3">
              {neededList.map((id) => {
                const needed = result.totalChunksNeeded[id];
                const owned = inventory[id] ?? 0;
                const shortage = result.shortageChunks[id];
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

        {/* 共有ボタン（URLコピー / テキストコピー） */}
        <div className="mt-3 border-t border-slate-100 pt-3">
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

      {/* 物理ギア設計カード一覧 */}
      <section aria-label="物理ギア設計図一覧" className="space-y-3">
        {result.gears.map((gear) => {
          const sig = getGearSignature(gear);
          return (
            <PhysicalGearCard
              key={gear.id}
              gear={gear}
              mainCostMode={mainCostMode}
              targetLabelMap={targetLabelMap}
              checked={checkedSet.has(sig)}
              onToggleChecked={() => onToggleGearChecked(sig)}
            />
          );
        })}
      </section>
    </div>
  );
}
