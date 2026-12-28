import { ABILITIES, ABILITY_MAP, NORMAL_ABILITY_IDS } from '../../data';
import type {
  AbilityId,
  CompleteCustomGearSlotPlan,
  CompleteCustomSlotBuildTarget,
  CompleteFreeGearItem,
  CompleteMultiWeaponEntry,
  CraftingRoadmapStep,
  CustomSlotBuildEvaluation,
  FreeGearsEvaluation,
  GearSlot,
  MultiWeaponOptimizationResult,
  MultiWeaponPlanVariant,
  NormalAbilityId,
} from '../../types/gear';
import { getFreeGearDisplayName, MAX_FREE_GEARS } from './freeGearCost';
import { MAX_MULTI_WEAPONS, MIN_MULTI_WEAPONS } from './multiWeaponOptimizer';

/** 旧「おまかせ最安」形式のクエリパラメータ（廃止検知・安全案内用） */
export const LEGACY_SHARE_QUERY_PARAM = 'plan';
export const CUSTOM_SLOT_SHARE_QUERY_PARAM = 'splan';
export const MULTI_WEAPON_SHARE_QUERY_PARAM = 'mplan';
export const FREE_GEARS_SHARE_QUERY_PARAM = 'fplan';

const MAX_ENCODED_LENGTH = 8192;
const MAX_LABEL_LENGTH = 40;

const SLOTS: readonly GearSlot[] = ['head', 'clothing', 'shoes'];
const SLOT_INDEX_MAP = new Map<GearSlot, 0 | 1 | 2>([
  ['head', 0],
  ['clothing', 1],
  ['shoes', 2],
]);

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

/**
 * 「ブキ構成をつくる（custom_slot）」モードの計画を UTF-8安全な Base64URL へエンコードする
 * ※個人の手持ちかけら (inventory) は含めない
 */
export function encodeCustomSlotPlanToQuery(
  build: CompleteCustomSlotBuildTarget,
): string {
  const encodeSlot = (slot: GearSlot): CompactCustomSlotTuple => {
    const plan = build.slots[slot];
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
  };

  const payload: CompactCustomSlotPlanV1 = {
    v: 1,
    l: build.label.trim().slice(0, MAX_LABEL_LENGTH) || 'カスタム構成',
    ...(build.presetId ? { p: build.presetId } : {}),
    s: [encodeSlot('head'), encodeSlot('clothing'), encodeSlot('shoes')],
  };

  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));
  return bytesToBase64Url(jsonBytes);
}

/**
 * URLクエリの splan 文字列を安全にデコード・検証する
 * 不正・改ざん・破損・不明ID・部位制約違反・ability_doubler の場合は例外を投げず null を返す
 */
export function decodeCustomSlotPlanFromQuery(
  encoded: string,
): CompleteCustomSlotBuildTarget | null {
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
    const tuple = data.s[i];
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

    decodedSlots[slot] = {
      main: mainMaster.id,
      mainOwned: mainOwnedFlag === 1,
      subs,
    };
  }

  return {
    label: data.l.trim().slice(0, MAX_LABEL_LENGTH),
    ...(typeof data.p === 'string' && data.p.length > 0 ? { presetId: data.p } : {}),
    slots: decodedSlots,
  };
}

/**
 * 「ブキ構成をつくる」モードの ?splan=... 付き共有URLを生成する
 */
export function buildCustomSlotShareUrl(
  build: CompleteCustomSlotBuildTarget,
  baseHref?: string,
): string {
  const encoded = encodeCustomSlotPlanToQuery(build);
  const href =
    baseHref ?? (typeof window !== 'undefined' ? window.location.href : '');
  if (!href) {
    return `?${CUSTOM_SLOT_SHARE_QUERY_PARAM}=${encoded}`;
  }
  const url = new URL(href);
  url.searchParams.delete(LEGACY_SHARE_QUERY_PARAM);
  url.searchParams.delete(MULTI_WEAPON_SHARE_QUERY_PARAM);
  url.searchParams.delete(FREE_GEARS_SHARE_QUERY_PARAM);
  url.searchParams.set(CUSTOM_SLOT_SHARE_QUERY_PARAM, encoded);
  url.hash = '';
  return url.toString();
}

/**
 * 「ブキ構成をつくる」モード用のSNS向けサマリーテキストを生成する
 */
