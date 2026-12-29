import { useState } from 'react';
import { ABILITIES, ABILITY_MAP } from '../../../data';
import {
  AbilityBadge,
  CheckIcon,
  CopyIcon,
  EditPencilIcon,
  ModalSheet,
  PlusIcon,
  SlotIcon,
  TrashIcon,
} from '../../../components';
import type {
  AbilityId,
  GearSlot,
  NormalAbilityId,
  OwnedGearCandidate,
  OwnedGearItem,
  OwnedGearOperationResult,
} from '../../../types/gear';
import {
  MAX_OWNED_GEAR_LABEL_LENGTH,
  MAX_OWNED_GEARS,
} from '../ownedGearBox';
import { SLOT_LABELS, type ActiveSlotPosition } from './GearSlotInlineEditor';

const SLOTS: readonly GearSlot[] = ['head', 'clothing', 'shoes'];
const NORMAL_ABILITIES = ABILITIES.filter((a) => a.category === 'normal');

interface OwnedGearBoxModalProps {
  open: boolean;
  ownedGearBox: readonly OwnedGearItem[];
  effectiveOwnedGearPool: readonly OwnedGearCandidate[];
  onAddOwnedGear: (params: {
    slot: GearSlot;
    label: string;
    main: AbilityId;
    subs: readonly [
      NormalAbilityId | null,
      NormalAbilityId | null,
      NormalAbilityId | null,
    ];
  }) => OwnedGearOperationResult;
  onUpdateOwnedGear: (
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
  onDuplicateOwnedGear: (id: string) => OwnedGearOperationResult;
  onRemoveOwnedGear: (id: string) => OwnedGearOperationResult;
  onClose: () => void;
}

export function OwnedGearBoxModal({
  open,
  ownedGearBox,
  effectiveOwnedGearPool,
  onAddOwnedGear,
  onUpdateOwnedGear,
  onDuplicateOwnedGear,
  onRemoveOwnedGear,
  onClose,
}: OwnedGearBoxModalProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftSlot, setDraftSlot] = useState<GearSlot>('shoes');
  const [draftLabel, setDraftLabel] = useState('');
  const [draftMain, setDraftMain] = useState<AbilityId | null>(null);
  const [draftSubs, setDraftSubs] = useState<
    [NormalAbilityId | null, NormalAbilityId | null, NormalAbilityId | null]
  >([null, null, null]);
  const [activePos, setActivePos] = useState<ActiveSlotPosition | null>('main');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const autoLinkedItems = effectiveOwnedGearPool.filter(
    (c) => c.source === 'free_gear_created',
  );
  const isAtLimit = ownedGearBox.length >= MAX_OWNED_GEARS;

  const exclusiveOptionsForMain = ABILITIES.filter(
    (a) =>
      a.category === 'exclusive' &&
      a.allowedSlot === draftSlot &&
      a.id !== 'ability_doubler',
  );

  const openNewForm = () => {
    setFormError(null);
    setConfirmDeleteId(null);
    setEditingId(null);
    setDraftSlot('shoes');
    setDraftLabel('');
    setDraftMain(null);
    setDraftSubs([null, null, null]);
    setActivePos('main');
    setFormOpen(true);
  };

  const openEditForm = (item: OwnedGearItem) => {
    setFormError(null);
    setConfirmDeleteId(null);
    setEditingId(item.id);
    setDraftSlot(item.slot);
    setDraftLabel(item.label);
    setDraftMain(item.main);
    setDraftSubs([item.subs[0], item.subs[1], item.subs[2]]);
    const firstEmptySub = item.subs.findIndex((s) => s === null);
    setActivePos(
      firstEmptySub !== -1 ? (firstEmptySub as 0 | 1 | 2) : null,
    );
    setFormOpen(true);
  };

  const handleSlotChange = (nextSlot: GearSlot) => {
    setDraftSlot(nextSlot);
    if (draftMain !== null) {
      const master = ABILITY_MAP[draftMain];
      if (master.allowedSlot !== 'any' && master.allowedSlot !== nextSlot) {
        setDraftMain(null);
        setActivePos('main');
      }
    }
  };

