import { ABILITY_MAP, NORMAL_ABILITY_IDS } from '../../data';
import type {
  AbilityId,
  CustomGearSlotPlan,
  CustomSlotBuildTarget,
  GearSlot,
  MultiWeaponEntry,
  SavedBuildEntry,
} from '../../types/gear';

export const SAVED_BUILDS_STORAGE_KEY = 'ika-gear-navi:saved-builds:v1';
export const MAX_SAVED_BUILDS = 30;
export const MAX_SAVED_BUILD_NAME_LENGTH = 40;
const MAX_WEAPONS_PER_SAVED_BUILD = 4;

const SLOTS: readonly GearSlot[] = ['head', 'clothing', 'shoes'];
const NORMAL_ID_SET = new Set<string>(NORMAL_ABILITY_IDS);

function cloneSlotPlan(plan: CustomGearSlotPlan): CustomGearSlotPlan {
  return {
    main: plan.main,
    mainOwned: plan.mainOwned,
    subs: [
      { ...plan.subs[0] },
      { ...plan.subs[1] },
      { ...plan.subs[2] },
    ],
  };
}

export function cloneWeaponEntry(entry: MultiWeaponEntry): MultiWeaponEntry {
  return {
    id: entry.id,
    label: entry.label,
    ...(entry.presetId !== undefined ? { presetId: entry.presetId } : {}),
    ...(entry.sourceSavedBuildId !== undefined
      ? { sourceSavedBuildId: entry.sourceSavedBuildId }
      : {}),
    slots: {
      head: cloneSlotPlan(entry.slots.head),
      clothing: cloneSlotPlan(entry.slots.clothing),
      shoes: cloneSlotPlan(entry.slots.shoes),
    },
  };
}

export function cloneWeaponEntries(
  entries: readonly MultiWeaponEntry[],
): MultiWeaponEntry[] {
  return entries.map(cloneWeaponEntry);
}

/**
 * 構成名をトリム・最大40文字制限し、空文字ならフォールバック名を返す
 */
export function sanitizeSavedBuildName(raw: string, fallback: string): string {
  const trimmed = raw.trim().slice(0, MAX_SAVED_BUILD_NAME_LENGTH);
  if (trimmed.length > 0) return trimmed;
  const fb = fallback.trim().slice(0, MAX_SAVED_BUILD_NAME_LENGTH);
  return fb.length > 0 ? fb : 'マイ構成';
}

/**
 * 保存モーダル初期表示用のデフォルト構成名を提案する（1〜4ブキセット対応）
 */
export function getDefaultSaveName(weapons: readonly MultiWeaponEntry[]): string {
  if (weapons.length === 0) return 'マイ構成';
  if (weapons.length === 1) {
    const label = weapons[0].label.trim().slice(0, MAX_SAVED_BUILD_NAME_LENGTH);
    return label.length > 0 ? label : 'マイブキ構成';
  }
  const names = weapons
    .map((w, idx) => w.label.trim() || `ブキ${idx + 1}`)
    .join('＋');
  return names.slice(0, MAX_SAVED_BUILD_NAME_LENGTH);
}

export function generateSavedBuildId(
  existingIds: Iterable<string>,
  now: number = Date.now(),
): string {
  const used = new Set(existingIds);
  let seq = 1;
  while (used.has(`saved-${now}-${seq}`)) {
    seq++;
  }
  return `saved-${now}-${seq}`;
}

