import { ABILITY_MAP, NORMAL_ABILITY_IDS } from '../../data';
import type {
  AbilityId,
  BlueprintSubSlotState,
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
  autoCreatedFromBlueprint?: boolean;
  preferredGearKey?: string;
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
    ...(params.autoCreatedFromBlueprint
      ? { autoCreatedFromBlueprint: true }
      : {}),
    ...(params.preferredGearKey
      ? { preferredGearKey: params.preferredGearKey }
      : {}),
  };
}

/**
 * 既存持ってるギアをディープコピー更新する（手動編集・作った！確定時は自動作成フラグを解除）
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
    id: item.id,
    slot: nextSlot,
    label: sanitizeOwnedGearLabel(
      patch.label ?? item.label,
      nextMain,
      nextSlot,
    ),
    main: nextMain,
    subs: nextSubs,
    createdAt: item.createdAt,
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
        id: item.id,
        slot: item.slot,
        label: sanitizeOwnedGearLabel(item.label, item.main, item.slot),
        main: item.main,
        subs: [item.subs[0], item.subs[1], item.subs[2]],
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        ...(typeof item.autoCreatedFromBlueprint === 'boolean'
          ? { autoCreatedFromBlueprint: item.autoCreatedFromBlueprint }
          : {}),
        ...(typeof item.preferredGearKey === 'string' &&
        item.preferredGearKey.length > 0
          ? { preferredGearKey: item.preferredGearKey }
          : {}),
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
    ...(item.preferredGearKey
      ? { preferredGearKey: item.preferredGearKey }
      : {}),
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

function buildAutoOwnedGearLabel(
  physicalGear: Pick<
    SharedPhysicalGearPlan,
    'slot' | 'main' | 'isShared' | 'usedByWeaponLabels'
  >,
): string {
  const mainShort = ABILITY_MAP[physicalGear.main]?.shortNameJa ?? '';
  const shortWeapons = physicalGear.usedByWeaponLabels
    .slice(0, 2)
    .map(shortenWeaponLabelForOwnedGear)
    .filter((s) => s.length > 0);

  return physicalGear.isShared
    ? `兼用(${shortWeapons.join('・')}) ${mainShort}`
    : shortWeapons.length > 0
      ? `${shortWeapons[0]} ${mainShort}`
      : `${SLOT_LABELS_JA[physicalGear.slot]}（${mainShort}）`;
}

/**
 * 物理ギアの構成から決定論的な親和キーを生成する（同(slot,main)タイブレーク用）
 */
