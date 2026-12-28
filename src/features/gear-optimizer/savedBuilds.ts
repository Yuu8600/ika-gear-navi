import { ABILITY_MAP, NORMAL_ABILITY_IDS } from '../../data';
import type {
  AbilityId,
  CustomGearSlotPlan,
  CustomSlotBuildTarget,
  FreeGearItem,
  GearSlot,
  SavedBuildEntry,
  SavedBuildMode,
  SavedCustomSlotBuild,
  SavedFreeGearsBuild,
} from '../../types/gear';
import { MAX_FREE_GEARS } from './freeGearCost';

export const SAVED_BUILDS_STORAGE_KEY = 'ika-gear-navi:saved-builds:v1';
export const MAX_SAVED_BUILDS = 30;
export const MAX_SAVED_BUILD_NAME_LENGTH = 40;

const SLOTS: readonly GearSlot[] = ['head', 'clothing', 'shoes'];
const SLOT_SET = new Set<string>(SLOTS);
const NORMAL_ID_SET = new Set<string>(NORMAL_ABILITY_IDS);

export function cloneCustomSlotBuild(
  build: CustomSlotBuildTarget,
): CustomSlotBuildTarget {
  const cloneOne = (slot: GearSlot): CustomGearSlotPlan => ({
    main: build.slots[slot].main,
    mainOwned: build.slots[slot].mainOwned,
    subs: [
      { ...build.slots[slot].subs[0] },
      { ...build.slots[slot].subs[1] },
      { ...build.slots[slot].subs[2] },
    ],
  });
  return {
    label: build.label,
    ...(build.presetId !== undefined ? { presetId: build.presetId } : {}),
    slots: {
      head: cloneOne('head'),
      clothing: cloneOne('clothing'),
      shoes: cloneOne('shoes'),
    },
  };
}

