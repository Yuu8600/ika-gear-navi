import { useState } from 'react';
import { ABILITY_MAP, BRAND_MAP } from '../../data';
import {
  AbilityBadge,
  ChevronDownIcon,
  ShareStarIcon,
  SlotIcon,
  StoreIcon,
} from '../../components';
import type { BuildMode, GearSlot } from '../../types/gear';
import type {
  GesotownEvaluationResult,
  GesotownMatchItem,
  GesotownMatchRank,
  MatchedTargetGearDetail,
  SanitizedGesotownData,
  SanitizedGesotownItem,
} from '../../types/gesotown';
import { formatRemainingTimeJa, formatUpdatedAtJa } from './matcher';
import type { GesotownLoadStatus } from './useGesotownData';

const SLOT_LABELS: Record<GearSlot, string> = {
  head: 'アタマ',
  clothing: 'フク',
  shoes: 'クツ',
};

const SLOT_ACCENT_STYLES: Record<
  GearSlot,
  { bar: string; iconBox: string; badge: string }
> = {
  head: {
    bar: 'bg-cyan-500',
    iconBox: 'bg-cyan-50 text-cyan-700 ring-1 ring-cyan-200',
    badge: 'bg-cyan-50 text-cyan-800',
  },
  clothing: {
    bar: 'bg-indigo-500',
    iconBox: 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200',
    badge: 'bg-indigo-50 text-indigo-800',
  },
  shoes: {
    bar: 'bg-emerald-500',
    iconBox: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
    badge: 'bg-emerald-50 text-emerald-800',
  },
};

const RANK_CONFIG: Record<
  GesotownMatchRank,
  { badge: string; label: string; border: string; reasonBg: string }
> = {
  SS: {
    badge: 'bg-fuchsia-600 text-white',
    label: 'SS 即買い推奨',
    border: 'border-fuchsia-300',
    reasonBg: 'bg-fuchsia-50 text-fuchsia-950 border-fuchsia-200',
  },
  S: {
    badge: 'bg-amber-500 text-white',
    label: 'S かけら45個節約',
    border: 'border-amber-300',
    reasonBg: 'bg-amber-50 text-amber-950 border-amber-200',
  },
  A: {
    badge: 'bg-cyan-600 text-white',
    label: 'A ブランド向け',
    border: 'border-cyan-200',
    reasonBg: 'bg-cyan-50 text-cyan-950 border-cyan-200',
  },
};

function buildMatchReasonText(
  detail: MatchedTargetGearDetail,
  targetLabelMap: ReadonlyMap<string, string>,
): string {
  const mainMaster = ABILITY_MAP[detail.main];
  const slotName = SLOT_LABELS[detail.slot];
  const weaponCount = detail.usedByWeapons.length;
  const weaponNames = detail.usedByWeapons
    .map((id) => targetLabelMap.get(id) ?? id)
    .join(' / ');
  const prefix = detail.isShared ? `★${weaponCount}ブキ兼用 ` : '';
  const gearDesc = `${prefix}${slotName}（${mainMaster.shortNameJa}）`;
  const recipeSuffix =
    mainMaster.category === 'exclusive' && mainMaster.exclusiveRecipe
      ? '（15×3）'
      : '';

  if (detail.rank === 'SS') {
    return `設計図の「${gearDesc}」［${weaponNames}］とメイン＆おすすめブランドが一致！おカネで買えばかけら45個${recipeSuffix}を節約でき、サブ厳選も有利です。`;
  }
  if (detail.rank === 'S') {
    return `設計図の「${gearDesc}」［${weaponNames}］とメイン一致！おカネで買えばかけら45個${recipeSuffix}を節約できます。`;
  }
  if (detail.needsMain === false) {
    return `設計図の「${gearDesc}」［${weaponNames}］の未所持サブ厳選向けのブランド（相性+${detail.matchedBrandScore}）です（メインは所持済み）。`;
  }
  return `設計図の「${gearDesc}」［${weaponNames}］のおすすめブランド（相性+${detail.matchedBrandScore}）と一致！サブ厳選やかけら集めのベースに向いています。`;
}

