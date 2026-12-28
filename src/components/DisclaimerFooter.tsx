import { useState } from 'react';
import { InfoIcon } from './icons';
import { ModalSheet } from './ModalSheet';

export function DisclaimerFooter() {
  const [aboutOpen, setAboutOpen] = useState(false);

  return (
    <footer className="mt-8 border-t border-slate-200 pt-5 text-xs leading-relaxed text-slate-500">
      <p>
        ※ 本サイトはスプラトゥーン3の非公式ファンツールです（任天堂株式会社とは一切関係ありません）
      </p>
      <p className="mt-1">
        ※ 構成・マイ構成・手持ちかけらは端末のブラウザ内に自動保存されます（ログイン不要）
      </p>
      <p className="mt-1 text-[11px] text-slate-400">
        図解・オリジナルSVGアイコン・プログラムはすべて独自制作です（公式画像・音声等は不使用）。
      </p>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p>
          Data provided by{' '}
          <a
            href="https://splatoon3.ink/"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-cyan-700 underline underline-offset-2 hover:text-cyan-800"
          >
            Splatoon3.ink
          </a>
        </p>

        <button
          type="button"
          onClick={() => setAboutOpen(true)}
          className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-100"
        >
          <InfoIcon className="h-4 w-4 text-cyan-600" />
          <span>このサイトについて・プライバシー</span>
        </button>
      </div>

      <ModalSheet
        open={aboutOpen}
        title="このサイトについて・プライバシー"
        subtitle="イカギア最安ナビの運営方針とデータ取扱"
        onClose={() => setAboutOpen(false)}
      >
        <div className="space-y-4 text-xs leading-relaxed text-slate-700">
          <section>
            <h3 className="font-bold text-slate-900">1. 非公式ファンツールについて</h3>
            <p className="mt-1">
              本サイト「イカギア最安ナビ」は、個人によって制作・運営されている非公式ファンツールであり、任天堂株式会社とは一切関係ありません。
            </p>
          </section>

          <section>
            <h3 className="font-bold text-slate-900">2. 独自制作・公式著作物ゼロ方針</h3>
            <p className="mt-1">
              画面内の図解・オリジナルSVGアイコン・解説テキスト・最適化計算ロジックはすべて独自に制作しています。ゲーム画面のスクリーンショットや公式画像・音声・抽出アセット等は一切使用していません。
            </p>
          </section>

          <section>
            <h3 className="font-bold text-slate-900">3. プライバシー・データの保存先</h3>
            <p className="mt-1">
              アカウント登録や外部サーバーへのユーザーデータ送信は一切行いません。目標のギア構成・マイ構成（保存リスト）・手持ちかけら数・作成済みチェックはすべてお使いのブラウザ内（LocalStorage）のみに保存されます。また、共有URLにも手持ちかけらや作成済みチェックは含まれません。
            </p>
          </section>

          <section>
            <h3 className="font-bold text-slate-900">4. ゲソタウン情報の提供元クレジット</h3>
            <p className="mt-1">
              ゲソタウンの販売スケジュール情報は{' '}
              <a
                href="https://splatoon3.ink/"
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-cyan-700 underline underline-offset-2"
              >
                Data provided by Splatoon3.ink
              </a>{' '}
              のデータをもとに、画像URLを除外した軽量JSONへ事前変換して配信しています。
            </p>
          </section>
        </div>
      </ModalSheet>
    </footer>
  );
}