  const handleTapMain = () => {
    if (draftMain !== null) {
      setDraftMain(null);
    }
    setActivePos('main');
  };

  const handleTapSub = (idx: 0 | 1 | 2) => {
    if (draftSubs[idx] !== null) {
      const next: typeof draftSubs = [...draftSubs];
      next[idx] = null;
      setDraftSubs(next);
    }
    setActivePos(idx);
  };

  const handlePickAbility = (abilityId: AbilityId) => {
    if (activePos === null) return;
    if (activePos === 'main') {
      setDraftMain(abilityId);
      const firstEmpty = draftSubs.findIndex((s) => s === null);
      setActivePos(firstEmpty !== -1 ? (firstEmpty as 0 | 1 | 2) : null);
    } else {
      const next: typeof draftSubs = [...draftSubs];
      next[activePos] = abilityId as NormalAbilityId;
      setDraftSubs(next);
      // 次の空きサブ枠へ進める
      let nextPos: ActiveSlotPosition | null = null;
      for (let i = activePos + 1; i < 3; i++) {
        if (next[i] === null) {
          nextPos = i as 0 | 1 | 2;
          break;
        }
      }
      if (nextPos === null && draftMain === null) {
        nextPos = 'main';
      }
      setActivePos(nextPos);
    }
  };

  const handleSubmitForm = () => {
    if (draftMain === null) {
      setFormError('メインギアパワーを1つ選んでください。');
      setActivePos('main');
      return;
    }
    const res = editingId
      ? onUpdateOwnedGear(editingId, {
          slot: draftSlot,
          label: draftLabel,
          main: draftMain,
          subs: draftSubs,
        })
      : onAddOwnedGear({
          slot: draftSlot,
          label: draftLabel,
          main: draftMain,
          subs: draftSubs,
        });

    if (!res.ok) {
      setFormError(res.error ?? '保存に失敗しました。');
      return;
    }
    setFormError(null);
    setFormOpen(false);
    setEditingId(null);
  };

