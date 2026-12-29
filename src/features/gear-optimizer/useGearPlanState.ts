import { useCallback, useEffect, useMemo, useState } from 'react';
import { ABILITY_MAP, NORMAL_ABILITY_IDS } from '../../data';
import type {
  AbilityId,
  AcceptedNearMissOverride,
  ActionableNearMissCandidate,
  CustomGearSlotPlan,
  CustomSlotBuildTarget,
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
  SavedBuildOperationResult,
  SharedPhysicalGearPlan,
} from '../../types/gear';
import {
  createDefaultMultiWeaponEntries,
  createEmptyMultiWeaponEntry,
  createMultiWeaponEntryFromPreset,
  evaluateMultiWeaponPlanComparison,
  getMissingMultiWeaponSummary,
  MAX_MULTI_WEAPONS,
  multiWeaponToPhysicalPlans,
  overrideFromNearMissCandidate,
} from './multiWeaponOptimizer';
import {
  applyCraftedGearToOwnedBox,
  buildOwnedGearDedupeSignature,
  createOwnedGearItem,
  duplicateOwnedGearItem,
  loadOwnedGearsFromStorage,
  MAX_OWNED_GEARS,
  ownedGearBoxToCandidates,
  saveOwnedGearsToStorage,
  updateOwnedGearItem,
} from './ownedGearBox';
import {
  cloneWeaponEntries,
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
  decodeLegacySplanToWeaponEntries,
  decodeMultiWeaponPlanFromQuery,
  LEGACY_FREE_GEARS_SHARE_QUERY_PARAM,
  LEGACY_SHARE_QUERY_PARAM,
  MULTI_WEAPON_SHARE_QUERY_PARAM,
} from './shareUrl';

export const GEAR_PLAN_STORAGE_KEY = 'ika-gear-navi:gear-plan:v1';

const NORMAL_ID_SET = new Set<string>(NORMAL_ABILITY_IDS);
const SLOTS: readonly GearSlot[] = ['head', 'clothing', 'shoes'];
const SLOT_SET = new Set<string>(SLOTS);

export interface PersistedGearPlanState {
  version: 5;
  weaponEntries: MultiWeaponEntry[];
}

interface RescuedOwnedGearInput {
  slot: GearSlot;
  label: string;
  main: AbilityId;
  subs: [NormalAbilityId | null, NormalAbilityId | null, NormalAbilityId | null];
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
  slots: Record<GearSlot, CustomGearSlotPlan>,
): Record<GearSlot, CustomGearSlotPlan> {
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
    version: 5,
    weaponEntries: createDefaultMultiWeaponEntries(),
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

function isValidWeaponEntriesList(value: unknown): value is MultiWeaponEntry[] {
  if (!Array.isArray(value) || value.length > MAX_MULTI_WEAPONS) return false;
  const seenIds = new Set<string>();
  for (const item of value) {
    if (!isValidWeaponEntry(item)) return false;
    if (seenIds.has(item.id)) return false;
    seenIds.add(item.id);
  }
  return true;
}

function extractRescuedOwnedGearsFromLegacyFreeGears(
  rawFreeGears: unknown,
): RescuedOwnedGearInput[] {
  if (!Array.isArray(rawFreeGears)) return [];
  const rescued: RescuedOwnedGearInput[] = [];
  for (const raw of rawFreeGears) {
    if (!raw || typeof raw !== 'object') continue;
    const obj = raw as Record<string, unknown>;
    if (obj.created !== true) continue;
    if (typeof obj.slot !== 'string' || !SLOT_SET.has(obj.slot)) continue;
    const slot = obj.slot as GearSlot;
    if (typeof obj.main !== 'string') continue;
    const mainMaster = ABILITY_MAP[obj.main as AbilityId];
    if (!mainMaster || obj.main === 'ability_doubler') continue;
    if (mainMaster.allowedSlot !== 'any' && mainMaster.allowedSlot !== slot) {
      continue;
    }
    if (!Array.isArray(obj.subs) || obj.subs.length !== 3) continue;
    const subs: [
      NormalAbilityId | null,
      NormalAbilityId | null,
      NormalAbilityId | null,
    ] = [null, null, null];
    let subsOk = true;
    for (let i = 0; i < 3; i++) {
      const subObj = obj.subs[i];
      if (!subObj || typeof subObj !== 'object') {
        subsOk = false;
        break;
      }
      const abilityId = (subObj as Record<string, unknown>).abilityId;
      if (
        abilityId !== null &&
        (typeof abilityId !== 'string' || !NORMAL_ID_SET.has(abilityId))
      ) {
        subsOk = false;
        break;
      }
      subs[i] = abilityId as NormalAbilityId | null;
    }
    if (!subsOk) continue;

    rescued.push({
      slot,
      label: typeof obj.label === 'string' ? obj.label : '',
      main: mainMaster.id,
      subs,
    });
  }
  return rescued;
}

function loadPersistedGearPlanWithMigration(): {
  state: PersistedGearPlanState;
  rescuedOwnedGears: RescuedOwnedGearInput[];
} {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { state: createDefaultPersistedState(), rescuedOwnedGears: [] };
    }
    const raw = window.localStorage.getItem(GEAR_PLAN_STORAGE_KEY);
    if (!raw) {
      return { state: createDefaultPersistedState(), rescuedOwnedGears: [] };
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return { state: createDefaultPersistedState(), rescuedOwnedGears: [] };
    }
    const data = parsed as Record<string, unknown>;

    // 現行 v5
    if (data.version === 5) {
      const weaponEntries = isValidWeaponEntriesList(data.weaponEntries)
        ? cloneWeaponEntries(data.weaponEntries)
        : createDefaultMultiWeaponEntries();
      return {
        state: { version: 5, weaponEntries },
        rescuedOwnedGears: [],
      };
    }

    // 旧 v1〜v4 → v5 無損失マイグレーション
    if (
      data.version === 1 ||
      data.version === 2 ||
      data.version === 3 ||
      data.version === 4
    ) {
      const rescuedOwnedGears = extractRescuedOwnedGearsFromLegacyFreeGears(
        data.freeGears,
      );

      const hasValidMulti =
        isValidWeaponEntriesList(data.multiWeaponEntries) &&
        data.multiWeaponEntries.length >= 1;
      const hasValidCustom = isValidCustomSlotBuild(data.customSlotBuild);

      let weaponEntries: MultiWeaponEntry[];
      if (data.buildMode === 'custom_slot' && !hasValidMulti && hasValidCustom) {
        const legacy = data.customSlotBuild as CustomSlotBuildTarget;
        weaponEntries = [
          {
            id: 'mw-1',
            label: legacy.label,
            ...(legacy.presetId !== undefined ? { presetId: legacy.presetId } : {}),
            slots: cloneCustomSlots(legacy.slots),
          },
        ];
      } else if (hasValidMulti) {
        weaponEntries = cloneWeaponEntries(
          data.multiWeaponEntries as MultiWeaponEntry[],
        );
      } else if (hasValidCustom) {
        const legacy = data.customSlotBuild as CustomSlotBuildTarget;
        weaponEntries = [
          {
            id: 'mw-1',
            label: legacy.label,
            ...(legacy.presetId !== undefined ? { presetId: legacy.presetId } : {}),
            slots: cloneCustomSlots(legacy.slots),
          },
        ];
      } else {
        weaponEntries = createDefaultMultiWeaponEntries();
      }

      return {
        state: { version: 5, weaponEntries },
        rescuedOwnedGears,
      };
    }

    return { state: createDefaultPersistedState(), rescuedOwnedGears: [] };
  } catch {
    return { state: createDefaultPersistedState(), rescuedOwnedGears: [] };
  }
}

