// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { INTRO_DISMISSED_STORAGE_KEY } from '../components';
import { WEAPON_PRESETS } from '../data';
import { encodePlanToQuery } from '../features/gear-optimizer/shareUrl';
import { GEAR_PLAN_STORAGE_KEY } from '../features/gear-optimizer/useGearPlanState';
import type { NormalAbilityId } from '../types/gear';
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
    mockFetchSuccess();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('1. 初期表示で導入ガイドカード・プリセット1ブキ・最適化サマリーが表示されること', () => {
    render(<App />);

    expect(screen.getByText('イカギア最安ナビ')).toBeInTheDocument();
    // 導入ガイドカード（3ステップ＋1タップ体験デモCTA）
    expect(screen.getByRole('region', { name: '使い方ガイド' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: '例を見る：2ブキ兼用でかけら130個節約を試す →',
      }),
    ).toBeInTheDocument();

    expect(screen.getByText('スプラシューター')).toBeInTheDocument();
    expect(screen.getByText('9/9')).toBeInTheDocument();
    expect(screen.getByText(/必要かけら/)).toBeInTheDocument();
    expect(screen.getByText(/統一ギアより.*お得！/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '② 設計図を見る →' })).toBeInTheDocument();
  });

  it('2. 体験デモCTAを押すと2ブキ構成がロードされタブ2「設計図」へ遷移し、兼用パーツと節約かけら数が描画されること', () => {
    render(<App />);

    fireEvent.click(
      screen.getByRole('button', {
        name: '例を見る：2ブキ兼用でかけら130個節約を試す →',
      }),
    );

    // そのままタブ2「設計図」へ自動遷移し、兼用パーツ帯と圧縮・節約表示が描画されること
    const sharedLabels = screen.getAllByText(/2ブキ兼用/);
    expect(sharedLabels.length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/2個圧縮に成功！/)).toBeInTheDocument();
    expect(screen.getByText(/統一配置より -130個/)).toBeInTheDocument();
    expect(screen.getByText(/ブキ別々より -60個/)).toBeInTheDocument();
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
      screen.getByText('手持ちかけらだけで今すぐ完成できます！'),
    ).toBeInTheDocument();
    expect(screen.getByText('Ver.12')).toBeInTheDocument();
  });

  it('4. サブ枠を1枠減らして 8/9 にしてもクラッシュせず案内メッセージが表示されること', () => {
    render(<App />);

    const removeSubButtons = screen.getAllByRole('button', {
      name: /スプラシューターのサブから.*を1枠削除/,
    });
    expect(removeSubButtons.length).toBe(9);
    fireEvent.click(removeSubButtons[0]);

    expect(screen.getByText('8/9')).toBeInTheDocument();
    const notices = screen.getAllByText(
      /「スプラシューター」のサブ枠をあと1枠選んでください（現在 8\/9）/,
    );
    expect(notices.length).toBeGreaterThanOrEqual(1);
  });

  it('5. LocalStorageへの保存と再マウント復元、および破損JSONからの安全フォールバックが機能すること', () => {
    const { unmount } = render(<App />);

    // 体験デモCTAで2ブキロード＆タブ2へ遷移
    fireEvent.click(
      screen.getByRole('button', {
        name: '例を見る：2ブキ兼用でかけら130個節約を試す →',
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: '手持ちかけら設定' }));
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Ver.12配布かけら（全14種×各100個）をセット',
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }));

    const checkButtons = screen.getAllByRole('button', { name: '作成済み' });
    fireEvent.click(checkButtons[0]);
    expect(screen.getByRole('button', { name: '完了' })).toBeInTheDocument();

    const saved = window.localStorage.getItem(GEAR_PLAN_STORAGE_KEY);
    expect(saved).not.toBeNull();

    unmount();
    const { unmount: unmount2 } = render(<App />);
    expect(screen.getByText('スプラシューター')).toBeInTheDocument();
    expect(screen.getByText('.52ガロン')).toBeInTheDocument();
    expect(screen.getByText('Ver.12')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '② 設計図を見る →' }));
    expect(screen.getByRole('button', { name: '完了' })).toBeInTheDocument();
    unmount2();

    window.localStorage.setItem(GEAR_PLAN_STORAGE_KEY, '{broken json');
    render(<App />);
    expect(screen.getByText('スプラシューター')).toBeInTheDocument();
    expect(screen.queryByText('.52ガロン')).not.toBeInTheDocument();
  });

  it('6. ゲソタウンJSON読み込み成功時にボトムナビバッジとタブ3買い時カードが描画されること', async () => {
    render(<App />);

    const badge = await screen.findByTestId('gesotown-badge');
    expect(badge).toHaveTextContent('1件');

    fireEvent.click(screen.getByRole('button', { name: /③ ゲソタウン/ }));

    expect(screen.getByText('バラズシステジャスニーカー')).toBeInTheDocument();
    expect(screen.getByText(/かけら45個（15×3）を節約/)).toBeInTheDocument();
    expect(screen.getByText(/その他の販売中商品（1件）/)).toBeInTheDocument();
  });

  it('7. ゲソタウンJSON読み込み失敗時でもクラッシュせず安全なフォールバック表示になること', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('Network error')),
    );

    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /③ ゲソタウン/ }));

    await waitFor(() => {
      expect(
        screen.getByText(
          '現在ゲソタウン情報を取得できません（タブ1・2の設計図機能はそのまま使えます）',
        ),
      ).toBeInTheDocument();
    });
    expect(screen.getAllByRole('button', { name: '再読み込み' }).length).toBeGreaterThanOrEqual(
      1,
    );
  });

  it('8. 有効な ?plan=... クエリ付き起動時に共有プランが復元され、保存バナーとコピーボタンが動作すること', async () => {
    const roller = WEAPON_PRESETS.find((p) => p.id === 'splat_roller')!;
    const encoded = encodePlanToQuery(
      [
        {
          instanceId: 'target-1',
          label: '共有スプラローラー',
          presetId: roller.id,
          main: { ...roller.main },
          subCounts: { ...(roller.subCounts as Partial<Record<NormalAbilityId, number>>) },
        },
      ],
      'shop_or_gesotown',
    );
    window.history.replaceState(null, '', `/?plan=${encoded}`);

    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    render(<App />);

    expect(
      screen.getByText('共有URLの構成を表示しています（あなたの保存データは変更されていません）'),
    ).toBeInTheDocument();
    expect(screen.getAllByText('共有スプラローラー').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('button', { name: 'URLをコピー' }));
    await waitFor(() => {
      expect(screen.getByText('共有URLをコピーしました！')).toBeInTheDocument();
    });
    expect(writeTextMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'テキストでコピー' }));
    await waitFor(() => {
      expect(screen.getByText('設計図テキストをコピーしました！')).toBeInTheDocument();
    });
    expect(writeTextMock).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole('button', { name: '自分の端末に保存' }));
    expect(
      screen.queryByText(
        '共有URLの構成を表示しています（あなたの保存データは変更されていません）',
      ),
    ).not.toBeInTheDocument();
    expect(window.localStorage.getItem(GEAR_PLAN_STORAGE_KEY)).toContain(
      '共有スプラローラー',
    );
  });

  it('9. 破損した ?plan=... クエリ付き起動時にクラッシュせず通知バナー＋保存済み構成へフォールバックすること', () => {
    window.history.replaceState(null, '', '/?plan=broken_payload_!!!');

    render(<App />);

    expect(
      screen.getByText('共有URLを読み込めなかったため、保存済みの構成を表示しています'),
    ).toBeInTheDocument();
    expect(screen.getByText('スプラシューター')).toBeInTheDocument();
  });

  it('10. フッターの「このサイトについて・プライバシー」ボタンで免責・データ取扱モーダルが開くこと', () => {
    render(<App />);

    fireEvent.click(
      screen.getByRole('button', { name: 'このサイトについて・プライバシー' }),
    );

    const dialog = screen.getByRole('dialog', {
      name: 'このサイトについて・プライバシー',
    });
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveTextContent('任天堂株式会社とは一切関係ありません');
    expect(dialog).toHaveTextContent('LocalStorage');
    expect(dialog).toHaveTextContent('Data provided by Splatoon3.ink');
  });

  it('11. 導入ガイドを「わかった（閉じる）」で閉じると再マウント後も維持され、ヘッダーの「?」ボタンで再表示できること', () => {
    const { unmount } = render(<App />);

    expect(screen.getByRole('region', { name: '使い方ガイド' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'わかった（閉じる）' }));

    expect(screen.queryByRole('region', { name: '使い方ガイド' })).not.toBeInTheDocument();
    expect(window.localStorage.getItem(INTRO_DISMISSED_STORAGE_KEY)).toBe('1');

    // 再マウント後も閉じた状態が維持されること
    unmount();
    render(<App />);
    expect(screen.queryByRole('region', { name: '使い方ガイド' })).not.toBeInTheDocument();

    // ヘッダーの「?」ボタン（使い方を表示）で再表示できること
    fireEvent.click(screen.getByRole('button', { name: '使い方を表示' }));
    expect(screen.getByRole('region', { name: '使い方ガイド' })).toBeInTheDocument();
  });

  it('12. ユーザーが構成を編集済みの場合は体験デモCTA押下時に誤消去防止の確認が表示されること', () => {
    render(<App />);

    // サブ枠を1枠減らして初期状態から変更する
    const removeSubButtons = screen.getAllByRole('button', {
      name: /スプラシューターのサブから.*を1枠削除/,
    });
    fireEvent.click(removeSubButtons[0]);

    // 体験デモCTAを押すと即上書きせず確認が表示されること
    fireEvent.click(
      screen.getByRole('button', {
        name: '例を見る：2ブキ兼用でかけら130個節約を試す →',
      }),
    );
    expect(
      screen.getByText(/現在の構成がサンプル（スプラシューター＋\.52ガロン）に置き換わります/),
    ).toBeInTheDocument();

    // 「置き換えて試す」を押すとサンプルが適用され設計図タブへ遷移すること
    fireEvent.click(screen.getByRole('button', { name: '置き換えて試す' }));
    expect(screen.getAllByText(/2ブキ兼用/).length).toBeGreaterThanOrEqual(1);
  });
});
