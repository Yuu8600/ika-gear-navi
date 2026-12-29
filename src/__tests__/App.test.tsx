// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { INTRO_DISMISSED_STORAGE_KEY } from '../components';
import { ABILITY_MAP } from '../data';
import { createDefaultCustomSlotBuild } from '../features/gear-optimizer/customSlotCost';
import { createDefaultFreeGears } from '../features/gear-optimizer/freeGearCost';
import {
  createDefaultMultiWeaponEntries,
  evaluateMultiWeaponPlanComparison,
} from '../features/gear-optimizer/multiWeaponOptimizer';
import {
  encodeCustomSlotPlanToQuery,
  encodeFreeGearsPlanToQuery,
} from '../features/gear-optimizer/shareUrl';
import { GEAR_PLAN_STORAGE_KEY } from '../features/gear-optimizer/useGearPlanState';
import type { SanitizedGesotownData } from '../types/gesotown';

const FUTURE_END = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();

const MOCK_GESOTOWN_DATA: SanitizedGesotownData = {
  schemaVersion: 1,
  fetchedAt: new Date().toISOString(),
  sourceName: 'Splatoon3.ink',
  pickupBrandId: 'barazushi',
  pickupSaleEndTime: FUTURE_END,
  items: [
    {
      id: 'mock-ss-shoes',
      source: 'pickup',
      gearNameJa: 'バラズシステジャスニーカー',
      slot: 'shoes',
      brandId: 'barazushi',
      mainAbilityId: 'stealth_jump',
      additionalSlots: 3,
      price: 8800,
      saleEndTime: FUTURE_END,
    },
    {
      id: 'mock-other-clothing',
      source: 'limited',
      gearNameJa: 'テストジャケット',
      slot: 'clothing',
      brandId: 'rockenberg',
      mainAbilityId: 'thermal_ink',
      additionalSlots: 1,
      price: 1500,
      saleEndTime: FUTURE_END,
    },
  ],
};

function mockFetchSuccess(data: SanitizedGesotownData = MOCK_GESOTOWN_DATA) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => data,
    }),
  );
}