export function loadPersistedGearPlan(): PersistedGearPlanState {
  return loadPersistedGearPlanWithMigration().state;
}

function savePersistedGearPlan(state: PersistedGearPlanState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(GEAR_PLAN_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ストレージ容量超過やプライベートモード時は無視して続行
  }
}

function generateNextWeaponId(entries: readonly MultiWeaponEntry[]): string {
  const existing = new Set(entries.map((entry) => entry.id));
  let n = entries.length + 1;
  while (existing.has(`mw-${n}`)) {
    n++;
  }
  return `mw-${n}`;
}

function readInitialPlanFromUrl(): {
  sharedWeapons: MultiWeaponEntry[] | null;
  invalidNotice: string | null;
} {
  try {
    if (typeof window === 'undefined') {
      return { sharedWeapons: null, invalidNotice: null };
    }
    const params = new URLSearchParams(window.location.search);

    if (params.has(MULTI_WEAPON_SHARE_QUERY_PARAM)) {
      const raw = params.get(MULTI_WEAPON_SHARE_QUERY_PARAM) ?? '';
      const decoded = decodeMultiWeaponPlanFromQuery(raw);
      if (!decoded) {
        return {
          sharedWeapons: null,
          invalidNotice:
            '共有URLを読み込めなかったため、保存済みの構成を表示しています',
        };
      }
      return { sharedWeapons: decoded, invalidNotice: null };
    }

    // 旧 ?splan= は1ブキ構成として後方互換復元
    if (params.has(CUSTOM_SLOT_SHARE_QUERY_PARAM)) {
      const raw = params.get(CUSTOM_SLOT_SHARE_QUERY_PARAM) ?? '';
      const decoded = decodeLegacySplanToWeaponEntries(raw);
      if (!decoded) {
        return {
          sharedWeapons: null,
          invalidNotice:
            '共有URLを読み込めなかったため、保存済みの構成を表示しています',
        };
      }
      return { sharedWeapons: decoded, invalidNotice: null };
    }

    // 旧 ?fplan= / ?plan= は安全に無視して終了案内を表示
    if (
      params.has(LEGACY_FREE_GEARS_SHARE_QUERY_PARAM) ||
      params.has(LEGACY_SHARE_QUERY_PARAM)
    ) {
      return {
        sharedWeapons: null,
        invalidNotice:
          'この形式の共有URLは終了しました。現在の「ブキを選ぶ」画面をご利用ください',
      };
    }

    return { sharedWeapons: null, invalidNotice: null };
  } catch {
    return { sharedWeapons: null, invalidNotice: null };
  }
}