  return (
    <ModalSheet
      open={open}
      title="手持ちギアボックス"
      subtitle={`手動登録 ${ownedGearBox.length} / ${MAX_OWNED_GEARS}着${
        autoLinkedItems.length > 0
          ? ` ＋ 自由ギア作成済から ${autoLinkedItems.length}着 自動連携中`
          : ''
      }`}
      onClose={onClose}
    >
      <div className="space-y-4">
        {/* 1行ガイド */}
        <p className="rounded-xl bg-cyan-50/70 px-3 py-2 text-[11px] leading-relaxed font-semibold text-cyan-950 ring-1 ring-cyan-200/80">
          すでに持っている・作りかけのギアを登録すると、「複数ブキ兼用」で優先的に使い回す最安プランを自動逆算します。
        </p>

        {/* 追加ボタン or インライン登録/編集フォーム */}
        {!formOpen ? (
          <button
            type="button"
            disabled={isAtLimit}
            onClick={openNewForm}
            className={`inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-extrabold transition active:scale-[0.98] ${
              isAtLimit
                ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 active:scale-100'
                : 'border-cyan-300 bg-cyan-600 text-white shadow-xs hover:bg-cyan-700'
            }`}
          >
            <PlusIcon className="h-4 w-4 shrink-0" />
            <span>
              {isAtLimit
                ? `登録上限（${MAX_OWNED_GEARS}着）に達しています`
                : '手持ちギアを追加'}
            </span>
          </button>
        ) : (
          <section
            aria-label={editingId ? '手持ちギアを編集' : '手持ちギアを追加'}
            className="rounded-2xl border border-cyan-300 bg-cyan-50/30 p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-extrabold text-slate-900">
                {editingId ? '手持ちギアを編集' : '新しい手持ちギアを登録'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  setEditingId(null);
                  setFormError(null);
                }}
                className="inline-flex min-h-[44px] items-center rounded-lg px-2 text-xs font-bold text-slate-500 hover:bg-white"
              >
                キャンセル
              </button>
            </div>

            {/* 部位選択 */}
            <div
              role="radiogroup"
              aria-label="手持ちギアの部位"
              className="mt-2 grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1"
            >
              {SLOTS.map((slot) => (
                <button
                  key={slot}
                  type="button"
                  role="radio"
                  aria-checked={draftSlot === slot}
                  onClick={() => handleSlotChange(slot)}
                  className={`flex min-h-[44px] items-center justify-center gap-1 rounded-lg px-2 text-xs font-extrabold transition ${
                    draftSlot === slot
                      ? 'bg-white text-cyan-700 shadow-xs ring-1 ring-cyan-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <SlotIcon slot={slot} className="h-3.5 w-3.5 shrink-0" />
                  <span>{SLOT_LABELS[slot]}</span>
                </button>
              ))}
            </div>

            {/* 任意メモ */}
            <div className="mt-2.5">
              <label
                htmlFor="owned-gear-label-input"
                className="block text-[11px] font-bold text-slate-600"
              >
                ギア名・メモ（任意・空なら自動命名）
              </label>
              <input
                id="owned-gear-label-input"
                type="text"
                maxLength={MAX_OWNED_GEAR_LABEL_LENGTH}
                value={draftLabel}
                onChange={(e) => setDraftLabel(e.target.value)}
                placeholder="例：汎用ステジャクツ / イカ速フク"
                className="mt-1 h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-900 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            {/* 4スロット（MAIN 必須 ＋ SUB 1〜3 任意・空枠OK） */}
            <div className="mt-2.5 grid grid-cols-4 gap-1.5">
              <button
                type="button"
                onClick={handleTapMain}
                aria-current={activePos === 'main' ? 'step' : undefined}
                aria-label={
                  draftMain
                    ? `メイン（${ABILITY_MAP[draftMain].shortNameJa}）を外して選び直す`
                    : 'メインを選択中にする'
                }
                className={`flex min-h-[80px] flex-col items-center justify-center rounded-xl border px-1 py-1.5 transition active:scale-[0.98] ${
                  activePos === 'main'
                    ? 'border-2 border-cyan-500 bg-cyan-50 ring-2 ring-cyan-300/60'
                    : draftMain
                      ? 'border-slate-200 bg-white hover:border-cyan-400'
                      : 'border-dashed border-amber-400 bg-amber-50/60'
                }`}
              >
                <span
                  className={`mb-1 text-[9px] font-extrabold leading-none ${
                    activePos === 'main'
                      ? 'rounded-full bg-cyan-600 px-1.5 py-0.5 text-white'
                      : 'text-slate-500'
                  }`}
                >
                  {activePos === 'main' ? '選択中' : 'MAIN*'}
                </span>
                {draftMain ? (
                  <AbilityBadge
                    abilityId={draftMain}
                    variant="tile-sm"
                    className="w-full"
                  />
                ) : (
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-dashed border-amber-400 bg-white text-[10px] font-bold text-amber-700">
                    必須
                  </span>
                )}
              </button>

              {([0, 1, 2] as const).map((subIdx) => {
                const subId = draftSubs[subIdx];
                const isActive = activePos === subIdx;
                return (
                  <button
                    key={subIdx}
                    type="button"
                    onClick={() => handleTapSub(subIdx)}
                    aria-current={isActive ? 'step' : undefined}
                    aria-label={
                      subId
                        ? `サブ${subIdx + 1}（${ABILITY_MAP[subId].shortNameJa}）を外す`
                        : `サブ${subIdx + 1}を選択中にする`
                    }
                    className={`flex min-h-[80px] flex-col items-center justify-center rounded-xl border px-1 py-1.5 transition active:scale-[0.98] ${
                      isActive
                        ? 'border-2 border-cyan-500 bg-cyan-50 ring-2 ring-cyan-300/60'
                        : subId
                          ? 'border-slate-200 bg-white hover:border-cyan-400'
                          : 'border-dashed border-slate-300 bg-white/80 hover:border-cyan-400'
                    }`}
                  >
                    <span
                      className={`mb-1 text-[9px] font-extrabold leading-none ${
                        isActive
                          ? 'rounded-full bg-cyan-600 px-1.5 py-0.5 text-white'
                          : 'text-slate-400'
                      }`}
                    >
                      {isActive ? '選択中' : `SUB ${subIdx + 1}`}
                    </span>
                    {subId ? (
                      <AbilityBadge
                        abilityId={subId}
                        variant="tile-sm"
                        className="w-full"
                      />
                    ) : (
                      <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-[10px] font-bold text-slate-400">
                        空枠
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <p className="mt-1.5 text-[10px] text-slate-500">
              ※ まだ開いていない枠は空のまま登録できます（設定済みの枠をタップで外せます）
            </p>

            {/* インラインギアパワーピッカー */}
            <div className="mt-2.5 rounded-xl border border-slate-200 bg-white p-2">
              {activePos === 'main' ? (
                <div className="space-y-2.5">
                  <div>
                    <p className="mb-1 text-[10px] font-extrabold text-cyan-800">
                      {SLOT_LABELS[draftSlot]}専用パワー（メイン限定）
                    </p>
                    <div className="grid grid-cols-4 gap-1">
                      {exclusiveOptionsForMain.map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => handlePickAbility(a.id)}
                          aria-label={`${a.nameJa}を手持ちメインに設定`}
                          className="flex min-h-[58px] items-center justify-center rounded-lg border border-slate-200 bg-white p-1 transition hover:border-cyan-400 active:scale-[0.97]"
                        >
                          <AbilityBadge
                            abilityId={a.id}
                            variant="tile-sm"
                            className="w-full"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="mb-1 text-[10px] font-extrabold text-slate-700">
                      通常ギアパワー（14種）
                    </p>
                    <div className="grid grid-cols-4 gap-1">
                      {NORMAL_ABILITIES.map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => handlePickAbility(a.id)}
                          aria-label={`${a.nameJa}を手持ちメインに設定`}
                          className="flex min-h-[58px] items-center justify-center rounded-lg border border-slate-200 bg-white p-1 transition hover:border-cyan-400 active:scale-[0.97]"
                        >
                          <AbilityBadge
                            abilityId={a.id}
                            variant="tile-sm"
                            className="w-full"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : activePos !== null ? (
                <div>
                  <p className="mb-1 text-[10px] font-extrabold text-cyan-800">
                    サブ{activePos + 1}枠目に入れるパワーを選択（空のままでもOK）
                  </p>
                  <div className="grid grid-cols-4 gap-1">
                    {NORMAL_ABILITIES.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => handlePickAbility(a.id)}
                        aria-label={`${a.nameJa}を手持ちサブ${activePos + 1}に設定`}
                        className="flex min-h-[58px] items-center justify-center rounded-lg border border-slate-200 bg-white p-1 transition hover:border-cyan-400 active:scale-[0.97]"
                      >
                        <AbilityBadge
                          abilityId={a.id}
                          variant="tile-sm"
                          className="w-full"
                        />
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="py-2 text-center text-[11px] font-bold text-slate-500">
                  変更したい枠を上でタップしてください
                </p>
              )}
            </div>

            {formError ? (
              <p role="alert" className="mt-2 text-xs font-bold text-rose-700">
                {formError}
              </p>
            ) : null}

            <button
              type="button"
              disabled={draftMain === null}
              onClick={handleSubmitForm}
              className={`mt-3 inline-flex min-h-[44px] w-full items-center justify-center rounded-xl px-4 text-xs font-extrabold transition active:scale-[0.98] ${
                draftMain === null
                  ? 'cursor-not-allowed bg-slate-200 text-slate-400 active:scale-100'
                  : 'bg-cyan-600 text-white shadow-xs hover:bg-cyan-700'
              }`}
            >
              {editingId ? 'この内容で更新する' : '手持ちギアを登録する'}
            </button>
          </section>
        )}

        {/* 手動登録済み一覧 */}
        {ownedGearBox.length === 0 && autoLinkedItems.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center">
            <p className="text-xs font-extrabold text-slate-800">
              まだ手持ちギアが登録されていません
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
              今持っている汎用ギア（ステジャクツ等）を1着入れるだけで、使い回しプランのかけらが一気に減ります。
            </p>
          </div>
        ) : null}

        {ownedGearBox.length > 0 ? (
          <section aria-label="手動登録の手持ちギア一覧" className="space-y-2">
            <h3 className="text-xs font-extrabold text-slate-700">
              手動登録（{ownedGearBox.length}着）
            </h3>
            {ownedGearBox.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-slate-200 bg-white p-2.5 shadow-2xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                      <SlotIcon slot={item.slot} className="h-3.5 w-3.5" />
                    </span>
                    <span className="truncate text-xs font-extrabold text-slate-900">
                      {item.label}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditForm(item)}
                      aria-label={`${item.label}を編集`}
                      className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:border-cyan-400"
                    >
                      <EditPencilIcon className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={isAtLimit}
                      onClick={() => onDuplicateOwnedGear(item.id)}
                      aria-label={`${item.label}を複製`}
                      className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:border-cyan-400 disabled:opacity-40"
                    >
                      <CopyIcon className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDeleteId((cur) =>
                          cur === item.id ? null : item.id,
                        )
                      }
                      aria-label={`${item.label}を削除`}
                      className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                    >
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* メイン＋サブ3枠プレビュー */}
                <div className="mt-2 flex items-center gap-1.5">
                  <div className="w-[68px] shrink-0 rounded-lg border border-slate-300 bg-slate-50/70 p-1">
                    <AbilityBadge
                      abilityId={item.main}
                      variant="tile-sm"
                      className="w-full"
                    />
                  </div>
                  <span className="text-xs font-bold text-slate-300">＋</span>
                  <div className="grid min-w-0 flex-1 grid-cols-3 gap-1">
                    {item.subs.map((subId, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1"
                      >
                        {subId ? (
                          <AbilityBadge
                            abilityId={subId}
                            variant="tile-sm"
                            className="w-full"
                          />
                        ) : (
                          <span className="flex h-[46px] w-full items-center justify-center rounded border border-dashed border-slate-300 bg-slate-50 text-[10px] font-bold text-slate-400">
                            空
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* 2段階削除確認 */}
                {confirmDeleteId === item.id ? (
                  <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs">
                    <span className="font-bold text-rose-900">
                      本当に削除しますか？
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onRemoveOwnedGear(item.id);
                          setConfirmDeleteId(null);
                        }}
                        className="inline-flex min-h-[44px] items-center rounded-lg bg-rose-600 px-3 text-xs font-extrabold text-white hover:bg-rose-700"
                      >
                        削除する
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-700"
                      >
                        やめる
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            ))}
          </section>
        ) : null}

        {/* 自由ギアの作成済みから自動連携中 */}
        {autoLinkedItems.length > 0 ? (
          <section
            aria-label="自由ギアの作成済みから自動連携中"
            className="space-y-2 border-t border-slate-200 pt-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-extrabold text-emerald-800">
                「自由ギア」の作成済みから自動連携中（{autoLinkedItems.length}着）
              </h3>
              <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                <CheckIcon className="h-3 w-3" />
                自動連携
              </span>
            </div>
            {autoLinkedItems.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-emerald-200 bg-emerald-50/30 p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-white text-emerald-700 ring-1 ring-emerald-200">
                      <SlotIcon slot={item.slot} className="h-3.5 w-3.5" />
                    </span>
                    <span className="truncate text-xs font-extrabold text-slate-900">
                      {item.label}
                    </span>
                  </div>
                  <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                    自由ギア作成済
                  </span>
                </div>

                <div className="mt-2 flex items-center gap-1.5">
                  <div className="w-[68px] shrink-0 rounded-lg border border-emerald-200 bg-white p-1">
                    <AbilityBadge
                      abilityId={item.main}
                      variant="tile-sm"
                      className="w-full"
                    />
                  </div>
                  <span className="text-xs font-bold text-slate-300">＋</span>
                  <div className="grid min-w-0 flex-1 grid-cols-3 gap-1">
                    {item.subs.map((subId, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-center rounded-lg border border-emerald-200/80 bg-white p-1"
                      >
                        {subId ? (
                          <AbilityBadge
                            abilityId={subId}
                            variant="tile-sm"
                            className="w-full"
                          />
                        ) : (
                          <span className="flex h-[46px] w-full items-center justify-center rounded border border-dashed border-slate-300 bg-slate-50 text-[10px] font-bold text-slate-400">
                            空
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </section>
        ) : null}
      </div>
    </ModalSheet>
  );
}
