import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BlueprintIcon,
  BookmarkIcon,
  ChunkHexIcon,
  DisclaimerFooter,
  HelpIcon,
  IntroGuideCard,
  loadIntroDismissed,
  ModalSheet,
  saveIntroDismissed,
  SlotIcon,
  StoreIcon,
  ToastBanner,
  WrenchIcon,
} from './components';
import { BuildTab } from './features/gear-optimizer/components/BuildTab';
import { CustomSlotBlueprintView } from './features/gear-optimizer/components/CustomSlotBlueprintView';
import { FreeGearBlueprintView } from './features/gear-optimizer/components/FreeGearBlueprintView';
import { InventoryModal } from './features/gear-optimizer/components/InventoryModal';
import { MultiWeaponBlueprintView } from './features/gear-optimizer/components/MultiWeaponBlueprintView';
import { OwnedGearBoxModal } from './features/gear-optimizer/components/OwnedGearBoxModal';
import { PresetPickerModal } from './features/gear-optimizer/components/PresetPickerModal';
import { SaveBuildModal } from './features/gear-optimizer/components/SaveBuildModal';
import { SavedBuildsModal } from './features/gear-optimizer/components/SavedBuildsModal';
import { SavedCustomBuildPickerModal } from './features/gear-optimizer/components/SavedCustomBuildPickerModal';
import { createDefaultCustomSlotBuild } from './features/gear-optimizer/customSlotCost';
import {
  createDefaultMultiWeaponEntries,
  MIN_MULTI_WEAPONS,
} from './features/gear-optimizer/multiWeaponOptimizer';
import {
  getDefaultSaveName,
  MAX_SAVED_BUILD_NAME_LENGTH,
} from './features/gear-optimizer/savedBuilds';
import { useGearPlanState } from './features/gear-optimizer/useGearPlanState';
import {
  evaluateGesotownMatches,
  GesotownTab,
  useGesotownData,
} from './features/gesotown';
import type { GearSlot } from './types/gear';

type ActiveTab = 'build' | 'blueprint' | 'gesotown';

const SLOT_LABELS: Record<GearSlot, string> = {
  head: 'アタマ',
  clothing: 'フク',
  shoes: 'クツ',
};