function clearPlanQueryFromUrl(): void {
  try {
    if (typeof window === 'undefined' || !window.history?.replaceState) return;
    const url = new URL(window.location.href);
    let changed = false;
    for (const key of [
      LEGACY_SHARE_QUERY_PARAM,
      CUSTOM_SLOT_SHARE_QUERY_PARAM,
      MULTI_WEAPON_SHARE_QUERY_PARAM,
      LEGACY_FREE_GEARS_SHARE_QUERY_PARAM,
    ]) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        changed = true;
      }
    }
    if (changed) {
      window.history.replaceState(null, '', url.toString());
    }
  } catch {
    // URL書き換え不可環境では無視
  }
}

function mergeRescuedOwnedGears(
  existing: readonly OwnedGearItem[],
  rescued: readonly RescuedOwnedGearInput[],
): { items: OwnedGearItem[]; migratedCount: number } {
  if (rescued.length === 0) {
    return { items: [...existing], migratedCount: 0 };
  }
  const seen = new Set<string>(
    existing.map((item) =>
      buildOwnedGearDedupeSignature(item.slot, item.main, item.label, item.subs),
    ),
  );
  const merged = [...existing];
  let migratedCount = 0;
  const now = Date.now();

  for (const r of rescued) {
    if (merged.length >= MAX_OWNED_GEARS) break;
    const sig = buildOwnedGearDedupeSignature(r.slot, r.main, r.label, r.subs);
    if (seen.has(sig)) continue;
    seen.add(sig);
    const created = createOwnedGearItem({
      slot: r.slot,
      label: r.label,
      main: r.main,
      subs: r.subs,
      existingIds: merged.map((i) => i.id),
      now: now + migratedCount,
    });
    merged.push(created);
    migratedCount++;
  }

  return { items: merged, migratedCount };
}

export interface UseGearPlanStateReturn {
  weaponEntries: MultiWeaponEntry[];
  planVariant: MultiWeaponPlanVariant;
  comparison: MultiWeaponPlanComparison | null;
  activeResult: MultiWeaponOptimizationResult | null;
  missingSummary: MultiWeaponMissingSummary;
  blueprintPlans: PhysicalGearPlan[];
  ownedGearBox: OwnedGearItem[];
  ownedGearCandidates: OwnedGearCandidate[];
  savedBuilds: SavedBuildEntry[];
  activeSavedBuild: SavedBuildEntry | null;
  isActiveSavedBuildDirty: boolean;
  isViewingSharedPlan: boolean;
  sharedNotice: string | null;
  isCustomized: boolean;
  // ブキ操作
  addWeaponFromPreset: (presetId: string) => string | null;
  addEmptyWeapon: () => string | null;
  removeWeapon: (id: string) => void;
  setWeaponLabel: (id: string, label: string) => void;
  setWeaponSlotMain: (
    id: string,
    slot: GearSlot,
    abilityId: AbilityId | null,
  ) => void;
  toggleWeaponSlotMainOwned: (id: string, slot: GearSlot) => void;
  setWeaponSlotSub: (
    id: string,
    slot: GearSlot,
    subIndex: 0 | 1 | 2,
    abilityId: NormalAbilityId | null,
  ) => void;
  toggleWeaponSlotSubOwned: (
    id: string,
    slot: GearSlot,
    subIndex: 0 | 1 | 2,
  ) => void;
  applyWeaponSlotMain13: (id: string, slot: GearSlot) => void;
  clearWeaponSlot: (id: string, slot: GearSlot) => void;
  loadDemoSample: () => void;
  // プラン・個別却下・手動ニアミス操作
  acceptedNearMissOverrides: AcceptedNearMissOverride[];
  setPlanVariant: (variant: MultiWeaponPlanVariant) => void;
  rejectAdjustment: (adjustmentId: string) => void;
  restoreAdjustment: (adjustmentId: string) => void;
  resetRejectedAdjustments: () => void;
  applyNearMissCandidate: (candidate: ActionableNearMissCandidate) => void;
  revertNearMissOverride: (overrideId: string) => void;
  clearAcceptedNearMissOverrides: () => void;
  // 持ってるギア操作
  addOwnedGear: (params: {
    slot: GearSlot;
    label: string;
    main: AbilityId;
    subs: readonly [
      NormalAbilityId | null,
      NormalAbilityId | null,
      NormalAbilityId | null,
    ];
  }) => OwnedGearOperationResult;
  updateOwnedGear: (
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
  ) => OwnedGearOperationResult;
  duplicateOwnedGear: (id: string) => OwnedGearOperationResult;
  removeOwnedGear: (id: string) => OwnedGearOperationResult;
  markPhysicalGearAsCrafted: (
    physicalGear: SharedPhysicalGearPlan,
  ) => OwnedGearOperationResult;
  // マイ構成操作
  saveCurrentAsNewBuild: (name: string) => SavedBuildOperationResult;
  saveSharedPlanToSavedBuilds: (name: string) => SavedBuildOperationResult;
  overwriteActiveSavedBuild: () => SavedBuildOperationResult;
  loadSavedBuild: (id: string) => SavedBuildEntry | null;
  renameSavedBuild: (
    id: string,
    nextName: string,
  ) => SavedBuildOperationResult;
  duplicateSavedBuild: (id: string) => SavedBuildOperationResult;
  deleteSavedBuild: (id: string) => SavedBuildOperationResult;
  detachActiveSavedBuild: () => void;
  // 共有URL操作
  adoptSharedPlan: () => void;
  exitSharedPlanView: () => void;
  dismissSharedNotice: () => void;
}

