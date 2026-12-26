import { ABILITIES, ABILITY_MAP, NORMAL_ABILITY_IDS } from '../../data';
import type {
  AbilityId,
  GearSlot,
  MainCostMode,
  NormalAbilityId,
  OptimizationResult,
} from '../../types/gear';
import type { EditableWeaponTarget } from './useGearPlanState';

export const SHARE_QUERY_PARAM = 'plan';

const MAX_ENCODED_LENGTH = 4096;
const MAX_LABEL_LENGTH = 40;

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

type CompactTargetTuple = [
  label: string,
  presetId: string,
  headIdx: number,
  clothingIdx: number,
  shoesIdx: number,
  subs: [number, number][],
];

interface CompactSharedPlanV1 {
  v: 1;
  m: 0 | 1;
  t: CompactTargetTuple[];
}

export interface SharedPlanPayload {
  targets: EditableWeaponTarget[];
  mainCostMode: MainCostMode;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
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

/**
 * 現在の targets (1〜3ブキ) と mainCostMode を UTF-8安全な Base64URL 文字列へエンコードする
 * ※手持ちかけら・作成済みチェック等の個人進捗は含めない
 */
export function encodePlanToQuery(
  targets: readonly EditableWeaponTarget[],
  mainCostMode: MainCostMode,
): string {
  const compactTargets: CompactTargetTuple[] = targets.slice(0, 3).map((target) => {
    const headIdx = ABILITY_INDEX_MAP.get(target.main.head) ?? 0;
    const clothingIdx = ABILITY_INDEX_MAP.get(target.main.clothing) ?? 0;
    const shoesIdx = ABILITY_INDEX_MAP.get(target.main.shoes) ?? 0;

    const subs: [number, number][] = [];
    for (const normalId of NORMAL_ABILITY_IDS) {
      const count = target.subCounts[normalId] ?? 0;
      if (count > 0) {
        subs.push([NORMAL_INDEX_MAP.get(normalId)!, count]);
      }
    }

    return [
      target.label.slice(0, MAX_LABEL_LENGTH),
      target.presetId,
      headIdx,
      clothingIdx,
      shoesIdx,
      subs,
    ];
  });

  const payload: CompactSharedPlanV1 = {
    v: 1,
    m: mainCostMode === 'rewrite_all' ? 1 : 0,
    t: compactTargets,
  };

  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));
  return bytesToBase64Url(jsonBytes);
}

/**
 * URLクエリの plan 文字列を安全にデコード・検証する
 * 不正・改ざん・破損・不明ID・部位制約違反・サブ合計!=9 の場合は例外を投げず null を返す
 */
export function decodePlanFromQuery(encoded: string): SharedPlanPayload | null {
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
  if (data.m !== 0 && data.m !== 1) return null;
  if (!Array.isArray(data.t) || data.t.length < 1 || data.t.length > 3) return null;

  const targets: EditableWeaponTarget[] = [];

  for (let i = 0; i < data.t.length; i++) {
    const tuple = data.t[i];
    if (!Array.isArray(tuple) || tuple.length !== 6) return null;

    const [rawLabel, rawPresetId, headIdx, clothingIdx, shoesIdx, rawSubs] = tuple;
    if (typeof rawLabel !== 'string' || rawLabel.trim().length === 0) return null;
    if (typeof rawPresetId !== 'string') return null;
    if (
      typeof headIdx !== 'number' ||
      typeof clothingIdx !== 'number' ||
      typeof shoesIdx !== 'number' ||
      !Number.isInteger(headIdx) ||
      !Number.isInteger(clothingIdx) ||
      !Number.isInteger(shoesIdx)
    ) {
      return null;
    }

    const headMaster = ABILITIES[headIdx];
    const clothingMaster = ABILITIES[clothingIdx];
    const shoesMaster = ABILITIES[shoesIdx];
    if (!headMaster || !clothingMaster || !shoesMaster) return null;

    // 部位制約および ability_doubler 除外チェック
    const slotChecks: [GearSlot, typeof headMaster][] = [
      ['head', headMaster],
      ['clothing', clothingMaster],
      ['shoes', shoesMaster],
    ];
    for (const [slot, master] of slotChecks) {
      if (master.id === 'ability_doubler') return null;
      if (master.allowedSlot !== 'any' && master.allowedSlot !== slot) return null;
    }

    if (!Array.isArray(rawSubs)) return null;
    const subCounts: Partial<Record<NormalAbilityId, number>> = {};
    const seenSubIndices = new Set<number>();
    let subTotal = 0;

    for (const pair of rawSubs) {
      if (!Array.isArray(pair) || pair.length !== 2) return null;
      const [subIdx, count] = pair;
      if (
        typeof subIdx !== 'number' ||
        !Number.isInteger(subIdx) ||
        subIdx < 0 ||
        subIdx >= NORMAL_ABILITY_IDS.length
      ) {
        return null;
      }
      if (seenSubIndices.has(subIdx)) return null;
      if (typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > 9) {
        return null;
      }
      seenSubIndices.add(subIdx);
      subCounts[NORMAL_ABILITY_IDS[subIdx]] = count;
      subTotal += count;
    }

    if (subTotal !== 9) return null;

    targets.push({
      instanceId: `target-${i + 1}`,
      label: rawLabel.trim().slice(0, MAX_LABEL_LENGTH),
      presetId: rawPresetId,
      main: {
        head: headMaster.id,
        clothing: clothingMaster.id,
        shoes: shoesMaster.id,
      },
      subCounts,
    });
  }

  return {
    targets,
    mainCostMode: data.m === 1 ? 'rewrite_all' : 'shop_or_gesotown',
  };
}

