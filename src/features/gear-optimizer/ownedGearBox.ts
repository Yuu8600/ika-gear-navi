import { ABILITY_MAP, NORMAL_ABILITY_IDS } from '../../data';
import type {
  AbilityId,
  GearSlot,
  NormalAbilityId,
  OwnedGearCandidate,
  OwnedGearItem,
  SharedPhysicalGearPlan,
} from '../../types/gear';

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
 * 持ってるギアのラベルをトリム＆30文字制限し、空なら「部位（メイン略称）」を自動付与する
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
 * 新規持ってるギアをディープコピー生成する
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
 * 既存持ってるギアをディープコピー更新する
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
 * 既存持ってるギアを複製する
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
 * LocalStorage から持ってるギア一覧を安全に読み込む（破損・不正エントリは個別スキップ）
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
 * 持ってるギア一覧を LocalStorage へ保存する（容量超過等の例外も安全に返却）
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

/**
 * 持ってるギア一覧を最適化エンジン用の候補配列へ変換する（単一ソース）
 */
export function ownedGearBoxToCandidates(
  ownedGearBox: readonly OwnedGearItem[],
): OwnedGearCandidate[] {
  return ownedGearBox.map((item) => ({
    id: item.id,
    slot: item.slot,
    label: item.label,
    main: item.main,
    subs: [item.subs[0], item.subs[1], item.subs[2]],
  }));
}

/**
 * 重複判定用の決定論的署名を生成（マイグレーション時の重複排除にも使用）
 */
export function buildOwnedGearDedupeSignature(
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

function shortenWeaponLabelForOwnedGear(label: string): string {
  const trimmed = label.trim();
  if (trimmed.length <= 6) return trimmed;
  return trimmed.slice(0, 6);
}

/**
 * 設計図の「作った！」ボタン用純粋ヘルパー
 * - 一部上書きギア（ownedGearMatch が存在し ownedGearBox 内に該当IDあり）：既存エントリの subs を完成状態へ更新（重複登録しない）
 * - 新規ギア：上限30着未満であれば自動ラベルを付けて先頭へ新規追加
 */
export function applyCraftedGearToOwnedBox(
  ownedGearBox: readonly OwnedGearItem[],
  physicalGear: SharedPhysicalGearPlan,
  now: number = Date.now(),
): {
  ok: boolean;
  items: OwnedGearItem[];
  item?: OwnedGearItem;
  action?: 'created' | 'updated';
  error?: string;
} {
  const matchedId = physicalGear.ownedGearMatch?.ownedGearId;
  if (matchedId) {
    const existingIdx = ownedGearBox.findIndex((item) => item.id === matchedId);
    if (existingIdx !== -1) {
      const updated = updateOwnedGearItem(
        ownedGearBox[existingIdx],
        {
          subs: [
            physicalGear.subs[0],
            physicalGear.subs[1],
            physicalGear.subs[2],
          ],
        },
        now,
      );
      const nextItems = ownedGearBox.map((item, idx) =>
        idx === existingIdx ? updated : item,
      );
      return {
        ok: true,
        items: nextItems,
        item: updated,
        action: 'updated',
      };
    }
  }

  if (ownedGearBox.length >= MAX_OWNED_GEARS) {
    return {
      ok: false,
      items: [...ownedGearBox],
      error: `持ってるギアの登録上限（${MAX_OWNED_GEARS}着）に達しています。不要なギアを削除してから登録してください。`,
    };
  }

  const mainShort = ABILITY_MAP[physicalGear.main]?.shortNameJa ?? '';
  const shortWeapons = physicalGear.usedByWeaponLabels
    .slice(0, 2)
    .map(shortenWeaponLabelForOwnedGear)
    .filter((s) => s.length > 0);

  const autoLabel = physicalGear.isShared
    ? `兼用(${shortWeapons.join('・')}) ${mainShort}`
    : shortWeapons.length > 0
      ? `${shortWeapons[0]} ${mainShort}`
      : `${SLOT_LABELS_JA[physicalGear.slot]}（${mainShort}）`;

  const created = createOwnedGearItem({
    slot: physicalGear.slot,
    label: autoLabel,
    main: physicalGear.main,
    subs: [physicalGear.subs[0], physicalGear.subs[1], physicalGear.subs[2]],
    existingIds: ownedGearBox.map((item) => item.id),
    now,
  });

  return {
    ok: true,
    items: [created, ...ownedGearBox],
    item: created,
    action: 'created',
  };
}
