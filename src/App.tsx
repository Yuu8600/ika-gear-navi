import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BlueprintIcon,
  BookmarkIcon,
  DisclaimerFooter,
  HelpIcon,
  IntroGuideCard,
  ModalSheet,
  SlotIcon,
  StoreIcon,
  ToastBanner,
  WrenchIcon,
  loadIntroDismissed,
  saveIntroDismissed,
} from './components';
import { ABILITY_MAP } from './data';
import { BuildTab } from './features/gear-optimizer/components/BuildTab';
import { MultiWeaponBlueprintView } from './features/gear-optimizer/components/MultiWeaponBlueprintView';
import { OwnedGearBoxModal } from './features/gear-optimizer/components/OwnedGearBoxModal';
import { PresetPickerModal } from './features/gear-optimizer/components/PresetPickerModal';
import { SaveBuildModal } from './features/gear-optimizer/components/SaveBuildModal';
import { SavedBuildsModal } from './features/gear-optimizer/components/SavedBuildsModal';
import { getDefaultSaveName } from './features/gear-optimizer/savedBuilds';
import { useGearPlanState } from './features/gear-optimizer/useGearPlanState';
import {
  GesotownTab,
  evaluateGesotownMatches,
  useGesotownData,
} from './features/gesotown';
import type { SharedPhysicalGearPlan } from './types/gear';

type MainTab = 'build' | 'blueprint' | 'gesotown';

