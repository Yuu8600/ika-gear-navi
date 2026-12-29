import { useCallback, useEffect, useMemo, useState } from 'react';
import { ABILITY_MAP, NORMAL_ABILITY_IDS } from '../../data';
import type {
  AbilityId,
  BuildMode,
  CustomGearSlotPlan,
  CustomSlotBuildEvaluation,
  CustomSlotBuildTarget,
  CustomSlotMissingSummary,
  CustomSlotSubOptimizationResult,
  FreeGearItem,
  FreeGearsEvaluation,
  FreeGearsMissingSummary,
  GearSlot,
  MultiWeaponEntry,
  MultiWeaponMissingSummary,
  MultiWeaponOptimizationResult,
  MultiWeaponPlanComparison,
  MultiWeaponPlanVariant,
  NormalAbilityId,
  OwnedGearCandidate,
  OwnedGearItem,
  OwnedGearOperationResult,
  PhysicalGearPlan,
  SavedBuildEntry,
  SavedBuildMode,
  SavedBuildOperationResult,
} from '../../types/gear';
import { createVer12Inventory } from './cost';
import {
  createCustomSlotBuildFromPreset,
  createDefaultCustomSlotBuild,
  customSlotToPhysicalPlans,
  evaluateCustomSlotBuild,
  getMissingCustomSlotSummary,
  isCustomSlotBuildComplete,
  optimizeCustomSlotSubs,
} from './customSlotCost';
import {
  createDefaultFreeGears,
  evaluateFreeGears,
  freeGearsToPhysicalPlans,
  getFreeGearDisplayName,
  getMissingFreeGearsSummary,
  MAX_FREE_GEARS,
} from './freeGearCost';
import {
  createDefaultMultiWeaponEntries,
  createMultiWeaponEntryFromPreset,
  createMultiWeaponEntryFromSavedBuild,
  evaluateMultiWeaponPlanComparison,
  getMissingMultiWeaponSummary,
  MAX_MULTI_WEAPONS,
  multiWeaponToFreeGearItems,
  multiWeaponToPhysicalPlans,
} from './multiWeaponOptimizer';
import {
  buildEffectiveOwnedGearPool,
  createOwnedGearItem,
  duplicateOwnedGearItem,
  loadOwnedGearsFromStorage,
  MAX_OWNED_GEARS,
  saveOwnedGearsToStorage,
  updateOwnedGearItem,
} from './ownedGearBox';
import {
  cloneCustomSlotBuild,
  cloneFreeGears,
  createSavedBuildEntry,
  duplicateSavedBuildEntry,
  isSavedBuildDirty,
  loadSavedBuildsFromStorage,
  MAX_SAVED_BUILDS,
  sanitizeSavedBuildName,
  saveSavedBuildsToStorage,
  sortSavedBuildsByUpdatedDesc,
  updateSavedBuildPayload,
} from './savedBuilds';
import {
  CUSTOM_SLOT_SHARE_QUERY_PARAM,
  decodeCustomSlotPlanFromQuery,
  decodeFreeGearsPlanFromQuery,
  decodeMultiWeaponPlanFromQuery,
  FREE_GEARS_SHARE_QUERY_PARAM,
  LEGACY_SHARE_QUERY_PARAM,
  MULTI_WEAPON_SHARE_QUERY_PARAM,
} from './shareUrl';

export const GEAR_PLAN_STORAGE_KEY = 'ika-gear-navi:gear-plan:v1';

const NORMAL_ID_SET = new Set<string>(NORMAL_ABILITY_IDS);
const SLOTS: readonly GearSlot[] = ['head', 'clothing', 'shoes'];
const SLOT_SET = new Set<string>(SLOTS);

export interface PersistedGearPlanState {
  version: 4;
  buildMode: BuildMode;
  customSlotBuild: CustomSlotBuildTarget;
  multiWeaponEntries: MultiWeaponEntry[];
  freeGears: FreeGearItem[];
  inventory: Partial<Record<NormalAbilityId, number>>;
  ver12PresetApplied: boolean;
}

/** 後方互換エイリアス */
export type PersistedGearPlanV1 = PersistedGearPlanState;

/** 「サブを最安配置に並び替え」適用前のスナップショット（セッション内メモリ保持） */
export interface CustomSlotSubOptimizationSnapshot {
  previousSlots: CustomSlotBuildTarget['slots'];
  savedChunks: number;
  savedShortage: number;
}

/**
 * 物理ギアの構成から決定論的な署名を生成（ゲソタウン判定・matcher.ts で使用）
 */
export function getGearSignature(
  gear: Pick<PhysicalGearPlan, 'slot' | 'main' | 'subs'>,
): string {
  const sortedSubs = [...gear.subs].sort();
  return `${gear.slot}:${gear.main}:${sortedSubs.join(',')}`;
}

function cloneCustomSlots(
  slots: CustomSlotBuildTarget['slots'],
): CustomSlotBuildTarget['slots'] {
  const cloneOne = (slot: GearSlot): CustomGearSlotPlan => ({
    main: slots[slot].main,
    mainOwned: slots[slot].mainOwned,
    subs: [
      { ...slots[slot].subs[0] },
      { ...slots[slot].subs[1] },
      { ...slots[slot].subs[2] },
    ],
  });
  return {
    head: cloneOne('head'),
    clothing: cloneOne('clothing'),
    shoes: cloneOne('shoes'),
  };
}

export function createDefaultPersistedState(): PersistedGearPlanState {
  return {
    version: 4,
    buildMode: 'multi_weapon',
    customSlotBuild: createDefaultCustomSlotBuild(),
    multiWeaponEntries: createDefaultMultiWeaponEntries(),
    freeGears: createDefaultFreeGears(),
    inventory: {},
    ver12PresetApplied: false,
  };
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

function isValidFreeGearItem(value: unknown): value is FreeGearItem {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  if (typeof obj.id !== 'string' || obj.id.trim() === '') return false;
  if (typeof obj.slot !== 'string' || !SLOT_SET.has(obj.slot)) return false;
  if (typeof obj.label !== 'string') return false;
  if (typeof obj.created !== 'boolean') return false;
  return isValidSlotPlan(obj.slot as GearSlot, obj);
}

function isValidFreeGearsList(value: unknown): value is FreeGearItem[] {
  if (!Array.isArray(value) || value.length > MAX_FREE_GEARS) return false;
  const seenIds = new Set<string>();
  for (const item of value) {
    if (!isValidFreeGearItem(item)) return false;
    if (seenIds.has(item.id)) return false;
    seenIds.add(item.id);
  }
  return true;
}

function isValidMultiWeaponEntry(value: unknown): value is MultiWeaponEntry {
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

function isValidMultiWeaponEntriesList(
  value: unknown,
): value is MultiWeaponEntry[] {
  if (!Array.isArray(value) || value.length > MAX_MULTI_WEAPONS) return false;
  const seenIds = new Set<string>();
  for (const item of value) {
    if (!isValidMultiWeaponEntry(item)) return false;
    if (seenIds.has(item.id)) return false;
    seenIds.add(item.id);
  }
  return true;
}

/**
 * LocalStorage から状態を読み込む（旧 version: 1 / 2 / 3 データも無損失で v4 へマイグレーション）
 * - customSlotBuild, freeGears, inventory は必ずそのまま引き継ぐ
 * - 旧 buildMode === 'optimal' は安全に 'custom_slot' へ移行
 * - multiWeaponEntries / freeGears 未保存時はサンプルを補完
 */
export function loadPersistedGearPlan(): PersistedGearPlanState {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createDefaultPersistedState();
    }
    const raw = window.localStorage.getItem(GEAR_PLAN_STORAGE_KEY);
    if (!raw) {
      return createDefaultPersistedState();
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return createDefaultPersistedState();
    }
    const data = parsed as Record<string, unknown>;
    if (
      data.version !== 1 &&
      data.version !== 2 &&
      data.version !== 3 &&
      data.version !== 4
    ) {
      return createDefaultPersistedState();
    }

    const inventory: Partial<Record<NormalAbilityId, number>> = {};
    if (data.inventory && typeof data.inventory === 'object') {
      for (const [k, v] of Object.entries(data.inventory as Record<string, unknown>)) {
        if (NORMAL_ID_SET.has(k) && typeof v === 'number' && Number.isFinite(v) && v >= 0) {
          inventory[k as NormalAbilityId] = Math.min(999, Math.floor(v));
        }
      }
    }

    const ver12PresetApplied = Boolean(data.ver12PresetApplied);

    const buildMode: BuildMode =
      data.buildMode === 'free_gears'
        ? 'free_gears'
        : data.buildMode === 'multi_weapon'
          ? 'multi_weapon'
          : 'custom_slot';

    const customSlotBuild: CustomSlotBuildTarget = isValidCustomSlotBuild(
      data.customSlotBuild,
    )
      ? data.customSlotBuild
      : createDefaultCustomSlotBuild();

    const multiWeaponEntries: MultiWeaponEntry[] = isValidMultiWeaponEntriesList(
      data.multiWeaponEntries,
    )
      ? data.multiWeaponEntries
      : createDefaultMultiWeaponEntries();

    const freeGears: FreeGearItem[] = isValidFreeGearsList(data.freeGears)
      ? data.freeGears
      : createDefaultFreeGears();

    return {
      version: 4,
      buildMode,
      customSlotBuild,
      multiWeaponEntries,
      freeGears,
      inventory,
      ver12PresetApplied,
    };
  } catch {
    return createDefaultPersistedState();
  }
}