export function createSavedBuildEntry(params: {
  name: string;
  weapons: readonly MultiWeaponEntry[];
  existingIds?: Iterable<string>;
  now?: number;
}): SavedBuildEntry {
  const now = params.now ?? Date.now();
  const id = generateSavedBuildId(params.existingIds ?? [], now);
  const fallback = getDefaultSaveName(params.weapons);

  return {
    id,
    name: sanitizeSavedBuildName(params.name, fallback),
    weapons: cloneWeaponEntries(params.weapons.slice(0, MAX_WEAPONS_PER_SAVED_BUILD)),
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * 上書き保存用にブキセットと updatedAt をディープコピー更新する
 */
export function updateSavedBuildPayload(
  entry: SavedBuildEntry,
  weapons: readonly MultiWeaponEntry[],
  now: number = Date.now(),
): SavedBuildEntry {
  return {
    ...entry,
    weapons: cloneWeaponEntries(weapons.slice(0, MAX_WEAPONS_PER_SAVED_BUILD)),
    updatedAt: now,
  };
}

/**
 * 構成名を「〇〇 のコピー」（40文字以内）にしてディープコピー複製エントリを生成する
 */
export function duplicateSavedBuildEntry(
  entry: SavedBuildEntry,
  existingIds: Iterable<string>,
  now: number = Date.now(),
): SavedBuildEntry {
  const suffix = ' のコピー';
  const maxBase = MAX_SAVED_BUILD_NAME_LENGTH - suffix.length;
  const copyName = `${entry.name.slice(0, maxBase)}${suffix}`;
  const id = generateSavedBuildId(existingIds, now);

  return {
    id,
    name: copyName,
    weapons: cloneWeaponEntries(entry.weapons),
    createdAt: now,
    updatedAt: now,
  };
}

function isSlotPlanEqual(a: CustomGearSlotPlan, b: CustomGearSlotPlan): boolean {
  if (a.main !== b.main || a.mainOwned !== b.mainOwned) return false;
  for (let i = 0; i < 3; i++) {
    if (
      a.subs[i].abilityId !== b.subs[i].abilityId ||
      a.subs[i].owned !== b.subs[i].owned
    ) {
      return false;
    }
  }
  return true;
}

/**
 * 現在編集中のブキセットと保存済みエントリに未保存の変更（差分）があるかを厳密判定する
 */
export function isSavedBuildDirty(
  entry: SavedBuildEntry,
  currentWeapons: readonly MultiWeaponEntry[],
): boolean {
  if (entry.weapons.length !== currentWeapons.length) return true;
  for (let i = 0; i < entry.weapons.length; i++) {
    const a = entry.weapons[i];
    const b = currentWeapons[i];
    if (
      a.label !== b.label ||
      (a.presetId ?? undefined) !== (b.presetId ?? undefined)
    ) {
      return true;
    }
    for (const slot of SLOTS) {
      if (!isSlotPlanEqual(a.slots[slot], b.slots[slot])) {
        return true;
      }
    }
  }
  return false;
}

export function sortSavedBuildsByUpdatedDesc(
  entries: readonly SavedBuildEntry[],
): SavedBuildEntry[] {
  return [...entries].sort(
    (a, b) =>
      b.updatedAt - a.updatedAt ||
      b.createdAt - a.createdAt ||
      a.id.localeCompare(b.id),
  );
}

/**
 * タイムスタンプを「M/D HH:MM」形式へ整形する
 */
export function formatSavedBuildTimestampJa(ts: number): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '--';
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${month}/${day} ${hours}:${minutes}`;
}

function isValidSlotPlan(slot: GearSlot, plan: unknown): plan is CustomGearSlotPlan {
  if (!plan || typeof plan !== 'object') return false;
  const p = plan as Record<string, unknown>;
  if (p.main !== null) {
    if (typeof p.main !== 'string') return false;
    const master = ABILITY_MAP[p.main as AbilityId];
    if (!master || p.main === 'ability_doubler') return false;
    if (master.allowedSlot !== 'any' && master.allowedSlot !== slot) return false;
  }
  if (typeof p.mainOwned !== 'boolean') return false;
  if (!Array.isArray(p.subs) || p.subs.length !== 3) return false;
  for (const sub of p.subs) {
    if (!sub || typeof sub !== 'object') return false;
    const s = sub as Record<string, unknown>;
    if (
      s.abilityId !== null &&
      (typeof s.abilityId !== 'string' || !NORMAL_ID_SET.has(s.abilityId))
    ) {
      return false;
    }
    if (typeof s.owned !== 'boolean') return false;
  }
  return true;
}

function isValidCustomSlotBuild(value: unknown): value is CustomSlotBuildTarget {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  if (typeof obj.label !== 'string') return false;
  if (obj.presetId !== undefined && typeof obj.presetId !== 'string') return false;
  if (!obj.slots || typeof obj.slots !== 'object') return false;
  const slotsObj = obj.slots as Record<string, unknown>;
  for (const slot of SLOTS) {
    if (!isValidSlotPlan(slot, slotsObj[slot])) return false;
  }
  return true;
}

function isValidWeaponEntry(value: unknown): value is MultiWeaponEntry {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  if (typeof obj.id !== 'string' || obj.id.trim() === '') return false;
  if (typeof obj.label !== 'string') return false;
  if (obj.presetId !== undefined && typeof obj.presetId !== 'string') return false;
  if (
    obj.sourceSavedBuildId !== undefined &&
    typeof obj.sourceSavedBuildId !== 'string'
  ) {
    return false;
  }
  if (!obj.slots || typeof obj.slots !== 'object') return false;
  const slotsObj = obj.slots as Record<string, unknown>;
  for (const slot of SLOTS) {
    if (!isValidSlotPlan(slot, slotsObj[slot])) return false;
  }
  return true;
}

function parseSavedBuildEntry(raw: unknown): SavedBuildEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || obj.id.trim() === '') return null;
  if (typeof obj.name !== 'string' || obj.name.trim() === '') return null;
  if (typeof obj.createdAt !== 'number' || !Number.isFinite(obj.createdAt)) return null;
  if (typeof obj.updatedAt !== 'number' || !Number.isFinite(obj.updatedAt)) return null;

  const base = {
    id: obj.id,
    name: obj.name.trim().slice(0, MAX_SAVED_BUILD_NAME_LENGTH),
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt,
  };

  // 新形式：weapons 配列（1〜4ブキ）
  if (Array.isArray(obj.weapons)) {
    if (
      obj.weapons.length < 1 ||
      obj.weapons.length > MAX_WEAPONS_PER_SAVED_BUILD
    ) {
      return null;
    }
    const weapons: MultiWeaponEntry[] = [];
    const seenIds = new Set<string>();
    for (const w of obj.weapons) {
      if (!isValidWeaponEntry(w) || seenIds.has(w.id)) return null;
      seenIds.add(w.id);
      weapons.push(cloneWeaponEntry(w));
    }
    return { ...base, weapons };
  }

  // 旧形式互換：mode === 'custom_slot' は1ブキセットとして自動変換
  if (obj.mode === 'custom_slot' && isValidCustomSlotBuild(obj.customSlotBuild)) {
    const legacy = obj.customSlotBuild;
    return {
      ...base,
      weapons: [
        {
          id: 'mw-1',
          label: legacy.label,
          ...(legacy.presetId !== undefined ? { presetId: legacy.presetId } : {}),
          slots: {
            head: cloneSlotPlan(legacy.slots.head),
            clothing: cloneSlotPlan(legacy.slots.clothing),
            shoes: cloneSlotPlan(legacy.slots.shoes),
          },
        },
      ],
    };
  }

  // 旧 mode === 'free_gears' 等は安全にスキップ
  return null;
}

/**
 * LocalStorage からマイ構成一覧を安全に読み込む（旧 custom_slot 自動変換・旧 free_gears 安全スキップ）
 */
export function loadSavedBuildsFromStorage(): SavedBuildEntry[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return [];
    }
    const raw = window.localStorage.getItem(SAVED_BUILDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);

    let rawList: unknown[];
    if (Array.isArray(parsed)) {
      rawList = parsed;
    } else if (
      parsed &&
      typeof parsed === 'object' &&
      ((parsed as Record<string, unknown>).version === 1 ||
        (parsed as Record<string, unknown>).version === 2) &&
      Array.isArray((parsed as Record<string, unknown>).entries)
    ) {
      rawList = (parsed as { entries: unknown[] }).entries;
    } else {
      return [];
    }

    const valid: SavedBuildEntry[] = [];
    const seenIds = new Set<string>();
    for (const item of rawList) {
      if (valid.length >= MAX_SAVED_BUILDS) break;
      const entry = parseSavedBuildEntry(item);
      if (!entry || seenIds.has(entry.id)) continue;
      seenIds.add(entry.id);
      valid.push(entry);
    }

    return sortSavedBuildsByUpdatedDesc(valid);
  } catch {
    return [];
  }
}

/**
 * マイ構成一覧を LocalStorage へ保存する（QuotaExceededError 等は結果オブジェクトで返却）
 */
export function saveSavedBuildsToStorage(
  entries: readonly SavedBuildEntry[],
): { ok: boolean; error?: string } {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ok: true };
    }
    const payload = {
      version: 2,
      entries: entries.slice(0, MAX_SAVED_BUILDS),
    };
    window.localStorage.setItem(SAVED_BUILDS_STORAGE_KEY, JSON.stringify(payload));
    return { ok: true };
  } catch {
    return {
      ok: false,
      error:
        'ブラウザの保存容量が不足しているため保存できませんでした。不要な構成を削除してお試しください。',
    };
  }
}