export function buildPhysicalGearKey(
  gear: Pick<SharedPhysicalGearPlan, 'slot' | 'main' | 'subs'>,
): string {
  const sortedSubs = [...gear.subs].sort(
    (a, b) => (NORMAL_INDEX_MAP.get(a) ?? 0) - (NORMAL_INDEX_MAP.get(b) ?? 0),
  );
  return `${gear.slot}|${gear.main}|${sortedSubs.join(',')}`;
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

  const created = createOwnedGearItem({
    slot: physicalGear.slot,
    label: buildAutoOwnedGearLabel(physicalGear),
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

/**
 * 設計図ギアカードのサブ3枠それぞれの所持状態と次かけら増分コスト（10/20/30または0）を算出する純粋関数
 * - 同じパワーが複数ある場合は左のスロットから順に keptSubs の個数ぶん isOwned: true に割り当てる
 * - 未所持枠の incrementalChunkCost はスプラ3実機仕様どおり「そのスロットまでの通算登場回数 × 10」
 */
export function buildBlueprintSubSlotStates(
  physicalGear: Pick<SharedPhysicalGearPlan, 'subs' | 'ownedGearMatch'>,
): [BlueprintSubSlotState, BlueprintSubSlotState, BlueprintSubSlotState] {
  const keptRemaining = new Map<NormalAbilityId, number>();
  for (const k of physicalGear.ownedGearMatch?.keptSubs ?? []) {
    keptRemaining.set(k, (keptRemaining.get(k) ?? 0) + 1);
  }

  const seenCount = new Map<NormalAbilityId, number>();
  const states: BlueprintSubSlotState[] = [];

  for (let i = 0; i < 3; i++) {
    const abilityId = physicalGear.subs[i];
    const seen = (seenCount.get(abilityId) ?? 0) + 1;
    seenCount.set(abilityId, seen);

    const rem = keptRemaining.get(abilityId) ?? 0;
    if (rem > 0) {
      keptRemaining.set(abilityId, rem - 1);
      states.push({
        index: i as 0 | 1 | 2,
        abilityId,
        isOwned: true,
        incrementalChunkCost: 0,
      });
    } else {
      states.push({
        index: i as 0 | 1 | 2,
        abilityId,
        isOwned: false,
        incrementalChunkCost: seen * 10,
      });
    }
  }

  return states as [
    BlueprintSubSlotState,
    BlueprintSubSlotState,
    BlueprintSubSlotState,
  ];
}

export interface ToggleBlueprintSubResult {
  ok: boolean;
  items: OwnedGearItem[];
  action?: 'marked_owned' | 'unmarked_owned';
  abilityId?: NormalAbilityId;
  completedGear?: boolean;
  error?: string;
}

function doesOwnedSubsCoverGear(
  ownedSubs: readonly [
    NormalAbilityId | null,
    NormalAbilityId | null,
    NormalAbilityId | null,
  ],
  targetSubs: readonly [NormalAbilityId, NormalAbilityId, NormalAbilityId],
): boolean {
  const counts = new Map<NormalAbilityId, number>();
  for (const s of ownedSubs) {
    if (s !== null) {
      counts.set(s, (counts.get(s) ?? 0) + 1);
    }
  }
  for (const t of targetSubs) {
    const c = counts.get(t) ?? 0;
    if (c <= 0) return false;
    counts.set(t, c - 1);
  }
  return true;
}

/**
 * 設計図ギアカードのサブ枠タップによる所持済 ON/OFF トグル純粋関数
 * - 未所持→所持済：紐付き手持ちギアがあれば空枠（なければ不要サブ枠）へ追加。未紐付きなら autoCreatedFromBlueprint: true で新規作成。
 * - 所持済→未所持：該当手持ちギアの後ろ側の一致枠を null へ戻し、autoCreatedFromBlueprint かつ全枠 null になったら自動削除。
 */
export function toggleBlueprintSubOwnedInBox(
  ownedGearBox: readonly OwnedGearItem[],
  physicalGear: SharedPhysicalGearPlan,
  subIndex: 0 | 1 | 2,
  now: number = Date.now(),
): ToggleBlueprintSubResult {
  const slotStates = buildBlueprintSubSlotStates(physicalGear);
  const slotState = slotStates[subIndex];
  const targetAbility = slotState.abilityId;
  const matchedId = physicalGear.ownedGearMatch?.ownedGearId;

  // ケースA：未所持 → 所持済ON
  if (!slotState.isOwned) {
    if (matchedId) {
      const existingIdx = ownedGearBox.findIndex((item) => item.id === matchedId);
      if (existingIdx !== -1) {
        const existing = ownedGearBox[existingIdx];
        const nextSubs: OwnedGearItem['subs'] = [
          existing.subs[0],
          existing.subs[1],
          existing.subs[2],
        ];

        // ① 最初の空枠 (null) に入れる
        const emptyIdx = nextSubs.findIndex((s) => s === null);
        if (emptyIdx !== -1) {
          nextSubs[emptyIdx] = targetAbility;
        } else {
          // ② 空枠がなければ keptSubs に含まれない不要サブ枠を1つ上書き
          const keptBudget = new Map<NormalAbilityId, number>();
          for (const k of physicalGear.ownedGearMatch?.keptSubs ?? []) {
            keptBudget.set(k, (keptBudget.get(k) ?? 0) + 1);
          }
          let replaceIdx = -1;
          for (let i = 0; i < 3; i++) {
            const sub = nextSubs[i];
            if (sub === null) {
              replaceIdx = i;
              break;
            }
            const budget = keptBudget.get(sub) ?? 0;
            if (budget > 0) {
              keptBudget.set(sub, budget - 1);
            } else {
              replaceIdx = i;
              break;
            }
          }
          if (replaceIdx !== -1) {
            nextSubs[replaceIdx] = targetAbility;
          }
        }

        const updated: OwnedGearItem = {
          ...existing,
          subs: nextSubs,
          updatedAt: now,
          ...(existing.autoCreatedFromBlueprint
            ? { preferredGearKey: buildPhysicalGearKey(physicalGear) }
            : {}),
        };
        const nextItems = ownedGearBox.map((item, idx) =>
          idx === existingIdx ? updated : item,
        );
        return {
          ok: true,
          items: nextItems,
          action: 'marked_owned',
          abilityId: targetAbility,
          completedGear: doesOwnedSubsCoverGear(nextSubs, physicalGear.subs),
        };
      }
    }

    // 新規自動作成
    if (ownedGearBox.length >= MAX_OWNED_GEARS) {
      return {
        ok: false,
        items: [...ownedGearBox],
        error: `持ってるギアは最大${MAX_OWNED_GEARS}着まで登録できます。不要なギアを削除してからお試しください。`,
      };
    }

    const created = createOwnedGearItem({
      slot: physicalGear.slot,
      label: buildAutoOwnedGearLabel(physicalGear),
      main: physicalGear.main,
      subs: [targetAbility, null, null],
      existingIds: ownedGearBox.map((item) => item.id),
      now,
      autoCreatedFromBlueprint: true,
      preferredGearKey: buildPhysicalGearKey(physicalGear),
    });

    return {
      ok: true,
      items: [created, ...ownedGearBox],
      action: 'marked_owned',
      abilityId: targetAbility,
      completedGear: false,
    };
  }

  // ケースB：所持済 → 未所持OFF（解除）
  if (!matchedId) {
    return {
      ok: false,
      items: [...ownedGearBox],
      error: '対象の持ってるギアが見つかりませんでした。',
    };
  }

  const existingIdx = ownedGearBox.findIndex((item) => item.id === matchedId);
  if (existingIdx === -1) {
    return {
      ok: false,
      items: [...ownedGearBox],
      error: '対象の持ってるギアが見つかりませんでした。',
    };
  }

  const existing = ownedGearBox[existingIdx];
  const nextSubs: OwnedGearItem['subs'] = [
    existing.subs[0],
    existing.subs[1],
    existing.subs[2],
  ];

  // 後ろ側の一致枠から null に戻す
  for (let i = 2; i >= 0; i--) {
    if (nextSubs[i] === targetAbility) {
      nextSubs[i] = null;
      break;
    }
  }

  const allEmpty = nextSubs.every((s) => s === null);
  if (allEmpty && existing.autoCreatedFromBlueprint === true) {
    const nextItems = ownedGearBox.filter((_, idx) => idx !== existingIdx);
    return {
      ok: true,
      items: nextItems,
      action: 'unmarked_owned',
      abilityId: targetAbility,
      completedGear: false,
    };
  }

  const updated: OwnedGearItem = {
    ...existing,
    subs: nextSubs,
    updatedAt: now,
  };
  const nextItems = ownedGearBox.map((item, idx) =>
    idx === existingIdx ? updated : item,
  );
  return {
    ok: true,
    items: nextItems,
    action: 'unmarked_owned',
    abilityId: targetAbility,
    completedGear: false,
  };
}
