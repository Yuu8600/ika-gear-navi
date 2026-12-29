import { ABILITY_MAP, NORMAL_ABILITY_IDS } from '../../data';
import type {
  AbilityId,
  FreeGearItem,
  GearSlot,
  NormalAbilityId,
  OwnedGearCandidate,
  OwnedGearItem,
} from '../../types/gear';
import { getFreeGearDisplayName } from './freeGearCost';

export const OWNED_GEARS_STORAGE_KEY = 'ika-gear-navi:owned-gears:v1';
export const MAX_OWNED_GEARS = 30;
export const MAX_OWNED_GEAR_LABEL_LENGTH = 30;

const SLOTS: readonly GearSlot[] = ['head', 'clothing', 'shoes'];
const SLOT_SET = new Set<string>(SLOTS);
const NORMAL_ID_SET = new Set<string>(NORMAL_ABILITY_IDS);
const NORMAL_INDEX_MAP = new Map<NormalAbilityId, number>(
  NORMAL_ABILITY_IDS.map((id, idx) => [id, idx]),
);

const SLOT_LABELS_JA: Record<GearSlot, string> = {
  head: 'アタマ',
  clothing: 'フク',
  shoes: 'クツ',
};

function isValidMainForSlot(slot: GearSlot, main: unknown): main is AbilityId {
  if (typeof main !== 'string') return false;
  const master = ABILITY_MAP[main as AbilityId];
  if (!master || main === 'ability_doubler') return false;
  return master.allowedSlot === 'any' || master.allowedSlot === slot;
}

/**
 * 手持ちギアのラベルをトリム＆30文字制限し、空なら「部位（メイン略称）」を自動付与する
 */
export function sanitizeOwnedGearLabel(
  raw: string,
  main: AbilityId,
  slot: GearSlot,
): string {
  const trimmed = raw.trim().slice(0, MAX_OWNED_GEAR_LABEL_LENGTH);
  if (trimmed.length > 0) return trimmed;
  const mainShort = ABILITY_MAP[main]?.shortNameJa ?? '';
  return `${SLOT_LABELS_JA[slot]}（${mainShort}）`.slice(
    0,
    MAX_OWNED_GEAR_LABEL_LENGTH,
  );
}

export function generateOwnedGearId(
  existingIds: Iterable<string>,
  now: number = Date.now(),
): string {
  const used = new Set(existingIds);
  let seq = 1;
  while (used.has(`owned-${now}-${seq}`)) {
    seq++;
  }
  return `owned-${now}-${seq}`;
}

/**
 * 新規手持ちギアをディープコピー生成する
 */
export function createOwnedGearItem(params: {
  slot: GearSlot;
  label: string;
  main: AbilityId;
  subs: readonly [
    NormalAbilityId | null,
    NormalAbilityId | null,
    NormalAbilityId | null,
  ];
  existingIds?: Iterable<string>;
  now?: number;
}): OwnedGearItem {
  if (!isValidMainForSlot(params.slot, params.main)) {
    throw new Error(
      `部位 ${params.slot} に対して無効なメインギアパワーです: ${params.main}`,
    );
  }
  const ts = params.now ?? Date.now();
  return {
    id: generateOwnedGearId(params.existingIds ?? [], ts),
    slot: params.slot,
    label: sanitizeOwnedGearLabel(params.label, params.main, params.slot),
    main: params.main,
    subs: [params.subs[0], params.subs[1], params.subs[2]],
    createdAt: ts,
    updatedAt: ts,
  };
}

/**
 * 既存手持ちギアをディープコピー更新する
 */
export function updateOwnedGearItem(
  item: OwnedGearItem,
  patch: {
    slot?: GearSlot;
    label?: string;
    main?: AbilityId;
    subs?: readonly [
      NormalAbilityId | null,
      NormalAbilityId | null,
      NormalAbilityId | null,
    ];
  },
  now: number = Date.now(),
): OwnedGearItem {
  const nextSlot = patch.slot ?? item.slot;
  const nextMain = patch.main ?? item.main;
  if (!isValidMainForSlot(nextSlot, nextMain)) {
    throw new Error(
      `部位 ${nextSlot} に対して無効なメインギアパワーです: ${nextMain}`,
    );
  }
  const nextSubs: OwnedGearItem['subs'] = patch.subs
    ? [patch.subs[0], patch.subs[1], patch.subs[2]]
    : [item.subs[0], item.subs[1], item.subs[2]];

  return {
    ...item,
    slot: nextSlot,
    label: sanitizeOwnedGearLabel(
      patch.label ?? item.label,
      nextMain,
      nextSlot,
    ),
    main: nextMain,
    subs: nextSubs,
    updatedAt: now,
  };
}

/**
 * 既存手持ちギアを複製する
 */