describe('イカギア最安ナビ UI統合テスト', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
    window.scrollTo = vi.fn();
    mockFetchSuccess();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('1. 初期表示（新規アクセス）で「複数ブキ兼用」が初期選択され、3モード切替・導入ガイド・2プランミニ比較が表示されること', () => {
    render(<App />);

    expect(screen.getByText('イカギア最安ナビ')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: '使い方ガイド' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: '例を見る：複数ブキの使い回し設計図と節約プランを体験 →',
      }),
    ).toBeInTheDocument();

    // 3モード名称と初期選択（複数ブキ兼用）
    expect(screen.getByRole('tab', { name: /複数ブキ兼用/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByRole('tab', { name: /1ブキ構成/ })).toHaveAttribute(
      'aria-selected',
      'false',
    );
    expect(screen.getByRole('tab', { name: /自由ギア/ })).toHaveAttribute(
      'aria-selected',
      'false',
    );
    expect(
      screen.getByRole('region', { name: '複数ブキ兼用 対象ブキリスト' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: '被り＆節約プレビュー' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('radiogroup', { name: 'プランミニ比較' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '② 設計図を見る →' })).toBeInTheDocument();
  });

  it('2. 体験デモCTAを押すとタブ2「設計図」へ遷移して2プラン比較・使い回しマトリクス・着手順ロードマップが表示されること', () => {
    render(<App />);

    fireEvent.click(
      screen.getByRole('button', {
        name: '例を見る：複数ブキの使い回し設計図と節約プランを体験 →',
      }),
    );

    expect(screen.getByText('複数ブキ兼用設計図（2ブキ）')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: '2プラン比較' })).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'ギア使い回しマトリクス' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'まずこの1着から作る優先ロードマップ' }),
    ).toBeInTheDocument();
  });

  it('3. 手持ちかけらモーダルで「Ver.12配布かけら」をセットすると不足0に更新されること', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: '② 設計図を見る →' }));
    expect(screen.getByText(/不足かけら合計：/)).toBeInTheDocument();
    expect(
      screen.getByText(/Ver\.12配布かけら（全14種×各100個）を1タップで反映できます/),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '手持ちかけら設定' }));
    expect(screen.getByRole('dialog', { name: '手持ちかけら設定' })).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Ver.12配布かけら（全14種×各100個）をセット',
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }));

    expect(
      screen.getByText('手持ちかけらだけで今すぐ全ギア完成できます！'),
    ).toBeInTheDocument();
    expect(screen.getByText('Ver.12')).toBeInTheDocument();
  });

  it('4. 導入ガイドを閉じた状態が再マウント後も維持され、ヘッダー「?」ボタンで再表示・編集済み時は上書き確認が出ること', () => {
    const { unmount } = render(<App />);

    expect(screen.getByRole('region', { name: '使い方ガイド' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'わかった（閉じる）' }));
    expect(screen.queryByRole('region', { name: '使い方ガイド' })).not.toBeInTheDocument();
    expect(window.localStorage.getItem(INTRO_DISMISSED_STORAGE_KEY)).toBe('1');

    unmount();
    render(<App />);
    expect(screen.queryByRole('region', { name: '使い方ガイド' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '使い方を表示' }));
    expect(screen.getByRole('region', { name: '使い方ガイド' })).toBeInTheDocument();

    // 複数ブキ兼用リストを編集（1本削除）してから体験デモを押すと確認が表示されること
    fireEvent.click(screen.getByRole('button', { name: '.52ガロンを削除' }));
    fireEvent.click(
      screen.getByRole('button', {
        name: '例を見る：複数ブキの使い回し設計図と節約プランを体験 →',
      }),
    );
    expect(
      screen.getByText(/現在の複数ブキ兼用リストがサンプル（スプラシューター＋\.52ガロン）に置き換わります/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '置き換えて試す' }));
    expect(screen.getByText('複数ブキ兼用設計図（2ブキ）')).toBeInTheDocument();
  });

  it('5. ブキ構成をつくる：タブ切替・1.3・所持済トグル（60→50→30→0）・設計図比較・サブ最安並び替え⇔元に戻すが機能すること', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: /1ブキ構成/ }));

    // 初期はアタマ（カムバ＝専用）→ 1.3無効
    expect(
      screen.getByRole('button', { name: 'メインと同じ1.3にする' }),
    ).toBeDisabled();

    // フク（イカ速1.3）へ切替 → 1.3有効、所持済トグルで 60→50→30→0
    fireEvent.click(screen.getByRole('tab', { name: /フク/ }));
    expect(
      screen.getByRole('button', { name: 'メインと同じ1.3にする' }),
    ).not.toBeDisabled();
    const editor = screen.getByRole('region', { name: '部位ごとギアエディタ' });
    expect(editor).toHaveTextContent('あと 60個');

    fireEvent.click(screen.getByRole('button', { name: /フクのサブ1枠目（.*）を所持済みにする/ }));
    expect(editor).toHaveTextContent('あと 50個');
    fireEvent.click(screen.getByRole('button', { name: /フクのサブ2枠目（.*）を所持済みにする/ }));
    expect(editor).toHaveTextContent('あと 30個');
    fireEvent.click(screen.getByRole('button', { name: /フクのサブ3枠目（.*）を所持済みにする/ }));
    expect(editor).toHaveTextContent('完成済み');

    // タブ2「設計図」で比較ボックス確認
    fireEvent.click(screen.getByRole('button', { name: '② 設計図を見る →' }));
    const compareBox = screen.getByLabelText('分散配置との参考比較');
    expect(compareBox).toHaveTextContent('残り 90個');
    expect(compareBox).toHaveTextContent('150個');

    // タブ1へ戻り、フク3枠を未所持へ戻してサブ最安並び替え（150→90）⇔元に戻す（150）の往復確認
    fireEvent.click(screen.getByRole('button', { name: '① つくる' }));
    fireEvent.click(screen.getByRole('button', { name: /フクのサブ1枠目（.*）を所持済みにする/ }));
    fireEvent.click(screen.getByRole('button', { name: /フクのサブ2枠目（.*）を所持済みにする/ }));
    fireEvent.click(screen.getByRole('button', { name: /フクのサブ3枠目（.*）を所持済みにする/ }));

    fireEvent.click(
      screen.getByRole('button', { name: 'サブを最安配置に並び替え（-60個）' }),
    );
    expect(screen.getByText('90個')).toBeInTheDocument();
    expect(screen.getByText('最安配置を適用中（-60個）')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '② 設計図を見る →' }));
    fireEvent.click(screen.getByRole('button', { name: '① つくる' }));
    expect(screen.getByRole('button', { name: '元に戻す' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '元に戻す' }));
    expect(screen.getByText('150個')).toBeInTheDocument();
  });

  it('6. ブキ構成をつくる：クリア→4連続入力→案B保留ガードが正しく動作すること', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: /1ブキ構成/ }));

    fireEvent.click(screen.getByRole('button', { name: 'この部位をクリア' }));
    expect(
      screen.getByRole('button', { name: 'アタマのメインを選択中にする' }),
    ).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('button', { name: '② 設計図を見る →' })).toBeDisabled();

    // タブ2「設計図」でも保留カード表示＆復帰
    fireEvent.click(screen.getByRole('button', { name: '② 設計図' }));
    expect(
      screen.getByText('すべてのギア枠（頭・服・足）を設定すると設計図が計算されます'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '① つくる に戻って設定する' }));

    // 4連続タップで全枠完了
    fireEvent.click(
      screen.getByRole('button', { name: 'ラストスパートをアタマのメインに設定' }),
    );
    expect(screen.queryByRole('button', { name: /ラストスパート/ })).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'イカダッシュ速度アップをアタマのサブ1枠目に設定' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'スーパージャンプ時間短縮をアタマのサブ2枠目に設定' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: '相手インク影響軽減をアタマのサブ3枠目に設定' }),
    );
    expect(screen.getByRole('button', { name: '② 設計図を見る →' })).not.toBeDisabled();
  });

  it('7. ギアを自由につくる：ギア追加→4連続入力→メモ変更→複製・削除→仕様A保留ガード→合算設計図→作成済みチェックで合算コスト減少が機能すること', async () => {
    render(<App />);

    // モード切替: ギアを自由につくる（初期サンプル2件：汎用ステジャ30 + 前衛イカ速1.3 60 = 90個）
    fireEvent.click(screen.getByRole('tab', { name: /自由ギア/ }));
    expect(screen.getByText('登録ギア 2 / 20')).toBeInTheDocument();
    expect(screen.getByText('90個')).toBeInTheDocument();

    // 「＋ アタマ」で新規追加 → 即選択＆main枠ハイライト＆仕様A保留ガード発動
    fireEvent.click(screen.getByRole('button', { name: 'アタマ' }));
    expect(screen.getByText('登録ギア 3 / 20')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'アタマのメインを選択中にする' }),
    ).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('button', { name: '② 設計図を見る →' })).toBeDisabled();

    // タブ2「設計図」とタブ3「ゲソタウン」の両方で保留ガードが出ること
    fireEvent.click(screen.getByRole('button', { name: '② 設計図' }));
    expect(
      screen.getByText('すべてのギア枠（メイン1＋サブ3）を設定すると設計図が計算されます'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /③ ゲソタウン/ }));
    await waitFor(() => {
      expect(
        screen.getByText('すべてのギア枠を設定すると買い時判定が表示されます'),
      ).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: '① つくる に戻って設定する' }));

    // メモ変更＋4連続タップ入力（カムバ + イカ速×1 + 安全靴×1 + スパ短×1 = 30個）
    const memoInput = screen.getByLabelText(/ギアのメモ/);
    fireEvent.change(memoInput, { target: { value: 'カムバお守り頭' } });
    fireEvent.click(
      screen.getByRole('button', { name: 'カムバックをアタマのメインに設定' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'イカダッシュ速度アップをアタマのサブ1枠目に設定' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: '相手インク影響軽減をアタマのサブ2枠目に設定' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'スーパージャンプ時間短縮をアタマのサブ3枠目に設定' }),
    );

    // 登録済みギア一覧にリアルタイム反映され、合算 90 + 30 = 120個で設計図ボタン有効化
    const listSection = screen.getByRole('region', { name: '登録済みギア一覧' });
    expect(listSection).toHaveTextContent('カムバお守り頭');
    expect(screen.getByText('120個')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '② 設計図を見る →' })).not.toBeDisabled();

    // 複製→削除の動作確認
    fireEvent.click(screen.getByRole('button', { name: '複製' }));
    expect(screen.getByText('登録ギア 4 / 20')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '削除' }));
    expect(screen.getByText('登録ギア 3 / 20')).toBeInTheDocument();

    // タブ2「設計図」で「作成済み」チェックを入れると合算コストが 120 → 60 に減少すること
    fireEvent.click(screen.getByRole('button', { name: '② 設計図を見る →' }));
    expect(screen.getByText('自由ギア合算設計図')).toBeInTheDocument();
    expect(screen.getByText('120')).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: '前衛イカ速1.3を作成済みにする' }),
    );
    expect(screen.getByText('60')).toBeInTheDocument();
  });

  it('8. 旧バージョン(v1/v2・buildMode=optimal) LocalStorage から無損失で v3 へマイグレーションされ、破損JSONも安全フォールバックすること', () => {
    const legacyCustom = createDefaultCustomSlotBuild();
    legacyCustom.label = '引き継ぎスシ構成';
    const v2Payload = {
      version: 2,
      buildMode: 'optimal',
      targets: [],
      mainCostMode: 'shop_or_gesotown',
      customSlotBuild: legacyCustom,
      inventory: { swim_speed_up: 88 },
      ver12PresetApplied: true,
      checkedGearSignatures: [],
    };
    window.localStorage.setItem(GEAR_PLAN_STORAGE_KEY, JSON.stringify(v2Payload));

    const { unmount } = render(<App />);

    // buildMode は 'custom_slot'（1ブキ構成）へ安全移行、customSlotBuild と inventory が保持される
    expect(screen.getByRole('tab', { name: /1ブキ構成/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByDisplayValue('引き継ぎスシ構成')).toBeInTheDocument();
    expect(screen.getByText('Ver.12')).toBeInTheDocument();

    // 自由ギアモードへ切り替えても初期サンプルが補完されていること
    fireEvent.click(screen.getByRole('tab', { name: /自由ギア/ }));
    expect(screen.getByText('登録ギア 2 / 20')).toBeInTheDocument();
    unmount();

    // 破損JSONでもクラッシュせず初期状態（複数ブキ兼用）へフォールバック
    window.localStorage.setItem(GEAR_PLAN_STORAGE_KEY, '{broken json');
    render(<App />);
    expect(screen.getByRole('tab', { name: /複数ブキ兼用/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByText('スプラシューター')).toBeInTheDocument();
  });

  it('9. ?splan= / ?fplan= 共有URL復元とコピー、旧 ?plan= 終了案内、破損URLフォールバックが正しく機能すること', async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    // ?fplan= 復元＆コピー
    const freeItems = createDefaultFreeGears();
    freeItems[0].label = '共有ステジャ靴';
    const encodedFplan = encodeFreeGearsPlanToQuery(freeItems);
    window.history.replaceState(null, '', `/?fplan=${encodedFplan}`);

    const { unmount } = render(<App />);
    expect(
      screen.getByText('共有URLの構成を表示しています（あなたの保存データは変更されていません）'),
    ).toBeInTheDocument();
    expect(screen.getByText('自由ギア合算設計図')).toBeInTheDocument();
    expect(screen.getByText('共有ステジャ靴')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'URLをコピー' }));
    await waitFor(() => {
      expect(screen.getByText('共有URLをコピーしました！')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'テキストでコピー' }));
    await waitFor(() => {
      expect(screen.getByText('設計図テキストをコピーしました！')).toBeInTheDocument();
    });
    expect(writeTextMock).toHaveBeenCalledTimes(2);
    unmount();

    // ?splan= 復元
    const custom = createDefaultCustomSlotBuild();
    custom.label = '共有ブキ構成';
    window.history.replaceState(null, '', `/?splan=${encodeCustomSlotPlanToQuery(custom)}`);
    const { unmount: unmount2 } = render(<App />);
    expect(screen.getByText('ブキ構成の設計図（差分計算）')).toBeInTheDocument();
    expect(screen.getByText('共有ブキ構成')).toBeInTheDocument();
    unmount2();

    // 旧 ?plan= アクセス時はクラッシュせず終了案内バナーを表示
    window.history.replaceState(null, '', '/?plan=legacy_payload');
    const { unmount: unmount3 } = render(<App />);
    expect(
      screen.getByText('旧「おまかせ最安」形式の共有URLは終了しました。現在のモードをご利用ください'),
    ).toBeInTheDocument();
    unmount3();

    // 破損 ?fplan= アクセス時はフォールバック通知を表示
    window.history.replaceState(null, '', '/?fplan=broken!!!');
    render(<App />);
    expect(
      screen.getByText('共有URLを読み込めなかったため、保存済みの構成を表示しています'),
    ).toBeInTheDocument();
  });

  it('10. ゲソタウン買い時判定（未所持メインでSSバッジ＆カード表示）と取得失敗フォールバック、免責モーダルが機能すること', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: /1ブキ構成/ }));

    // クツのメイン所持済みをOFFにしてステジャ未所持状態にする → SS一致1件
    fireEvent.click(screen.getByRole('tab', { name: /クツ/ }));
    fireEvent.click(screen.getByRole('switch', { name: 'クツのメイン所持済み' }));

    const badge = await screen.findByTestId('gesotown-badge');
    expect(badge).toHaveTextContent('1件');

    fireEvent.click(screen.getByRole('button', { name: /③ ゲソタウン/ }));
    expect(screen.getByText('バラズシステジャスニーカー')).toBeInTheDocument();
    expect(screen.getByText(/かけら45個（15×3）を節約/)).toBeInTheDocument();

    // 免責・プライバシーモーダル
    fireEvent.click(
      screen.getByRole('button', { name: 'このサイトについて・プライバシー' }),
    );
    const dialog = screen.getByRole('dialog', {
      name: 'このサイトについて・プライバシー',
    });
    expect(dialog).toHaveTextContent('任天堂株式会社とは一切関係ありません');
    expect(dialog).toHaveTextContent('Data provided by Splatoon3.ink');
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }));

    // 読み込み失敗フォールバック
    cleanup();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network error')));
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /③ ゲソタウン/ }));
    await waitFor(() => {
      expect(
        screen.getByText(
          '現在ゲソタウン情報を取得できません（タブ1・2の設計図機能はそのまま使えます）',
        ),
      ).toBeInTheDocument();
    });
  });

  it('11. プリセット読込モーダルで全160ブキを武器ジャンル・キーワード検索で絞り込み、選択した構成がエディタへ反映されること', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: /1ブキ構成/ }));

    fireEvent.click(screen.getByRole('button', { name: 'プリセット読込' }));
    const dialog = screen.getByRole('dialog', {
      name: 'ブキ構成にプリセットを読み込む',
    });
    expect(dialog).toHaveTextContent('該当 160件 / 全160ブキ');

    // 前衛/中衛/後衛ではなく武器ジャンル絞り込みタブが表示されること
    expect(screen.queryByRole('tab', { name: '前衛' })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /ワイパー/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /チャージャー/ })).toBeInTheDocument();

    // ワイパージャンルへ絞り込み → 8件のみ表示
    fireEvent.click(screen.getByRole('tab', { name: /ワイパー/ }));
    expect(dialog).toHaveTextContent('該当 8件 / 全160ブキ');
    expect(screen.getByText('ジムワイパー封')).toBeInTheDocument();

    // 「すべて」へ戻してひらがなキーワード検索（「りったー」→ リッター4K 系統にヒット）
    fireEvent.click(screen.getByRole('tab', { name: /すべて/ }));
    const searchInput = screen.getByLabelText('ブキ名で検索');
    fireEvent.change(searchInput, { target: { value: 'りったー' } });
    expect(screen.getByText('リッター4K')).toBeInTheDocument();
    expect(screen.getByText('リッター4Kカスタム')).toBeInTheDocument();

    // リッター4Kを選択 → モーダルが閉じ、構成名ラベルに反映されること
    fireEvent.click(screen.getByRole('button', { name: /リッター4K\s*チャージャー/ }));
    expect(
      screen.queryByRole('dialog', { name: 'ブキ構成にプリセットを読み込む' }),
    ).not.toBeInTheDocument();
    expect(screen.getByDisplayValue('リッター4K')).toBeInTheDocument();
  });

  it('12. マイ構成：新規保存・編集中ストリップ・上書き・両モードフィルタ・在庫維持読み込み・名前変更・複製・2段階削除・再マウント復元が動作すること', () => {
    const { unmount } = render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: /1ブキ構成/ }));

    // Ver.12在庫をセット（読み込み後も維持されることを後で検証）
    fireEvent.click(screen.getByRole('button', { name: '手持ちかけら設定' }));
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Ver.12配布かけら（全14種×各100個）をセット',
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }));
    expect(screen.getByText('Ver.12')).toBeInTheDocument();

    // ブキ構成を名前付きで新規保存
    expect(screen.getByRole('button', { name: 'マイ構成（0件）' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'いまの構成を保存' }));
    const saveDialog = screen.getByRole('dialog', { name: 'マイ構成に保存' });
    const nameInput = screen.getByLabelText('保存する構成名');
    fireEvent.change(nameInput, { target: { value: 'ヤグラ用スシ' } });
    fireEvent.click(screen.getByRole('button', { name: '保存する' }));

    expect(saveDialog).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'マイ構成（1件）' })).toBeInTheDocument();
    expect(screen.getByText('編集中：ヤグラ用スシ')).toBeInTheDocument();

    // 編集すると「未保存の変更あり」が出て、「上書き保存」で消えること
    fireEvent.click(
      screen.getByRole('button', { name: /アタマのサブ1枠目（.*）を所持済みにする/ }),
    );
    expect(screen.getByText('未保存の変更あり')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '上書き保存' }));
    expect(screen.queryByText('未保存の変更あり')).not.toBeInTheDocument();

    // 自由ギアモードへ切り替えてこちらも保存
    fireEvent.click(screen.getByRole('tab', { name: /自由ギア/ }));
    fireEvent.click(screen.getByRole('button', { name: 'いまの構成を保存' }));
    fireEvent.change(screen.getByLabelText('保存する構成名'), {
      target: { value: '汎用ギアまとめ' },
    });
    fireEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(screen.getByRole('button', { name: 'マイ構成（2件）' })).toBeInTheDocument();

    // マイ構成モーダルを開き、モードフィルタ（すべて / ブキ構成 / 自由ギア）を確認
    fireEvent.click(screen.getByRole('button', { name: 'マイ構成（2件）' }));
    expect(screen.getByRole('dialog', { name: 'マイ構成' })).toBeInTheDocument();
    expect(screen.getByText('ヤグラ用スシ')).toBeInTheDocument();
    expect(screen.getByText('汎用ギアまとめ')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'ブキ構成（1）' }));
    expect(screen.getByText('ヤグラ用スシ')).toBeInTheDocument();
    expect(screen.queryByText('汎用ギアまとめ')).not.toBeInTheDocument();

    // 名前変更・複製・2段階削除を確認
    fireEvent.click(screen.getByRole('button', { name: 'ヤグラ用スシの名前変更' }));
    fireEvent.change(screen.getByLabelText('新しい構成名'), {
      target: { value: 'ホコ用スシ改' },
    });
    fireEvent.click(screen.getByRole('button', { name: '確定' }));
    expect(screen.getByText('ホコ用スシ改')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'ホコ用スシ改を複製' }));
    expect(screen.getByText('ホコ用スシ改 のコピー')).toBeInTheDocument();

    // 複製した方を2段階確認で削除
    fireEvent.click(screen.getByRole('button', { name: 'ホコ用スシ改 のコピーを削除' }));
    expect(screen.getByText('本当に削除しますか？')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '削除する' }));
    expect(screen.queryByText('ホコ用スシ改 のコピー')).not.toBeInTheDocument();

    // 「ホコ用スシ改」を読み込む → 1ブキ構成モードへ切り替わり、Ver.12在庫が維持されること
    fireEvent.click(screen.getByRole('button', { name: '読み込む' }));
    expect(screen.getByRole('tab', { name: /1ブキ構成/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByText('編集中：ホコ用スシ改')).toBeInTheDocument();
    expect(screen.getByText('Ver.12')).toBeInTheDocument();

    // 再マウント後もマイ構成（2件）と Ver.12 在庫が保持されていること
    unmount();
    render(<App />);
    expect(screen.getByRole('button', { name: 'マイ構成（2件）' })).toBeInTheDocument();
    expect(screen.getByText('Ver.12')).toBeInTheDocument();
  });

  it('13. 共有URLプレビュー（?splan=）から「マイ構成に保存」で既存作業構成を壊さず保存できること', () => {
    // 事前に端末側の作業構成を保存しておく
    const { unmount } = render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: /1ブキ構成/ }));
    fireEvent.change(screen.getByLabelText(/構成名ラベル/), {
      target: { value: '自分の作業スシ' },
    });
    unmount();

    // 別の共有URLで起動
    const shared = createDefaultCustomSlotBuild();
    shared.label = 'フレンドの共有構成';
    window.history.replaceState(null, '', `/?splan=${encodeCustomSlotPlanToQuery(shared)}`);

    render(<App />);
    expect(
      screen.getByText('共有URLの構成を表示しています（あなたの保存データは変更されていません）'),
    ).toBeInTheDocument();

    // プレビューバナーからマイ構成に保存
    fireEvent.click(
      screen.getByRole('button', { name: 'マイ構成に保存（作業データは保持）' }),
    );
    fireEvent.click(screen.getByRole('button', { name: '保存する' }));

    // 「保存データに戻す」で自分の作業構成が壊れておらず、かつマイ構成に1件保存されていること
    fireEvent.click(screen.getByRole('button', { name: '保存データに戻す' }));
    fireEvent.click(screen.getByRole('button', { name: '① つくる' }));
    expect(screen.getByDisplayValue('自分の作業スシ')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'マイ構成（1件）' })).toBeInTheDocument();
  });

  it('14. 統一トースト通知・モーダル背景スクロール固定＆Escape閉じ・タブ切替スクロールリセットが機能すること', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: /1ブキ構成/ }));

    // モーダルを開くと body.style.overflow が hidden になり、Escape で閉じて復元されること
    expect(document.body.style.overflow).toBe('');
    fireEvent.click(screen.getByRole('button', { name: '手持ちかけら設定' }));
    expect(screen.getByRole('dialog', { name: '手持ちかけら設定' })).toBeInTheDocument();
    expect(document.body.style.overflow).toBe('hidden');

    // Ver.12配布かけら反映で統一トーストが表示され、タップで即時閉じできること
    fireEvent.click(
      screen.getByRole('button', { name: /Ver\.12配布かけら/ }),
    );
    const toast = screen.getByRole('status', {
      name: /Ver\.12配布かけら（各100個）を反映しました/,
    });
    expect(toast).toBeInTheDocument();
    fireEvent.click(toast);
    expect(
      screen.queryByText('Ver.12配布かけら（各100個）を反映しました'),
    ).not.toBeInTheDocument();

    // Escape でモーダルが閉じ、body の overflow が元に戻ること
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(
      screen.queryByRole('dialog', { name: '手持ちかけら設定' }),
    ).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');

    // サブ最安配置への並び替え → トースト表示 → 元に戻す → トースト表示
    const autoOptBtn = screen.getByRole('button', {
      name: /サブを最安配置に並び替え/,
    });
    fireEvent.click(autoOptBtn);
    expect(
      screen.getByText(/サブを最安配置に並び替えました/),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '元に戻す' }));
    expect(
      screen.getByText('並び替え前の配置に戻しました'),
    ).toBeInTheDocument();

    // タブ切替で window.scrollTo({ top: 0, behavior: 'smooth' }) が呼ばれること
    const scrollSpy = vi.mocked(window.scrollTo);
    scrollSpy.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '② 設計図を見る →' }));
    expect(scrollSpy).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
  });

  it('15. 公開フッターの免責・ブラウザ保存明記が表示され、画面に旧仕様文言が残っていないこと', () => {
    const { container } = render(<App />);

    expect(
      screen.getByText(
        '※ 本サイトはスプラトゥーン3の非公式ファンツールです（任天堂株式会社とは一切関係ありません）',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        '※ 構成・マイ構成・手持ちかけらは端末のブラウザ内に自動保存されます（ログイン不要）',
      ),
    ).toBeInTheDocument();

    const bodyText = container.textContent ?? '';
    expect(bodyText).not.toContain('3ブキ兼用');
    expect(bodyText).not.toContain('12ブキ');
    expect(bodyText).not.toContain('おまかせ最安');
    expect(bodyText).not.toContain('130個節約');
  });

  it('16. 複数ブキ兼用：初期2ブキの被り・ギア削減・使い回しマトリクス・ブキ追加/削除・自由ギア書き出しが機能すること', () => {
    render(<App />);

    // 複数ブキ兼用モードへ切替
    fireEvent.click(screen.getByRole('tab', { name: /複数ブキ兼用/ }));
    expect(screen.getByRole('tab', { name: /複数ブキ兼用/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(
      screen.getByRole('region', { name: '複数ブキ兼用 対象ブキリスト' }),
    ).toBeInTheDocument();
    // 折りたたみ時の3ギアカードにメイン略称＋サブ小丸アイコン3つが表示されていること
    expect(screen.getAllByText('カムバ').length).toBeGreaterThanOrEqual(2);
    expect(
      screen.getAllByRole('img', { name: /アタマのサブ1:/ }).length,
    ).toBeGreaterThanOrEqual(2);
    expect(
      screen.getByRole('region', { name: '被り＆節約プレビュー' }),
    ).toBeInTheDocument();
    // 初期「使い回し優先」プランでは 6ギア → 3ギア（3ギア削減！）
    expect(screen.getByText(/3ギア削減！/)).toBeInTheDocument();

    // タブ2「設計図」で使い回しマトリクスと2ブキ兼用カードが表示されること
    fireEvent.click(screen.getByRole('button', { name: '② 設計図を見る →' }));
    expect(screen.getByText('複数ブキ兼用設計図（2ブキ）')).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'ギア使い回しマトリクス' }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('2ブキ兼用').length).toBeGreaterThanOrEqual(3);

    // 「この最小ギア群を『自由ギア』へ送る」→ 既存自由ギアがあるため確認が出て「置き換えて開始」で遷移＆トースト表示
    fireEvent.click(
      screen.getByRole('button', { name: 'この最小ギア群を「自由ギア」へ送る' }),
    );
    fireEvent.click(screen.getByRole('button', { name: '置き換えて開始' }));
    expect(screen.getByRole('tab', { name: /自由ギア/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(
      screen.getByText(/最小ギア 3個を「自由ギア」へ送りました/),
    ).toBeInTheDocument();
    expect(screen.getByText('登録済みギア一覧（3件）')).toBeInTheDocument();

    // 複数ブキ兼用へ戻って全160ブキモーダルから3本目を追加し、1本削除できること
    fireEvent.click(screen.getByRole('tab', { name: /複数ブキ兼用/ }));
    fireEvent.click(
      screen.getByRole('button', { name: /ブキを追加（全160種）/ }),
    );
    fireEvent.click(screen.getByRole('button', { name: /わかばシューター/ }));
    expect(screen.getByText('3 / 4')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'わかばシューターを削除' }));
    expect(screen.getByText('2 / 4')).toBeInTheDocument();
  });

  it('17. LocalStorage v3 → v4 無損失マイグレーションで既存の customSlotBuild / freeGears / inventory が保持されること', () => {
    const custom = createDefaultCustomSlotBuild();
    custom.label = '保存済みv3スシ';
    const free = createDefaultFreeGears();
    free[0].label = '保存済みv3ステジャ';

    window.localStorage.setItem(
      GEAR_PLAN_STORAGE_KEY,
      JSON.stringify({
        version: 3,
        buildMode: 'custom_slot',
        customSlotBuild: custom,
        freeGears: free,
        inventory: { swim_speed_up: 77 },
        ver12PresetApplied: false,
      }),
    );

    render(<App />);
    expect(screen.getByDisplayValue('保存済みv3スシ')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /自由ギア/ }));
    expect(screen.getByDisplayValue('保存済みv3ステジャ')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /複数ブキ兼用/ }));
    expect(screen.getByText('2 / 4')).toBeInTheDocument();

    // 保存されたデータに version: 4 と inventory が保持されていること
    const saved = JSON.parse(
      window.localStorage.getItem(GEAR_PLAN_STORAGE_KEY) ?? '{}',
    );
    expect(saved.version).toBe(4);
    expect(saved.inventory.swim_speed_up).toBe(77);
  });

  it('18. 複数ブキ兼用アドバイザー：2プラン比較切替・個別却下（この変更をやめる／元に戻す）・STEP 1着手順ロードマップ＆節約ヒントが機能すること', () => {
    render(<App />);

    // 新規アクセス時は複数ブキ兼用が初期表示 → タブ2「設計図」へ遷移
    fireEvent.click(screen.getByRole('button', { name: '② 設計図を見る →' }));

    // 2プラン比較カードで「使い回し優先」が初期選択（3ギア/100個）、「理想そのまま」は4ギア/130個
    const flexCard = screen.getByRole('radio', { name: /使い回し優先/ });
    const strictCard = screen.getByRole('radio', { name: /理想そのまま/ });
    expect(flexCard).toHaveAttribute('aria-checked', 'true');
    expect(strictCard).toHaveAttribute('aria-checked', 'false');
    expect(flexCard).toHaveTextContent('3ギア');
    expect(strictCard).toHaveTextContent('4ギア');

    // STEP 1 着手順ロードマップとブランド節約ヒントが表示されていること
    const roadmap = screen.getByRole('region', {
      name: 'まずこの1着から作る優先ロードマップ',
    });
    expect(roadmap).toHaveTextContent('STEP 1');
    expect(roadmap).toHaveTextContent('最優先・2ブキ兼用');
    expect(roadmap).toHaveTextContent('ドリンクで1〜2枠自然につければ');

    // 差分パネルの「この変更をやめる」で即再計算（3ギア → 4ギア）＆トースト通知
    const diffPanel = screen.getByRole('region', {
      name: '自動調整の差分パネル',
    });
    expect(diffPanel).toHaveTextContent('スプラシューターのサブ');
    fireEvent.click(screen.getByRole('button', { name: 'この変更をやめる' }));
    expect(
      screen.getByText('この変更を却下して再計算しました'),
    ).toBeInTheDocument();
    expect(flexCard).toHaveTextContent('4ギア');

    // 「元に戻す」で3ギアへ復帰＆トースト通知
    fireEvent.click(screen.getByRole('button', { name: '元に戻す' }));
    expect(
      screen.getByText('変更を元に戻して再計算しました'),
    ).toBeInTheDocument();
    expect(flexCard).toHaveTextContent('3ギア');

    // 「理想そのまま」へワンタップ切替 → 4ギアのまま「自由ギア」へ送れること
    fireEvent.click(strictCard);
    expect(strictCard).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(
      screen.getByRole('button', { name: 'この最小ギア群を「自由ギア」へ送る' }),
    );
    fireEvent.click(screen.getByRole('button', { name: '置き換えて開始' }));
    expect(screen.getByText('登録済みギア一覧（4件）')).toBeInTheDocument();
  });

  it('19. 手持ちギアボックス：空サブ付き手持ち登録・自由ギア作成済み自動連携・Lv.4手持ち1枠寄せの個別却下＆再マウント永続化', () => {
    // 初期2ブキの flexible 結果から、非コアサブを持つギアを1つ選んで Lv.4 1枠寄せ対象を作る
    const baseCmp = evaluateMultiWeaponPlanComparison(
      createDefaultMultiWeaponEntries(),
    )!;
    const slotLabelMap = { head: 'アタマ', clothing: 'フク', shoes: 'クツ' } as const;
    const slots = ['head', 'clothing', 'shoes'] as const;
    let targetGear = baseCmp.flexibleResult.physicalGears[0];
    let nonCoreSubIdx = -1;
    for (const g of baseCmp.flexibleResult.physicalGears) {
      for (let i = 0; i < 3; i++) {
        const subId = g.subs[i];
        const isCore = g.usedByWeaponIds.some((wid) => {
          const w = baseCmp.flexibleResult.weapons.find((x) => x.id === wid)!;
          let cnt = 0;
          for (const s of slots) {
            for (const sub of w.slots[s].subs) {
              if (sub.abilityId === subId) cnt++;
            }
          }
          return cnt >= 2 || slots.some((s) => w.slots[s].main === subId);
        });
        if (!isCore) {
          targetGear = g;
          nonCoreSubIdx = i;
          break;
        }
      }
      if (nonCoreSubIdx >= 0) break;
    }
    const ownedSubs = [...targetGear.subs];
    ownedSubs[nonCoreSubIdx] = 'ink_recovery_up';

    const { unmount } = render(<App />);

    // ヘッダーの「手持ちギアボックス」ボタンからモーダルを開く
    fireEvent.click(screen.getByRole('button', { name: '手持ちギアボックス' }));
    const modal = screen.getByRole('dialog', { name: '手持ちギアボックス' });
    expect(modal).toBeInTheDocument();

    // 「手持ちギアを追加」フォームを開いて、Lv.4 1枠寄せ対象ギアを登録
    fireEvent.click(within(modal).getByRole('button', { name: '手持ちギアを追加' }));
    fireEvent.click(
      within(modal).getByRole('radio', { name: slotLabelMap[targetGear.slot] }),
    );
    const labelInput = within(modal).getByPlaceholderText(
      '例：汎用ステジャクツ / イカ速フク',
    );
    fireEvent.change(labelInput, { target: { value: 'マイ流用ギア' } });

    // メイン枠を選択（初期状態で activePos === 'main'）
    fireEvent.click(
      within(modal).getByRole('button', {
        name: `${ABILITY_MAP[targetGear.main].nameJa}を手持ちメインに設定`,
      }),
    );
    // サブ1〜3を連続入力
    ownedSubs.forEach((subId, idx) => {
      fireEvent.click(
        within(modal).getByRole('button', {
          name: `${ABILITY_MAP[subId].nameJa}を手持ちサブ${idx + 1}に設定`,
        }),
      );
    });
    fireEvent.click(
      within(modal).getByRole('button', { name: '手持ちギアを登録する' }),
    );
    expect(
      screen.getByText('手持ちギア「マイ流用ギア」を登録しました'),
    ).toBeInTheDocument();

    // さらに空サブ(null)を含む育成中ギア（アタマ・カムバ＋サブ1=イカ速、サブ2/3=空）を登録
    fireEvent.click(within(modal).getByRole('button', { name: '手持ちギアを追加' }));
    fireEvent.click(within(modal).getByRole('radio', { name: 'アタマ' }));
    fireEvent.click(
      within(modal).getByRole('button', {
        name: 'カムバックを手持ちメインに設定',
      }),
    );
    fireEvent.click(
      within(modal).getByRole('button', {
        name: 'イカダッシュ速度アップを手持ちサブ1に設定',
      }),
    );
    fireEvent.click(
      within(modal).getByRole('button', { name: '手持ちギアを登録する' }),
    );

    // モーダルを閉じてヘッダーバッジが「手持ち 2」になっていること
    fireEvent.click(within(modal).getByRole('button', { name: '閉じる' }));
    expect(
      screen.getByRole('button', { name: '手持ちギアボックス' }),
    ).toHaveTextContent('2');

    // タブ2「設計図」へ遷移すると、手持ち流用ハイライトと「✨ 手持ち無料流用」Lv.4差分バッジが表示されること
    fireEvent.click(screen.getAllByRole('button', { name: /② 設計図/ })[0]);
    expect(screen.getByText(/手持ちギア \d着を流用/)).toBeInTheDocument();
    expect(screen.getByText('✨ 手持ち無料流用')).toBeInTheDocument();
    expect(screen.getByText('準備OK・そのまま使用')).toBeInTheDocument();
    expect(screen.getByText('追加 0個')).toBeInTheDocument();

    // Lv.4 変更を「この変更をやめる」で却下 → 「元に戻す」で復帰できること
    const rejectButtons = screen.getAllByRole('button', {
      name: 'この変更をやめる',
    });
    fireEvent.click(rejectButtons[rejectButtons.length - 1]);
    expect(
      screen.getByText('この変更を却下して再計算しました'),
    ).toBeInTheDocument();
    expect(screen.getAllByText('手持ち上書き').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('button', { name: '元に戻す' }));
    expect(
      screen.getByText('変更を元に戻して再計算しました'),
    ).toBeInTheDocument();

    // 自由ギアで1件「作成済み」にすると、手持ちギアボックスの自動連携セクションに表示されること
    fireEvent.click(screen.getAllByRole('button', { name: /① つくる/ })[0]);
    fireEvent.click(screen.getByRole('tab', { name: /自由ギア/ }));
    fireEvent.click(screen.getAllByRole('button', { name: /② 設計図/ })[0]);
    fireEvent.click(
      screen.getAllByRole('button', { name: /を作成済みにする$/ })[0],
    );

    fireEvent.click(screen.getByRole('button', { name: '手持ちギアボックス' }));
    const modalAfterFree = screen.getByRole('dialog', {
      name: '手持ちギアボックス',
    });
    expect(
      within(modalAfterFree).getByText(
        /「自由ギア」の作成済みから自動連携中/,
      ),
    ).toBeInTheDocument();

    // 再マウント後も手持ちギアボックス＋自動連携が LocalStorage から復元されること
    unmount();
    render(<App />);
    expect(
      screen.getByRole('button', { name: '手持ちギアボックス' }),
    ).toHaveTextContent('3');
  });
});
