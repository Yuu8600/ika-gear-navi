import { ABILITIES, ABILITY_MAP, NORMAL_ABILITY_IDS } from '../../data';
import type {
  AbilityId,
  CompleteCustomGearSlotPlan,
  CompleteCustomSlotBuildTarget,
  CompleteMultiWeaponEntry,
  CraftingRoadmapStep,
  GearSlot,
  MultiWeaponOptimizationResult,
  MultiWeaponPlanVariant,
  NormalAbilityId,
} from '../../types/gear';
import { MAX_MULTI_WEAPONS, MIN_MULTI_WEAPONS } from './multiWeaponOptimizer';

/** 旧形式のクエリパラメータ（廃止検知・安全案内用） */
export const LEGACY_SHARE_QUERY_PARAM = 'plan';
export const LEGACY_FREE_GEARS_SHARE_QUERY_PARAM = 'fplan';
/** 旧1ブキ形式のクエリパラメータ（1ブキとして後方互換復元） */
export const CUSTOM_SLOT_SHARE_QUERY_PARAM = 'splan';
/** 現行の統一共有クエリパラメータ（1〜4ブキ対応） */
export const MULTI_WEAPON_SHARE_QUERY_PARAM = 'mplan';

const MAX_ENCODED_LENGTH = 8192;
const MAX_LABEL_LENGTH = 40;

const SLOTS: readonly GearSlot[] = ['head', 'clothing', 'shoes'];

const ABILITY_INDEX_MAP = new Map<AbilityId, number>(
  ABILITIES.map((a, idx) => [a.id, idx]),
);
const NORMAL_INDEX_MAP = new Map<NormalAbilityId, number>(
  NORMAL_ABILITY_IDS.map((id, idx) => [id, idx]),
);

const SLOT_LABELS: Record<GearSlot, string> = {
  head: 'アタマ',
  clothing: 'フク',
  shoes: 'クツ',
};

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

function base64UrlToBytes(input: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(input)) return null;
  const padded = input
    .replaceAll('-', '+')
    .replaceAll('_', '/')
    .padEnd(Math.ceil(input.length / 4) * 4, '=');
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

type CompactCustomSlotTuple = [
  mainIdx: number,
  mainOwned: 0 | 1,
  sub0Idx: number,
  sub0Owned: 0 | 1,
  sub1Idx: number,
  sub1Owned: 0 | 1,
  sub2Idx: number,
  sub2Owned: 0 | 1,
];

interface CompactCustomSlotPlanV1 {
  v: 1;
  l: string;
  p?: string;
  s: [CompactCustomSlotTuple, CompactCustomSlotTuple, CompactCustomSlotTuple];
}

function decodeSlotTuple(
  slot: GearSlot,
  tuple: unknown,
): CompleteCustomGearSlotPlan | null {
  if (!Array.isArray(tuple) || tuple.length !== 8) return null;

  const [
    mainIdx,
    mainOwnedFlag,
    sub0Idx,
    sub0OwnedFlag,
    sub1Idx,
    sub1OwnedFlag,
    sub2Idx,
    sub2OwnedFlag,
  ] = tuple;

  if (
    typeof mainIdx !== 'number' ||
    !Number.isInteger(mainIdx) ||
    mainIdx < 0 ||
    mainIdx >= ABILITIES.length
  ) {
    return null;
  }
  const mainMaster = ABILITIES[mainIdx];
  if (!mainMaster || mainMaster.id === 'ability_doubler') return null;
  if (mainMaster.allowedSlot !== 'any' && mainMaster.allowedSlot !== slot) {
    return null;
  }
  if (mainOwnedFlag !== 0 && mainOwnedFlag !== 1) return null;

  const subPairs: [unknown, unknown][] = [
    [sub0Idx, sub0OwnedFlag],
    [sub1Idx, sub1OwnedFlag],
    [sub2Idx, sub2OwnedFlag],
  ];
  const subs: CompleteCustomGearSlotPlan['subs'] =
    [] as unknown as CompleteCustomGearSlotPlan['subs'];

  for (const [sIdx, sOwned] of subPairs) {
    if (
      typeof sIdx !== 'number' ||
      !Number.isInteger(sIdx) ||
      sIdx < 0 ||
      sIdx >= NORMAL_ABILITY_IDS.length
    ) {
      return null;
    }
    if (sOwned !== 0 && sOwned !== 1) return null;
    subs.push({
      abilityId: NORMAL_ABILITY_IDS[sIdx],
      owned: sOwned === 1,
    });
  }

  return {
    main: mainMaster.id,
    mainOwned: mainOwnedFlag === 1,
    subs,
  };
}