export function buildCustomSlotShareText(
  evaluation: CustomSlotBuildEvaluation,
  build: CompleteCustomSlotBuildTarget,
  shareUrl: string,
): string {
  const savedTotal =
    evaluation.savedByOwnedSubChunksSum + evaluation.savedByOwnedMainChunksSum;
  const savedText = savedTotal > 0 ? `（所持分で${savedTotal}個お得）` : '';

  const slotLines = (['head', 'clothing', 'shoes'] as const).map((slot) => {
    const plan = build.slots[slot];
    const ev = evaluation.slots[slot];
    const mainShort = ABILITY_MAP[plan.main].shortNameJa;
    const mainTag = plan.mainOwned ? '所持' : '要書換';
    const subsText = plan.subs
      .map((s) => `${ABILITY_MAP[s.abilityId].shortNameJa}${s.owned ? '(済)' : ''}`)
      .join('/');
    const status = ev.completed ? '完成済み' : `あと${ev.remainingTotalCost}個`;
    return `・[${SLOT_LABELS[slot]}] ${mainShort}(${mainTag}) | サブ: ${subsText} → ${status}`;
  });

  const cmp = evaluation.optimalSubComparison;
  return [
    '【イカギア最安ナビ】ブキ構成ギア設計図',
    `構成名: ${build.label}`,
    `あと必要かけら: ${evaluation.totalChunksNeededSum}個${savedText}`,
    `参考比較(サブ): 今の引き継ぎ ${cmp.customRemainingSubSum}個 / ゼロから同構成 ${cmp.customFromScratchSubSum}個 / ゼロから最安分散 ${cmp.distributedFromScratchSubSum}個`,
    ...slotLines,
    shareUrl,
  ].join('\n');
}

type CompactFreeGearTuple = [
  slotIdx: 0 | 1 | 2,
  label: string,
  mainIdx: number,
  mainOwned: 0 | 1,
  sub0Idx: number,
  sub0Owned: 0 | 1,
  sub1Idx: number,
  sub1Owned: 0 | 1,
  sub2Idx: number,
  sub2Owned: 0 | 1,
  created: 0 | 1,
];

interface CompactFreeGearsPlanV1 {
  v: 1;
  g: CompactFreeGearTuple[];
}

/**
 * 「ギアを自由につくる（free_gears）」モードの完成済みリストを UTF-8安全な Base64URL へエンコードする
 * ※個人の手持ちかけら (inventory) は含めない
 */
export function encodeFreeGearsPlanToQuery(
  items: readonly CompleteFreeGearItem[],
): string {
  const tuples: CompactFreeGearTuple[] = items.slice(0, MAX_FREE_GEARS).map((item) => [
    SLOT_INDEX_MAP.get(item.slot) ?? 0,
    item.label.trim().slice(0, MAX_LABEL_LENGTH),
    ABILITY_INDEX_MAP.get(item.main) ?? 0,
    item.mainOwned ? 1 : 0,
    NORMAL_INDEX_MAP.get(item.subs[0].abilityId) ?? 0,
    item.subs[0].owned ? 1 : 0,
    NORMAL_INDEX_MAP.get(item.subs[1].abilityId) ?? 0,
    item.subs[1].owned ? 1 : 0,
    NORMAL_INDEX_MAP.get(item.subs[2].abilityId) ?? 0,
    item.subs[2].owned ? 1 : 0,
    item.created ? 1 : 0,
  ]);

  const payload: CompactFreeGearsPlanV1 = {
    v: 1,
    g: tuples,
  };

  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));
  return bytesToBase64Url(jsonBytes);
}

/**
 * URLクエリの fplan 文字列を安全にデコード・検証する
 * 不正・改ざん・破損・件数範囲外(1..20)・不明ID・部位制約違反・ability_doubler は null を返す
 */
