import { CheckIcon, CloseIcon } from './icons';

interface ToastBannerProps {
  message: string | null;
  onDismiss: () => void;
}

/**
 * アプリ共通の軽量フローティングトースト通知。
 * 固定ヘッダー（56px）直下に表示し、幅375pxでも下部固定CTAバー・ボトムナビと干渉しない。
 */
export function ToastBanner({ message, onDismiss }: ToastBannerProps) {
  if (!message) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-[62px] z-40 px-3">
      <div className="mx-auto flex max-w-lg justify-center">
        <button
          type="button"
          role="status"
          aria-live="polite"
          aria-label={`${message}（タップで閉じる）`}
          onClick={onDismiss}
          className="pointer-events-auto inline-flex min-h-[44px] w-full max-w-md items-center justify-between gap-2 rounded-2xl border border-emerald-300 bg-emerald-50/95 px-3.5 py-2 text-left text-xs font-extrabold text-emerald-900 shadow-md backdrop-blur transition-transform active:scale-[0.98]"
        >
          <span className="flex min-w-0 items-center gap-1.5">
            <CheckIcon className="h-4 w-4 shrink-0 text-emerald-600" />
            <span className="leading-snug">{message}</span>
          </span>
          <CloseIcon className="h-3.5 w-3.5 shrink-0 text-emerald-700/70" />
        </button>
      </div>
    </div>
  );
}