function encodeSlotTuple(
  plan: CompleteCustomGearSlotPlan,
): CompactCustomSlotTuple {
  return [
    ABILITY_INDEX_MAP.get(plan.main) ?? 0,
    plan.mainOwned ? 1 : 0,
    NORMAL_INDEX_MAP.get(plan.subs[0].abilityId) ?? 0,
    plan.subs[0].owned ? 1 : 0,
    NORMAL_INDEX_MAP.get(plan.subs[1].abilityId) ?? 0,
    plan.subs[1].owned ? 1 : 0,
    NORMAL_INDEX_MAP.get(plan.subs[2].abilityId) ?? 0,
    plan.subs[2].owned ? 1 : 0,
  ];
}

/**
 * 旧 ?splan= 互換エンコード（テスト・互換検証用）
 */
export function encodeCustomSlotPlanToQuery(
  build: CompleteCustomSlotBuildTarget,
): string {
  const payload: CompactCustomSlotPlanV1 = {
    v: 1,
    l: build.label.trim().slice(0, MAX_LABEL_LENGTH) || 'カスタム構成',
    ...(build.presetId ? { p: build.presetId } : {}),
    s: [
      encodeSlotTuple(build.slots.head),
      encodeSlotTuple(build.slots.clothing),
      encodeSlotTuple(build.slots.shoes),
    ],
  };

  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));
  return bytesToBase64Url(jsonBytes);
}

/**
 * 旧 ?splan= URLクエリを1ブキの CompleteMultiWeaponEntry[] として安全にデコードする
 */
export function decodeLegacySplanToWeaponEntries(
  encoded: string,
): CompleteMultiWeaponEntry[] | null {
  if (typeof encoded !== 'string') return null;
  const trimmed = encoded.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_ENCODED_LENGTH) return null;

  const bytes = base64UrlToBytes(trimmed);
  if (!bytes) return null;

  let parsed: unknown;
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    parsed = JSON.parse(text);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object') return null;
  const data = parsed as Record<string, unknown>;
  if (data.v !== 1) return null;
  if (typeof data.l !== 'string' || data.l.trim().length === 0) return null;
  if (data.p !== undefined && typeof data.p !== 'string') return null;
  if (!Array.isArray(data.s) || data.s.length !== 3) return null;

  const decodedSlots = {} as Record<GearSlot, CompleteCustomGearSlotPlan>;
  for (let i = 0; i < 3; i++) {
    const slot = SLOTS[i];
    const slotPlan = decodeSlotTuple(slot, data.s[i]);
    if (!slotPlan) return null;
    decodedSlots[slot] = slotPlan;
  }

  return [
    {
      id: 'mw-1',
      label: data.l.trim().slice(0, MAX_LABEL_LENGTH),
      ...(typeof data.p === 'string' && data.p.length > 0
        ? { presetId: data.p }
        : {}),
      slots: decodedSlots,
    },
  ];
}

interface CompactMultiWeaponItemV1 {
  l: string;
  p?: string;
  s: [CompactCustomSlotTuple, CompactCustomSlotTuple, CompactCustomSlotTuple];
}

interface CompactMultiWeaponPlanV1 {
  v: 1;
  w: CompactMultiWeaponItemV1[];
}