export function decodeFreeGearsPlanFromQuery(
  encoded: string,
): CompleteFreeGearItem[] | null {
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
  if (!Array.isArray(data.g) || data.g.length < 1 || data.g.length > MAX_FREE_GEARS) {
    return null;
  }

  const decoded: CompleteFreeGearItem[] = [];

  for (let i = 0; i < data.g.length; i++) {
    const tuple = data.g[i];
    if (!Array.isArray(tuple) || tuple.length !== 11) return null;

    const [
      slotIdx,
      rawLabel,
      mainIdx,
      mainOwnedFlag,
      sub0Idx,
      sub0OwnedFlag,
      sub1Idx,
      sub1OwnedFlag,
      sub2Idx,
      sub2OwnedFlag,
      createdFlag,
    ] = tuple;

    if (slotIdx !== 0 && slotIdx !== 1 && slotIdx !== 2) return null;
    const slot = SLOTS[slotIdx];
    if (typeof rawLabel !== 'string') return null;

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
    if (createdFlag !== 0 && createdFlag !== 1) return null;

    const subPairs: [unknown, unknown][] = [
      [sub0Idx, sub0OwnedFlag],
      [sub1Idx, sub1OwnedFlag],
      [sub2Idx, sub2OwnedFlag],
    ];
    const subs: CompleteFreeGearItem['subs'] =
      [] as unknown as CompleteFreeGearItem['subs'];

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

    decoded.push({
      id: `free-${i + 1}`,
      slot,
      label: rawLabel.trim().slice(0, MAX_LABEL_LENGTH),
      main: mainMaster.id,
      mainOwned: mainOwnedFlag === 1,
      subs,
      created: createdFlag === 1,
    });
  }

  return decoded;
}

/**
 * 「ギアを自由につくる」モードの ?fplan=... 付き共有URLを生成する
 */
export function buildFreeGearsShareUrl(
  items: readonly CompleteFreeGearItem[],
  baseHref?: string,
): string {
  const encoded = encodeFreeGearsPlanToQuery(items);
  const href =
    baseHref ?? (typeof window !== 'undefined' ? window.location.href : '');
  if (!href) {
    return `?${FREE_GEARS_SHARE_QUERY_PARAM}=${encoded}`;
  }
  const url = new URL(href);
  url.searchParams.delete(LEGACY_SHARE_QUERY_PARAM);
  url.searchParams.delete(CUSTOM_SLOT_SHARE_QUERY_PARAM);
  url.searchParams.delete(MULTI_WEAPON_SHARE_QUERY_PARAM);
  url.searchParams.set(FREE_GEARS_SHARE_QUERY_PARAM, encoded);
  url.hash = '';
  return url.toString();
}

/**
 * 「ギアを自由につくる」モード用のSNS向けサマリーテキストを生成する
 */
export function buildFreeGearsShareText(
  evaluation: FreeGearsEvaluation,
  items: readonly CompleteFreeGearItem[],
  shareUrl: string,
): string {
  const savedTotal =
    evaluation.savedByOwnedSubChunksSum + evaluation.savedByOwnedMainChunksSum;
  const savedText = savedTotal > 0 ? `（所持分で${savedTotal}個お得）` : '';
  const shortageText =
    evaluation.totalShortageSum > 0
      ? `不足かけら合計: ${evaluation.totalShortageSum}個`
      : '手持ちかけらだけで完成可能！';

  const gearLines = items.map((item, idx) => {
    const ev = evaluation.items[idx];
    const displayName = getFreeGearDisplayName(item, idx);
    const mainShort = ABILITY_MAP[item.main].shortNameJa;
    const mainTag = item.mainOwned ? '所持' : '要書換';
    const subsText = item.subs
      .map((s) => `${ABILITY_MAP[s.abilityId].shortNameJa}${s.owned ? '(済)' : ''}`)
      .join('/');
    const status = item.created
      ? '作成済'
      : ev?.slotEvaluation.completed
        ? '完成済み'
        : `あと${ev?.slotEvaluation.remainingTotalCost ?? 0}個`;
    return `・[${SLOT_LABELS[item.slot]} / ${displayName}] ${mainShort}(${mainTag}) | サブ: ${subsText} → ${status}`;
  });

  return [
    '【イカギア最安ナビ】自由ギア設計図',
    `登録ギア: ${evaluation.totalGearCount}個（未作成 ${evaluation.activeGearCount} / 完了・作成済 ${evaluation.doneGearCount}）`,
    `あと必要かけら: ${evaluation.totalChunksNeededSum}個${savedText}（${shortageText}）`,
    ...gearLines,
    shareUrl,
  ].join('\n');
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
 * 「複数ブキ兼用（multi_weapon）」モードの2〜4ブキ構成を UTF-8安全な Base64URL へエンコードする
 * ※個人の手持ちかけら (inventory) は含めない
 */
export function encodeMultiWeaponPlanToQuery(
  entries: readonly CompleteMultiWeaponEntry[],
): string {
  const encodeSlot = (
    plan: CompleteCustomGearSlotPlan,
  ): CompactCustomSlotTuple => [
    ABILITY_INDEX_MAP.get(plan.main) ?? 0,
    plan.mainOwned ? 1 : 0,
    NORMAL_INDEX_MAP.get(plan.subs[0].abilityId) ?? 0,
    plan.subs[0].owned ? 1 : 0,
    NORMAL_INDEX_MAP.get(plan.subs[1].abilityId) ?? 0,
    plan.subs[1].owned ? 1 : 0,
    NORMAL_INDEX_MAP.get(plan.subs[2].abilityId) ?? 0,
    plan.subs[2].owned ? 1 : 0,
  ];

  const payload: CompactMultiWeaponPlanV1 = {
    v: 1,
    w: entries.slice(0, MAX_MULTI_WEAPONS).map((entry, idx) => ({
      l: entry.label.trim().slice(0, MAX_LABEL_LENGTH) || `ブキ #${idx + 1}`,
      ...(entry.presetId ? { p: entry.presetId } : {}),
      s: [
        encodeSlot(entry.slots.head),
        encodeSlot(entry.slots.clothing),
        encodeSlot(entry.slots.shoes),
      ],
    })),
  };

  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));
  return bytesToBase64Url(jsonBytes);
}