export function duplicateOwnedGearItem(
  item: OwnedGearItem,
  existingIds: Iterable<string> = [],
  now: number = Date.now(),
): OwnedGearItem {
  const suffix = ' コピー';
  const maxHead = Math.max(1, MAX_OWNED_GEAR_LABEL_LENGTH - suffix.length);
  const copyLabel = `${item.label.trim().slice(0, maxHead)}${suffix}`;
  return createOwnedGearItem({
    slot: item.slot,
    label: copyLabel,
    main: item.main,
    subs: item.subs,
    existingIds,
    now,
  });
}

function isValidOwnedGearItem(raw: unknown): raw is OwnedGearItem {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || obj.id.trim() === '') return false;
  if (typeof obj.slot !== 'string' || !SLOT_SET.has(obj.slot)) return false;
  const slot = obj.slot as GearSlot;
  if (typeof obj.label !== 'string') return false;
  if (!isValidMainForSlot(slot, obj.main)) return false;
  if (!Array.isArray(obj.subs) || obj.subs.length !== 3) return false;
  for (const s of obj.subs) {
    if (s !== null && (typeof s !== 'string' || !NORMAL_ID_SET.has(s))) {
      return false;
    }
  }
  if (typeof obj.createdAt !== 'number' || !Number.isFinite(obj.createdAt)) {
    return false;
  }
  if (typeof obj.updatedAt !== 'number' || !Number.isFinite(obj.updatedAt)) {
    return false;
  }
  return true;
}

/**
 * LocalStorage から手持ちギアボックスを安全に読み込む（破損・不正エントリは個別スキップ）
 */
export function loadOwnedGearsFromStorage(): OwnedGearItem[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(OWNED_GEARS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const valid: OwnedGearItem[] = [];
    const seenIds = new Set<string>();
    for (const item of parsed) {
      if (valid.length >= MAX_OWNED_GEARS) break;
      if (!isValidOwnedGearItem(item)) continue;
      if (seenIds.has(item.id)) continue;
      seenIds.add(item.id);
      valid.push({
        ...item,
        label: sanitizeOwnedGearLabel(item.label, item.main, item.slot),
        subs: [item.subs[0], item.subs[1], item.subs[2]],
      });
    }
    return valid;
  } catch {
    return [];
  }
}

/**
 * 手持ちギアボックスを LocalStorage へ保存する（容量超過等の例外も安全に返却）
 */
export function saveOwnedGearsToStorage(
  items: readonly OwnedGearItem[],
): { ok: boolean; error?: string } {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ok: true };
    }
    window.localStorage.setItem(
      OWNED_GEARS_STORAGE_KEY,
      JSON.stringify(items.slice(0, MAX_OWNED_GEARS)),
    );
    return { ok: true };
  } catch {
    return {
      ok: false,
      error:
        'ブラウザの保存領域に書き込めませんでした（ストレージ容量またはプライベートモード設定をご確認ください）。',
    };
  }
}

function buildDedupeSignature(
  slot: GearSlot,
  main: AbilityId,
  label: string,
  subs: readonly [
    NormalAbilityId | null,
    NormalAbilityId | null,
    NormalAbilityId | null,
  ],
): string {
  const nonNullSorted = subs
    .filter((s): s is NormalAbilityId => s !== null)
    .sort(
      (a, b) => (NORMAL_INDEX_MAP.get(a) ?? 0) - (NORMAL_INDEX_MAP.get(b) ?? 0),
    );
  return `${slot}|${main}|${label.trim()}|${nonNullSorted.join(',')}`;
}

/**
 * 手動登録の「手持ちギアボックス」と、「自由ギア」で作成済み（created: true）チェック済みのギアを
 * 重複排除して自動合算し、最適化エンジンへ渡す統合手持ち候補プールを生成する
 */
export function buildEffectiveOwnedGearPool(
  ownedGearBox: readonly OwnedGearItem[],
  freeGears: readonly FreeGearItem[],
): OwnedGearCandidate[] {
  const pool: OwnedGearCandidate[] = [];
  const seenSignatures = new Set<string>();

  for (const item of ownedGearBox) {
    const sig = buildDedupeSignature(item.slot, item.main, item.label, item.subs);
    seenSignatures.add(sig);
    pool.push({
      id: item.id,
      slot: item.slot,
      label: item.label,
      main: item.main,
      subs: [item.subs[0], item.subs[1], item.subs[2]],
      source: 'owned_box',
    });
  }

  for (let i = 0; i < freeGears.length; i++) {
    const fg = freeGears[i];
    if (!fg.created || fg.main === null) continue;
    if (!isValidMainForSlot(fg.slot, fg.main)) continue;

    const label = getFreeGearDisplayName(fg, i);
    const subs: OwnedGearCandidate['subs'] = [
      fg.subs[0].abilityId,
      fg.subs[1].abilityId,
      fg.subs[2].abilityId,
    ];
    const sig = buildDedupeSignature(fg.slot, fg.main, label, subs);
    if (seenSignatures.has(sig)) continue;
    seenSignatures.add(sig);

    pool.push({
      id: `free:${fg.id}`,
      slot: fg.slot,
      label,
      main: fg.main,
      subs,
      source: 'free_gear_created',
    });
  }

  return pool;
}