function savePersistedGearPlan(state: PersistedGearPlanState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(GEAR_PLAN_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ストレージ容量超過やプライベートモード時は無視して続行
  }
}

function generateNextFreeGearId(items: readonly FreeGearItem[]): string {
  const existing = new Set(items.map((item) => item.id));
  let n = items.length + 1;
  while (existing.has(`free-${n}`)) {
    n++;
  }
  return `free-${n}`;
}

function generateNextMultiWeaponId(entries: readonly MultiWeaponEntry[]): string {
  const existing = new Set(entries.map((entry) => entry.id));
  let n = entries.length + 1;
  while (existing.has(`mw-${n}`)) {
    n++;
  }
  return `mw-${n}`;
}

type SharedBootstrapResult =
  | {
      kind: 'custom_slot';
      customSlotBuild: CustomSlotBuildTarget;
    }
  | {
      kind: 'multi_weapon';
      multiWeaponEntries: MultiWeaponEntry[];
    }
  | {
      kind: 'free_gears';
      freeGears: FreeGearItem[];
    };

function readInitialPlanFromUrl(): {
  sharedPlan: SharedBootstrapResult | null;
  invalidNotice: string | null;
} {
  try {
    if (typeof window === 'undefined') {
      return { sharedPlan: null, invalidNotice: null };
    }
    const params = new URLSearchParams(window.location.search);

    if (params.has(MULTI_WEAPON_SHARE_QUERY_PARAM)) {
      const raw = params.get(MULTI_WEAPON_SHARE_QUERY_PARAM) ?? '';
      const decoded = decodeMultiWeaponPlanFromQuery(raw);
      if (!decoded) {
        return {
          sharedPlan: null,
          invalidNotice:
            '共有URLを読み込めなかったため、保存済みの構成を表示しています',
        };
      }
      return {
        sharedPlan: { kind: 'multi_weapon', multiWeaponEntries: decoded },
        invalidNotice: null,
      };
    }

    if (params.has(FREE_GEARS_SHARE_QUERY_PARAM)) {
      const raw = params.get(FREE_GEARS_SHARE_QUERY_PARAM) ?? '';
      const decoded = decodeFreeGearsPlanFromQuery(raw);
      if (!decoded) {
        return {
          sharedPlan: null,
          invalidNotice:
            '共有URLを読み込めなかったため、保存済みの構成を表示しています',
        };
      }
      return {
        sharedPlan: { kind: 'free_gears', freeGears: decoded },
        invalidNotice: null,
      };
    }

    if (params.has(CUSTOM_SLOT_SHARE_QUERY_PARAM)) {
      const raw = params.get(CUSTOM_SLOT_SHARE_QUERY_PARAM) ?? '';
      const decoded = decodeCustomSlotPlanFromQuery(raw);
      if (!decoded) {
        return {
          sharedPlan: null,
          invalidNotice:
            '共有URLを読み込めなかったため、保存済みの構成を表示しています',
        };
      }
      return {
        sharedPlan: { kind: 'custom_slot', customSlotBuild: decoded },
        invalidNotice: null,
      };
    }

    if (params.has(LEGACY_SHARE_QUERY_PARAM)) {
      return {
        sharedPlan: null,
        invalidNotice:
          '旧「おまかせ最安」形式の共有URLは終了しました。現在のモードをご利用ください',
      };
    }

    return { sharedPlan: null, invalidNotice: null };
  } catch {
    return {
      sharedPlan: null,
      invalidNotice:
        '共有URLを読み込めなかったため、保存済みの構成を表示しています',
    };
  }
}

function clearPlanQueryFromUrl(): void {
  try {
    if (typeof window === 'undefined' || !window.history?.replaceState) return;
    const url = new URL(window.location.href);
    const hasLegacy = url.searchParams.has(LEGACY_SHARE_QUERY_PARAM);
    const hasSplan = url.searchParams.has(CUSTOM_SLOT_SHARE_QUERY_PARAM);
    const hasMplan = url.searchParams.has(MULTI_WEAPON_SHARE_QUERY_PARAM);
    const hasFplan = url.searchParams.has(FREE_GEARS_SHARE_QUERY_PARAM);
    if (!hasLegacy && !hasSplan && !hasMplan && !hasFplan) return;
    url.searchParams.delete(LEGACY_SHARE_QUERY_PARAM);
    url.searchParams.delete(CUSTOM_SLOT_SHARE_QUERY_PARAM);
    url.searchParams.delete(MULTI_WEAPON_SHARE_QUERY_PARAM);
    url.searchParams.delete(FREE_GEARS_SHARE_QUERY_PARAM);
    window.history.replaceState(null, '', url.toString());
  } catch {
    // 無視して続行
  }
}

