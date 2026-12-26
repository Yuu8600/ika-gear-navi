import { useCallback, useEffect, useMemo, useState } from 'react';
import { ABILITY_MAP, NORMAL_ABILITY_IDS, WEAPON_PRESETS } from '../../data';
import type {
  AbilityId,
  GearSlot,
  MainCostMode,
  NormalAbilityId,
  OptimizationResult,
  PhysicalGearPlan,
  WeaponTarget,
} from '../../types/gear';
import { createVer12Inventory } from './cost';
import { decodePlanFromQuery, SHARE_QUERY_PARAM } from './shareUrl';
import { optimizeGears } from './solver';

export const GEAR_PLAN_STORAGE_KEY = 'ika-gear-navi:gear-plan:v1';

const NORMAL_ID_SET = new Set<string>(NORMAL_ABILITY_IDS);
const SLOTS: readonly GearSlot[] = ['head', 'clothing', 'shoes'];

export interface EditableWeaponTarget {
  instanceId: string;
  label: string;
  presetId: string;
  main: Record<GearSlot, AbilityId>;
  subCounts: Partial<Record<NormalAbilityId, number>>;
}

export interface PersistedGearPlanV1 {
  version: 1;
  targets: EditableWeaponTarget[];
  mainCostMode: MainCostMode;
  inventory: Partial<Record<NormalAbilityId, number>>;
  ver12PresetApplied: boolean;
  checkedGearSignatures: string[];
}

export interface IncompleteTargetInfo {
  instanceId: string;
  label: string;
  subTotal: number;
  diff: number;
  message: string;
}

/**
 * 物理ギアの構成から決定論的な署名を生成（再計算後も同一構成なら作成済みチェックを維持）
 */
export function getGearSignature(
  gear: Pick<PhysicalGearPlan, 'slot' | 'main' | 'subs'>,
): string {
  const sortedSubs = [...gear.subs].sort();
  return `${gear.slot}:${gear.main}:${sortedSubs.join(',')}`;
}

export function getSubTotal(
  subCounts: Partial<Record<NormalAbilityId, number>>,
): number {
  let sum = 0;
  for (const v of Object.values(subCounts)) {
    if (typeof v === 'number' && v > 0) {
      sum += v;
    }
  }
  return sum;
}

function createTargetFromPreset(
  presetId: string,
  instanceId: string,
  existingLabels: readonly string[] = [],
): EditableWeaponTarget {
  const preset =
    WEAPON_PRESETS.find((p) => p.id === presetId) ?? WEAPON_PRESETS[0];

  let label = preset.weaponNameJa;
  if (existingLabels.includes(label)) {
    let suffix = 2;
    while (existingLabels.includes(`${preset.weaponNameJa} #${suffix}`)) {
      suffix++;
    }
    label = `${preset.weaponNameJa} #${suffix}`;
  }

  return {
    instanceId,
    label,
    presetId: preset.id,
    main: { ...preset.main },
    subCounts: { ...(preset.subCounts as Partial<Record<NormalAbilityId, number>>) },
  };
}

export function createDefaultPersistedState(): PersistedGearPlanV1 {
  return {
    version: 1,
    targets: [createTargetFromPreset('splattershot', 'target-1')],
    mainCostMode: 'shop_or_gesotown',
    inventory: {},
    ver12PresetApplied: false,
    checkedGearSignatures: [],
  };
}

