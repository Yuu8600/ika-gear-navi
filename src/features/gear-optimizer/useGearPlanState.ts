import { useCallback, useEffect, useMemo, useState } from 'react';
import { ABILITY_MAP, NORMAL_ABILITY_IDS, WEAPON_PRESETS } from '../../data';
import type {
  AbilityId,
  BuildMode,
  CustomGearSlotPlan,
  CustomSlotBuildEvaluation,
  CustomSlotBuildTarget,
  CustomSlotMissingSummary,
  CustomSlotSubOptimizationResult,
  GearSlot,
  MainCostMode,
  NormalAbilityId,
  OptimizationResult,
  PhysicalGearPlan,
  WeaponTarget,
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
  CUSTOM_SLOT_SHARE_QUERY_PARAM,
  decodeCustomSlotPlanFromQuery,
  decodePlanFromQuery,
  SHARE_QUERY_PARAM,
} from './shareUrl';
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

export interface PersistedGearPlanState {
  version: 2;
  buildMode: BuildMode;
  targets: EditableWeaponTarget[];
  mainCostMode: MainCostMode;
  customSlotBuild: CustomSlotBuildTarget;
  inventory: Partial<Record<NormalAbilityId, number>>;
  ver12PresetApplied: boolean;
  checkedGearSignatures: string[];
}

/** 後方互換エイリアス */
export type PersistedGearPlanV1 = PersistedGearPlanState;

export interface IncompleteTargetInfo {
  instanceId: string;
  label: string;
  subTotal: number;
  diff: number;
  message: string;
}

/** 「サブを最安配置に並び替え」適用前のスナップショット（セッション内メモリ保持） */
export interface CustomSlotSubOptimizationSnapshot {
  previousSlots: CustomSlotBuildTarget['slots'];
  savedChunks: number;
  savedShortage: number;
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

export function createDefaultPersistedState(): PersistedGearPlanState {
  return {
    version: 2,
    buildMode: 'optimal',
    targets: [createTargetFromPreset('splattershot', 'target-1')],
    mainCostMode: 'shop_or_gesotown',
    customSlotBuild: createDefaultCustomSlotBuild(),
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

function isValidCustomSlotBuild(value: unknown): value is CustomSlotBuildTarget {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  if (typeof obj.label !== 'string') return false;
  if (obj.presetId !== undefined && typeof obj.presetId !== 'string') return false;
  if (!obj.slots || typeof obj.slots !== 'object') return false;

  const slotsObj = obj.slots as Record<string, unknown>;
  for (const slot of SLOTS) {
    const plan = slotsObj[slot];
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
  }

  return true;
}

/**
 * LocalStorage から状態を読み込む（旧 version: 1 データも安全にマイグレーションして引き継ぐ）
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
    if (data.version !== 1 && data.version !== 2) {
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

    // version: 1 の既存データなら buildMode='optimal' + デフォルト customSlotBuild を補完
    const buildMode: BuildMode =
      data.buildMode === 'custom_slot' ? 'custom_slot' : 'optimal';
    const customSlotBuild: CustomSlotBuildTarget = isValidCustomSlotBuild(
      data.customSlotBuild,
    )
      ? data.customSlotBuild
      : createDefaultCustomSlotBuild();

    return {
      version: 2,
      buildMode,
      targets: validTargets,
      mainCostMode,
      customSlotBuild,
      inventory,
      ver12PresetApplied,
      checkedGearSignatures,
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

function generateNextInstanceId(targets: readonly EditableWeaponTarget[]): string {
  const existing = new Set(targets.map((t) => t.instanceId));
  let n = targets.length + 1;
  while (existing.has(`target-${n}`)) {
    n++;
  }
  return `target-${n}`;
}

type SharedBootstrapResult =
  | {
      kind: 'optimal';
      targets: EditableWeaponTarget[];
      mainCostMode: MainCostMode;
    }
  | {
      kind: 'custom_slot';
      customSlotBuild: CustomSlotBuildTarget;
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

    if (params.has(SHARE_QUERY_PARAM)) {
      const raw = params.get(SHARE_QUERY_PARAM) ?? '';
      const decoded = decodePlanFromQuery(raw);
      if (!decoded) {
        return {
          sharedPlan: null,
          invalidNotice:
            '共有URLを読み込めなかったため、保存済みの構成を表示しています',
        };
      }
      return {
        sharedPlan: {
          kind: 'optimal',
          targets: decoded.targets,
          mainCostMode: decoded.mainCostMode,
        },
        invalidNotice: null,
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
    const hasPlan = url.searchParams.has(SHARE_QUERY_PARAM);
    const hasSplan = url.searchParams.has(CUSTOM_SLOT_SHARE_QUERY_PARAM);
    if (!hasPlan && !hasSplan) return;
    url.searchParams.delete(SHARE_QUERY_PARAM);
    url.searchParams.delete(CUSTOM_SLOT_SHARE_QUERY_PARAM);
    window.history.replaceState(null, '', url.toString());
  } catch {
    // 無視して続行
  }
}

export function useGearPlanState() {
  const initialBootstrap = useMemo(() => {
    const persisted = loadPersistedGearPlan();
    const { sharedPlan, invalidNotice } = readInitialPlanFromUrl();
    if (sharedPlan?.kind === 'optimal') {
      return {
        initialState: {
          ...persisted,
          buildMode: 'optimal' as BuildMode,
          targets: sharedPlan.targets,
          mainCostMode: sharedPlan.mainCostMode,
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

  const targetLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of state.targets) {
      map.set(t.instanceId, t.label);
    }
    map.set('custom-slot', state.customSlotBuild.label || 'カスタム構成');
    return map;
  }, [state.targets, state.customSlotBuild.label]);

  const setBuildMode = useCallback((buildMode: BuildMode) => {
    setState((prev) => ({ ...prev, buildMode }));
  }, []);

  // ===== おまかせ最安・兼用モード用アクション =====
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

  // ===== 部位ごとに作るモード用アクション =====
  const loadCustomSlotFromPreset = useCallback((presetId: string) => {
    setSubOptimizationSnapshot(null);
    setState((prev) => ({
      ...prev,
      customSlotBuild: createCustomSlotBuildFromPreset(presetId),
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
                // 同じパワーなら所持状態を維持し、変わった枠／空枠からの新規セットは未所持にリセット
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
      buildMode: 'optimal',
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

  return {
    state,
    isViewingSharedPlan,
    sharedUrlNotice,
    incompleteTargets,
    optimizationResult,
    solverError,
    customSlotEvaluation,
    customSlotMissingSummary,
    customSlotSubOptimization,
    subOptimizationSnapshot,
    customSlotPhysicalPlans,
    targetLabelMap,
    setBuildMode,
    addWeaponFromPreset,
    replaceWeaponPreset,
    removeWeapon,
    setTargetMain,
    addTargetSub,
    removeTargetSub,
    setMainCostMode,
    loadCustomSlotFromPreset,
    setCustomSlotLabel,
    setCustomSlotMain,
    toggleCustomSlotMainOwned,
    setCustomSlotSub,
    toggleCustomSlotSubOwned,
    clearCustomSlot,
    applySameAsMain13,
    applyOptimizedCustomSlotSubs,
    revertOptimizedCustomSlotSubs,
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