export function useGearPlanState(): UseGearPlanStateReturn {
  const [bootstrap] = useState(() => {
    const { state: persistedState, rescuedOwnedGears } =
      loadPersistedGearPlanWithMigration();
    const existingOwned = loadOwnedGearsFromStorage();
    const { items: initialOwnedGearBox, migratedCount } = mergeRescuedOwnedGears(
      existingOwned,
      rescuedOwnedGears,
    );
    if (migratedCount > 0) {
      saveOwnedGearsToStorage(initialOwnedGearBox);
    }
    const urlBootstrap = readInitialPlanFromUrl();
    return {
      persistedState,
      initialOwnedGearBox,
      urlBootstrap,
    };
  });

  const [state, setState] = useState<PersistedGearPlanState>(
    () => bootstrap.persistedState,
  );
  const [sharedWeapons, setSharedWeapons] = useState<MultiWeaponEntry[] | null>(
    () => bootstrap.urlBootstrap.sharedWeapons,
  );
  const [sharedNotice, setSharedNotice] = useState<string | null>(
    () => bootstrap.urlBootstrap.invalidNotice,
  );
  const [ownedGearBox, setOwnedGearBox] = useState<OwnedGearItem[]>(
    () => bootstrap.initialOwnedGearBox,
  );
  const [savedBuilds, setSavedBuilds] = useState<SavedBuildEntry[]>(() =>
    loadSavedBuildsFromStorage(),
  );
  const [activeSavedBuildId, setActiveSavedBuildId] = useState<string | null>(
    null,
  );
  const [planVariant, setPlanVariantState] =
    useState<MultiWeaponPlanVariant>('flexible');
  const [rejectedAdjustmentIds, setRejectedAdjustmentIds] = useState<string[]>(
    [],
  );
  const [acceptedNearMissOverrides, setAcceptedNearMissOverrides] = useState<
    AcceptedNearMissOverride[]
  >([]);

  // LocalStorage 永続化
  useEffect(() => {
    savePersistedGearPlan(state);
  }, [state]);

  const isViewingSharedPlan = sharedWeapons !== null;
  const effectiveWeaponEntries = useMemo(
    () => sharedWeapons ?? state.weaponEntries,
    [sharedWeapons, state.weaponEntries],
  );

  const ownedGearCandidates = useMemo(
    () => ownedGearBoxToCandidates(ownedGearBox),
    [ownedGearBox],
  );

  const missingSummary = useMemo(
    () => getMissingMultiWeaponSummary(effectiveWeaponEntries),
    [effectiveWeaponEntries],
  );

  const comparison = useMemo(
    () =>
      evaluateMultiWeaponPlanComparison(
        effectiveWeaponEntries,
        ownedGearCandidates,
        rejectedAdjustmentIds,
        acceptedNearMissOverrides,
      ),
    [
      effectiveWeaponEntries,
      ownedGearCandidates,
      rejectedAdjustmentIds,
      acceptedNearMissOverrides,
    ],
  );

  const activeResult = useMemo(() => {
    if (!comparison) return null;
    return planVariant === 'strict'
      ? comparison.strictResult
      : comparison.flexibleResult;
  }, [comparison, planVariant]);

  const blueprintPlans = useMemo(
    () => multiWeaponToPhysicalPlans(activeResult),
    [activeResult],
  );

  const activeSavedBuild = useMemo(
    () =>
      activeSavedBuildId
        ? savedBuilds.find((b) => b.id === activeSavedBuildId) ?? null
        : null,
    [activeSavedBuildId, savedBuilds],
  );

  const isActiveSavedBuildDirty = useMemo(
    () =>
      activeSavedBuild
        ? isSavedBuildDirty(activeSavedBuild, state.weaponEntries)
        : false,
    [activeSavedBuild, state.weaponEntries],
  );

  const isCustomized = useMemo(() => {
    const def = createDefaultMultiWeaponEntries();
    if (state.weaponEntries.length !== def.length) return true;
    for (let i = 0; i < def.length; i++) {
      if (state.weaponEntries[i].presetId !== def[i].presetId) return true;
      if (state.weaponEntries[i].label !== def[i].label) return true;
    }
    return false;
  }, [state.weaponEntries]);

  // 共有プレビュー中にユーザーが編集したら自動で共有解除＋オーバーレイ＆却下リセット
  const updateWeaponEntries = useCallback(
    (updater: (prev: MultiWeaponEntry[]) => MultiWeaponEntry[]) => {
      setSharedWeapons(null);
      setRejectedAdjustmentIds([]);
      setAcceptedNearMissOverrides([]);
      setState((prev) => ({
        version: 5,
        weaponEntries: updater(prev.weaponEntries),
      }));
    },
    [],
  );

  const addWeaponFromPreset = useCallback(
    (presetId: string): string | null => {
      if (state.weaponEntries.length >= MAX_MULTI_WEAPONS) return null;
      const newId = generateNextWeaponId(state.weaponEntries);
      const entry = createMultiWeaponEntryFromPreset(presetId, newId);
      updateWeaponEntries((prev) =>
        prev.length >= MAX_MULTI_WEAPONS ? prev : [...prev, entry],
      );
      return newId;
    },
    [state.weaponEntries, updateWeaponEntries],
  );

  const addEmptyWeapon = useCallback((): string | null => {
    if (state.weaponEntries.length >= MAX_MULTI_WEAPONS) return null;
    const newId = generateNextWeaponId(state.weaponEntries);
    const entry = createEmptyMultiWeaponEntry(newId);
    updateWeaponEntries((prev) =>
      prev.length >= MAX_MULTI_WEAPONS ? prev : [...prev, entry],
    );
    return newId;
  }, [state.weaponEntries, updateWeaponEntries]);

  const removeWeapon = useCallback(
    (id: string) => {
      updateWeaponEntries((prev) => prev.filter((e) => e.id !== id));
    },
    [updateWeaponEntries],
  );

  const setWeaponLabel = useCallback(
    (id: string, label: string) => {
      updateWeaponEntries((prev) =>
        prev.map((e) => (e.id === id ? { ...e, label } : e)),
      );
    },
    [updateWeaponEntries],
  );

  const setWeaponSlotMain = useCallback(
    (id: string, slot: GearSlot, abilityId: AbilityId | null) => {
      updateWeaponEntries((prev) =>
        prev.map((e) => {
          if (e.id !== id) return e;
          const prevSlot = e.slots[slot];
          return {
            ...e,
            slots: {
              ...e.slots,
              [slot]: {
                ...prevSlot,
                main: abilityId,
                mainOwned: abilityId === null ? false : prevSlot.mainOwned,
              },
            },
          };
        }),
      );
    },
    [updateWeaponEntries],
  );

  const toggleWeaponSlotMainOwned = useCallback(
    (id: string, slot: GearSlot) => {
      updateWeaponEntries((prev) =>
        prev.map((e) => {
          if (e.id !== id) return e;
          const prevSlot = e.slots[slot];
          return {
            ...e,
            slots: {
              ...e.slots,
              [slot]: { ...prevSlot, mainOwned: !prevSlot.mainOwned },
            },
          };
        }),
      );
    },
    [updateWeaponEntries],
  );

  const setWeaponSlotSub = useCallback(
    (
      id: string,
      slot: GearSlot,
      subIndex: 0 | 1 | 2,
      abilityId: NormalAbilityId | null,
    ) => {
      updateWeaponEntries((prev) =>
        prev.map((e) => {
          if (e.id !== id) return e;
          const prevSlot = e.slots[slot];
          const nextSubs: CustomGearSlotPlan['subs'] = [
            { ...prevSlot.subs[0] },
            { ...prevSlot.subs[1] },
            { ...prevSlot.subs[2] },
          ];
          nextSubs[subIndex] = {
            abilityId,
            owned: abilityId === null ? false : nextSubs[subIndex].owned,
          };
          return {
            ...e,
            slots: {
              ...e.slots,
              [slot]: { ...prevSlot, subs: nextSubs },
            },
          };
        }),
      );
    },
    [updateWeaponEntries],
  );

  const toggleWeaponSlotSubOwned = useCallback(
    (id: string, slot: GearSlot, subIndex: 0 | 1 | 2) => {
      updateWeaponEntries((prev) =>
        prev.map((e) => {
          if (e.id !== id) return e;
          const prevSlot = e.slots[slot];
          const nextSubs: CustomGearSlotPlan['subs'] = [
            { ...prevSlot.subs[0] },
            { ...prevSlot.subs[1] },
            { ...prevSlot.subs[2] },
          ];
          if (nextSubs[subIndex].abilityId !== null) {
            nextSubs[subIndex] = {
              ...nextSubs[subIndex],
              owned: !nextSubs[subIndex].owned,
            };
          }
          return {
            ...e,
            slots: {
              ...e.slots,
              [slot]: { ...prevSlot, subs: nextSubs },
            },
          };
        }),
      );
    },
    [updateWeaponEntries],
  );

  const applyWeaponSlotMain13 = useCallback(
    (id: string, slot: GearSlot) => {
      updateWeaponEntries((prev) =>
        prev.map((e) => {
          if (e.id !== id) return e;
          const prevSlot = e.slots[slot];
          if (!prevSlot.main || ABILITY_MAP[prevSlot.main].category !== 'normal') {
            return e;
          }
          const normalMain = prevSlot.main as NormalAbilityId;
          const nextSubs: CustomGearSlotPlan['subs'] = [
            {
              abilityId: normalMain,
              owned:
                prevSlot.subs[0].abilityId === normalMain
                  ? prevSlot.subs[0].owned
                  : false,
            },
            {
              abilityId: normalMain,
              owned:
                prevSlot.subs[1].abilityId === normalMain
                  ? prevSlot.subs[1].owned
                  : false,
            },
            {
              abilityId: normalMain,
              owned:
                prevSlot.subs[2].abilityId === normalMain
                  ? prevSlot.subs[2].owned
                  : false,
            },
          ];
          return {
            ...e,
            slots: {
              ...e.slots,
              [slot]: { ...prevSlot, subs: nextSubs },
            },
          };
        }),
      );
    },
    [updateWeaponEntries],
  );

  const clearWeaponSlot = useCallback(
    (id: string, slot: GearSlot) => {
      updateWeaponEntries((prev) =>
        prev.map((e) => {
          if (e.id !== id) return e;
          return {
            ...e,
            slots: {
              ...e.slots,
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
      );
    },
    [updateWeaponEntries],
  );

  const loadDemoSample = useCallback(() => {
    setSharedWeapons(null);
    setActiveSavedBuildId(null);
    setPlanVariantState('flexible');
    setRejectedAdjustmentIds([]);
    setAcceptedNearMissOverrides([]);
    setState({
      version: 5,
      weaponEntries: createDefaultMultiWeaponEntries(),
    });
  }, []);

  const setPlanVariant = useCallback((variant: MultiWeaponPlanVariant) => {
    setPlanVariantState(variant);
  }, []);

  const rejectAdjustment = useCallback((adjustmentId: string) => {
    setRejectedAdjustmentIds((prev) =>
      prev.includes(adjustmentId) ? prev : [...prev, adjustmentId],
    );
  }, []);

  const restoreAdjustment = useCallback((adjustmentId: string) => {
    setRejectedAdjustmentIds((prev) => prev.filter((id) => id !== adjustmentId));
  }, []);

  const resetRejectedAdjustments = useCallback(() => {
    setRejectedAdjustmentIds([]);
  }, []);

  const applyNearMissCandidate = useCallback(
    (candidate: ActionableNearMissCandidate) => {
      const override = overrideFromNearMissCandidate(candidate);
      setAcceptedNearMissOverrides((prev) =>
        prev.some((o) => o.id === override.id) ? prev : [...prev, override],
      );
      // 理想のまま作る を見ていた場合でも即座に適用結果へ切り替える
      setPlanVariantState('flexible');
    },
    [],
  );

  const revertNearMissOverride = useCallback((overrideId: string) => {
    setAcceptedNearMissOverrides((prev) =>
      prev.filter((o) => o.id !== overrideId),
    );
  }, []);

  const clearAcceptedNearMissOverrides = useCallback(() => {
    setAcceptedNearMissOverrides([]);
  }, []);

  // 持ってるギア CRUD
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
          error: `持ってるギアの登録上限（${MAX_OWNED_GEARS}着）に達しています。不要なギアを削除してから追加してください。`,
        };
      }
      try {
        const created = createOwnedGearItem({
          ...params,
          existingIds: ownedGearBox.map((i) => i.id),
        });
        const next = [created, ...ownedGearBox];
        const saved = saveOwnedGearsToStorage(next);
        if (!saved.ok) return { ok: false, error: saved.error };
        setOwnedGearBox(next);
        setRejectedAdjustmentIds((prev) =>
          prev.filter((id) => !id.startsWith('lv4:')),
        );
        return { ok: true, item: created, action: 'created' };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : '登録に失敗しました。',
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
      const target = ownedGearBox.find((item) => item.id === id);
      if (!target) {
        return { ok: false, error: '対象のギアが見つかりませんでした。' };
      }
      try {
        const updated = updateOwnedGearItem(target, patch);
        const next = ownedGearBox.map((item) =>
          item.id === id ? updated : item,
        );
        const saved = saveOwnedGearsToStorage(next);
        if (!saved.ok) return { ok: false, error: saved.error };
        setOwnedGearBox(next);
        setRejectedAdjustmentIds((prev) =>
          prev.filter((adjId) => !adjId.startsWith('lv4:')),
        );
        return { ok: true, item: updated, action: 'updated' };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : '更新に失敗しました。',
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
          error: `持ってるギアの登録上限（${MAX_OWNED_GEARS}着）に達しています。`,
        };
      }
      const target = ownedGearBox.find((item) => item.id === id);
      if (!target) {
        return { ok: false, error: '複製元のギアが見つかりませんでした。' };
      }
      const copy = duplicateOwnedGearItem(
        target,
        ownedGearBox.map((i) => i.id),
      );
      const next = [copy, ...ownedGearBox];
      const saved = saveOwnedGearsToStorage(next);
      if (!saved.ok) return { ok: false, error: saved.error };
      setOwnedGearBox(next);
      return { ok: true, item: copy, action: 'created' };
    },
    [ownedGearBox],
  );

  const removeOwnedGear = useCallback(
    (id: string): OwnedGearOperationResult => {
      const next = ownedGearBox.filter((item) => item.id !== id);
      const saved = saveOwnedGearsToStorage(next);
      if (!saved.ok) return { ok: false, error: saved.error };
      setOwnedGearBox(next);
      setRejectedAdjustmentIds((prev) =>
        prev.filter((adjId) => !adjId.startsWith('lv4:')),
      );
      return { ok: true };
    },
    [ownedGearBox],
  );

  const markPhysicalGearAsCrafted = useCallback(
    (physicalGear: SharedPhysicalGearPlan): OwnedGearOperationResult => {
      const res = applyCraftedGearToOwnedBox(ownedGearBox, physicalGear);
      if (!res.ok) {
        return { ok: false, error: res.error };
      }
      const saved = saveOwnedGearsToStorage(res.items);
      if (!saved.ok) {
        return { ok: false, error: saved.error };
      }
      setOwnedGearBox(res.items);
      setRejectedAdjustmentIds((prev) =>
        prev.filter((adjId) => !adjId.startsWith('lv4:')),
      );
      return { ok: true, item: res.item, action: res.action };
    },
    [ownedGearBox],
  );

  // マイ構成 CRUD（1〜4ブキセット）
  const saveCurrentAsNewBuild = useCallback(
    (name: string): SavedBuildOperationResult => {
      if (state.weaponEntries.length === 0) {
        return {
          ok: false,
          error: 'ブキを1本以上選んでから保存してください。',
        };
      }
      if (savedBuilds.length >= MAX_SAVED_BUILDS) {
        return {
          ok: false,
          error: `マイ構成の保存上限（${MAX_SAVED_BUILDS}件）に達しています。不要な構成を削除してから保存してください。`,
        };
      }
      const entry = createSavedBuildEntry({
        name,
        weapons: state.weaponEntries,
        existingIds: savedBuilds.map((b) => b.id),
      });
      const next = sortSavedBuildsByUpdatedDesc([entry, ...savedBuilds]);
      const saved = saveSavedBuildsToStorage(next);
      if (!saved.ok) return { ok: false, error: saved.error };
      setSavedBuilds(next);
      setActiveSavedBuildId(entry.id);
      return { ok: true, entry };
    },
    [savedBuilds, state.weaponEntries],
  );

  const saveSharedPlanToSavedBuilds = useCallback(
    (name: string): SavedBuildOperationResult => {
      if (!sharedWeapons || sharedWeapons.length === 0) {
        return { ok: false, error: '保存できる共有構成がありません。' };
      }
      if (savedBuilds.length >= MAX_SAVED_BUILDS) {
        return {
          ok: false,
          error: `マイ構成の保存上限（${MAX_SAVED_BUILDS}件）に達しています。`,
        };
      }
      const entry = createSavedBuildEntry({
        name,
        weapons: sharedWeapons,
        existingIds: savedBuilds.map((b) => b.id),
      });
      const next = sortSavedBuildsByUpdatedDesc([entry, ...savedBuilds]);
      const saved = saveSavedBuildsToStorage(next);
      if (!saved.ok) return { ok: false, error: saved.error };
      setSavedBuilds(next);
      return { ok: true, entry };
    },
    [savedBuilds, sharedWeapons],
  );

  const overwriteActiveSavedBuild = useCallback((): SavedBuildOperationResult => {
    if (!activeSavedBuild) {
      return { ok: false, error: '上書き対象のマイ構成が開かれていません。' };
    }
    if (state.weaponEntries.length === 0) {
      return {
        ok: false,
        error: 'ブキを1本以上選んでから上書き保存してください。',
      };
    }
    const updated = updateSavedBuildPayload(activeSavedBuild, state.weaponEntries);
    const next = sortSavedBuildsByUpdatedDesc(
      savedBuilds.map((b) => (b.id === updated.id ? updated : b)),
    );
    const saved = saveSavedBuildsToStorage(next);
    if (!saved.ok) return { ok: false, error: saved.error };
    setSavedBuilds(next);
    return { ok: true, entry: updated };
  }, [activeSavedBuild, savedBuilds, state.weaponEntries]);

  const loadSavedBuild = useCallback(
    (id: string): SavedBuildEntry | null => {
      const target = savedBuilds.find((b) => b.id === id);
      if (!target) return null;
      setSharedWeapons(null);
      setRejectedAdjustmentIds([]);
      setAcceptedNearMissOverrides([]);
      setActiveSavedBuildId(target.id);
      setState({
        version: 5,
        weaponEntries: cloneWeaponEntries(target.weapons),
      });
      return target;
    },
    [savedBuilds],
  );

  const renameSavedBuild = useCallback(
    (id: string, nextName: string): SavedBuildOperationResult => {
      const target = savedBuilds.find((b) => b.id === id);
      if (!target) {
        return { ok: false, error: '対象の構成が見つかりませんでした。' };
      }
      const sanitized = sanitizeSavedBuildName(nextName, target.name);
      const updated: SavedBuildEntry = {
        ...target,
        name: sanitized,
        updatedAt: Date.now(),
      };
      const next = sortSavedBuildsByUpdatedDesc(
        savedBuilds.map((b) => (b.id === id ? updated : b)),
      );
      const saved = saveSavedBuildsToStorage(next);
      if (!saved.ok) return { ok: false, error: saved.error };
      setSavedBuilds(next);
      return { ok: true, entry: updated };
    },
    [savedBuilds],
  );

  const duplicateSavedBuild = useCallback(
    (id: string): SavedBuildOperationResult => {
      if (savedBuilds.length >= MAX_SAVED_BUILDS) {
        return {
          ok: false,
          error: `マイ構成の保存上限（${MAX_SAVED_BUILDS}件）に達しています。`,
        };
      }
      const target = savedBuilds.find((b) => b.id === id);
      if (!target) {
        return { ok: false, error: '複製元の構成が見つかりませんでした。' };
      }
      const copy = duplicateSavedBuildEntry(
        target,
        savedBuilds.map((b) => b.id),
      );
      const next = sortSavedBuildsByUpdatedDesc([copy, ...savedBuilds]);
      const saved = saveSavedBuildsToStorage(next);
      if (!saved.ok) return { ok: false, error: saved.error };
      setSavedBuilds(next);
      return { ok: true, entry: copy };
    },
    [savedBuilds],
  );

  const deleteSavedBuild = useCallback(
    (id: string): SavedBuildOperationResult => {
      const next = savedBuilds.filter((b) => b.id !== id);
      const saved = saveSavedBuildsToStorage(next);
      if (!saved.ok) return { ok: false, error: saved.error };
      setSavedBuilds(next);
      if (activeSavedBuildId === id) {
        setActiveSavedBuildId(null);
      }
      return { ok: true };
    },
    [activeSavedBuildId, savedBuilds],
  );

  const detachActiveSavedBuild = useCallback(() => {
    setActiveSavedBuildId(null);
  }, []);

  // 共有URLアクション
  const adoptSharedPlan = useCallback(() => {
    if (!sharedWeapons) return;
    setState({
      version: 5,
      weaponEntries: cloneWeaponEntries(sharedWeapons),
    });
    setSharedWeapons(null);
    setActiveSavedBuildId(null);
    setRejectedAdjustmentIds([]);
    setAcceptedNearMissOverrides([]);
    clearPlanQueryFromUrl();
  }, [sharedWeapons]);

  const exitSharedPlanView = useCallback(() => {
    setSharedWeapons(null);
    setRejectedAdjustmentIds([]);
    setAcceptedNearMissOverrides([]);
    clearPlanQueryFromUrl();
  }, []);

  const dismissSharedNotice = useCallback(() => {
    setSharedNotice(null);
    clearPlanQueryFromUrl();
  }, []);

  return {
    weaponEntries: effectiveWeaponEntries,
    planVariant,
    comparison,
    activeResult,
    missingSummary,
    blueprintPlans,
    ownedGearBox,
    ownedGearCandidates,
    savedBuilds,
    activeSavedBuild,
    isActiveSavedBuildDirty,
    isViewingSharedPlan,
    sharedNotice,
    isCustomized,
    addWeaponFromPreset,
    addEmptyWeapon,
    removeWeapon,
    setWeaponLabel,
    setWeaponSlotMain,
    toggleWeaponSlotMainOwned,
    setWeaponSlotSub,
    toggleWeaponSlotSubOwned,
    applyWeaponSlotMain13,
    clearWeaponSlot,
    loadDemoSample,
    acceptedNearMissOverrides,
    setPlanVariant,
    rejectAdjustment,
    restoreAdjustment,
    resetRejectedAdjustments,
    applyNearMissCandidate,
    revertNearMissOverride,
    clearAcceptedNearMissOverrides,
    addOwnedGear,
    updateOwnedGear,
    duplicateOwnedGear,
    removeOwnedGear,
    markPhysicalGearAsCrafted,
    saveCurrentAsNewBuild,
    saveSharedPlanToSavedBuilds,
    overwriteActiveSavedBuild,
    loadSavedBuild,
    renameSavedBuild,
    duplicateSavedBuild,
    deleteSavedBuild,
    detachActiveSavedBuild,
    adoptSharedPlan,
    exitSharedPlanView,
    dismissSharedNotice,
  };
}
