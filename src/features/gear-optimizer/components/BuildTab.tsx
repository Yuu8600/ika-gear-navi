import { IntroGuideCard, PlusIcon } from '../../../components';
import type {
  AbilityId,
  BuildMode,
  CustomSlotBuildTarget,
  CustomSlotSubOptimizationResult,
  GearSlot,
  MainCostMode,
  NormalAbilityId,
} from '../../../types/gear';
import type {
  CustomSlotSubOptimizationSnapshot,
  EditableWeaponTarget,
  IncompleteTargetInfo,
} from '../useGearPlanState';
import { CustomSlotBuildSection } from './CustomSlotBuildSection';
import { WeaponTargetCard } from './WeaponTargetCard';

interface BuildTabProps {
  buildMode: BuildMode;
  targets: readonly EditableWeaponTarget[];
  mainCostMode: MainCostMode;
  incompleteTargets: readonly IncompleteTargetInfo[];
  customSlotBuild: CustomSlotBuildTarget;
  selectedCustomSlot: GearSlot;
  customSlotSubOptimization: CustomSlotSubOptimizationResult | null;
  subOptimizationSnapshot: CustomSlotSubOptimizationSnapshot | null;
  showIntroGuide: boolean;
  isCustomized: boolean;
  onChangeBuildMode: (mode: BuildMode) => void;
  onSelectCustomSlot: (slot: GearSlot) => void;
  onRunDemo: () => void;
  onDismissIntroGuide: () => void;
  // おまかせ最安・兼用モード用
  onOpenAddPreset: () => void;
  onOpenReplacePreset: (instanceId: string) => void;
  onRemoveWeapon: (instanceId: string) => void;
  onOpenMainPicker: (instanceId: string, slot: GearSlot) => void;
  onAddSub: (instanceId: string, abilityId: NormalAbilityId) => void;
  onRemoveSub: (instanceId: string, abilityId: NormalAbilityId) => void;
  onChangeMainCostMode: (mode: MainCostMode) => void;
  // 部位ごとに作るモード用
  onOpenCustomSlotPresetPicker: () => void;
  onChangeCustomSlotLabel: (label: string) => void;
  onSetCustomSlotMain: (slot: GearSlot, abilityId: AbilityId | null) => void;
  onToggleCustomSlotMainOwned: (slot: GearSlot) => void;
  onApplySameAsMain13: (slot: GearSlot) => void;
  onSetCustomSlotSub: (
    slot: GearSlot,
    subIndex: 0 | 1 | 2,
    abilityId: NormalAbilityId | null,
  ) => void;
  onToggleCustomSlotSubOwned: (slot: GearSlot, subIndex: 0 | 1 | 2) => void;
  onClearCustomSlot: (slot: GearSlot) => void;
  onApplyOptimizedCustomSlotSubs: () => void;
  onRevertOptimizedCustomSlotSubs: () => void;
}