function isValidEditableTarget(value: unknown): value is EditableWeaponTarget {
  if (!value || typeof value !== 'object') return false;
  const t = value as Record<string, unknown>;
  if (typeof t.instanceId !== 'string' || t.instanceId.trim() === '') return false;
  if (typeof t.label !== 'string' || t.label.trim() === '') return false;
  if (typeof t.presetId !== 'string') return false;
  if (!t.main || typeof t.main !== 'object') return false;
  if (!t.subCounts || typeof t.subCounts !== 'object') return false;

  const mainObj = t.main as Record<string, unknown>;
  for (const slot of SLOTS) {
    const id = mainObj[slot];
    if (typeof id !== 'string') return false;
    const master = ABILITY_MAP[id as AbilityId];
    if (!master || id === 'ability_doubler') return false;
    if (master.allowedSlot !== 'any' && master.allowedSlot !== slot) return false;
  }

  const subObj = t.subCounts as Record<string, unknown>;
  for (const [k, v] of Object.entries(subObj)) {
    if (v === undefined) continue;
    if (!NORMAL_ID_SET.has(k)) return false;
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 9) {
      return false;
    }
  }

  return true;
}

export function loadPersistedGearPlan(): PersistedGearPlanV1 {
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
    if (data.version !== 1) {
      return createDefaultPersistedState();
    }
    if (
      !Array.isArray(data.targets) ||
      data.targets.length < 1 ||
      data.targets.length > 3
    ) {
      return createDefaultPersistedState();
    }

    const seenIds = new Set<string>();
    const validTargets: EditableWeaponTarget[] = [];
    for (const item of data.targets) {
      if (!isValidEditableTarget(item)) return createDefaultPersistedState();
      if (seenIds.has(item.instanceId)) return createDefaultPersistedState();
      seenIds.add(item.instanceId);
      validTargets.push(item);
    }

    const mainCostMode: MainCostMode =
      data.mainCostMode === 'rewrite_all' ? 'rewrite_all' : 'shop_or_gesotown';

    const inventory: Partial<Record<NormalAbilityId, number>> = {};
    if (data.inventory && typeof data.inventory === 'object') {
      for (const [k, v] of Object.entries(data.inventory as Record<string, unknown>)) {
        if (NORMAL_ID_SET.has(k) && typeof v === 'number' && Number.isFinite(v) && v >= 0) {
          inventory[k as NormalAbilityId] = Math.min(999, Math.floor(v));
        }
      }
    }

    const ver12PresetApplied = Boolean(data.ver12PresetApplied);
    const checkedGearSignatures = Array.isArray(data.checkedGearSignatures)
      ? data.checkedGearSignatures.filter((x): x is string => typeof x === 'string')
      : [];

    return {
      version: 1,
      targets: validTargets,
      mainCostMode,
      inventory,
      ver12PresetApplied,
      checkedGearSignatures,
    };
  } catch {
    return createDefaultPersistedState();
  }
}

function savePersistedGearPlan(state: PersistedGearPlanV1): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(GEAR_PLAN_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ストレージ容量超過やプライベートモード時は無視して続行
  }
}

function generateNextInstanceId(targets: readonly EditableWeaponTarget[]): string {
  const existing = new Set(targets.map((t) => t.instanceId));
  let n = targets.length + 1;
  while (existing.has(`target-${n}`)) {
    n++;
  }
  return `target-${n}`;
}

function readInitialPlanFromUrl(): {
  sharedPlan: { targets: EditableWeaponTarget[]; mainCostMode: MainCostMode } | null;
  invalidNotice: string | null;
} {
  try {
    if (typeof window === 'undefined') {
      return { sharedPlan: null, invalidNotice: null };
    }
    const params = new URLSearchParams(window.location.search);
    if (!params.has(SHARE_QUERY_PARAM)) {
      return { sharedPlan: null, invalidNotice: null };
    }
    const raw = params.get(SHARE_QUERY_PARAM) ?? '';
    const decoded = decodePlanFromQuery(raw);
    if (!decoded) {
      return {
        sharedPlan: null,
        invalidNotice:
          '共有URLを読み込めなかったため、保存済みの構成を表示しています',
      };
    }
    return { sharedPlan: decoded, invalidNotice: null };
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
    if (!url.searchParams.has(SHARE_QUERY_PARAM)) return;
    url.searchParams.delete(SHARE_QUERY_PARAM);
    window.history.replaceState(null, '', url.toString());
  } catch {
    // 無視して続行
  }
}