export default function App() {
  const {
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
  } = useGearPlanState();

  const gesotown = useGesotownData();

  const activeGearsForGesotown =
    state.buildMode === 'free_gears'
      ? freeGearsPhysicalPlans
      : state.buildMode === 'multi_weapon'
        ? multiWeaponPhysicalPlans
        : customSlotPhysicalPlans;

  const gesotownEvaluation = useMemo(
    () =>
      evaluateGesotownMatches(
        gesotown.data?.items ?? [],
        activeGearsForGesotown,
        {
          checkedGearSignatures: [],
          excludeCheckedGears: false,
        },
      ),
    [gesotown.data, activeGearsForGesotown],
  );

  const highPriorityGesotownGearIds = useMemo(() => {
    const ids = new Set<string>();
    if (gesotown.status !== 'ready') return ids;
    for (const match of gesotownEvaluation.matches) {
      if (match.rank !== 'SS' && match.rank !== 'S') continue;
      for (const detail of match.matchedGears) {
        ids.add(detail.gearId);
      }
    }
    return ids;
  }, [gesotown.status, gesotownEvaluation.matches]);

  const [activeTab, setActiveTab] = useState<ActiveTab>(
    isViewingSharedPlan ? 'blueprint' : 'build',
  );
  const [selectedCustomSlot, setSelectedCustomSlot] = useState<GearSlot>('head');
  const [selectedFreeGearId, setSelectedFreeGearId] = useState<string | null>(
    () => state.freeGears[0]?.id ?? null,
  );
  const [introDismissed, setIntroDismissed] = useState<boolean>(() =>
    loadIntroDismissed(),
  );
  const [helpModalOpen, setHelpModalOpen] = useState(false);
  const [inventoryModalOpen, setInventoryModalOpen] = useState(false);
  const [ownedGearBoxModalOpen, setOwnedGearBoxModalOpen] = useState(false);
  const [presetPickerTarget, setPresetPickerTarget] = useState<
    'custom_slot' | 'multi_weapon' | null
  >(null);
  const [savedImportModalOpen, setSavedImportModalOpen] = useState(false);
  const [savedBuildsModalOpen, setSavedBuildsModalOpen] = useState(false);
  const [saveModalState, setSaveModalState] = useState<{
    initialName: string;
    isSharedPreview: boolean;
  } | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => {
      setToastMessage(null);
    }, 2800);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const switchTab = useCallback((nextTab: ActiveTab) => {
    setActiveTab(nextTab);
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      try {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch {
        // 一部環境でオプション形式非対応の場合は無視
      }
    }
  }, []);

  // ユーザーが初期構成から編集済みか判定（体験デモの誤消去防止用）
  const isCustomized = useMemo(() => {
    const defMulti = createDefaultMultiWeaponEntries();
    if (state.multiWeaponEntries.length !== defMulti.length) return true;
    for (let i = 0; i < defMulti.length; i++) {
      const a = state.multiWeaponEntries[i];
      const b = defMulti[i];
      if (a.label !== b.label) return true;
      for (const slot of ['head', 'clothing', 'shoes'] as const) {
        if (
          a.slots[slot].main !== b.slots[slot].main ||
          a.slots[slot].mainOwned !== b.slots[slot].mainOwned
        ) {
          return true;
        }
        for (let k = 0; k < 3; k++) {
          if (a.slots[slot].subs[k].abilityId !== b.slots[slot].subs[k].abilityId) {
            return true;
          }
        }
      }
    }
    const def = createDefaultCustomSlotBuild();
    const cur = state.customSlotBuild;
    if (cur.label !== def.label) return true;
    for (const slot of ['head', 'clothing', 'shoes'] as const) {
      const a = cur.slots[slot];
      const b = def.slots[slot];
      if (a.main !== b.main || a.mainOwned !== b.mainOwned) return true;
      for (let i = 0; i < 3; i++) {
        if (
          a.subs[i].abilityId !== b.subs[i].abilityId ||
          a.subs[i].owned !== b.subs[i].owned
        ) {
          return true;
        }
      }
    }
    return false;
  }, [state.customSlotBuild, state.multiWeaponEntries]);

  const hasAnyInventory = useMemo(
    () => Object.values(state.inventory).some((v) => typeof v === 'number' && v > 0),
    [state.inventory],
  );

  const handleDismissIntro = () => {
    setIntroDismissed(true);
    saveIntroDismissed(true);
    setHelpModalOpen(false);
  };

  const handleToggleHelp = () => {
    if (activeTab === 'build') {
      const nextDismissed = !introDismissed;
      setIntroDismissed(nextDismissed);
      saveIntroDismissed(nextDismissed);
    } else {
      setHelpModalOpen((open) => !open);
    }
  };

  const handleRunDemo = () => {
    loadMultiWeaponDemoSample();
    setHelpModalOpen(false);
    switchTab('blueprint');
  };

  const customSavedByOwnedTotal = customSlotEvaluation
    ? customSlotEvaluation.savedByOwnedSubChunksSum +
      customSlotEvaluation.savedByOwnedMainChunksSum
    : 0;

  const freeGearsSavedByOwnedTotal = freeGearsEvaluation
    ? freeGearsEvaluation.savedByOwnedSubChunksSum +
      freeGearsEvaluation.savedByOwnedMainChunksSum
    : 0;

  const blueprintBadgeSavings =
    state.buildMode === 'free_gears'
      ? freeGearsSavedByOwnedTotal
      : state.buildMode === 'multi_weapon'
        ? multiWeaponResult?.savedChunksVsRaw ?? 0
        : customSavedByOwnedTotal;

  const savedCustomBuildsCount = useMemo(
    () => savedBuilds.filter((b) => b.mode === 'custom_slot').length,
    [savedBuilds],
  );

  const handleGoToBuildSlot = (slot: GearSlot) => {
    setSelectedCustomSlot(slot);
    switchTab('build');
  };

  const handleGoToFreeGear = (id: string | null) => {
    if (id !== null) {
      setSelectedFreeGearId(id);
    }
    switchTab('build');
  };

  const openSaveCurrentModal = () => {
    if (state.buildMode === 'multi_weapon') return;
    setSaveModalState({
      initialName: getDefaultSaveName(
        state.buildMode,
        state.customSlotBuild,
        state.freeGears,
      ),
      isSharedPreview: isViewingSharedPlan,
    });
  };

  const openSaveAliasModal = () => {
    if (state.buildMode === 'multi_weapon') return;
    const baseName = activeSavedBuild?.name ?? getDefaultSaveName(
      state.buildMode,
      state.customSlotBuild,
      state.freeGears,
    );
    const suffix = ' の別案';
    const aliasName = `${baseName.slice(0, MAX_SAVED_BUILD_NAME_LENGTH - suffix.length)}${suffix}`;
    setSaveModalState({
      initialName: aliasName,
      isSharedPreview: false,
    });
  };

  const handleOverwriteSavedBuild = () => {
    const res = overwriteActiveSavedBuild();
    if (res.ok && res.entry) {
      showToast(`「${res.entry.name}」を上書き保存しました`);
    } else if (res.error) {
      showToast(res.error);
    }
  };

  const handleLoadSavedBuild = (id: string) => {
    const loaded = loadSavedBuild(id);
    if (!loaded) return;
    if (loaded.mode === 'free_gears') {
      setSelectedFreeGearId(loaded.freeGears[0]?.id ?? null);
    }
    showToast(`「${loaded.name}」を読み込みました`);
  };

  const handleRenameSavedBuild = (id: string, nextName: string) => {
    const res = renameSavedBuild(id, nextName);
    if (res.ok && res.entry) {
      showToast(`名前を「${res.entry.name}」に変更しました`);
    }
    return res;
  };

  const handleDuplicateSavedBuild = (id: string) => {
    const res = duplicateSavedBuild(id);
    if (res.ok && res.entry) {
      showToast(`「${res.entry.name}」を作成しました`);
    }
    return res;
  };

  const handleDeleteSavedBuild = (id: string) => {
    const res = deleteSavedBuild(id);
    if (res.ok) {
      showToast('マイ構成を削除しました');
    }
    return res;
  };

  const handleApplyOptimizedSubs = () => {
    const opt = customSlotSubOptimization;
    if (!opt || !opt.canOptimize) return;
    applyOptimizedCustomSlotSubs();
    showToast(
      opt.savedChunks > 0
        ? `サブを最安配置に並び替えました（-${opt.savedChunks}個）`
        : `不足が最小になる配置に並び替えました（不足 -${opt.savedShortage}個）`,
    );
  };

  const handleRevertOptimizedSubs = () => {
    if (!subOptimizationSnapshot) return;
    revertOptimizedCustomSlotSubs();
    showToast('並び替え前の配置に戻しました');
  };

  const handleApplyVer12Inventory = () => {
    applyVer12Inventory();
    showToast('Ver.12配布かけら（各100個）を反映しました');
  };

  const handleAddOwnedGear: typeof addOwnedGear = (params) => {
    const res = addOwnedGear(params);
    if (res.ok && res.item) {
      showToast(`手持ちギア「${res.item.label}」を登録しました`);
    }
    return res;
  };

  const handleUpdateOwnedGear: typeof updateOwnedGear = (id, patch) => {
    const res = updateOwnedGear(id, patch);
    if (res.ok && res.item) {
      showToast(`手持ちギア「${res.item.label}」を更新しました`);
    }
    return res;
  };

  const handleDuplicateOwnedGear: typeof duplicateOwnedGear = (id) => {
    const res = duplicateOwnedGear(id);
    if (res.ok && res.item) {
      showToast(`手持ちギア「${res.item.label}」を複製しました`);
    }
    return res;
  };

  const handleRemoveOwnedGear: typeof removeOwnedGear = (id) => {
    const res = removeOwnedGear(id);
    if (res.ok) {
      showToast('手持ちギアを削除しました');
    }
    return res;
  };

  const handleRejectMultiWeaponAdjustment = (adjustmentId: string) => {
    rejectMultiWeaponAdjustment(adjustmentId);
    showToast('この変更を却下して再計算しました');
  };

  const handleRestoreMultiWeaponAdjustment = (adjustmentId: string) => {
    restoreMultiWeaponAdjustment(adjustmentId);
    showToast('変更を元に戻して再計算しました');
  };

  const handleResetRejectedAdjustments = () => {
    resetRejectedMultiWeaponAdjustments();
    showToast('却下した変更をすべて元に戻しました');
  };

  const handleExportMultiWeaponToFreeGears = (mode: 'replace' | 'append') => {
    const res = exportMultiWeaponToFreeGears(mode);
    if (!res.ok) {
      if (res.error) showToast(res.error);
      return;
    }
    showToast(
      mode === 'append'
        ? `最小ギア ${res.count ?? 0}個を「自由ギア」へ追加しました`
        : `最小ギア ${res.count ?? 0}個を「自由ギア」へ送りました`,
    );
    switchTab('build');
  };

  const firstMissingFreeGear = freeGearsMissingSummary.missingItems[0] ?? null;
  const effectiveSelectedFreeGearId =
    state.freeGears.find((g) => g.id === selectedFreeGearId)?.id ??
    state.freeGears[0]?.id ??
    null;

  return (
    <div className="min-h-screen overflow-x-hidden bg-slate-50 text-slate-900">
      {/* 固定ヘッダー */}
      <header className="fixed inset-x-0 top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-lg items-center justify-between gap-1.5 px-3">
          <div className="flex min-w-0 items-center gap-2">
            {/* オリジナル幾何学ギアアイコン */}
            <svg
              width="28"
              height="28"
              viewBox="0 0 28 28"
              fill="none"
              aria-hidden="true"
              className="shrink-0 rounded-lg bg-cyan-600 p-1 text-white"
            >
              <circle cx="14" cy="14" r="6.5" stroke="currentColor" strokeWidth="2.2" />
              <circle cx="14" cy="14" r="2.2" fill="currentColor" />
              <path
                d="M14 3.5V6.5M14 21.5V24.5M3.5 14H6.5M21.5 14H24.5M6.6 6.6L8.7 8.7M19.3 19.3L21.4 21.4M21.4 6.6L19.3 8.7M8.7 19.3L6.6 21.4"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            <h1 className="truncate text-[14px] font-extrabold tracking-tight text-slate-900">
              イカギア最安ナビ
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => setOwnedGearBoxModalOpen(true)}
              aria-label="手持ちギアボックス"
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2 text-[11px] font-bold text-slate-800 transition hover:border-emerald-400 hover:bg-emerald-50 active:scale-[0.98]"
            >
              <SlotIcon slot="clothing" className="h-3.5 w-3.5 text-emerald-600" />
              <span>手持ち</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                  effectiveOwnedGearPool.length > 0
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-200 text-slate-600'
                }`}
              >
                {effectiveOwnedGearPool.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setInventoryModalOpen(true)}
              aria-label="手持ちかけら設定"
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2 text-[11px] font-bold text-slate-800 transition hover:border-cyan-400 hover:bg-cyan-50 active:scale-[0.98]"
            >
              <ChunkHexIcon className="h-3.5 w-3.5 text-cyan-600" />
              <span>かけら</span>
              {state.ver12PresetApplied ? (
                <span className="rounded-full bg-fuchsia-600 px-1.5 py-0.5 text-[9px] font-bold text-white">
                  Ver.12
                </span>
              ) : !hasAnyInventory ? (
                <span className="rounded-full bg-cyan-50 px-1 py-0.5 text-[9px] font-bold text-cyan-700 ring-1 ring-cyan-200">
                  未設定
                </span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={handleToggleHelp}
              aria-label="使い方を表示"
              aria-expanded={activeTab === 'build' ? !introDismissed : helpModalOpen}
              className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 transition hover:border-cyan-400 hover:bg-cyan-50 hover:text-cyan-700"
            >
              <HelpIcon className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      {/* 共通軽量トースト通知 */}
      <ToastBanner
        message={toastMessage}
        onDismiss={() => setToastMessage(null)}
      />

      {/* メインコンテンツ */}
      <main
        className={`mx-auto max-w-lg px-3 pt-[72px] ${
          activeTab === 'build' ? 'pb-48' : 'pb-28'
        }`}
      >
        {/* 共有URLプレビューバナー */}
        {isViewingSharedPlan ? (
          <section
            role="status"
            className="mb-4 rounded-2xl border border-cyan-300 bg-cyan-50 p-3.5 shadow-xs"
          >
            <p className="text-xs font-bold text-cyan-950">
              共有URLの構成を表示しています（あなたの保存データは変更されていません）
            </p>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={saveSharedPlanToLocal}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-cyan-600 px-2.5 text-xs font-bold text-white hover:bg-cyan-700"
              >
                自分の端末に保存
              </button>
              <button
                type="button"
                onClick={discardSharedPlan}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                保存データに戻す
              </button>
            </div>
            {state.buildMode !== 'multi_weapon' ? (
              <button
                type="button"
                onClick={() =>
                  setSaveModalState({
                    initialName: getDefaultSaveName(
                      state.buildMode === 'free_gears' ? 'free_gears' : 'custom_slot',
                      state.customSlotBuild,
                      state.freeGears,
                    ),
                    isSharedPreview: true,
                  })
                }
                className="mt-2 inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-cyan-300 bg-white px-2.5 text-xs font-extrabold text-cyan-800 hover:bg-cyan-100/60"
              >
                <BookmarkIcon className="h-4 w-4 shrink-0 text-cyan-600" />
                <span>マイ構成に保存（作業データは保持）</span>
              </button>
            ) : null}
          </section>
        ) : null}

        {/* 破損／旧形式 共有URLフォールバック通知 */}
        {sharedUrlNotice ? (
          <section
            role="status"
            className="mb-4 flex items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-950"
          >
            <span>{sharedUrlNotice}</span>
            <button
              type="button"
              onClick={dismissSharedUrlNotice}
              className="inline-flex min-h-[44px] shrink-0 items-center rounded-lg px-2 text-xs font-bold text-amber-800 hover:bg-amber-100"
            >
              閉じる
            </button>
          </section>
        ) : null}

        {activeTab === 'build' ? (
          <BuildTab
            buildMode={state.buildMode}
            customSlotBuild={state.customSlotBuild}
            selectedCustomSlot={selectedCustomSlot}
            customSlotSubOptimization={customSlotSubOptimization}
            subOptimizationSnapshot={subOptimizationSnapshot}
            multiWeaponEntries={state.multiWeaponEntries}
            multiWeaponComparison={multiWeaponComparison}
            multiWeaponPlanVariant={multiWeaponPlanVariant}
            multiWeaponResult={multiWeaponResult}
            ownedGearPoolCount={effectiveOwnedGearPool.length}
            savedCustomBuildsCount={savedCustomBuildsCount}
            freeGears={state.freeGears}
            selectedFreeGearId={selectedFreeGearId}
            savedBuildsCount={savedBuilds.length}
            activeSavedBuild={activeSavedBuild}
            isActiveSavedBuildDirty={isActiveSavedBuildDirty}
            showIntroGuide={!introDismissed}
            isCustomized={isCustomized}
            onChangeBuildMode={setBuildMode}
            onSelectCustomSlot={setSelectedCustomSlot}
            onSelectFreeGear={setSelectedFreeGearId}
            onRunDemo={handleRunDemo}
            onDismissIntroGuide={handleDismissIntro}
            onOpenSavedBuilds={() => setSavedBuildsModalOpen(true)}
            onOpenSaveBuild={openSaveCurrentModal}
            onOverwriteSavedBuild={handleOverwriteSavedBuild}
            onOpenSaveBuildAsAlias={openSaveAliasModal}
            onDetachActiveSavedBuild={detachActiveSavedBuild}
            onOpenCustomSlotPresetPicker={() => setPresetPickerTarget('custom_slot')}
            onChangeCustomSlotLabel={setCustomSlotLabel}
            onSetCustomSlotMain={setCustomSlotMain}
            onToggleCustomSlotMainOwned={toggleCustomSlotMainOwned}
            onApplySameAsMain13={applySameAsMain13}
            onSetCustomSlotSub={setCustomSlotSub}
            onToggleCustomSlotSubOwned={toggleCustomSlotSubOwned}
            onClearCustomSlot={clearCustomSlot}
            onApplyOptimizedCustomSlotSubs={handleApplyOptimizedSubs}
            onRevertOptimizedCustomSlotSubs={handleRevertOptimizedSubs}
            onSelectMultiWeaponPlanVariant={setMultiWeaponPlanVariant}
            onOpenOwnedGearBox={() => setOwnedGearBoxModalOpen(true)}
            onOpenMultiWeaponPresetPicker={() => setPresetPickerTarget('multi_weapon')}
            onOpenMultiWeaponSavedImportPicker={() => setSavedImportModalOpen(true)}
            onRemoveMultiWeapon={(id) => {
              removeMultiWeapon(id);
              showToast('対象ブキを削除しました');
            }}
            onSetMultiWeaponLabel={setMultiWeaponLabel}
            onSetMultiWeaponSlotMain={setMultiWeaponSlotMain}
            onToggleMultiWeaponSlotMainOwned={toggleMultiWeaponSlotMainOwned}
            onSetMultiWeaponSlotSub={setMultiWeaponSlotSub}
            onToggleMultiWeaponSlotSubOwned={toggleMultiWeaponSlotSubOwned}
            onApplyMultiWeaponSlotMain13={applyMultiWeaponSlotMain13}
            onClearMultiWeaponSlot={clearMultiWeaponSlot}
            onAddFreeGear={addFreeGear}
            onDuplicateFreeGear={duplicateFreeGear}
            onRemoveFreeGear={removeFreeGear}
            onSetFreeGearSlot={setFreeGearSlot}
            onSetFreeGearLabel={setFreeGearLabel}
            onSetFreeGearMain={setFreeGearMain}
            onToggleFreeGearMainOwned={toggleFreeGearMainOwned}
            onSetFreeGearSub={setFreeGearSub}
            onToggleFreeGearSubOwned={toggleFreeGearSubOwned}
            onApplyFreeGearMain13={applyFreeGearMain13}
            onClearFreeGear={clearFreeGear}
          />
        ) : null}

        {activeTab === 'blueprint' ? (
          state.buildMode === 'free_gears' ? (
            <FreeGearBlueprintView
              items={state.freeGears}
              evaluation={freeGearsEvaluation}
              missingSummary={freeGearsMissingSummary}
              inventory={state.inventory}
              onToggleCreated={toggleFreeGearCreated}
              onOpenInventory={() => setInventoryModalOpen(true)}
              onGoToFreeGear={handleGoToFreeGear}
              onOpenSaveBuild={openSaveCurrentModal}
              onNotify={showToast}
            />
          ) : state.buildMode === 'multi_weapon' ? (
            <MultiWeaponBlueprintView
              entries={state.multiWeaponEntries}
              comparison={multiWeaponComparison}
              planVariant={multiWeaponPlanVariant}
              inventory={state.inventory}
              highPriorityGearIds={highPriorityGesotownGearIds}
              missingSummary={multiWeaponMissingSummary}
              freeGearsCount={state.freeGears.length}
              onSelectPlanVariant={setMultiWeaponPlanVariant}
              onRejectAdjustment={handleRejectMultiWeaponAdjustment}
              onRestoreAdjustment={handleRestoreMultiWeaponAdjustment}
              onResetRejectedAdjustments={handleResetRejectedAdjustments}
              onOpenInventory={() => setInventoryModalOpen(true)}
              onGoToBuildTab={() => switchTab('build')}
              onExportToFreeGears={handleExportMultiWeaponToFreeGears}
              onNotify={showToast}
            />
          ) : (
            <CustomSlotBlueprintView
              build={state.customSlotBuild}
              evaluation={customSlotEvaluation}
              missingSummary={customSlotMissingSummary}
              inventory={state.inventory}
              onOpenInventory={() => setInventoryModalOpen(true)}
              onGoToBuildSlot={handleGoToBuildSlot}
              onOpenSaveBuild={openSaveCurrentModal}
              onNotify={showToast}
            />
          )
        ) : null}

        {activeTab === 'gesotown' ? (
          <GesotownTab
            buildMode={state.buildMode}
            customSlotMissingCount={customSlotMissingSummary.missingCount}
            multiWeaponCount={state.multiWeaponEntries.length}
            multiWeaponMissingCount={multiWeaponMissingSummary.totalMissingSlots}
            freeGearsEmpty={state.freeGears.length === 0}
            freeGearsMissingCount={freeGearsMissingSummary.totalMissingSlots}
            status={gesotown.status}
            data={gesotown.data}
            evaluation={gesotownEvaluation}
            hasTargetBlueprint={
              state.buildMode === 'free_gears'
                ? freeGearsEvaluation !== null
                : state.buildMode === 'multi_weapon'
                  ? multiWeaponResult !== null
                  : customSlotEvaluation !== null
            }
            targetLabelMap={targetLabelMap}
            onReload={gesotown.reload}
            onGoToBuildTab={() => {
              if (state.buildMode === 'free_gears') {
                if (firstMissingFreeGear) {
                  setSelectedFreeGearId(firstMissingFreeGear.id);
                }
              } else if (customSlotMissingSummary.missingSlots.length > 0) {
                setSelectedCustomSlot(customSlotMissingSummary.missingSlots[0]);
              }
              switchTab('build');
            }}
          />
        ) : null}

        <DisclaimerFooter />
      </main>

      {/* 固定サマリーCTAバー（タブ1表示時・ボトムナビ直上） */}
      {activeTab === 'build' ? (
        <div className="fixed inset-x-0 bottom-[60px] z-30 border-t border-slate-200 bg-white/95 shadow-[0_-4px_12px_rgba(15,23,42,0.06)] backdrop-blur">
          <div className="mx-auto flex max-w-lg items-center justify-between gap-2 px-3 py-2">
            {state.buildMode === 'free_gears' ? (
              state.freeGears.length === 0 ? (
                <>
                  <div
                    role="status"
                    className="min-w-0 flex-1 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-2"
                  >
                    <p className="text-[11px] font-extrabold text-amber-950">
                      ギアを1つ以上追加してください
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled
                    className="inline-flex min-h-[44px] shrink-0 cursor-not-allowed items-center justify-center rounded-xl bg-slate-200 px-3 text-xs font-extrabold text-slate-400"
                  >
                    ② 設計図を見る →
                  </button>
                </>
              ) : freeGearsEvaluation ? (
                <>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900">
                      未作成 {freeGearsEvaluation.activeGearCount}ギア：あと必要かけら{' '}
                      <span className="text-base font-extrabold text-cyan-700">
                        {freeGearsEvaluation.totalChunksNeededSum}個
                      </span>
                    </p>
                    <p className="truncate text-[11px] font-semibold text-emerald-700">
                      {freeGearsEvaluation.allDone
                        ? 'すべて作成済み・完成済み！'
                        : freeGearsSavedByOwnedTotal > 0
                          ? `所持分で ${freeGearsSavedByOwnedTotal}個 お得！`
                          : '所持済みチェックで差分を計算'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => switchTab('blueprint')}
                    className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl bg-cyan-600 px-3.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-cyan-700 active:scale-[0.98]"
                  >
                    ② 設計図を見る →
                  </button>
                </>
              ) : (
                <>
                  <div
                    role="status"
                    className="min-w-0 flex-1 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1.5"
                  >
                    <p className="truncate text-[11px] font-extrabold text-amber-950">
                      未設定の枠があと {freeGearsMissingSummary.totalMissingSlots} 枠あります（
                      {freeGearsMissingSummary.missingItems
                        .map((m) => m.displayName)
                        .join('・')}
                      ）
                    </p>
                    {firstMissingFreeGear &&
                    firstMissingFreeGear.id !== effectiveSelectedFreeGearId ? (
                      <button
                        type="button"
                        onClick={() => setSelectedFreeGearId(firstMissingFreeGear.id)}
                        className="mt-0.5 text-[11px] font-extrabold text-cyan-700 underline underline-offset-2"
                      >
                        未設定のギアへ移動 →
                      </button>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    disabled
                    className="inline-flex min-h-[44px] shrink-0 cursor-not-allowed items-center justify-center rounded-xl bg-slate-200 px-3 text-xs font-extrabold text-slate-400"
                  >
                    ② 設計図を見る →
                  </button>
                </>
              )
            ) : state.buildMode === 'multi_weapon' ? (
              state.multiWeaponEntries.length < MIN_MULTI_WEAPONS ? (
                <>
                  <div
                    role="status"
                    className="min-w-0 flex-1 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1.5"
                  >
                    <p className="text-[11px] font-extrabold text-amber-950">
                      もう1ブキ追加すると、兼用できるギアと節約プランを計算します
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled
                    className="inline-flex min-h-[44px] shrink-0 cursor-not-allowed items-center justify-center rounded-xl bg-slate-200 px-3 text-xs font-extrabold text-slate-400"
                  >
                    ② 設計図を見る →
                  </button>
                </>
              ) : multiWeaponResult ? (
                <>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900">
                      作るギア{' '}
                      <span className="text-base font-extrabold text-cyan-700">
                        {multiWeaponResult.totalPhysicalGearCount}個
                      </span>
                      {multiWeaponResult.savedGearCount > 0 ? (
                        <span className="ml-1 text-[11px] font-extrabold text-emerald-700">
                          （-{multiWeaponResult.savedGearCount}個削減）
                        </span>
                      ) : null}
                    </p>
                    <p className="truncate text-[11px] font-semibold text-slate-600">
                      必要かけら {multiWeaponResult.totalChunksNeededSum}個
                      {multiWeaponResult.savedChunksVsRaw > 0
                        ? `・-${multiWeaponResult.savedChunksVsRaw}個お得`
                        : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => switchTab('blueprint')}
                    className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl bg-cyan-600 px-3.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-cyan-700 active:scale-[0.98]"
                  >
                    ② 設計図を見る →
                  </button>
                </>
              ) : (
                <>
                  <div
                    role="status"
                    className="min-w-0 flex-1 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1.5"
                  >
                    <p className="truncate text-[11px] font-extrabold text-amber-950">
                      未設定の枠があと {multiWeaponMissingSummary.totalMissingSlots} 枠あります（
                      {multiWeaponMissingSummary.missingEntries
                        .map((m) => m.label)
                        .join('・')}
                      ）
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled
                    className="inline-flex min-h-[44px] shrink-0 cursor-not-allowed items-center justify-center rounded-xl bg-slate-200 px-3 text-xs font-extrabold text-slate-400"
                  >
                    ② 設計図を見る →
                  </button>
                </>
              )
            ) : customSlotEvaluation ? (
              <>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900">
                    あと必要かけら{' '}
                    <span className="text-base font-extrabold text-cyan-700">
                      {customSlotEvaluation.totalChunksNeededSum}個
                    </span>
                  </p>
                  <p className="truncate text-[11px] font-semibold text-emerald-700">
                    {customSlotEvaluation.allCompleted
                      ? '3部位すべて完成済み！'
                      : customSavedByOwnedTotal > 0
                        ? `所持分で ${customSavedByOwnedTotal}個 お得！`
                        : '所持済みチェックで差分を計算'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => switchTab('blueprint')}
                  className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl bg-cyan-600 px-3.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-cyan-700 active:scale-[0.98]"
                >
                  ② 設計図を見る →
                </button>
              </>
            ) : (
              <>
                <div
                  role="status"
                  className="min-w-0 flex-1 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1.5"
                >
                  <p className="text-[11px] font-extrabold text-amber-950">
                    未設定の枠があと {customSlotMissingSummary.missingCount} 枠あります（
                    {customSlotMissingSummary.missingSlots
                      .map((s) => SLOT_LABELS[s])
                      .join('・')}
                    ）
                  </p>
                  {customSlotMissingSummary.missingSlots.length > 0 &&
                  customSlotMissingSummary.missingSlots[0] !== selectedCustomSlot ? (
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedCustomSlot(customSlotMissingSummary.missingSlots[0])
                      }
                      className="mt-0.5 text-[11px] font-extrabold text-cyan-700 underline underline-offset-2"
                    >
                      {SLOT_LABELS[customSlotMissingSummary.missingSlots[0]]}
                      タブへ移動 →
                    </button>
                  ) : null}
                </div>
                <button
                  type="button"
                  disabled
                  className="inline-flex min-h-[44px] shrink-0 cursor-not-allowed items-center justify-center rounded-xl bg-slate-200 px-3 text-xs font-extrabold text-slate-400"
                >
                  ② 設計図を見る →
                </button>
              </>
            )}
          </div>
        </div>
      ) : null}

      {/* 固定ボトムナビゲーション（3タブ・番号付き導線） */}
      <nav
        aria-label="メインナビゲーション"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white"
      >
        <div className="mx-auto grid h-[60px] max-w-lg grid-cols-3">
          <button
            type="button"
            onClick={() => switchTab('build')}
            aria-current={activeTab === 'build' ? 'page' : undefined}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-bold whitespace-nowrap transition ${
              activeTab === 'build'
                ? 'text-cyan-700'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <WrenchIcon className="h-5 w-5" />
            <span>① つくる</span>
          </button>

          <button
            type="button"
            onClick={() => switchTab('blueprint')}
            aria-current={activeTab === 'blueprint' ? 'page' : undefined}
            className={`relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-bold whitespace-nowrap transition ${
              activeTab === 'blueprint'
                ? 'text-cyan-700'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <BlueprintIcon className="h-5 w-5" />
            <span>② 設計図</span>
            {blueprintBadgeSavings > 0 ? (
              <span className="absolute top-1 right-1.5 rounded-full bg-amber-500 px-1.5 py-0.5 text-[9px] leading-none font-extrabold text-white">
                -{blueprintBadgeSavings}個
              </span>
            ) : null}
          </button>

          <button
            type="button"
            onClick={() => switchTab('gesotown')}
            aria-current={activeTab === 'gesotown' ? 'page' : undefined}
            className={`relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-bold whitespace-nowrap transition ${
              activeTab === 'gesotown'
                ? 'text-cyan-700'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <StoreIcon className="h-5 w-5" />
            <span>③ ゲソタウン</span>
            {gesotown.status === 'ready' && gesotownEvaluation.highPriorityCount > 0 ? (
              <span
                data-testid="gesotown-badge"
                className="absolute top-1 right-2 rounded-full bg-fuchsia-600 px-1.5 py-0.5 text-[9px] leading-none font-extrabold text-white"
              >
                {gesotownEvaluation.highPriorityCount}件
              </span>
            ) : null}
          </button>
        </div>
      </nav>

      {/* 使い方モーダル（タブ2・タブ3表示中にヘッダーの「?」を押したとき） */}
      <ModalSheet
        open={helpModalOpen}
        title="イカギア最安ナビの使い方"
        subtitle="3ステップで必要かけら＆買い時が分かります"
        onClose={() => setHelpModalOpen(false)}
      >
        <IntroGuideCard
          isCustomized={isCustomized}
          inModal
          onRunDemo={handleRunDemo}
          onDismiss={handleDismissIntro}
        />
      </ModalSheet>

      {/* 手持ちかけらモーダル */}
      <InventoryModal
        open={inventoryModalOpen}
        inventory={state.inventory}
        ver12PresetApplied={state.ver12PresetApplied}
        onApplyVer12={handleApplyVer12Inventory}
        onReset={resetInventory}
        onChangeCount={setInventoryCount}
        onClose={() => setInventoryModalOpen(false)}
      />

      {/* 手持ちギアボックスモーダル */}
      <OwnedGearBoxModal
        open={ownedGearBoxModalOpen}
        ownedGearBox={ownedGearBox}
        effectiveOwnedGearPool={effectiveOwnedGearPool}
        onAddOwnedGear={handleAddOwnedGear}
        onUpdateOwnedGear={handleUpdateOwnedGear}
        onDuplicateOwnedGear={handleDuplicateOwnedGear}
        onRemoveOwnedGear={handleRemoveOwnedGear}
        onClose={() => setOwnedGearBoxModalOpen(false)}
      />

      {/* プリセット選択モーダル（1ブキ構成 / 複数ブキ兼用 共用） */}
      <PresetPickerModal
        open={presetPickerTarget !== null}
        title={
          presetPickerTarget === 'multi_weapon'
            ? '兼用するブキを追加（全160種）'
            : 'ブキ構成にプリセットを読み込む'
        }
        onSelectPreset={(presetId) => {
          if (presetPickerTarget === 'multi_weapon') {
            const addedId = addMultiWeaponFromPreset(presetId);
            if (addedId) {
              showToast('兼用対象にブキを追加しました');
            }
          } else {
            loadCustomSlotFromPreset(presetId);
          }
        }}
        onClose={() => setPresetPickerTarget(null)}
      />

      {/* マイ構成から複数ブキ兼用へ取り込むモーダル */}
      <SavedCustomBuildPickerModal
        open={savedImportModalOpen}
        savedBuilds={savedBuilds}
        onSelectSavedBuild={(savedId) => {
          const addedId = addMultiWeaponFromSavedBuild(savedId);
          if (addedId) {
            showToast('マイ構成からブキを追加しました');
          }
        }}
        onClose={() => setSavedImportModalOpen(false)}
      />

      {/* マイ構成に保存モーダル */}
      <SaveBuildModal
        open={saveModalState !== null}
        mode={state.buildMode === 'free_gears' ? 'free_gears' : 'custom_slot'}
        initialName={saveModalState?.initialName ?? ''}
        isSharedPreview={saveModalState?.isSharedPreview ?? false}
        savedBuildsCount={savedBuilds.length}
        customSlotBuild={state.customSlotBuild}
        freeGears={state.freeGears}
        onSave={(name) => {
          const isShared = saveModalState?.isSharedPreview ?? false;
          const res = isShared
            ? saveSharedPreviewAsNew(name)
            : saveCurrentBuildAsNew(name);
          if (res.ok && res.entry) {
            showToast(
              isShared
                ? `共有プラン「${res.entry.name}」をマイ構成に保存しました`
                : `「${res.entry.name}」を保存しました`,
            );
          }
          return res;
        }}
        onClose={() => setSaveModalState(null)}
      />

      {/* マイ構成一覧モーダル */}
      <SavedBuildsModal
        open={savedBuildsModalOpen}
        savedBuilds={savedBuilds}
        activeSavedIdByMode={activeSavedIdByMode}
        dirtySavedBuildByMode={dirtySavedBuildByMode}
        onLoadBuild={handleLoadSavedBuild}
        onRenameBuild={handleRenameSavedBuild}
        onDuplicateBuild={handleDuplicateSavedBuild}
        onDeleteBuild={handleDeleteSavedBuild}
        onClose={() => setSavedBuildsModalOpen(false)}
      />
    </div>
  );
}