/**
 * URLクエリの mplan 文字列を安全にデコード・検証する
 * 不正・改ざん・破損・件数範囲外(2..4)・不明ID・部位制約違反・ability_doubler は null を返す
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
      const tuple = item.s[i];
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

      decodedSlots[slot] = {
        main: mainMaster.id,
        mainOwned: mainOwnedFlag === 1,
        subs,
      };
    }

    decoded.push({
      id: `mw-${wIdx + 1}`,
      label: item.l.trim().slice(0, MAX_LABEL_LENGTH),
      ...(typeof item.p === 'string' && item.p.length > 0 ? { presetId: item.p } : {}),
      slots: decodedSlots,
    });
  }

  return decoded;
}

/**
 * 「複数ブキ兼用」モードの ?mplan=... 付き共有URLを生成する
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
  url.searchParams.delete(FREE_GEARS_SHARE_QUERY_PARAM);
  url.searchParams.set(MULTI_WEAPON_SHARE_QUERY_PARAM, encoded);
  url.hash = '';
  return url.toString();
}

/**
 * 「複数ブキ兼用」モード用のSNS向けサマリーテキストを生成する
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
  const planLabel =
    options?.planVariant === 'strict'
      ? '理想そのまま（妥協ゼロ）'
      : '使い回し優先（おすすめ）';

  const gearById = new Map(result.physicalGears.map((g) => [g.id, g]));
  const orderedGears =
    options?.roadmap && options.roadmap.length === result.physicalGears.length
      ? options.roadmap
          .map((step) => ({ step, gear: gearById.get(step.gearId) }))
          .filter(
            (x): x is { step: CraftingRoadmapStep; gear: (typeof result.physicalGears)[number] } =>
              x.gear !== undefined,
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
    const roleTag = gear.isShared
      ? `${gear.usedByWeaponIds.length}ブキ兼用`
      : '専用';
    return `・STEP ${step.stepNumber} [${SLOT_LABELS[gear.slot]} / ${roleTag}] ${mainShort} | サブ: ${subsText}（${gear.usedByWeaponLabels.join('・')} / ${gear.totalChunkCost}個）`;
  });

  const adjustmentLines =
    result.appliedAdjustments.length > 0
      ? [
          '自動調整:',
          ...result.appliedAdjustments.map((adj) => `  - ${adj.summaryText}`),
        ]
      : [];

  return [
    `【イカギア最安ナビ】複数ブキ兼用ギア設計図（${planLabel}）`,
    `対象ブキ: ${weaponNames}`,
    `作るギア数: ${result.totalPhysicalGearCount}個（個別${result.individualGearCount}個から-${result.savedGearCount}個削減）`,
    `必要かけら合計: ${result.totalChunksNeededSum}個（個別作成より-${result.savedChunksVsRaw}個節約）`,
    ...adjustmentLines,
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