function BrandChip({ brandId }: { brandId: string }) {
  const brand = BRAND_MAP[brandId];
  if (!brand) return null;

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700">
      <span>{brand.nameJa}</span>
      {brand.favoredAbility ? (
        <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
          <span>付きやすい:</span>
          <AbilityBadge abilityId={brand.favoredAbility} size="sm" />
        </span>
      ) : (
        <span className="text-[10px] font-medium text-slate-500">傾向なし</span>
      )}
    </span>
  );
}

function GesotownMatchCard({
  match,
  targetLabelMap,
  now,
}: {
  match: GesotownMatchItem;
  targetLabelMap: ReadonlyMap<string, string>;
  now: Date;
}) {
  const { item, rank, hasSharedGearMatch, matchedGears } = match;
  const style = RANK_CONFIG[rank];
  const slotStyle = SLOT_ACCENT_STYLES[item.slot];
  const primaryMatch = matchedGears[0];

  return (
    <article
      className={`overflow-hidden rounded-2xl border bg-white shadow-xs ${style.border}`}
    >
      {/* 部位別アクセント色帯 */}
      <div className={`h-1.5 w-full ${slotStyle.bar}`} aria-hidden="true" />

      <div className="p-3.5">
        {/* 上段: ランクバッジ + ピックアップ/通常 + 残り時間 */}
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center rounded-lg px-2 py-1 text-xs font-extrabold ${style.badge}`}
            >
              {style.label}
            </span>
            <span
              className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                item.source === 'pickup'
                  ? 'bg-fuchsia-50 text-fuchsia-700 ring-1 ring-fuchsia-200'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {item.source === 'pickup' ? 'ピックアップ' : '通常'}
            </span>
            {hasSharedGearMatch ? (
              <span className="inline-flex items-center gap-0.5 rounded-md bg-fuchsia-100 px-1.5 py-0.5 text-[10px] font-bold text-fuchsia-800">
                <ShareStarIcon className="h-3 w-3 text-fuchsia-600" />
                兼用対象
              </span>
            ) : null}
          </div>
          <span className="text-[11px] font-bold text-slate-600">
            {formatRemainingTimeJa(item.saleEndTime, now)}
          </span>
        </div>

        {/* 視覚的主役: メインギアパワー大型タイル ＋ 大きめ部位アイコン＆商品情報 */}
        <div className="mt-3 flex items-center gap-3 rounded-xl bg-slate-50/80 p-2.5 ring-1 ring-slate-200/70">
          <div className="shrink-0">
            <AbilityBadge abilityId={item.mainAbilityId} variant="tile" />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span
                className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${slotStyle.iconBox}`}
              >
                <SlotIcon slot={item.slot} className="h-4 w-4" />
              </span>
              <span
                className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold ${slotStyle.badge}`}
              >
                {SLOT_LABELS[item.slot]}
              </span>
              <span className="text-[11px] font-semibold text-slate-500">
                サブ{item.additionalSlots}枠
              </span>
            </div>
            <h3 className="mt-1 truncate text-sm font-extrabold text-slate-900">
              {item.gearNameJa}
            </h3>
            <p className="mt-0.5 text-xs font-bold text-slate-700">
              {item.price.toLocaleString('ja-JP')} ゲソ
            </p>
          </div>
        </div>

        {/* ブランド＋付きやすいギアパワー */}
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <BrandChip brandId={item.brandId} />
        </div>

        {/* マッチ理由ボックス */}
        {primaryMatch ? (
          <div
            className={`mt-3 rounded-xl border px-3 py-2 text-xs leading-relaxed font-medium ${style.reasonBg}`}
          >
            <p>{buildMatchReasonText(primaryMatch, targetLabelMap)}</p>
            {matchedGears.length > 1 ? (
              <p className="mt-1 text-[11px] opacity-85">
                ※ 他 {matchedGears.length - 1} 件の設計図ギアにも該当しています
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </article>
  );
}

function OtherItemRow({
  item,
  now,
}: {
  item: SanitizedGesotownItem;
  now: Date;
}) {
  return (
    <li className="flex flex-col gap-1.5 py-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
            <SlotIcon slot={item.slot} className="h-3.5 w-3.5" />
          </span>
          <span className="truncate text-xs font-bold text-slate-800">
            {item.gearNameJa}
          </span>
          {item.source === 'pickup' ? (
            <span className="shrink-0 rounded bg-fuchsia-50 px-1.5 py-0.5 text-[10px] font-bold text-fuchsia-700">
              PU
            </span>
          ) : null}
        </div>
        <span className="shrink-0 text-[11px] font-semibold text-slate-500">
          {formatRemainingTimeJa(item.saleEndTime, now)}
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <AbilityBadge abilityId={item.mainAbilityId} size="sm" />
          <BrandChip brandId={item.brandId} />
        </div>
        <span className="text-[11px] font-semibold text-slate-600">
          サブ{item.additionalSlots}枠 / {item.price.toLocaleString('ja-JP')} ゲソ
        </span>
      </div>
    </li>
  );
}

interface GesotownTabProps {
  buildMode?: BuildMode;
  customSlotMissingCount?: number;
  multiWeaponCount?: number;
  multiWeaponMissingCount?: number;
  freeGearsEmpty?: boolean;
  freeGearsMissingCount?: number;
  status: GesotownLoadStatus;
  data: SanitizedGesotownData | null;
  evaluation: GesotownEvaluationResult;
  hasTargetBlueprint: boolean;
  targetLabelMap: ReadonlyMap<string, string>;
  onReload: () => void;
  onGoToBuildTab: () => void;
}

export function GesotownTab({
  buildMode = 'custom_slot',
  customSlotMissingCount = 0,
  multiWeaponCount = 0,
  multiWeaponMissingCount = 0,
  freeGearsEmpty = false,
  freeGearsMissingCount = 0,
  status,
  data,
  evaluation,
  hasTargetBlueprint,
  targetLabelMap,
  onReload,
  onGoToBuildTab,
}: GesotownTabProps) {
  const [otherExpanded, setOtherExpanded] = useState(false);
  const now = new Date();

  return (
    <div className="space-y-4">
      {/* 上部ステータスバー */}
      <section className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-50 text-cyan-600 ring-1 ring-cyan-200">
              <StoreIcon className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                ゲソタウン買い時判定
              </h2>
              <p className="text-[11px] text-slate-500">
                {data ? `${formatUpdatedAtJa(data.fetchedAt)} 更新` : 'データ読み込み'}
              </p>
            </div>
          </div>

          {status === 'ready' ? (
            <div className="flex items-center gap-1.5">
              <span className="rounded-lg bg-fuchsia-50 px-2 py-1 text-xs font-extrabold text-fuchsia-700 ring-1 ring-fuchsia-200">
                SS/S一致: {evaluation.highPriorityCount}件
              </span>
            </div>
          ) : null}
        </div>

        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
          <div className="min-w-0 flex-1 rounded-lg bg-cyan-50 px-2.5 py-1.5 text-[11px] font-bold text-cyan-900 ring-1 ring-cyan-200">
            {buildMode === 'free_gears'
              ? '現在の表示対象：自由ギア一覧（未作成・未所持メイン優先）'
              : buildMode === 'multi_weapon'
                ? '現在の表示対象：複数ブキ兼用（最小物理ギア群・未所持メイン優先）'
                : '現在の表示対象：1ブキ構成（未所持メイン優先）'}
          </div>
          <button
            type="button"
            onClick={onReload}
            className="inline-flex min-h-[44px] shrink-0 items-center rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-700 hover:bg-slate-100"
          >
            再読み込み
          </button>
        </div>
      </section>

      {/* ローディング */}
      {status === 'loading' ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs font-semibold text-slate-500">
          ゲソタウン情報を読み込んでいます...
        </section>
      ) : null}

      {/* エラーまたは全件期限切れ */}
      {status === 'error' || status === 'all_expired' ? (
        <section
          role="status"
          className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-center"
        >
          <p className="text-sm font-bold text-amber-950">
            現在ゲソタウン情報を取得できません（タブ1・2の設計図機能はそのまま使えます）
          </p>
          <p className="mt-1.5 text-xs text-amber-900">
            {status === 'all_expired'
              ? '現在配信中のデータがすべて販売終了しています。次回更新までお待ちください。'
              : 'ネットワーク状況をご確認のうえ、再読み込みをお試しください。'}
          </p>
          <button
            type="button"
            onClick={onReload}
            className="mt-3 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-cyan-600 px-5 text-xs font-bold text-white hover:bg-cyan-700"
          >
            再読み込み
          </button>
        </section>
      ) : null}

      {/* 正常取得時 */}
      {status === 'ready' ? (
        <>
          {!hasTargetBlueprint ? (
            <section
              role="status"
              className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-center"
            >
              <p className="text-xs font-bold text-amber-950">
                {buildMode === 'free_gears'
                  ? freeGearsEmpty
                    ? 'ギアを1つ以上追加して全枠を設定すると買い時判定が表示されます'
                    : freeGearsMissingCount > 0
                      ? 'すべてのギア枠を設定すると買い時判定が表示されます'
                      : 'すべてのギア枠を設定すると買い時判定が表示されます'
                  : buildMode === 'multi_weapon'
                    ? multiWeaponCount < 2
                      ? '複数ブキ兼用で2ブキ以上を追加すると買い時判定が表示されます'
                      : multiWeaponMissingCount > 0
                        ? '複数ブキ兼用に未設定の枠があるため、全枠の設定完了後に買い時判定が表示されます'
                        : 'すべてのギア枠を設定すると買い時判定が表示されます'
                    : customSlotMissingCount > 0
                      ? 'ブキ構成に未設定の枠があるため、全枠の設定完了後に買い時判定が表示されます'
                      : 'すべてのギア枠を設定すると買い時判定が表示されます'}
              </p>
              <button
                type="button"
                onClick={onGoToBuildTab}
                className="mt-3 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-cyan-600 px-4 text-xs font-bold text-white hover:bg-cyan-700"
              >
                ① つくる に戻って設定する
              </button>
            </section>
          ) : evaluation.matches.length > 0 ? (
            <section aria-label="おすすめ買い時リスト" className="space-y-3">
              {evaluation.matches.map((match) => (
                <GesotownMatchCard
                  key={match.item.id}
                  match={match}
                  targetLabelMap={targetLabelMap}
                  now={now}
                />
              ))}
            </section>
          ) : (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 text-center shadow-xs">
              <p className="text-sm font-bold text-slate-800">
                現在、設計図と一致するゲソタウン商品はありません（次回更新をお楽しみに）
              </p>
              <p className="mt-1.5 text-xs text-slate-500">
                2時間ごとの定期更新で新しい商品が追加されます。
              </p>
            </section>
          )}

          {/* その他の販売中商品（折りたたみ） */}
          {evaluation.otherItems.length > 0 ? (
            <section className="rounded-2xl border border-slate-200 bg-white px-3.5 py-2 shadow-xs">
              <button
                type="button"
                onClick={() => setOtherExpanded((v) => !v)}
                aria-expanded={otherExpanded}
                className="flex min-h-[44px] w-full items-center justify-between text-xs font-bold text-slate-700"
              >
                <span>その他の販売中商品（{evaluation.otherItems.length}件）</span>
                <ChevronDownIcon
                  className={`h-4 w-4 text-slate-500 transition-transform ${
                    otherExpanded ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {otherExpanded ? (
                <ul className="divide-y divide-slate-100 border-t border-slate-100">
                  {evaluation.otherItems.map((item) => (
                    <OtherItemRow key={item.id} item={item} now={now} />
                  ))}
                </ul>
              ) : null}
            </section>
          ) : null}
        </>
      ) : null}

      {/* データ提供元クレジット */}
      <div className="text-center text-[11px] text-slate-500">
        Data provided by{' '}
        <a
          href="https://splatoon3.ink/"
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-cyan-700 underline underline-offset-2 hover:text-cyan-800"
        >
          Splatoon3.ink
        </a>
      </div>
    </div>
  );
}