/**
 * 1〜4ブキ構成を UTF-8安全な Base64URL（?mplan=...）へエンコードする
 * ※個人の持ってるギアは含めない
 */
export function encodeMultiWeaponPlanToQuery(
  entries: readonly CompleteMultiWeaponEntry[],
): string {
  const payload: CompactMultiWeaponPlanV1 = {
    v: 1,
    w: entries.slice(0, MAX_MULTI_WEAPONS).map((entry, idx) => ({
      l: entry.label.trim().slice(0, MAX_LABEL_LENGTH) || `ブキ #${idx + 1}`,
      ...(entry.presetId ? { p: entry.presetId } : {}),
      s: [
        encodeSlotTuple(entry.slots.head),
        encodeSlotTuple(entry.slots.clothing),
        encodeSlotTuple(entry.slots.shoes),
      ],
    })),
  };

  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));
  return bytesToBase64Url(jsonBytes);
}

/**
 * URLクエリの mplan 文字列を安全にデコード・検証する（1〜4ブキ対応）
 * 不正・改ざん・破損・件数範囲外(1..4)・不明ID・部位制約違反・ability_doubler は null を返す
 */
export function decodeMultiWeaponPlanFromQuery(
  encoded: string,
): CompleteMultiWeaponEntry[] | null {
  if (typeof encoded !== 'string') return null;
  const trimmed = encoded.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_ENCODED_LENGTH) return null;

  const bytes = base64UrlToBytes(trimmed);
  if (!bytes) return null;

  let parsed: unknown;
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    parsed = JSON.parse(text);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object') return null;
  const data = parsed as Record<string, unknown>;
  if (data.v !== 1) return null;
  if (
    !Array.isArray(data.w) ||
    data.w.length < MIN_MULTI_WEAPONS ||
    data.w.length > MAX_MULTI_WEAPONS
  ) {
    return null;
  }

  const decoded: CompleteMultiWeaponEntry[] = [];

  for (let wIdx = 0; wIdx < data.w.length; wIdx++) {
    const rawItem = data.w[wIdx];
    if (!rawItem || typeof rawItem !== 'object') return null;
    const item = rawItem as Record<string, unknown>;
    if (typeof item.l !== 'string' || item.l.trim().length === 0) return null;
    if (item.p !== undefined && typeof item.p !== 'string') return null;
    if (!Array.isArray(item.s) || item.s.length !== 3) return null;

    const decodedSlots = {} as Record<GearSlot, CompleteCustomGearSlotPlan>;
    for (let i = 0; i < 3; i++) {
      const slot = SLOTS[i];
      const slotPlan = decodeSlotTuple(slot, item.s[i]);
      if (!slotPlan) return null;
      decodedSlots[slot] = slotPlan;
    }

    decoded.push({
      id: `mw-${wIdx + 1}`,
      label: item.l.trim().slice(0, MAX_LABEL_LENGTH),
      ...(typeof item.p === 'string' && item.p.length > 0
        ? { presetId: item.p }
        : {}),
      slots: decodedSlots,
    });
  }

  return decoded;
}

/**
 * 1〜4ブキ構成の ?mplan=... 付き共有URLを生成する
 */
export function buildMultiWeaponShareUrl(
  entries: readonly CompleteMultiWeaponEntry[],
  baseHref?: string,
): string {
  const encoded = encodeMultiWeaponPlanToQuery(entries);
  const href =
    baseHref ?? (typeof window !== 'undefined' ? window.location.href : '');
  if (!href) {
    return `?${MULTI_WEAPON_SHARE_QUERY_PARAM}=${encoded}`;
  }
  const url = new URL(href);
  url.searchParams.delete(LEGACY_SHARE_QUERY_PARAM);
  url.searchParams.delete(CUSTOM_SLOT_SHARE_QUERY_PARAM);
  url.searchParams.delete(LEGACY_FREE_GEARS_SHARE_QUERY_PARAM);
  url.searchParams.set(MULTI_WEAPON_SHARE_QUERY_PARAM, encoded);
  url.hash = '';
  return url.toString();
}