export function BuildTab({
  buildMode,
  targets,
  mainCostMode,
  incompleteTargets,
  customSlotBuild,
  selectedCustomSlot,
  customSlotSubOptimization,
  subOptimizationSnapshot,
  showIntroGuide,
  isCustomized,
  onChangeBuildMode,
  onSelectCustomSlot,
  onRunDemo,
  onDismissIntroGuide,
  onOpenAddPreset,
  onOpenReplacePreset,
  onRemoveWeapon,
  onOpenMainPicker,
  onAddSub,
  onRemoveSub,
  onChangeMainCostMode,
  onOpenCustomSlotPresetPicker,
  onChangeCustomSlotLabel,
  onSetCustomSlotMain,
  onToggleCustomSlotMainOwned,
  onApplySameAsMain13,
  onSetCustomSlotSub,
  onToggleCustomSlotSubOwned,
  onClearCustomSlot,
  onApplyOptimizedCustomSlotSubs,
  onRevertOptimizedCustomSlotSubs,
}: BuildTabProps) {
  const incompleteMap = new Map(
    incompleteTargets.map((info) => [info.instanceId, info]),
  );

  return (
    <div className="space-y-4">
      {/* 折りたたみ式の導入ガイドカード */}
      {showIntroGuide ? (
        <IntroGuideCard
          isCustomized={isCustomized}
          onRunDemo={onRunDemo}
          onDismiss={onDismissIntroGuide}
        />
      ) : null}

      {/* モード切替セグメントスイッチ */}
      <section aria-label="作成モード切替" className="rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs">
        <div
          className="grid grid-cols-2 gap-1.5"
          role="tablist"
          aria-label="作成モード"
        >
          <button
            type="button"
            role="tab"
            aria-selected={buildMode === 'custom_slot'}
            onClick={() => onChangeBuildMode('custom_slot')}
            className={`min-h-[48px] rounded-xl px-2 py-2 text-xs font-extrabold leading-snug transition ${
              buildMode === 'custom_slot'
                ? 'bg-cyan-600 text-white shadow-xs'
                : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            部位ごとに作る
            <span
              className={`mt-0.5 block text-[10px] font-medium ${
                buildMode === 'custom_slot' ? 'text-cyan-100' : 'text-slate-500'
              }`}
            >
              1.3構成・現状反映
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={buildMode === 'optimal'}
            onClick={() => onChangeBuildMode('optimal')}
            className={`min-h-[48px] rounded-xl px-2 py-2 text-xs font-extrabold leading-snug transition ${
              buildMode === 'optimal'
                ? 'bg-cyan-600 text-white shadow-xs'
                : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            おまかせ最安・兼用
            <span
              className={`mt-0.5 block text-[10px] font-medium ${
                buildMode === 'optimal' ? 'text-cyan-100' : 'text-slate-500'
              }`}
            >
              1〜3ブキ分散＆共有
            </span>
          </button>
        </div>
      </section>

      {buildMode === 'custom_slot' ? (
        <CustomSlotBuildSection
          build={customSlotBuild}
          selectedSlot={selectedCustomSlot}
          subOptimization={customSlotSubOptimization}
          subOptimizationSnapshot={subOptimizationSnapshot}
          onSelectSlot={onSelectCustomSlot}
          onOpenPresetPicker={onOpenCustomSlotPresetPicker}
          onChangeLabel={onChangeCustomSlotLabel}
          onSetMain={onSetCustomSlotMain}
          onToggleMainOwned={onToggleCustomSlotMainOwned}
          onApplySameAsMain13={onApplySameAsMain13}
          onSetSub={onSetCustomSlotSub}
          onToggleSubOwned={onToggleCustomSlotSubOwned}
          onClearSlot={onClearCustomSlot}
          onApplyOptimizedSubs={onApplyOptimizedCustomSlotSubs}
          onRevertOptimizedSubs={onRevertOptimizedCustomSlotSubs}
        />
      ) : (
        <>
          {/* STEP 1: ブキ選択 */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <div className="flex items-center gap-2">
                <span className="rounded-md bg-cyan-600 px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide text-white">
                  STEP 1
                </span>
                <h2 className="text-xs font-extrabold text-slate-800">
                  作りたいブキを選ぶ（1〜3ブキ）
                </h2>
              </div>
              <span className="text-[11px] font-bold text-slate-500">
                {targets.length}/3ブキ
              </span>
            </div>

            {/* ブキ目標カード一覧（1〜3枚） */}
            <div className="space-y-4">
              {targets.map((target) => (
                <WeaponTargetCard
                  key={target.instanceId}
                  target={target}
                  canRemove={targets.length >= 2}
                  incompleteInfo={incompleteMap.get(target.instanceId)}
                  onOpenReplacePreset={() => onOpenReplacePreset(target.instanceId)}
                  onRemove={() => onRemoveWeapon(target.instanceId)}
                  onOpenMainPicker={(slot) => onOpenMainPicker(target.instanceId, slot)}
                  onAddSub={(abilityId) => onAddSub(target.instanceId, abilityId)}
                  onRemoveSub={(abilityId) => onRemoveSub(target.instanceId, abilityId)}
                />
              ))}
            </div>

            {/* ブキ追加エリア（3ブキ未満のとき） */}
            {targets.length < 3 ? (
              <div className="space-y-1.5">
                <p className="px-0.5 text-[11px] text-slate-500">
                  2〜3ブキ入れると、共通パーツの使い回しを自動で探します
                </p>
                <button
                  type="button"
                  onClick={onOpenAddPreset}
                  className="flex min-h-[48px] w-full items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-cyan-300 bg-cyan-50/50 px-4 py-3 text-sm font-bold text-cyan-800 transition hover:border-cyan-400 hover:bg-cyan-50"
                >
                  <PlusIcon className="h-4 w-4" />
                  <span>ブキを追加（最大3ブキ・兼用パーツを自動探索）</span>
                </button>
              </div>
            ) : null}
          </div>

          {/* STEP 3: メイン変更方針トグル */}
          <section className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-cyan-600 px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide text-white">
                STEP 3
              </span>
              <h2 className="text-xs font-extrabold text-slate-800">
                かけら計算の前提を選ぶ
              </h2>
            </div>
            <div
              className="mt-2.5 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1"
              role="radiogroup"
              aria-label="メインギアパワーの調達方針"
            >
              <button
                type="button"
                role="radio"
                aria-checked={mainCostMode === 'shop_or_gesotown'}
                onClick={() => onChangeMainCostMode('shop_or_gesotown')}
                className={`min-h-[44px] rounded-lg px-2 py-2 text-xs font-bold leading-snug transition ${
                  mainCostMode === 'shop_or_gesotown'
                    ? 'bg-white text-cyan-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                お店・ゲソタウンで買う
                <span className="mt-0.5 block text-[10px] font-medium text-slate-500">
                  メイン変更 0個計算
                </span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={mainCostMode === 'rewrite_all'}
                onClick={() => onChangeMainCostMode('rewrite_all')}
                className={`min-h-[44px] rounded-lg px-2 py-2 text-xs font-bold leading-snug transition ${
                  mainCostMode === 'rewrite_all'
                    ? 'bg-white text-cyan-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                手持ちの服を書き換える
                <span className="mt-0.5 block text-[10px] font-medium text-slate-500">
                  45個 / 15×3個計上
                </span>
              </button>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