export function cloneFreeGears(items: readonly FreeGearItem[]): FreeGearItem[] {
  return items.map((item) => ({
    id: item.id,
    slot: item.slot,
    label: item.label,
    main: item.main,
    mainOwned: item.mainOwned,
    subs: [
      { ...item.subs[0] },
      { ...item.subs[1] },
      { ...item.subs[2] },
    ],
    created: item.created,
  }));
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
 * 保存モーダル初期表示用のデフォルト構成名を提案する
 */
export function getDefaultSaveName(
  mode: SavedBuildMode,
  customSlotBuild: CustomSlotBuildTarget,
  freeGears: readonly FreeGearItem[],
): string {
  if (mode === 'custom_slot') {
    const label = customSlotBuild.label.trim().slice(0, MAX_SAVED_BUILD_NAME_LENGTH);
    return label.length > 0 ? label : 'マイブキ構成';
  }

  if (freeGears.length === 0) {
    return '自由ギアセット';
  }
  const firstLabel = freeGears[0].label.trim();
  if (firstLabel.length > 0) {
    if (freeGears.length === 1) {
      return firstLabel.slice(0, MAX_SAVED_BUILD_NAME_LENGTH);
    }
    const suffix = ` ほか（${freeGears.length}件）`;
    const maxHead = Math.max(1, MAX_SAVED_BUILD_NAME_LENGTH - suffix.length);
    return `${firstLabel.slice(0, maxHead)}${suffix}`;
  }
  return `自由ギアセット（${freeGears.length}件）`;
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

export function createSavedBuildEntry(
  params:
    | {
        mode: 'custom_slot';
        name: string;
        customSlotBuild: CustomSlotBuildTarget;
        existingIds?: Iterable<string>;
        now?: number;
      }
    | {
        mode: 'free_gears';
        name: string;
        freeGears: readonly FreeGearItem[];
        existingIds?: Iterable<string>;
        now?: number;
      },
): SavedBuildEntry {
  const now = params.now ?? Date.now();
  const id = generateSavedBuildId(params.existingIds ?? [], now);

  if (params.mode === 'custom_slot') {
    const fallback = getDefaultSaveName('custom_slot', params.customSlotBuild, []);
    const entry: SavedCustomSlotBuild = {
      id,
      name: sanitizeSavedBuildName(params.name, fallback),
      mode: 'custom_slot',
      customSlotBuild: cloneCustomSlotBuild(params.customSlotBuild),
      createdAt: now,
      updatedAt: now,
    };
    return entry;
  }

  const fallback = getDefaultSaveName(
    'free_gears',
    {
      label: '',
      slots: {
        head: {
          main: null,
          mainOwned: false,
          subs: [
            { abilityId: null, owned: false },
            { abilityId: null, owned: false },
            { abilityId: null, owned: false },
          ],
        },
        clothing: {
          main: null,
          mainOwned: false,
          subs: [
            { abilityId: null, owned: false },
            { abilityId: null, owned: false },
            { abilityId: null, owned: false },
          ],
        },
        shoes: {
          main: null,
          mainOwned: false,
          subs: [
            { abilityId: null, owned: false },
            { abilityId: null, owned: false },
            { abilityId: null, owned: false },
          ],
        },
      },
    },
    params.freeGears,
  );
  const entry: SavedFreeGearsBuild = {
    id,
    name: sanitizeSavedBuildName(params.name, fallback),
    mode: 'free_gears',
    freeGears: cloneFreeGears(params.freeGears),
    createdAt: now,
    updatedAt: now,
  };
  return entry;
}

/**
 * 上書き保存用にペイロードと updatedAt をディープコピー更新する
 */
export function updateSavedBuildPayload(
  entry: SavedBuildEntry,
  payload:
    | { mode: 'custom_slot'; customSlotBuild: CustomSlotBuildTarget }
    | { mode: 'free_gears'; freeGears: readonly FreeGearItem[] },
  now: number = Date.now(),
): SavedBuildEntry {
  if (entry.mode === 'custom_slot' && payload.mode === 'custom_slot') {
    return {
      ...entry,
      customSlotBuild: cloneCustomSlotBuild(payload.customSlotBuild),
      updatedAt: now,
    };
  }
  if (entry.mode === 'free_gears' && payload.mode === 'free_gears') {
    return {
      ...entry,
      freeGears: cloneFreeGears(payload.freeGears),
      updatedAt: now,
    };
  }
  return entry;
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

  if (entry.mode === 'custom_slot') {
    return {
      id,
      name: copyName,
      mode: 'custom_slot',
      customSlotBuild: cloneCustomSlotBuild(entry.customSlotBuild),
      createdAt: now,
      updatedAt: now,
    };
  }

  return {
    id,
    name: copyName,
    mode: 'free_gears',
    freeGears: cloneFreeGears(entry.freeGears),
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
 * 現在編集中の構成と保存済みエントリに未保存の変更（差分）があるかを厳密判定する
 */
export function isSavedBuildDirty(
  entry: SavedBuildEntry,
  currentCustomSlotBuild: CustomSlotBuildTarget,
  currentFreeGears: readonly FreeGearItem[],
): boolean {
  if (entry.mode === 'custom_slot') {
    const saved = entry.customSlotBuild;
    if (
      saved.label !== currentCustomSlotBuild.label ||
      (saved.presetId ?? undefined) !== (currentCustomSlotBuild.presetId ?? undefined)
    ) {
      return true;
    }
    for (const slot of SLOTS) {
      if (!isSlotPlanEqual(saved.slots[slot], currentCustomSlotBuild.slots[slot])) {
        return true;
      }
    }
    return false;
  }

  const savedList = entry.freeGears;
  if (savedList.length !== currentFreeGears.length) return true;
  for (let i = 0; i < savedList.length; i++) {
    const a = savedList[i];
    const b = currentFreeGears[i];
    if (
      a.id !== b.id ||
      a.slot !== b.slot ||
      a.label !== b.label ||
      a.created !== b.created ||
      !isSlotPlanEqual(a, b)
    ) {
      return true;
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

function isValidFreeGearsList(value: unknown): value is FreeGearItem[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_FREE_GEARS) {
    return false;
  }
  const seenIds = new Set<string>();
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') return false;
    const obj = raw as Record<string, unknown>;
    if (typeof obj.id !== 'string' || obj.id.trim() === '') return false;
    if (seenIds.has(obj.id)) return false;
    if (typeof obj.slot !== 'string' || !SLOT_SET.has(obj.slot)) return false;
    if (typeof obj.label !== 'string') return false;
    if (typeof obj.created !== 'boolean') return false;
    if (!isValidSlotPlan(obj.slot as GearSlot, obj)) return false;
    seenIds.add(obj.id);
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

  if (obj.mode === 'custom_slot') {
    if (!isValidCustomSlotBuild(obj.customSlotBuild)) return null;
    return {
      ...base,
      mode: 'custom_slot',
      customSlotBuild: cloneCustomSlotBuild(obj.customSlotBuild),
    };
  }

  if (obj.mode === 'free_gears') {
    if (!isValidFreeGearsList(obj.freeGears)) return null;
    return {
      ...base,
      mode: 'free_gears',
      freeGears: cloneFreeGears(obj.freeGears),
    };
  }

  return null;
}

/**
 * LocalStorage からマイ構成一覧を安全に読み込む（不正エントリは個別スキップ）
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
      (parsed as Record<string, unknown>).version === 1 &&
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
      version: 1,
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