export function useGearPlanState() {
  const initialBootstrap = useMemo(() => {
    const persisted = loadPersistedGearPlan();
    const { sharedPlan, invalidNotice } = readInitialPlanFromUrl();
    if (sharedPlan?.kind === 'multi_weapon') {
      return {
        initialState: {
          ...persisted,
          buildMode: 'multi_weapon' as BuildMode,
          multiWeaponEntries: sharedPlan.multiWeaponEntries,
        },
        isViewingSharedPlan: true,
        invalidNotice: null,
      };
    }
    if (sharedPlan?.kind === 'free_gears') {
      return {
        initialState: {
          ...persisted,
          buildMode: 'free_gears' as BuildMode,
          freeGears: sharedPlan.freeGears,
        },
        isViewingSharedPlan: true,
        invalidNotice: null,
      };
    }
    if (sharedPlan?.kind === 'custom_slot') {
      return {
        initialState: {
          ...persisted,
          buildMode: 'custom_slot' as BuildMode,
          customSlotBuild: sharedPlan.customSlotBuild,
        },
        isViewingSharedPlan: true,
        invalidNotice: null,
      };
    }
    return {
      initialState: persisted,
      isViewingSharedPlan: false,
      invalidNotice,
    };
  }, []);

  const [state, setState] = useState<PersistedGearPlanState>(
    initialBootstrap.initialState,
  );
  const [isViewingSharedPlan, setIsViewingSharedPlan] = useState<boolean>(
    initialBootstrap.isViewingSharedPlan,
  );
  const [sharedUrlNotice, setSharedUrlNotice] = useState<string | null>(
    initialBootstrap.invalidNotice,
  );
  const [subOptimizationSnapshot, setSubOptimizationSnapshot] =
    useState<CustomSlotSubOptimizationSnapshot | null>(null);
  const [multiWeaponPlanVariant, setMultiWeaponPlanVariant] =
    useState<MultiWeaponPlanVariant>('flexible');
  const [rejectedMultiWeaponAdjustmentIds, setRejectedMultiWeaponAdjustmentIds] =
    useState<string[]>([]);
  const [savedBuilds, setSavedBuilds] = useState<SavedBuildEntry[]>(() =>
    loadSavedBuildsFromStorage(),
  );
  const [ownedGearBox, setOwnedGearBox] = useState<OwnedGearItem[]>(() =>
    loadOwnedGearsFromStorage(),
  );
  const [activeSavedIdByMode, setActiveSavedIdByMode] = useState<
    Record<SavedBuildMode, string | null>
  >({
    custom_slot: null,
    free_gears: null,
  });

  useEffect(() => {
    // 共有URLプレビュー中は既存の LocalStorage を無断上書きしない
    if (isViewingSharedPlan) return;
    savePersistedGearPlan(state);
  }, [state, isViewingSharedPlan]);

  // ===== ブキ構成をつくる（custom_slot）評価 =====
  const customSlotEvaluation: CustomSlotBuildEvaluation | null = useMemo(
    () => evaluateCustomSlotBuild(state.customSlotBuild, state.inventory),
    [state.customSlotBuild, state.inventory],
  );

  const customSlotMissingSummary: CustomSlotMissingSummary = useMemo(
    () => getMissingCustomSlotSummary(state.customSlotBuild),
    [state.customSlotBuild],
  );

  const customSlotSubOptimization: CustomSlotSubOptimizationResult | null = useMemo(
    () =>
      isCustomSlotBuildComplete(state.customSlotBuild)
        ? optimizeCustomSlotSubs(state.customSlotBuild, state.inventory)
        : null,
    [state.customSlotBuild, state.inventory],
  );

  const customSlotPhysicalPlans: PhysicalGearPlan[] = useMemo(
    () => customSlotToPhysicalPlans(state.customSlotBuild, customSlotEvaluation),
    [state.customSlotBuild, customSlotEvaluation],
  );

  // ===== 手持ちギア統合プール（手動登録 ＋ 自由ギアの作成済み自動連携） =====
  const effectiveOwnedGearPool: OwnedGearCandidate[] = useMemo(
    () => buildEffectiveOwnedGearPool(ownedGearBox, state.freeGears),
    [ownedGearBox, state.freeGears],
  );

  // ===== 複数ブキ兼用（multi_weapon）評価・2プラン比較 =====
  const multiWeaponComparison: MultiWeaponPlanComparison | null = useMemo(
    () =>
      evaluateMultiWeaponPlanComparison(
        state.multiWeaponEntries,
        state.inventory,
        rejectedMultiWeaponAdjustmentIds,
        effectiveOwnedGearPool,
      ),
    [
      state.multiWeaponEntries,
      state.inventory,
      rejectedMultiWeaponAdjustmentIds,
      effectiveOwnedGearPool,
    ],
  );

  const multiWeaponResult: MultiWeaponOptimizationResult | null = useMemo(() => {
    if (!multiWeaponComparison) return null;
    return multiWeaponPlanVariant === 'strict'
      ? multiWeaponComparison.strictResult
      : multiWeaponComparison.flexibleResult;
  }, [multiWeaponComparison, multiWeaponPlanVariant]);

  const multiWeaponMissingSummary: MultiWeaponMissingSummary = useMemo(
    () => getMissingMultiWeaponSummary(state.multiWeaponEntries),
    [state.multiWeaponEntries],
  );

  const multiWeaponPhysicalPlans: PhysicalGearPlan[] = useMemo(
    () => multiWeaponToPhysicalPlans(multiWeaponResult),
    [multiWeaponResult],
  );

  // ===== ギアを自由につくる（free_gears）評価 =====
  const freeGearsEvaluation: FreeGearsEvaluation | null = useMemo(
    () => evaluateFreeGears(state.freeGears, state.inventory),
    [state.freeGears, state.inventory],
  );

  const freeGearsMissingSummary: FreeGearsMissingSummary = useMemo(
    () => getMissingFreeGearsSummary(state.freeGears),
    [state.freeGears],
  );

  const freeGearsPhysicalPlans: PhysicalGearPlan[] = useMemo(
    () => freeGearsToPhysicalPlans(state.freeGears, freeGearsEvaluation),
    [state.freeGears, freeGearsEvaluation],
  );

  const targetLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    map.set('custom-slot', state.customSlotBuild.label || 'カスタム構成');
    state.multiWeaponEntries.forEach((entry, idx) => {
      map.set(entry.id, entry.label.trim() || `ブキ #${idx + 1}`);
    });
    state.freeGears.forEach((item, idx) => {
      map.set(item.id, getFreeGearDisplayName(item, idx));
    });
    return map;
  }, [state.customSlotBuild.label, state.multiWeaponEntries, state.freeGears]);

  // ===== マイ構成（保存リスト）派生値 =====
  const activeSavedBuild: SavedBuildEntry | null = useMemo(() => {
    if (state.buildMode === 'multi_weapon') return null;
    const activeId = activeSavedIdByMode[state.buildMode];
    if (!activeId) return null;
    return (
      savedBuilds.find((b) => b.id === activeId && b.mode === state.buildMode) ?? null
    );
  }, [activeSavedIdByMode, savedBuilds, state.buildMode]);

  const isActiveSavedBuildDirty: boolean = useMemo(() => {
    if (!activeSavedBuild) return false;
    return isSavedBuildDirty(
      activeSavedBuild,
      state.customSlotBuild,
      state.freeGears,
    );
  }, [activeSavedBuild, state.customSlotBuild, state.freeGears]);

  const dirtySavedBuildByMode: Record<SavedBuildMode, SavedBuildEntry | null> = useMemo(() => {
    const checkMode = (mode: SavedBuildMode): SavedBuildEntry | null => {
      const id = activeSavedIdByMode[mode];
      if (!id) return null;
      const entry = savedBuilds.find((b) => b.id === id && b.mode === mode);
      if (!entry) return null;
      return isSavedBuildDirty(entry, state.customSlotBuild, state.freeGears)
        ? entry
        : null;
    };
    return {
      custom_slot: checkMode('custom_slot'),
      free_gears: checkMode('free_gears'),
    };
  }, [activeSavedIdByMode, savedBuilds, state.customSlotBuild, state.freeGears]);

  const setBuildMode = useCallback((buildMode: BuildMode) => {
    setState((prev) => ({ ...prev, buildMode }));
  }, []);

  // ===== ブキ構成をつくる（custom_slot）アクション =====
  const loadCustomSlotFromPreset = useCallback((presetId: string) => {
    setSubOptimizationSnapshot(null);
    setState((prev) => ({
      ...prev,
      customSlotBuild: createCustomSlotBuildFromPreset(presetId),
    }));
  }, []);

  const loadCustomSlotDemoSample = useCallback(() => {
    setSubOptimizationSnapshot(null);
    setState((prev) => ({
      ...prev,
      buildMode: 'custom_slot',
      customSlotBuild: createDefaultCustomSlotBuild(),
    }));
  }, []);

  const setCustomSlotLabel = useCallback((label: string) => {
    setState((prev) => ({
      ...prev,
      customSlotBuild: {
        ...prev.customSlotBuild,
        label: label.slice(0, 40),
      },
    }));
  }, []);

  const setCustomSlotMain = useCallback(
    (slot: GearSlot, abilityId: AbilityId | null) => {
      setSubOptimizationSnapshot(null);
      setState((prev) => {
        const currentSlot = prev.customSlotBuild.slots[slot];
        const nextMainOwned =
          abilityId === null
            ? false
            : currentSlot.main === abilityId
              ? currentSlot.mainOwned
              : true;
        return {
          ...prev,
          customSlotBuild: {
            ...prev.customSlotBuild,
            slots: {
              ...prev.customSlotBuild.slots,
              [slot]: {
                ...currentSlot,
                main: abilityId,
                mainOwned: nextMainOwned,
              },
            },
          },
        };
      });
    },
    [],
  );

  const toggleCustomSlotMainOwned = useCallback((slot: GearSlot) => {
    setSubOptimizationSnapshot(null);
    setState((prev) => {
      const currentSlot = prev.customSlotBuild.slots[slot];
      if (currentSlot.main === null) return prev;
      return {
        ...prev,
        customSlotBuild: {
          ...prev.customSlotBuild,
          slots: {
            ...prev.customSlotBuild.slots,
            [slot]: {
              ...currentSlot,
              mainOwned: !currentSlot.mainOwned,
            },
          },
        },
      };
    });
  }, []);

  const setCustomSlotSub = useCallback(
    (slot: GearSlot, subIndex: 0 | 1 | 2, abilityId: NormalAbilityId | null) => {
      setSubOptimizationSnapshot(null);
      setState((prev) => {
        const currentSlot = prev.customSlotBuild.slots[slot];
        const nextSubs: CustomGearSlotPlan['subs'] = [
          { ...currentSlot.subs[0] },
          { ...currentSlot.subs[1] },
          { ...currentSlot.subs[2] },
        ];
        const prevEntry = nextSubs[subIndex];
        nextSubs[subIndex] =
          abilityId === null
            ? { abilityId: null, owned: false }
            : {
                abilityId,
                owned: prevEntry.abilityId === abilityId ? prevEntry.owned : false,
              };
        return {
          ...prev,
          customSlotBuild: {
            ...prev.customSlotBuild,
            slots: {
              ...prev.customSlotBuild.slots,
              [slot]: {
                ...currentSlot,
                subs: nextSubs,
              },
            },
          },
        };
      });
    },
    [],
  );

  const toggleCustomSlotSubOwned = useCallback(
    (slot: GearSlot, subIndex: 0 | 1 | 2) => {
      setSubOptimizationSnapshot(null);
      setState((prev) => {
        const currentSlot = prev.customSlotBuild.slots[slot];
        if (currentSlot.subs[subIndex].abilityId === null) return prev;
        const nextSubs: CustomGearSlotPlan['subs'] = [
          { ...currentSlot.subs[0] },
          { ...currentSlot.subs[1] },
          { ...currentSlot.subs[2] },
        ];
        nextSubs[subIndex] = {
          ...nextSubs[subIndex],
          owned: !nextSubs[subIndex].owned,
        };
        return {
          ...prev,
          customSlotBuild: {
            ...prev.customSlotBuild,
            slots: {
              ...prev.customSlotBuild.slots,
              [slot]: {
                ...currentSlot,
                subs: nextSubs,
              },
            },
          },
        };
      });
    },
    [],
  );

  const clearCustomSlot = useCallback((slot: GearSlot) => {
    setSubOptimizationSnapshot(null);
    setState((prev) => ({
      ...prev,
      customSlotBuild: {
        ...prev.customSlotBuild,
        slots: {
          ...prev.customSlotBuild.slots,
          [slot]: {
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
    }));
  }, []);

  const applySameAsMain13 = useCallback((slot: GearSlot) => {
    setSubOptimizationSnapshot(null);
    setState((prev) => {
      const currentSlot = prev.customSlotBuild.slots[slot];
      if (currentSlot.main === null) return prev;
      const master = ABILITY_MAP[currentSlot.main];
      if (!master || master.category !== 'normal') {
        return prev;
      }
      const targetSubId = master.id as NormalAbilityId;
      const nextSubs = currentSlot.subs.map((entry) => ({
        abilityId: targetSubId,
        owned: entry.abilityId === targetSubId ? entry.owned : false,
      })) as CustomGearSlotPlan['subs'];

      return {
        ...prev,
        customSlotBuild: {
          ...prev.customSlotBuild,
          slots: {
            ...prev.customSlotBuild.slots,
            [slot]: {
              ...currentSlot,
              subs: nextSubs,
            },
          },
        },
      };
    });
  }, []);

  const applyOptimizedCustomSlotSubs = useCallback(() => {
    if (!isCustomSlotBuildComplete(state.customSlotBuild)) return;
    const result = optimizeCustomSlotSubs(state.customSlotBuild, state.inventory);
    if (!result.canOptimize) return;

    setSubOptimizationSnapshot({
      previousSlots: cloneCustomSlots(state.customSlotBuild.slots),
      savedChunks: result.savedChunks,
      savedShortage: result.savedShortage,
    });
    setState((prev) => ({
      ...prev,
      customSlotBuild: {
        ...prev.customSlotBuild,
        slots: cloneCustomSlots(result.optimizedTarget.slots),
      },
    }));
  }, [state.customSlotBuild, state.inventory]);

  const revertOptimizedCustomSlotSubs = useCallback(() => {
    if (!subOptimizationSnapshot) return;
    const restoredSlots = cloneCustomSlots(subOptimizationSnapshot.previousSlots);
    setState((prev) => ({
      ...prev,
      customSlotBuild: {
        ...prev.customSlotBuild,
        slots: restoredSlots,
      },
    }));
    setSubOptimizationSnapshot(null);
  }, [subOptimizationSnapshot]);

  // ===== 複数ブキ兼用（multi_weapon）アクション =====
  const rejectMultiWeaponAdjustment = useCallback((adjustmentId: string) => {
    setRejectedMultiWeaponAdjustmentIds((prev) =>
      prev.includes(adjustmentId) ? prev : [...prev, adjustmentId],
    );
  }, []);

  const restoreMultiWeaponAdjustment = useCallback((adjustmentId: string) => {
    setRejectedMultiWeaponAdjustmentIds((prev) =>
      prev.filter((id) => id !== adjustmentId),
    );
  }, []);

  const resetRejectedMultiWeaponAdjustments = useCallback(() => {
    setRejectedMultiWeaponAdjustmentIds([]);
  }, []);

  const loadMultiWeaponDemoSample = useCallback(() => {
    setRejectedMultiWeaponAdjustmentIds([]);
    setMultiWeaponPlanVariant('flexible');
    setState((prev) => ({
      ...prev,
      buildMode: 'multi_weapon',
      multiWeaponEntries: createDefaultMultiWeaponEntries(),
    }));
  }, []);

  const addMultiWeaponFromPreset = useCallback(
    (presetId: string): string | null => {
      if (state.multiWeaponEntries.length >= MAX_MULTI_WEAPONS) return null;
      const newId = generateNextMultiWeaponId(state.multiWeaponEntries);
      const entry = createMultiWeaponEntryFromPreset(presetId, newId);
      setRejectedMultiWeaponAdjustmentIds([]);
      setState((prev) => {
        if (prev.multiWeaponEntries.length >= MAX_MULTI_WEAPONS) return prev;
        return {
          ...prev,
          multiWeaponEntries: [...prev.multiWeaponEntries, entry],
        };
      });
      return newId;
    },
    [state.multiWeaponEntries],
  );

  const addMultiWeaponFromSavedBuild = useCallback(
    (savedBuildId: string): string | null => {
      if (state.multiWeaponEntries.length >= MAX_MULTI_WEAPONS) return null;
      const saved = savedBuilds.find(
        (b) => b.id === savedBuildId && b.mode === 'custom_slot',
      );
      if (!saved || saved.mode !== 'custom_slot') return null;
      const newId = generateNextMultiWeaponId(state.multiWeaponEntries);
      const entry = createMultiWeaponEntryFromSavedBuild(saved, newId);
      setRejectedMultiWeaponAdjustmentIds([]);
      setState((prev) => {
        if (prev.multiWeaponEntries.length >= MAX_MULTI_WEAPONS) return prev;
        return {
          ...prev,
          multiWeaponEntries: [...prev.multiWeaponEntries, entry],
        };
      });
      return newId;
    },
    [savedBuilds, state.multiWeaponEntries],
  );

  const removeMultiWeapon = useCallback((id: string) => {
    setRejectedMultiWeaponAdjustmentIds([]);
    setState((prev) => ({
      ...prev,
      multiWeaponEntries: prev.multiWeaponEntries.filter((e) => e.id !== id),
    }));
  }, []);

  const setMultiWeaponLabel = useCallback((id: string, label: string) => {
    setState((prev) => ({
      ...prev,
      multiWeaponEntries: prev.multiWeaponEntries.map((entry) =>
        entry.id === id ? { ...entry, label: label.slice(0, 40) } : entry,
      ),
    }));
  }, []);

  const setMultiWeaponSlotMain = useCallback(
    (id: string, slot: GearSlot, abilityId: AbilityId | null) => {
      setRejectedMultiWeaponAdjustmentIds([]);
      setState((prev) => ({
        ...prev,
        multiWeaponEntries: prev.multiWeaponEntries.map((entry) => {
          if (entry.id !== id) return entry;
          const currentSlot = entry.slots[slot];
          const nextMainOwned =
            abilityId === null
              ? false
              : currentSlot.main === abilityId
                ? currentSlot.mainOwned
                : true;
          return {
            ...entry,
            slots: {
              ...entry.slots,
              [slot]: {
                ...currentSlot,
                main: abilityId,
                mainOwned: nextMainOwned,
              },
            },
          };
        }),
      }));
    },
    [],
  );

  const toggleMultiWeaponSlotMainOwned = useCallback(
    (id: string, slot: GearSlot) => {
      setRejectedMultiWeaponAdjustmentIds([]);
      setState((prev) => ({
        ...prev,
        multiWeaponEntries: prev.multiWeaponEntries.map((entry) => {
          if (entry.id !== id || entry.slots[slot].main === null) return entry;
          return {
            ...entry,
            slots: {
              ...entry.slots,
              [slot]: {
                ...entry.slots[slot],
                mainOwned: !entry.slots[slot].mainOwned,
              },
            },
          };
        }),
      }));
    },
    [],
  );

  const setMultiWeaponSlotSub = useCallback(
    (
      id: string,
      slot: GearSlot,
      subIndex: 0 | 1 | 2,
      abilityId: NormalAbilityId | null,
    ) => {
      setRejectedMultiWeaponAdjustmentIds([]);
      setState((prev) => ({
        ...prev,
        multiWeaponEntries: prev.multiWeaponEntries.map((entry) => {
          if (entry.id !== id) return entry;
          const currentSlot = entry.slots[slot];
          const nextSubs: CustomGearSlotPlan['subs'] = [
            { ...currentSlot.subs[0] },
            { ...currentSlot.subs[1] },
            { ...currentSlot.subs[2] },
          ];
          nextSubs[subIndex] =
            abilityId === null
              ? { abilityId: null, owned: false }
              : { abilityId, owned: false };
          return {
            ...entry,
            slots: {
              ...entry.slots,
              [slot]: {
                ...currentSlot,
                subs: nextSubs,
              },
            },
          };
        }),
      }));
    },
    [],
  );

  const toggleMultiWeaponSlotSubOwned = useCallback(
    (id: string, slot: GearSlot, subIndex: 0 | 1 | 2) => {
      setState((prev) => ({
        ...prev,
        multiWeaponEntries: prev.multiWeaponEntries.map((entry) => {
          if (entry.id !== id) return entry;
          const currentSlot = entry.slots[slot];
          if (currentSlot.subs[subIndex].abilityId === null) return entry;
          const nextSubs: CustomGearSlotPlan['subs'] = [
            { ...currentSlot.subs[0] },
            { ...currentSlot.subs[1] },
            { ...currentSlot.subs[2] },
          ];
          nextSubs[subIndex] = {
            ...nextSubs[subIndex],
            owned: !nextSubs[subIndex].owned,
          };
          return {
            ...entry,
            slots: {
              ...entry.slots,
              [slot]: {
                ...currentSlot,
                subs: nextSubs,
              },
            },
          };
        }),
      }));
    },
    [],
  );

  const applyMultiWeaponSlotMain13 = useCallback(
    (id: string, slot: GearSlot) => {
      setRejectedMultiWeaponAdjustmentIds([]);
      setState((prev) => ({
        ...prev,
        multiWeaponEntries: prev.multiWeaponEntries.map((entry) => {
          if (entry.id !== id) return entry;
          const currentSlot = entry.slots[slot];
          if (currentSlot.main === null) return entry;
          const master = ABILITY_MAP[currentSlot.main];
          if (!master || master.category !== 'normal') return entry;
          const targetSubId = master.id as NormalAbilityId;
          const nextSubs: CustomGearSlotPlan['subs'] = [
            { abilityId: targetSubId, owned: false },
            { abilityId: targetSubId, owned: false },
            { abilityId: targetSubId, owned: false },
          ];
          return {
            ...entry,
            slots: {
              ...entry.slots,
              [slot]: {
                ...currentSlot,
                subs: nextSubs,
              },
            },
          };
        }),
      }));
    },
    [],
  );

  const clearMultiWeaponSlot = useCallback((id: string, slot: GearSlot) => {
    setRejectedMultiWeaponAdjustmentIds([]);
    setState((prev) => ({
      ...prev,
      multiWeaponEntries: prev.multiWeaponEntries.map((entry) => {
        if (entry.id !== id) return entry;
        return {
          ...entry,
          slots: {
            ...entry.slots,
            [slot]: {
              main: null,
              mainOwned: false,
              subs: [
                { abilityId: null, owned: false },
                { abilityId: null, owned: false },
                { abilityId: null, owned: false },
              ],
            },
          },
        };
      }),
    }));
  }, []);

  const exportMultiWeaponToFreeGears = useCallback(
    (mode: 'replace' | 'append'): { ok: boolean; count?: number; error?: string } => {
      if (!multiWeaponResult) {
        return {
          ok: false,
          error: '2ブキ以上の全枠を設定してから書き出してください。',
        };
      }
      const exported = multiWeaponToFreeGearItems(multiWeaponResult);
      if (exported.length === 0) {
        return {
          ok: false,
          error: 'すべて手持ちギアで揃っています（追加作成は不要です）',
        };
      }
      if (mode === 'append') {
        if (state.freeGears.length + exported.length > MAX_FREE_GEARS) {
          return {
            ok: false,
            error: `自由ギアの上限（${MAX_FREE_GEARS}件）を超えるため追加できません。「置き換えて開始」を選ぶか不要なギアを削除してください。`,
          };
        }
        const combined: FreeGearItem[] = [...state.freeGears];
        for (const item of exported) {
          const nextId = generateNextFreeGearId(combined);
          combined.push({ ...item, id: nextId });
        }
        setState((prev) => ({
          ...prev,
          buildMode: 'free_gears',
          freeGears: combined,
        }));
        return { ok: true, count: exported.length };
      }

      setActiveSavedIdByMode((prev) => ({ ...prev, free_gears: null }));
      setState((prev) => ({
        ...prev,
        buildMode: 'free_gears',
        freeGears: exported,
      }));
      return { ok: true, count: exported.length };
    },
    [multiWeaponResult, state.freeGears],
  );

  // ===== ギアを自由につくる（free_gears）アクション =====
  const addFreeGear = useCallback(
    (slot: GearSlot): string | null => {
      if (state.freeGears.length >= MAX_FREE_GEARS) return null;
      const newId = generateNextFreeGearId(state.freeGears);
      const newItem: FreeGearItem = {
        id: newId,
        slot,
        label: '',
        main: null,
        mainOwned: false,
        subs: [
          { abilityId: null, owned: false },
          { abilityId: null, owned: false },
          { abilityId: null, owned: false },
        ],
        created: false,
      };
      setState((prev) => {
        if (prev.freeGears.length >= MAX_FREE_GEARS) return prev;
        return {
          ...prev,
          freeGears: [...prev.freeGears, newItem],
        };
      });
      return newId;
    },
    [state.freeGears],
  );

  const duplicateFreeGear = useCallback(
    (id: string): string | null => {
      if (state.freeGears.length >= MAX_FREE_GEARS) return null;
      const source = state.freeGears.find((item) => item.id === id);
      if (!source) return null;
      const newId = generateNextFreeGearId(state.freeGears);
      const copiedLabel = source.label.trim()
        ? `${source.label.trim().slice(0, 34)} コピー`
        : '';
      const duplicated: FreeGearItem = {
        id: newId,
        slot: source.slot,
        label: copiedLabel,
        main: source.main,
        mainOwned: source.mainOwned,
        subs: [
          { ...source.subs[0] },
          { ...source.subs[1] },
          { ...source.subs[2] },
        ],
        created: false,
      };
      setState((prev) => {
        if (prev.freeGears.length >= MAX_FREE_GEARS) return prev;
        const idx = prev.freeGears.findIndex((item) => item.id === id);
        if (idx === -1) return prev;
        const next = [...prev.freeGears];
        next.splice(idx + 1, 0, duplicated);
        return { ...prev, freeGears: next };
      });
      return newId;
    },
    [state.freeGears],
  );

  const removeFreeGear = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      freeGears: prev.freeGears.filter((item) => item.id !== id),
    }));
  }, []);

  const setFreeGearSlot = useCallback((id: string, slot: GearSlot) => {
    setState((prev) => ({
      ...prev,
      freeGears: prev.freeGears.map((item) => {
        if (item.id !== id) return item;
        if (item.slot === slot) return item;
        let nextMain = item.main;
        let nextMainOwned = item.mainOwned;
        if (nextMain !== null) {
          const master = ABILITY_MAP[nextMain];
          if (master && master.allowedSlot !== 'any' && master.allowedSlot !== slot) {
            nextMain = null;
            nextMainOwned = false;
          }
        }
        return {
          ...item,
          slot,
          main: nextMain,
          mainOwned: nextMainOwned,
        };
      }),
    }));
  }, []);

  const setFreeGearLabel = useCallback((id: string, label: string) => {
    setState((prev) => ({
      ...prev,
      freeGears: prev.freeGears.map((item) =>
        item.id === id ? { ...item, label: label.slice(0, 40) } : item,
      ),
    }));
  }, []);

  const setFreeGearMain = useCallback(
    (id: string, abilityId: AbilityId | null) => {
      setState((prev) => ({
        ...prev,
        freeGears: prev.freeGears.map((item) => {
          if (item.id !== id) return item;
          const nextMainOwned =
            abilityId === null
              ? false
              : item.main === abilityId
                ? item.mainOwned
                : true;
          return {
            ...item,
            main: abilityId,
            mainOwned: nextMainOwned,
          };
        }),
      }));
    },
    [],
  );

  const toggleFreeGearMainOwned = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      freeGears: prev.freeGears.map((item) => {
        if (item.id !== id || item.main === null) return item;
        return { ...item, mainOwned: !item.mainOwned };
      }),
    }));
  }, []);

  const setFreeGearSub = useCallback(
    (id: string, subIndex: 0 | 1 | 2, abilityId: NormalAbilityId | null) => {
      setState((prev) => ({
        ...prev,
        freeGears: prev.freeGears.map((item) => {
          if (item.id !== id) return item;
          const nextSubs: FreeGearItem['subs'] = [
            { ...item.subs[0] },
            { ...item.subs[1] },
            { ...item.subs[2] },
          ];
          const prevEntry = nextSubs[subIndex];
          nextSubs[subIndex] =
            abilityId === null
              ? { abilityId: null, owned: false }
              : {
                  abilityId,
                  owned: prevEntry.abilityId === abilityId ? prevEntry.owned : false,
                };
          return { ...item, subs: nextSubs };
        }),
      }));
    },
    [],
  );

  const toggleFreeGearSubOwned = useCallback(
    (id: string, subIndex: 0 | 1 | 2) => {
      setState((prev) => ({
        ...prev,
        freeGears: prev.freeGears.map((item) => {
          if (item.id !== id || item.subs[subIndex].abilityId === null) return item;
          const nextSubs: FreeGearItem['subs'] = [
            { ...item.subs[0] },
            { ...item.subs[1] },
            { ...item.subs[2] },
          ];
          nextSubs[subIndex] = {
            ...nextSubs[subIndex],
            owned: !nextSubs[subIndex].owned,
          };
          return { ...item, subs: nextSubs };
        }),
      }));
    },
    [],
  );

  const applyFreeGearMain13 = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      freeGears: prev.freeGears.map((item) => {
        if (item.id !== id || item.main === null) return item;
        const master = ABILITY_MAP[item.main];
        if (!master || master.category !== 'normal') return item;
        const targetSubId = master.id as NormalAbilityId;
        const nextSubs = item.subs.map((entry) => ({
          abilityId: targetSubId,
          owned: entry.abilityId === targetSubId ? entry.owned : false,
        })) as FreeGearItem['subs'];
        return { ...item, subs: nextSubs };
      }),
    }));
  }, []);

  const clearFreeGear = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      freeGears: prev.freeGears.map((item) =>
        item.id === id
          ? {
              ...item,
              main: null,
              mainOwned: false,
              subs: [
                { abilityId: null, owned: false },
                { abilityId: null, owned: false },
                { abilityId: null, owned: false },
              ],
            }
          : item,
      ),
    }));
  }, []);

  const toggleFreeGearCreated = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      freeGears: prev.freeGears.map((item) =>
        item.id === id ? { ...item, created: !item.created } : item,
      ),
    }));
  }, []);

  // ===== 共通アクション =====
  const applyVer12Inventory = useCallback(() => {
    setState((prev) => ({
      ...prev,
      inventory: createVer12Inventory(),
      ver12PresetApplied: true,
    }));
  }, []);

  const resetInventory = useCallback(() => {
    setState((prev) => ({
      ...prev,
      inventory: {},
      ver12PresetApplied: false,
    }));
  }, []);

  const setInventoryCount = useCallback(
    (abilityId: NormalAbilityId, count: number) => {
      const clamped = Number.isFinite(count)
        ? Math.max(0, Math.min(999, Math.floor(count)))
        : 0;
      setState((prev) => {
        const nextInv = { ...prev.inventory, [abilityId]: clamped };
        if (clamped === 0) {
          delete nextInv[abilityId];
        }
        const isExactVer12 = NORMAL_ABILITY_IDS.every(
          (id) => (nextInv[id] ?? 0) === 100,
        );
        return {
          ...prev,
          inventory: nextInv,
          ver12PresetApplied: isExactVer12,
        };
      });
    },
    [],
  );

  const saveSharedPlanToLocal = useCallback(() => {
    setIsViewingSharedPlan(false);
    setSharedUrlNotice(null);
    savePersistedGearPlan(state);
    clearPlanQueryFromUrl();
  }, [state]);

  const discardSharedPlan = useCallback(() => {
    const persisted = loadPersistedGearPlan();
    setSubOptimizationSnapshot(null);
    setState(persisted);
    setIsViewingSharedPlan(false);
    setSharedUrlNotice(null);
    clearPlanQueryFromUrl();
  }, []);

  const dismissSharedUrlNotice = useCallback(() => {
    setSharedUrlNotice(null);
    clearPlanQueryFromUrl();
  }, []);

  // ===== マイ構成（保存リスト）アクション =====
  const saveCurrentBuildAsNew = useCallback(
    (name: string): SavedBuildOperationResult => {
      if (state.buildMode === 'multi_weapon') {
        return {
          ok: false,
          error: '複数ブキ兼用は「自由ギアへ送る」またはURLシェアをご利用ください。',
        };
      }
      if (savedBuilds.length >= MAX_SAVED_BUILDS) {
        return {
          ok: false,
          error: `保存上限（${MAX_SAVED_BUILDS}件）に達しています。不要な構成を削除してから保存してください。`,
        };
      }
      if (state.buildMode === 'free_gears' && state.freeGears.length === 0) {
        return {
          ok: false,
          error: '保存するギアを1つ以上追加してください。',
        };
      }

      const existingIds = savedBuilds.map((b) => b.id);
      const entry =
        state.buildMode === 'custom_slot'
          ? createSavedBuildEntry({
              mode: 'custom_slot',
              name,
              customSlotBuild: state.customSlotBuild,
              existingIds,
            })
          : createSavedBuildEntry({
              mode: 'free_gears',
              name,
              freeGears: state.freeGears,
              existingIds,
            });

      const nextList = sortSavedBuildsByUpdatedDesc([entry, ...savedBuilds]);
      const writeRes = saveSavedBuildsToStorage(nextList);
      if (!writeRes.ok) {
        return { ok: false, error: writeRes.error };
      }
      setSavedBuilds(nextList);
      setActiveSavedIdByMode((prev) => ({
        ...prev,
        [state.buildMode]: entry.id,
      }));
      return { ok: true, entry };
    },
    [savedBuilds, state.buildMode, state.customSlotBuild, state.freeGears],
  );

  const overwriteActiveSavedBuild = useCallback((): SavedBuildOperationResult => {
    if (!activeSavedBuild) {
      return { ok: false, error: '上書き対象のマイ構成が選択されていません。' };
    }
    if (state.buildMode === 'free_gears' && state.freeGears.length === 0) {
      return { ok: false, error: 'ギアが0件の状態では上書き保存できません。' };
    }

    const updated =
      activeSavedBuild.mode === 'custom_slot'
        ? updateSavedBuildPayload(activeSavedBuild, {
            mode: 'custom_slot',
            customSlotBuild: state.customSlotBuild,
          })
        : updateSavedBuildPayload(activeSavedBuild, {
            mode: 'free_gears',
            freeGears: state.freeGears,
          });

    const nextList = sortSavedBuildsByUpdatedDesc(
      savedBuilds.map((b) => (b.id === updated.id ? updated : b)),
    );
    const writeRes = saveSavedBuildsToStorage(nextList);
    if (!writeRes.ok) {
      return { ok: false, error: writeRes.error };
    }
    setSavedBuilds(nextList);
    return { ok: true, entry: updated };
  }, [activeSavedBuild, savedBuilds, state.buildMode, state.customSlotBuild, state.freeGears]);

  const saveSharedPreviewAsNew = useCallback(
    (name: string): SavedBuildOperationResult => {
      if (state.buildMode === 'multi_weapon') {
        return {
          ok: false,
          error: '複数ブキ兼用は「自分の端末に保存」をご利用ください。',
        };
      }
      if (savedBuilds.length >= MAX_SAVED_BUILDS) {
        return {
          ok: false,
          error: `保存上限（${MAX_SAVED_BUILDS}件）に達しています。不要な構成を削除してから保存してください。`,
        };
      }
      if (state.buildMode === 'free_gears' && state.freeGears.length === 0) {
        return {
          ok: false,
          error: '保存するギアを1つ以上追加してください。',
        };
      }

      const existingIds = savedBuilds.map((b) => b.id);
      const entry =
        state.buildMode === 'custom_slot'
          ? createSavedBuildEntry({
              mode: 'custom_slot',
              name,
              customSlotBuild: state.customSlotBuild,
              existingIds,
            })
          : createSavedBuildEntry({
              mode: 'free_gears',
              name,
              freeGears: state.freeGears,
              existingIds,
            });

      const nextList = sortSavedBuildsByUpdatedDesc([entry, ...savedBuilds]);
      const writeRes = saveSavedBuildsToStorage(nextList);
      if (!writeRes.ok) {
        return { ok: false, error: writeRes.error };
      }
      // プレビュー中の作業データは上書きせず、マイ構成リストへストックするのみ
      setSavedBuilds(nextList);
      return { ok: true, entry };
    },
    [savedBuilds, state.buildMode, state.customSlotBuild, state.freeGears],
  );

  const loadSavedBuild = useCallback(
    (id: string): SavedBuildEntry | null => {
      const entry = savedBuilds.find((b) => b.id === id);
      if (!entry) return null;

      setSubOptimizationSnapshot(null);
      if (isViewingSharedPlan) {
        setIsViewingSharedPlan(false);
        setSharedUrlNotice(null);
        clearPlanQueryFromUrl();
      }

      // inventory / ver12PresetApplied は一切上書きせず維持する
      setState((prev) =>
        entry.mode === 'custom_slot'
          ? {
              ...prev,
              buildMode: 'custom_slot',
              customSlotBuild: cloneCustomSlotBuild(entry.customSlotBuild),
            }
          : {
              ...prev,
              buildMode: 'free_gears',
              freeGears: cloneFreeGears(entry.freeGears),
            },
      );
      setActiveSavedIdByMode((prev) => ({
        ...prev,
        [entry.mode]: entry.id,
      }));
      return entry;
    },
    [isViewingSharedPlan, savedBuilds],
  );

  const renameSavedBuild = useCallback(
    (id: string, nextName: string): SavedBuildOperationResult => {
      const target = savedBuilds.find((b) => b.id === id);
      if (!target) {
        return { ok: false, error: '対象の構成が見つかりませんでした。' };
      }
      const sanitized = sanitizeSavedBuildName(nextName, target.name);
      const renamed: SavedBuildEntry = {
        ...target,
        name: sanitized,
        updatedAt: Date.now(),
      };
      const nextList = sortSavedBuildsByUpdatedDesc(
        savedBuilds.map((b) => (b.id === id ? renamed : b)),
      );
      const writeRes = saveSavedBuildsToStorage(nextList);
      if (!writeRes.ok) {
        return { ok: false, error: writeRes.error };
      }
      setSavedBuilds(nextList);
      return { ok: true, entry: renamed };
    },
    [savedBuilds],
  );

  const duplicateSavedBuild = useCallback(
    (id: string): SavedBuildOperationResult => {
      if (savedBuilds.length >= MAX_SAVED_BUILDS) {
        return {
          ok: false,
          error: `保存上限（${MAX_SAVED_BUILDS}件）に達しています。不要な構成を削除してから複製してください。`,
        };
      }
      const target = savedBuilds.find((b) => b.id === id);
      if (!target) {
        return { ok: false, error: '複製対象の構成が見つかりませんでした。' };
      }
      const copy = duplicateSavedBuildEntry(
        target,
        savedBuilds.map((b) => b.id),
      );
      const nextList = sortSavedBuildsByUpdatedDesc([copy, ...savedBuilds]);
      const writeRes = saveSavedBuildsToStorage(nextList);
      if (!writeRes.ok) {
        return { ok: false, error: writeRes.error };
      }
      setSavedBuilds(nextList);
      return { ok: true, entry: copy };
    },
    [savedBuilds],
  );

  const deleteSavedBuild = useCallback(
    (id: string): SavedBuildOperationResult => {
      const target = savedBuilds.find((b) => b.id === id);
      if (!target) {
        return { ok: false, error: '削除対象の構成が見つかりませんでした。' };
      }
      const nextList = savedBuilds.filter((b) => b.id !== id);
      const writeRes = saveSavedBuildsToStorage(nextList);
      if (!writeRes.ok) {
        return { ok: false, error: writeRes.error };
      }
      setSavedBuilds(nextList);
      setActiveSavedIdByMode((prev) =>
        prev[target.mode] === id ? { ...prev, [target.mode]: null } : prev,
      );
      return { ok: true };
    },
    [savedBuilds],
  );

  const detachActiveSavedBuild = useCallback(() => {
    if (state.buildMode === 'multi_weapon') return;
    const mode = state.buildMode;
    setActiveSavedIdByMode((prev) => ({
      ...prev,
      [mode]: null,
    }));
  }, [state.buildMode]);

  // ===== 手持ちギアボックスアクション =====
  const addOwnedGear = useCallback(
    (params: {
      slot: GearSlot;
      label: string;
      main: AbilityId;
      subs: readonly [
        NormalAbilityId | null,
        NormalAbilityId | null,
        NormalAbilityId | null,
      ];
    }): OwnedGearOperationResult => {
      if (ownedGearBox.length >= MAX_OWNED_GEARS) {
        return {
          ok: false,
          error: `手持ちギアの上限（${MAX_OWNED_GEARS}着）に達しています。不要なギアを削除してから追加してください。`,
        };
      }
      try {
        const item = createOwnedGearItem({
          ...params,
          existingIds: ownedGearBox.map((g) => g.id),
        });
        const nextList = [item, ...ownedGearBox];
        const writeRes = saveOwnedGearsToStorage(nextList);
        if (!writeRes.ok) {
          return { ok: false, error: writeRes.error };
        }
        setOwnedGearBox(nextList);
        setRejectedMultiWeaponAdjustmentIds((prev) =>
          prev.filter((id) => !id.startsWith('lv4:')),
        );
        return { ok: true, item };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error ? err.message : '手持ちギアの登録に失敗しました。',
        };
      }
    },
    [ownedGearBox],
  );

  const updateOwnedGear = useCallback(
    (
      id: string,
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
    ): OwnedGearOperationResult => {
      const target = ownedGearBox.find((g) => g.id === id);
      if (!target) {
        return { ok: false, error: '対象の手持ちギアが見つかりませんでした。' };
      }
      try {
        const updated = updateOwnedGearItem(target, patch);
        const nextList = ownedGearBox.map((g) => (g.id === id ? updated : g));
        const writeRes = saveOwnedGearsToStorage(nextList);
        if (!writeRes.ok) {
          return { ok: false, error: writeRes.error };
        }
        setOwnedGearBox(nextList);
        setRejectedMultiWeaponAdjustmentIds((prev) =>
          prev.filter((rid) => !rid.startsWith('lv4:')),
        );
        return { ok: true, item: updated };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error ? err.message : '手持ちギアの更新に失敗しました。',
        };
      }
    },
    [ownedGearBox],
  );

  const duplicateOwnedGear = useCallback(
    (id: string): OwnedGearOperationResult => {
      if (ownedGearBox.length >= MAX_OWNED_GEARS) {
        return {
          ok: false,
          error: `手持ちギアの上限（${MAX_OWNED_GEARS}着）に達しています。不要なギアを削除してから複製してください。`,
        };
      }
      const target = ownedGearBox.find((g) => g.id === id);
      if (!target) {
        return { ok: false, error: '複製対象の手持ちギアが見つかりませんでした。' };
      }
      const copy = duplicateOwnedGearItem(
        target,
        ownedGearBox.map((g) => g.id),
      );
      const nextList = [copy, ...ownedGearBox];
      const writeRes = saveOwnedGearsToStorage(nextList);
      if (!writeRes.ok) {
        return { ok: false, error: writeRes.error };
      }
      setOwnedGearBox(nextList);
      setRejectedMultiWeaponAdjustmentIds((prev) =>
        prev.filter((rid) => !rid.startsWith('lv4:')),
      );
      return { ok: true, item: copy };
    },
    [ownedGearBox],
  );

  const removeOwnedGear = useCallback(
    (id: string): OwnedGearOperationResult => {
      const target = ownedGearBox.find((g) => g.id === id);
      if (!target) {
        return { ok: false, error: '削除対象の手持ちギアが見つかりませんでした。' };
      }
      const nextList = ownedGearBox.filter((g) => g.id !== id);
      const writeRes = saveOwnedGearsToStorage(nextList);
      if (!writeRes.ok) {
        return { ok: false, error: writeRes.error };
      }
      setOwnedGearBox(nextList);
      setRejectedMultiWeaponAdjustmentIds((prev) =>
        prev.filter((rid) => !rid.startsWith('lv4:')),
      );
      return { ok: true };
    },
    [ownedGearBox],
  );

  return {
    state,
    isViewingSharedPlan,
    sharedUrlNotice,
    customSlotEvaluation,
    customSlotMissingSummary,
    customSlotSubOptimization,
    subOptimizationSnapshot,
    customSlotPhysicalPlans,
    ownedGearBox,
    effectiveOwnedGearPool,
    multiWeaponComparison,
    multiWeaponPlanVariant,
    multiWeaponResult,
    multiWeaponMissingSummary,
    multiWeaponPhysicalPlans,
    freeGearsEvaluation,
    freeGearsMissingSummary,
    freeGearsPhysicalPlans,
    targetLabelMap,
    savedBuilds,
    activeSavedIdByMode,
    activeSavedBuild,
    isActiveSavedBuildDirty,
    dirtySavedBuildByMode,
    setBuildMode,
    loadCustomSlotFromPreset,
    loadCustomSlotDemoSample,
    setCustomSlotLabel,
    setCustomSlotMain,
    toggleCustomSlotMainOwned,
    setCustomSlotSub,
    toggleCustomSlotSubOwned,
    clearCustomSlot,
    applySameAsMain13,
    applyOptimizedCustomSlotSubs,
    revertOptimizedCustomSlotSubs,
    setMultiWeaponPlanVariant,
    rejectMultiWeaponAdjustment,
    restoreMultiWeaponAdjustment,
    resetRejectedMultiWeaponAdjustments,
    loadMultiWeaponDemoSample,
    addMultiWeaponFromPreset,
    addMultiWeaponFromSavedBuild,
    removeMultiWeapon,
    setMultiWeaponLabel,
    setMultiWeaponSlotMain,
    toggleMultiWeaponSlotMainOwned,
    setMultiWeaponSlotSub,
    toggleMultiWeaponSlotSubOwned,
    applyMultiWeaponSlotMain13,
    clearMultiWeaponSlot,
    exportMultiWeaponToFreeGears,
    addFreeGear,
    duplicateFreeGear,
    removeFreeGear,
    setFreeGearSlot,
    setFreeGearLabel,
    setFreeGearMain,
    toggleFreeGearMainOwned,
    setFreeGearSub,
    toggleFreeGearSubOwned,
    applyFreeGearMain13,
    clearFreeGear,
    toggleFreeGearCreated,
    applyVer12Inventory,
    resetInventory,
    setInventoryCount,
    saveSharedPlanToLocal,
    discardSharedPlan,
    dismissSharedUrlNotice,
    saveCurrentBuildAsNew,
    overwriteActiveSavedBuild,
    saveSharedPreviewAsNew,
    loadSavedBuild,
    renameSavedBuild,
    duplicateSavedBuild,
    deleteSavedBuild,
    detachActiveSavedBuild,
    addOwnedGear,
    updateOwnedGear,
    duplicateOwnedGear,
    removeOwnedGear,
  };
}