/**
 * SNS向けサマリーテキストを生成する（1〜4ブキ統一・在庫表記なし）
 */
export function buildMultiWeaponShareText(
  result: MultiWeaponOptimizationResult,
  shareUrl: string,
  options?: {
    planVariant?: MultiWeaponPlanVariant;
    roadmap?: readonly CraftingRoadmapStep[];
  },
): string {
  const weaponNames = result.weapons.map((w) => w.label).join(' / ');
  const isMulti = result.weapons.length >= 2;
  const planLabel =
    options?.planVariant === 'as_entered'
      ? 'そのまま作成'
      : 'カケラ最小（おすすめ）';

  const gearById = new Map(result.physicalGears.map((g) => [g.id, g]));
  const orderedGears =
    options?.roadmap && options.roadmap.length === result.physicalGears.length
      ? options.roadmap
          .map((step) => ({ step, gear: gearById.get(step.gearId) }))
          .filter(
            (
              x,
            ): x is {
              step: CraftingRoadmapStep;
              gear: (typeof result.physicalGears)[number];
            } => x.gear !== undefined,
          )
      : result.physicalGears.map((gear, idx) => ({
          step: { stepNumber: idx + 1 } as CraftingRoadmapStep,
          gear,
        }));

  const gearLines = orderedGears.map(({ step, gear }) => {
    const mainShort = ABILITY_MAP[gear.main].shortNameJa;
    const subsText = gear.subs
      .map((s) => ABILITY_MAP[s].shortNameJa)
      .join('/');
    const prefix =
      step.stepNumber === 0 ? '準備OK' : `STEP ${step.stepNumber}`;
    const roleTag = gear.isShared
      ? `${gear.usedByWeaponIds.length}ブキ兼用`
      : SLOT_LABELS[gear.slot];
    const costLabel =
      gear.ownedGearMatch?.matchType === 'exact_reuse'
        ? '持ってるギア流用・0個'
        : `${gear.totalChunkCost}個`;
    return `・${prefix} [${SLOT_LABELS[gear.slot]}${gear.isShared ? ` / ${roleTag}` : ''}] ${mainShort} | サブ: ${subsText}（${costLabel}）`;
  });

  const slotSwapLines =
    result.slotSwaps.length > 0
      ? [
          '※性能そのまま（0GP差）で通常メインの部位を入れ替えています:',
          ...result.slotSwaps.map((s) => `  - ${s.summaryText}`),
        ]
      : [];

  const workGearCount = Math.max(
    0,
    result.totalPhysicalGearCount - result.ownedGearExactReuseCount,
  );
  const gearSummaryLine = isMulti
    ? `作るギア数: ${workGearCount}個（全${result.totalPhysicalGearCount}ギア${result.savedGearCount > 0 ? `／個別${result.individualGearCount}個から-${result.savedGearCount}個削減` : ''}）`
    : `作るギア数: ${workGearCount}個（全${result.totalPhysicalGearCount}ギア）`;
  const chunkSummaryLine =
    result.savedChunksVsRaw > 0
      ? `必要かけら合計: ${result.totalChunksNeededSum}個（-${result.savedChunksVsRaw}個節約）`
      : `必要かけら合計: ${result.totalChunksNeededSum}個`;

  return [
    `【イカギア最安ナビ】ギア設計図（${planLabel}）`,
    `対象ブキ: ${weaponNames}`,
    gearSummaryLine,
    chunkSummaryLine,
    ...slotSwapLines,
    ...gearLines,
    shareUrl,
  ].join('\n');
}

/**
 * クリップボードへテキストをコピーする（navigator.clipboard 非対応環境フォールバック付き）
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function'
    ) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // フォールバックへ進む
  }

  try {
    if (typeof document === 'undefined') return false;
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