export function useGearPlanState() {
  const initialBootstrap = useMemo(() => {
    const persisted = loadPersistedGearPlan();
    const { sharedPlan, invalidNotice } = readInitialPlanFromUrl();
    if (sharedPlan) {
      return {
        initialState: {
          ...persisted,
          targets: sharedPlan.targets,
          mainCostMode: sharedPlan.mainCostMode,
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

  const [state, setState] = useState<PersistedGearPlanV1>(
    initialBootstrap.initialState,
  );
  const [isViewingSharedPlan, setIsViewingSharedPlan] = useState<boolean>(
    initialBootstrap.isViewingSharedPlan,
  );
  const [sharedUrlNotice, setSharedUrlNotice] = useState<string | null>(
    initialBootstrap.invalidNotice,
  );

  useEffect(() => {
    // 共有URLプレビュー中は既存の LocalStorage を無断上書きしない
    if (isViewingSharedPlan) return;
    savePersistedGearPlan(state);
  }, [state, isViewingSharedPlan]);

  const incompleteTargets: IncompleteTargetInfo[] = useMemo(() => {
    const list: IncompleteTargetInfo[] = [];
    for (const target of state.targets) {
      const subTotal = getSubTotal(target.subCounts);
      if (subTotal !== 9) {
        const diff = 9 - subTotal;
        const message =
          diff > 0
            ? `「${target.label}」のサブ枠をあと${diff}枠選んでください（現在 ${subTotal}/9）`
            : `「${target.label}」のサブ枠を${Math.abs(diff)}枠減らしてください（現在 ${subTotal}/9）`;
        list.push({
          instanceId: target.instanceId,
          label: target.label,
          subTotal,
          diff,
          message,
        });
      }
    }
    return list;
  }, [state.targets]);

  const { optimizationResult, solverError } = useMemo<{
    optimizationResult: OptimizationResult | null;
    solverError: string | null;
  }>(() => {
    if (incompleteTargets.length > 0) {
      return { optimizationResult: null, solverError: null };
    }
    try {
      const solverTargets: WeaponTarget[] = state.targets.map((t) => ({
        weaponId: t.instanceId,
        nameJa: t.label,
        main: t.main,
        subCounts: t.subCounts,
      }));
      const result = optimizeGears({
        targets: solverTargets,
        options: {
          mainCostMode: state.mainCostMode,
          inventory: state.inventory,
          allowSharing: true,
        },
      });
      return { optimizationResult: result, solverError: null };
    } catch (err) {
      return {
        optimizationResult: null,
        solverError: err instanceof Error ? err.message : '最適化計算でエラーが発生しました',
      };
    }
  }, [incompleteTargets.length, state.targets, state.mainCostMode, state.inventory]);

  const targetLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of state.targets) {
      map.set(t.instanceId, t.label);
    }
    return map;
  }, [state.targets]);

  const addWeaponFromPreset = useCallback((presetId: string) => {
    setState((prev) => {
      if (prev.targets.length >= 3) return prev;
      const instanceId = generateNextInstanceId(prev.targets);
      const nextTarget = createTargetFromPreset(
        presetId,
        instanceId,
        prev.targets.map((t) => t.label),
      );
      return {
        ...prev,
        targets: [...prev.targets, nextTarget],
      };
    });
  }, []);

  const replaceWeaponPreset = useCallback((instanceId: string, presetId: string) => {
    setState((prev) => {
      const otherLabels = prev.targets
        .filter((t) => t.instanceId !== instanceId)
        .map((t) => t.label);
      const replaced = createTargetFromPreset(presetId, instanceId, otherLabels);
      return {
        ...prev,
        targets: prev.targets.map((t) => (t.instanceId === instanceId ? replaced : t)),
      };
    });
  }, []);

  const removeWeapon = useCallback((instanceId: string) => {
    setState((prev) => {
      if (prev.targets.length <= 1) return prev;
      return {
        ...prev,
        targets: prev.targets.filter((t) => t.instanceId !== instanceId),
      };
    });
  }, []);

  const setTargetMain = useCallback(
    (instanceId: string, slot: GearSlot, abilityId: AbilityId) => {
      setState((prev) => ({
        ...prev,
        targets: prev.targets.map((t) =>
          t.instanceId === instanceId
            ? { ...t, main: { ...t.main, [slot]: abilityId } }
            : t,
        ),
      }));
    },
    [],
  );

  const addTargetSub = useCallback(
    (instanceId: string, abilityId: NormalAbilityId) => {
      setState((prev) => ({
        ...prev,
        targets: prev.targets.map((t) => {
          if (t.instanceId !== instanceId) return t;
          if (getSubTotal(t.subCounts) >= 9) return t;
          const current = t.subCounts[abilityId] ?? 0;
          return {
            ...t,
            subCounts: {
              ...t.subCounts,
              [abilityId]: current + 1,
            },
          };
        }),
      }));
    },
    [],
  );

  const removeTargetSub = useCallback(
    (instanceId: string, abilityId: NormalAbilityId) => {
      setState((prev) => ({
        ...prev,
        targets: prev.targets.map((t) => {
          if (t.instanceId !== instanceId) return t;
          const current = t.subCounts[abilityId] ?? 0;
          if (current <= 0) return t;
          const nextCounts = { ...t.subCounts };
          if (current === 1) {
            delete nextCounts[abilityId];
          } else {
            nextCounts[abilityId] = current - 1;
          }
          return {
            ...t,
            subCounts: nextCounts,
          };
        }),
      }));
    },
    [],
  );

  const setMainCostMode = useCallback((mainCostMode: MainCostMode) => {
    setState((prev) => ({ ...prev, mainCostMode }));
  }, []);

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

  const toggleGearChecked = useCallback((signature: string) => {
    setState((prev) => {
      const exists = prev.checkedGearSignatures.includes(signature);
      return {
        ...prev,
        checkedGearSignatures: exists
          ? prev.checkedGearSignatures.filter((s) => s !== signature)
          : [...prev.checkedGearSignatures, signature],
      };
    });
  }, []);

  const loadTwoWeaponSample = useCallback(() => {
    setState((prev) => ({
      ...prev,
      targets: [
        createTargetFromPreset('splattershot', 'target-1'),
        createTargetFromPreset('52_gal', 'target-2', ['スプラシューター']),
      ],
    }));
  }, []);

  const saveSharedPlanToLocal = useCallback(() => {
    setIsViewingSharedPlan(false);
    setSharedUrlNotice(null);
    savePersistedGearPlan(state);
    clearPlanQueryFromUrl();
  }, [state]);

  const discardSharedPlan = useCallback(() => {
    const persisted = loadPersistedGearPlan();
    setState(persisted);
    setIsViewingSharedPlan(false);
    setSharedUrlNotice(null);
    clearPlanQueryFromUrl();
  }, []);

  const dismissSharedUrlNotice = useCallback(() => {
    setSharedUrlNotice(null);
    clearPlanQueryFromUrl();
  }, []);

  return {
    state,
    isViewingSharedPlan,
    sharedUrlNotice,
    incompleteTargets,
    optimizationResult,
    solverError,
    targetLabelMap,
    addWeaponFromPreset,
    replaceWeaponPreset,
    removeWeapon,
    setTargetMain,
    addTargetSub,
    removeTargetSub,
    setMainCostMode,
    applyVer12Inventory,
    resetInventory,
    setInventoryCount,
    toggleGearChecked,
    loadTwoWeaponSample,
    saveSharedPlanToLocal,
    discardSharedPlan,
    dismissSharedUrlNotice,
  };
}
