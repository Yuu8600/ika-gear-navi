import { useState } from 'react';
import { BlueprintIcon, StoreIcon, WrenchIcon } from './icons';

export const INTRO_DISMISSED_STORAGE_KEY = 'ika-gear-navi:intro-dismissed:v1';

export function loadIntroDismissed(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(INTRO_DISMISSED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveIntroDismissed(dismissed: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (dismissed) {
      window.localStorage.setItem(INTRO_DISMISSED_STORAGE_KEY, '1');
    } else {
      window.localStorage.removeItem(INTRO_DISMISSED_STORAGE_KEY);
    }
  } catch {
    // ストレージ制限時は無視して続行
  }
}

interface IntroGuideCardProps {
  /** ユーザーが初期構成から変更済みか（誤消去防止の確認表示用） */
  isCustomized: boolean;
  /** モーダル内で表示している場合は外枠カード装飾を控える */
  inModal?: boolean;
  onRunDemo: () => void;
  onDismiss: () => void;
}

export function IntroGuideCard({
  isCustomized,
  inModal = false,
  onRunDemo,
  onDismiss,
}: IntroGuideCardProps) {
  const [confirmingOverwrite, setConfirmingOverwrite] = useState(false);

  const handleDemoClick = () => {
    if (isCustomized && !confirmingOverwrite) {
      setConfirmingOverwrite(true);
      return;
    }
    setConfirmingOverwrite(false);
    onRunDemo();
  };

  return (
    <section
      aria-label="使い方ガイド"
      className={
        inModal
          ? 'space-y-3'
          : 'rounded-2xl border border-cyan-200 bg-gradient-to-br from-cyan-50 via-white to-fuchsia-50/70 p-3.5 shadow-xs'
      }
    >
      {/* 1行キャッチコピー */}
      <p className="text-xs leading-relaxed font-bold text-slate-800">
        使いたいブキを<span className="text-cyan-700">1〜4本選ぶだけ</span>。
        <span className="text-emerald-700">性能は1ミリも変えずに</span>、サブ交換・使い回し＆持ってるギア流用で
        <span className="text-fuchsia-700">カケラ最小の設計図</span>を自動作成。「そのまま作成」と中身ごと見比べられます
      </p>

      {/* 3ステップの流れ（横3列ミニカード） */}
      <ol className="mt-2.5 grid grid-cols-3 gap-1.5">
        <li className="flex flex-col items-center rounded-xl border border-slate-200/80 bg-white/90 px-1.5 py-2 text-center">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-cyan-50 text-cyan-700">
            <WrenchIcon className="h-3.5 w-3.5" />
          </span>
          <span className="mt-1 text-[11px] font-extrabold text-slate-900">
            ① ブキを選ぶ
          </span>
          <span className="mt-0.5 text-[10px] leading-snug text-slate-500">
            1〜4本を選ぶ（全160種）
          </span>
        </li>
        <li className="flex flex-col items-center rounded-xl border border-slate-200/80 bg-white/90 px-1.5 py-2 text-center">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
            <BlueprintIcon className="h-3.5 w-3.5" />
          </span>
          <span className="mt-1 text-[11px] font-extrabold text-slate-900">
            ② 設計図
          </span>
          <span className="mt-0.5 text-[10px] leading-snug text-slate-500">
            所持済サブをタップで自動差し引き
          </span>
        </li>
        <li className="flex flex-col items-center rounded-xl border border-slate-200/80 bg-white/90 px-1.5 py-2 text-center">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-fuchsia-50 text-fuchsia-700">
            <StoreIcon className="h-3.5 w-3.5" />
          </span>
          <span className="mt-1 text-[11px] font-extrabold text-slate-900">
            ③ ゲソタウン
          </span>
          <span className="mt-0.5 text-[10px] leading-snug text-slate-500">
            欲しいギアの買い時をチェック
          </span>
        </li>
      </ol>

      {/* 1タップ体験デモCTA */}
      <div className="mt-3 space-y-2">
        {confirmingOverwrite ? (
          <div
            role="status"
            className="rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-950"
          >
            <p className="font-bold">
              現在のブキリストがサンプル（スプラシューター＋.52ガロン）に置き換わります。試しますか？
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleDemoClick}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-fuchsia-600 px-3 text-xs font-bold text-white hover:bg-fuchsia-700"
              >
                置き換えて試す
              </button>
              <button
                type="button"
                onClick={() => setConfirmingOverwrite(false)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                キャンセル
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleDemoClick}
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-fuchsia-600 px-3 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-fuchsia-700 active:scale-[0.98]"
          >
            例を見る：2ブキのカケラ最小設計図とそのまま作成を比較 →
          </button>
        )}

        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] text-slate-500">
            {isCustomized
              ? '※ 体験デモ実行時は現在の構成が置き換わります'
              : '※ いつでも右上の「？」から再表示できます'}
          </span>
          <button
            type="button"
            onClick={onDismiss}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold whitespace-nowrap text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 active:scale-[0.98]"
          >
            わかった（閉じる）
          </button>
        </div>
      </div>
    </section>
  );
}