export function App() {
  const {
    weaponEntries,
    planVariant,
    comparison,
    activeResult,
    missingSummary,
    blueprintPlans,
    ownedGearBox,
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
    setWeaponSlotSub,
    applyWeaponSlotMain13,
    clearWeaponSlot,
    loadDemoSample,
    setPlanVariant,
    addOwnedGear,
    updateOwnedGear,
    duplicateOwnedGear,
    removeOwnedGear,
    markPhysicalGearAsCrafted,
    togglePhysicalGearSubOwned,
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
  } = useGearPlanState();

  const [activeTab, setActiveTab] = useState<MainTab>(() =>
    isViewingSharedPlan ? 'blueprint' : 'build',
  );
  const [introDismissed, setIntroDismissed] = useState<boolean>(() =>
    loadIntroDismissed(),
  );
  const [helpModalOpen, setHelpModalOpen] = useState(false);
  const [ownedGearBoxModalOpen, setOwnedGearBoxModalOpen] = useState(false);
  const [presetPickerOpen, setPresetPickerOpen] = useState(false);
  const [savedBuildsModalOpen, setSavedBuildsModalOpen] = useState(false);
  const [saveBuildModalState, setSaveBuildModalState] = useState<{
    open: boolean;
    isSharedPreview: boolean;
    initialName: string;
  }>({
    open: false,
    isSharedPreview: false,
    initialName: '',
  });
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(toastTimerRef.current);
    }
    if (typeof window !== 'undefined') {
      toastTimerRef.current = window.setTimeout(() => {
        setToastMessage(null);
        toastTimerRef.current = null;
      }, 2800);
    }
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToastMessage(null);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const switchTab = useCallback((tab: MainTab) => {
    setActiveTab(tab);
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      try {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch {
        // jsdom 等の未実装環境では無視
      }
    }
  }, []);

  const gesotown = useGesotownData();

  const gesotownEvaluation = useMemo(
    () => evaluateGesotownMatches(gesotown.data?.items ?? [], blueprintPlans),
    [gesotown.data, blueprintPlans],
  );

  const highPriorityGesotownGearIds = useMemo(() => {
    const ids = new Set<string>();
    for (const match of gesotownEvaluation.matches) {
      if (match.rank !== 'SS' && match.rank !== 'S') continue;
      for (const detail of match.matchedGears) {
        ids.add(detail.gearId);
      }
    }
    return ids;
  }, [gesotownEvaluation.matches]);

  const targetLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (let i = 0; i < weaponEntries.length; i++) {
      const entry = weaponEntries[i];
      map.set(entry.id, entry.label.trim() || `ブキ #${i + 1}`);
    }
    return map;
  }, [weaponEntries]);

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
    loadDemoSample();
    setHelpModalOpen(false);
    switchTab('blueprint');
  };

  const handleAddWeaponFromPreset = (presetId: string) => {
    const newId = addWeaponFromPreset(presetId);
    setPresetPickerOpen(false);
    if (newId) {
      showToast('ブキを追加しました');
    }
  };

  const handleAddEmptyWeapon = (): string | null => {
    const newId = addEmptyWeapon();
    if (newId) {
      showToast('空の構成を追加しました');
    }
    return newId;
  };

  const handleOpenSaveCurrentBuild = () => {
    setSaveBuildModalState({
      open: true,
      isSharedPreview: false,
      initialName: getDefaultSaveName(weaponEntries),
    });
  };

  const handleOpenSaveBuildAsAlias = () => {
    const baseName = activeSavedBuild
      ? `${activeSavedBuild.name} 別案`
      : getDefaultSaveName(weaponEntries);
    setSaveBuildModalState({
      open: true,
      isSharedPreview: false,
      initialName: baseName,
    });
  };

  const handleOpenSaveSharedPreview = () => {
    setSaveBuildModalState({
      open: true,
      isSharedPreview: true,
      initialName: getDefaultSaveName(weaponEntries),
    });
  };

  const handleSubmitSaveBuild = (name: string) => {
    const res = saveBuildModalState.isSharedPreview
      ? saveSharedPlanToSavedBuilds(name)
      : saveCurrentAsNewBuild(name);
    if (res.ok && res.entry) {
      showToast(
        saveBuildModalState.isSharedPreview
          ? `共有構成をマイ構成「${res.entry.name}」に保存しました`
          : `マイ構成「${res.entry.name}」を保存しました`,
      );
    }
    return res;
  };

  const handleOverwriteActiveSavedBuild = () => {
    const res = overwriteActiveSavedBuild();
    if (res.ok && res.entry) {
      showToast(`「${res.entry.name}」を上書き保存しました`);
    } else if (res.error) {
      showToast(res.error);
    }
  };

  const handleLoadSavedBuild = (id: string) => {
    const loaded = loadSavedBuild(id);
    if (loaded) {
      showToast(`マイ構成「${loaded.name}」を読み込みました`);
    }
  };

  const handleRenameSavedBuild = (id: string, nextName: string) => {
    const res = renameSavedBuild(id, nextName);
    if (res.ok && res.entry) {
      showToast(`「${res.entry.name}」に名前を変更しました`);
    }
    return res;
  };

  const handleDuplicateSavedBuild = (id: string) => {
    const res = duplicateSavedBuild(id);
    if (res.ok && res.entry) {
      showToast(`「${res.entry.name}」を複製しました`);
    }
    return res;
  };

  const handleDeleteSavedBuild = (id: string) => {
    const target = savedBuilds.find((b) => b.id === id);
    const res = deleteSavedBuild(id);
    if (res.ok) {
      showToast(
        target
          ? `マイ構成「${target.name}」を削除しました`
          : 'マイ構成を削除しました',
      );
    }
    return res;
  };

  const handleAddOwnedGear: typeof addOwnedGear = (params) => {
    const res = addOwnedGear(params);
    if (res.ok && res.item) {
      showToast(`持ってるギア「${res.item.label}」を登録しました`);
    }
    return res;
  };

  const handleUpdateOwnedGear: typeof updateOwnedGear = (id, patch) => {
    const res = updateOwnedGear(id, patch);
    if (res.ok && res.item) {
      showToast(`持ってるギア「${res.item.label}」を更新しました`);
    }
    return res;
  };

  const handleDuplicateOwnedGear: typeof duplicateOwnedGear = (id) => {
    const res = duplicateOwnedGear(id);
    if (res.ok && res.item) {
      showToast(`持ってるギア「${res.item.label}」を複製しました`);
    }
    return res;
  };

  const handleRemoveOwnedGear: typeof removeOwnedGear = (id) => {
    const res = removeOwnedGear(id);
    if (res.ok) {
      showToast('持ってるギアを削除しました');
    }
    return res;
  };

  const handleMarkGearCrafted = (physicalGear: SharedPhysicalGearPlan) => {
    const res = markPhysicalGearAsCrafted(physicalGear);
    if (!res.ok) {
      if (res.error) showToast(res.error);
      return;
    }
    if (res.action === 'updated' && res.item) {
      showToast(`持ってるギア「${res.item.label}」を完成状態に更新しました！`);
    } else if (res.item) {
      showToast(`「${res.item.label}」を持ってるギアに登録しました！`);
    }
  };

  const handleToggleGearSubOwned = (
    physicalGear: SharedPhysicalGearPlan,
    subIndex: 0 | 1 | 2,
  ) => {
    const res = togglePhysicalGearSubOwned(physicalGear, subIndex);
    if (!res.ok) {
      if (res.error) showToast(res.error);
      return;
    }
    if (res.completedGear) {
      showToast('ギアが完成しました！（準備OKに移動）');
      return;
    }
    if (res.abilityId) {
      const shortName = ABILITY_MAP[res.abilityId].shortNameJa;
      if (res.action === 'marked_owned') {
        showToast(`${shortName}を「所持済」にしました`);
      } else if (res.action === 'unmarked_owned') {
        showToast(`${shortName}の「所持済」を解除しました`);
      }
    }
  };

  const workGearCount = activeResult
    ? Math.max(
        0,
        activeResult.totalPhysicalGearCount -
          activeResult.ownedGearExactReuseCount,
      )
    : 0;

  return (
    <div className="min-h-screen overflow-x-hidden bg-slate-50 text-slate-900">
      {/* 固定ヘッダー（超スッキリ2ボタン構成：持ってるギア ＋ ？） */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-md items-center justify-between gap-2 px-3">
          <div className="flex min-w-0 items-center gap-1.5">
            <svg
              aria-hidden="true"
              viewBox="0 0 28 28"
              className="h-6 w-6 shrink-0 text-cyan-600"
              fill="none"
            >
              <rect
                x="2"
                y="2"
                width="24"
                height="24"
                rx="7"
                fill="currentColor"
                fillOpacity="0.12"
              />
              <circle
                cx="14"
                cy="14"
                r="5.5"
                stroke="currentColor"
                strokeWidth="2.2"
              />
              <path
                d="M14 3.5V6.5M14 21.5V24.5M3.5 14H6.5M21.5 14H24.5M6.6 6.6L8.7 8.7M19.3 19.3L21.4 21.4M21.4 6.6L19.3 8.7M8.7 19.3L6.6 21.4"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            <h1 className="truncate text-[15px] font-extrabold tracking-tight text-slate-900">
              イカギア最安ナビ
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setOwnedGearBoxModalOpen(true)}
              aria-label="持ってるギア"
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-bold whitespace-nowrap text-slate-800 transition hover:border-emerald-400 hover:bg-emerald-50 active:scale-[0.98]"
            >
              <SlotIcon slot="clothing" className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span>持ってるギア</span>
              <span
                className={`min-w-[22px] rounded-full px-1.5 py-0.5 text-center text-[10px] font-extrabold tabular-nums ${
                  ownedGearBox.length > 0
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-200 text-slate-600'
                }`}
              >
                {ownedGearBox.length}
              </span>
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
      <ToastBanner message={toastMessage} onDismiss={dismissToast} />

      {/* メインコンテンツ */}
      <main
        className={`mx-auto max-w-md px-3 pt-4 ${
          activeTab === 'build' ? 'pb-48' : 'pb-28'
        }`}
      >
        {/* 無効・終了共有URLの控えめな通知バナー */}
        {sharedNotice ? (
          <div
            role="status"
            className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950"
          >
            <p className="font-semibold">{sharedNotice}</p>
            <button
              type="button"
              onClick={dismissSharedNotice}
              className="inline-flex min-h-[44px] shrink-0 items-center px-2 text-xs font-bold text-amber-800 hover:underline"
            >
              閉じる
            </button>
          </div>
        ) : null}

        {/* 共有URLプレビューバナー */}
        {isViewingSharedPlan ? (
          <div
            role="status"
            className="mb-3 rounded-2xl border border-cyan-300 bg-cyan-50 p-3 text-xs text-cyan-950 shadow-xs"
          >
            <p className="font-bold">
              共有URLの構成（{weaponEntries.length}ブキ）をプレビュー表示中です
            </p>
            <p className="mt-0.5 text-[11px] text-cyan-900">
              お使いの端末に保存済みの構成はまだ上書きされていません。
            </p>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={adoptSharedPlan}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-cyan-600 px-3 text-xs font-bold text-white hover:bg-cyan-700"
              >
                この構成を端末に保存
              </button>
              <button
                type="button"
                onClick={exitSharedPlanView}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-cyan-300 bg-white px-3 text-xs font-bold text-cyan-800 hover:bg-cyan-100/60"
              >
                元の構成に戻る
              </button>
            </div>
            <button
              type="button"
              onClick={handleOpenSaveSharedPreview}
              className="mt-2 inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-cyan-300 bg-white px-3 text-xs font-extrabold text-cyan-900 hover:bg-cyan-100/60"
            >
              <BookmarkIcon className="h-4 w-4 shrink-0 text-cyan-600" />
              <span>マイ構成に保存（作業データはそのまま）</span>
            </button>
          </div>
        ) : null}

        {activeTab === 'build' ? (
          <BuildTab
            weaponEntries={weaponEntries}
            comparison={comparison}
            planVariant={planVariant}
            activeResult={activeResult}
            ownedGearCount={ownedGearBox.length}
            savedBuildsCount={savedBuilds.length}
            activeSavedBuild={activeSavedBuild}
            isActiveSavedBuildDirty={isActiveSavedBuildDirty}
            showIntroGuide={!introDismissed}
            isCustomized={isCustomized}
            onRunDemo={handleRunDemo}
            onDismissIntroGuide={handleDismissIntro}
            onOpenSavedBuilds={() => setSavedBuildsModalOpen(true)}
            onOpenSaveBuild={handleOpenSaveCurrentBuild}
            onOverwriteSavedBuild={handleOverwriteActiveSavedBuild}
            onOpenSaveBuildAsAlias={handleOpenSaveBuildAsAlias}
            onDetachActiveSavedBuild={detachActiveSavedBuild}
            onSelectPlanVariant={setPlanVariant}
            onOpenOwnedGearBox={() => setOwnedGearBoxModalOpen(true)}
            onOpenPresetPicker={() => setPresetPickerOpen(true)}
            onAddEmptyWeapon={handleAddEmptyWeapon}
            onRemoveWeapon={removeWeapon}
            onChangeWeaponLabel={setWeaponLabel}
            onSetWeaponSlotMain={setWeaponSlotMain}
            onSetWeaponSlotSub={setWeaponSlotSub}
            onApplyWeaponSlotMain13={applyWeaponSlotMain13}
            onClearWeaponSlot={clearWeaponSlot}
          />
        ) : activeTab === 'blueprint' ? (
          <MultiWeaponBlueprintView
            entries={weaponEntries}
            comparison={comparison}
            planVariant={planVariant}
            highPriorityGearIds={highPriorityGesotownGearIds}
            missingSummary={missingSummary}
            onSelectPlanVariant={setPlanVariant}
            onMarkGearCrafted={handleMarkGearCrafted}
            onToggleGearSubOwned={handleToggleGearSubOwned}
            onOpenSaveBuild={
              isViewingSharedPlan
                ? handleOpenSaveSharedPreview
                : handleOpenSaveCurrentBuild
            }
            onGoToBuildTab={() => switchTab('build')}
            onNotify={showToast}
          />
        ) : (
          <GesotownTab
            weaponCount={weaponEntries.length}
            missingSlotsCount={missingSummary.totalMissingSlots}
            status={gesotown.status}
            data={gesotown.data}
            evaluation={gesotownEvaluation}
            hasTargetBlueprint={blueprintPlans.length > 0}
            targetLabelMap={targetLabelMap}
            onReload={gesotown.reload}
            onGoToBuildTab={() => switchTab('build')}
          />
        )}

        <DisclaimerFooter />
      </main>

      {/* タブ1 下部固定サマリーCTAバー */}
      {activeTab === 'build' ? (
        <div className="fixed right-0 bottom-16 left-0 z-20 border-t border-slate-200 bg-white/95 shadow-[0_-4px_12px_rgba(15,23,42,0.06)] backdrop-blur">
          <div className="mx-auto flex max-w-md items-center justify-between gap-3 px-3 py-2">
            {weaponEntries.length === 0 ? (
              <div className="min-w-0 flex-1">
                <p className="text-xs font-extrabold text-amber-800">
                  まずは使いたいブキを1本以上選んでください
                </p>
              </div>
            ) : missingSummary.totalMissingSlots > 0 || !activeResult ? (
              <div className="min-w-0 flex-1">
                <p className="text-xs font-extrabold text-amber-800">
                  未設定の枠があと {missingSummary.totalMissingSlots} 枠あります
                </p>
              </div>
            ) : (
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-extrabold tabular-nums text-slate-900">
                  作るギア{' '}
                  <span className="text-cyan-700">{workGearCount}個</span> ・
                  必要かけら{' '}
                  <span className="text-cyan-700">
                    {activeResult.totalChunksNeededSum}個
                  </span>
                </p>
                <p
                  className={`min-h-[16px] truncate text-[10px] leading-[16px] font-bold tabular-nums ${
                    comparison?.hasOptimizationGain &&
                    planVariant === 'as_entered'
                      ? 'text-slate-500'
                      : 'text-emerald-700'
                  }`}
                >
                  {comparison?.hasOptimizationGain &&
                  planVariant === 'as_entered'
                    ? activeResult.ownedGearSavedChunks > 0
                      ? `入力した配置のまま（手持ち流用 -${activeResult.ownedGearSavedChunks}個）`
                      : '入力した配置のまま'
                    : comparison && comparison.savedChunksVsAsEntered > 0
                      ? `そのまま作成より -${comparison.savedChunksVsAsEntered}個お得`
                      : activeResult.ownedGearSavedChunks > 0
                        ? `持ってるギア流用で -${activeResult.ownedGearSavedChunks}個お得`
                        : '性能そのまま（0GP差）'}
                </p>
              </div>
            )}

            <button
              type="button"
              disabled={!activeResult}
              onClick={() => switchTab('blueprint')}
              className={`inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl px-4 text-xs font-extrabold whitespace-nowrap shadow-xs transition active:scale-[0.98] ${
                activeResult
                  ? 'bg-cyan-600 text-white hover:bg-cyan-700'
                  : 'cursor-not-allowed bg-slate-200 text-slate-400 active:scale-100'
              }`}
            >
              ② 設計図を見る →
            </button>
          </div>
        </div>
      ) : null}

      {/* 下部固定3タブナビゲーション */}
      <nav
        aria-label="メインナビゲーション"
        className="fixed right-0 bottom-0 left-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur"
      >
        <div className="mx-auto grid h-16 max-w-md grid-cols-3">
          <button
            type="button"
            onClick={() => switchTab('build')}
            aria-current={activeTab === 'build' ? 'page' : undefined}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition ${
              activeTab === 'build'
                ? 'text-cyan-700'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <WrenchIcon className="h-5 w-5" />
            <span>① ブキを選ぶ</span>
          </button>

          <button
            type="button"
            onClick={() => switchTab('blueprint')}
            aria-current={activeTab === 'blueprint' ? 'page' : undefined}
            className={`relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition ${
              activeTab === 'blueprint'
                ? 'text-cyan-700'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <div className="relative">
              <BlueprintIcon className="h-5 w-5" />
              {activeResult && activeResult.savedChunksVsRaw > 0 ? (
                <span className="absolute -top-1 -right-4 rounded-full bg-fuchsia-600 px-1 py-0.2 text-[9px] font-extrabold tabular-nums text-white">
                  -{activeResult.savedChunksVsRaw}
                </span>
              ) : null}
            </div>
            <span>② 設計図</span>
          </button>

          <button
            type="button"
            onClick={() => switchTab('gesotown')}
            aria-current={activeTab === 'gesotown' ? 'page' : undefined}
            className={`relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition ${
              activeTab === 'gesotown'
                ? 'text-cyan-700'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <div className="relative">
              <StoreIcon className="h-5 w-5" />
              {gesotown.status === 'ready' &&
              gesotownEvaluation.highPriorityCount > 0 ? (
                <span className="absolute -top-1 -right-3 rounded-full bg-fuchsia-600 px-1.5 py-0.2 text-[9px] font-extrabold tabular-nums text-white">
                  {gesotownEvaluation.highPriorityCount}
                </span>
              ) : null}
            </div>
            <span>③ ゲソタウン</span>
          </button>
        </div>
      </nav>

      {/* 持ってるギアモーダル */}
      <OwnedGearBoxModal
        open={ownedGearBoxModalOpen}
        ownedGearBox={ownedGearBox}
        onAddOwnedGear={handleAddOwnedGear}
        onUpdateOwnedGear={handleUpdateOwnedGear}
        onDuplicateOwnedGear={handleDuplicateOwnedGear}
        onRemoveOwnedGear={handleRemoveOwnedGear}
        onClose={() => setOwnedGearBoxModalOpen(false)}
      />

      {/* 全160ブキプリセット選択モーダル */}
      <PresetPickerModal
        open={presetPickerOpen}
        title="ブキを追加（全160種）"
        onSelectPreset={handleAddWeaponFromPreset}
        onClose={() => setPresetPickerOpen(false)}
      />

      {/* マイ構成一覧モーダル */}
      <SavedBuildsModal
        open={savedBuildsModalOpen}
        savedBuilds={savedBuilds}
        activeSavedBuildId={activeSavedBuild?.id ?? null}
        dirtySavedBuild={isActiveSavedBuildDirty ? activeSavedBuild : null}
        onLoadBuild={handleLoadSavedBuild}
        onRenameBuild={handleRenameSavedBuild}
        onDuplicateBuild={handleDuplicateSavedBuild}
        onDeleteBuild={handleDeleteSavedBuild}
        onClose={() => setSavedBuildsModalOpen(false)}
      />

      {/* マイ構成保存モーダル */}
      <SaveBuildModal
        open={saveBuildModalState.open}
        initialName={saveBuildModalState.initialName}
        isSharedPreview={saveBuildModalState.isSharedPreview}
        savedBuildsCount={savedBuilds.length}
        weapons={weaponEntries}
        onSave={handleSubmitSaveBuild}
        onClose={() =>
          setSaveBuildModalState((prev) => ({ ...prev, open: false }))
        }
      />

      {/* 使い方ガイドモーダル（タブ2・3で「？」を押したときに表示） */}
      <ModalSheet
        open={helpModalOpen}
        title="使い方ガイド"
        subtitle="3ステップで最安ギア設計図＆ゲソタウン買い時を確認"
        onClose={() => setHelpModalOpen(false)}
      >
        <IntroGuideCard
          isCustomized={isCustomized}
          inModal
          onRunDemo={handleRunDemo}
          onDismiss={handleDismissIntro}
        />
      </ModalSheet>
    </div>
  );
}

export default App;
