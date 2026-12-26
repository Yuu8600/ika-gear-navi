import { PlusIcon, ShareStarIcon } from '../../../components';
import type { GearSlot, MainCostMode, NormalAbilityId } from '../../../types/gear';
import type {
  EditableWeaponTarget,
  IncompleteTargetInfo,
} from '../useGearPlanState';
import { WeaponTargetCard } from './WeaponTargetCard';

interface BuildTabProps {
  targets: readonly EditableWeaponTarget[];
  mainCostMode: MainCostMode;
  incompleteTargets: readonly IncompleteTargetInfo[];
  onOpenAddPreset: () => void;
  onOpenReplacePreset: (instanceId: string) => void;
  onRemoveWeapon: (instanceId: string) => void;
  onOpenMainPicker: (instanceId: string, slot: GearSlot) => void;
  onAddSub: (instanceId: string, abilityId: NormalAbilityId) => void;
  onRemoveSub: (instanceId: string, abilityId: NormalAbilityId) => void;
  onChangeMainCostMode: (mode: MainCostMode) => void;
  onLoadTwoWeaponSample: () => void;
}

export function BuildTab({
  targets,
  mainCostMode,
  incompleteTargets,
  onOpenAddPreset,
  onOpenReplacePreset,
  onRemoveWeapon,
  onOpenMainPicker,
  onAddSub,
  onRemoveSub,
  onChangeMainCostMode,
  onLoadTwoWeaponSample,
}: BuildTabProps) {
  const incompleteMap = new Map(
    incompleteTargets.map((info) => [info.instanceId, info]),
  );

  return (
    <div className="space-y-4">
      {/* 初回1ブキ時の複数ブキ兼用ワンタップ案内 */}
      {targets.length === 1 ? (
        <section className="rounded-2xl border border-fuchsia-200 bg-gradient-to-br from-fuchsia-50 via-white to-cyan-50 p-3.5 shadow-xs">
          <div className="flex items-center gap-1.5 text-xs font-bold text-fuchsia-800">
            <ShareStarIcon className="h-4 w-4 text-fuchsia-600" />
            <span>複数ブキの兼用ギアを自動で見つけられます</span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            2〜3ブキ登録すると、共通パーツを使い回して作成ギア数とかけらをさらに節約できます。
          </p>
          <div className="mt-2.5 flex flex-col gap-2">
            <button
              type="button"
              onClick={onOpenAddPreset}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-cyan-600 px-3 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-cyan-700"
            >
              <PlusIcon className="h-4 w-4" />
              <span>2ブキ目を追加して兼用節約を試す</span>
            </button>
            <button
              type="button"
              onClick={onLoadTwoWeaponSample}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-fuchsia-300 bg-white px-3 py-2 text-xs font-bold text-fuchsia-700 transition hover:bg-fuchsia-50"
            >
              2ブキ兼用サンプル（スシ＋.52ガロン）を試す
            </button>
          </div>
        </section>
      ) : null}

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

      {/* ブキ追加ボタン（3ブキ未満のとき） */}
      {targets.length < 3 ? (
        <button
          type="button"
          onClick={onOpenAddPreset}
          className="flex min-h-[48px] w-full items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-cyan-300 bg-cyan-50/50 px-4 py-3 text-sm font-bold text-cyan-800 transition hover:border-cyan-400 hover:bg-cyan-50"
        >
          <PlusIcon className="h-4 w-4" />
          <span>ブキを追加（最大3ブキ・兼用パーツを自動探索）</span>
        </button>
      ) : null}

      {/* メイン変更方針トグル */}
      <section className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
        <h2 className="text-xs font-bold text-slate-500">メインギアパワーの調達方針</h2>
        <div
          className="mt-2 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1"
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
    </div>
  );
}