/**
 * 現在のURLをベースに ?plan=... 付きの共有URLを組み立てる
 */
export function buildShareUrl(
  targets: readonly EditableWeaponTarget[],
  mainCostMode: MainCostMode,
  baseHref?: string,
): string {
  const encoded = encodePlanToQuery(targets, mainCostMode);
  const href =
    baseHref ?? (typeof window !== 'undefined' ? window.location.href : '');
  if (!href) {
    return `?${SHARE_QUERY_PARAM}=${encoded}`;
  }
  const url = new URL(href);
  url.searchParams.set(SHARE_QUERY_PARAM, encoded);
  url.hash = '';
  return url.toString();
}

/**
 * SNS（X / LINE / Discord等）にそのまま貼れる設計図サマリーテキストを生成する
 */
export function buildBlueprintShareText(
  result: OptimizationResult,
  targets: readonly EditableWeaponTarget[],
  mainCostMode: MainCostMode,
  shareUrl: string,
): string {
  const labelMap = new Map(targets.map((t) => [t.instanceId, t.label]));
  const weaponLine = targets.map((t) => t.label).join(' / ');
  const naiveGearCount = targets.length * 3;
  const gearCountText =
    targets.length >= 2 && result.totalGearCount < naiveGearCount
      ? `${result.totalGearCount}個（${naiveGearCount}個→${result.totalGearCount}個に圧縮）`
      : `${result.totalGearCount}個`;

  const savingsParts: string[] = [];
  if (result.savedVsUniform > 0) {
    savingsParts.push(`統一配置より-${result.savedVsUniform}個`);
  }
  if (targets.length >= 2 && result.savedVsNoSharing > 0) {
    savingsParts.push(`ブキ別々より-${result.savedVsNoSharing}個`);
  }
  const savingsSuffix =
    savingsParts.length > 0 ? `（${savingsParts.join('・')}）` : '';

  const modeLabel =
    mainCostMode === 'rewrite_all' ? 'メイン書換あり' : 'お店/ゲソタウン購入前提';

  const gearLines = result.gears.map((gear) => {
    const slotLabel = SLOT_LABELS[gear.slot];
    const mainShort = ABILITY_MAP[gear.main].shortNameJa;
    const subsText = gear.subs.map((s) => ABILITY_MAP[s].shortNameJa).join('/');
    const sharedTag =
      gear.usedByWeapons.length >= 2
        ? ` ★${gear.usedByWeapons.length}ブキ兼用(${gear.usedByWeapons
            .map((id) => labelMap.get(id) ?? id)
            .join('&')})`
        : '';
    return `・[${slotLabel}${sharedTag}] ${mainShort} | サブ: ${subsText} (${gear.subChunkCost}個)`;
  });

  return [
    '【イカギア最安ナビ】ギア設計図',
    `対象ブキ: ${weaponLine}（${modeLabel}）`,
    `作成ギア: ${gearCountText} / 必要かけら: ${result.totalChunksNeededSum}個${savingsSuffix}`,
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
