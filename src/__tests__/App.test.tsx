// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { INTRO_DISMISSED_STORAGE_KEY } from '../components';
import { ABILITY_MAP } from '../data';
import {
  createDefaultMultiWeaponEntries,
  createMultiWeaponEntryFromPreset,
  evaluateMultiWeaponPlanComparison,
} from '../features/gear-optimizer/multiWeaponOptimizer';
import {
  createOwnedGearItem,
  OWNED_GEARS_STORAGE_KEY,
  saveOwnedGearsToStorage,
} from '../features/gear-optimizer/ownedGearBox';
import { SAVED_BUILDS_STORAGE_KEY } from '../features/gear-optimizer/savedBuilds';
import {
  encodeCustomSlotPlanToQuery,
  encodeMultiWeaponPlanToQuery,
} from '../features/gear-optimizer/shareUrl';
import { GEAR_PLAN_STORAGE_KEY } from '../features/gear-optimizer/useGearPlanState';
import type { CompleteMultiWeaponEntry } from '../types/gear';
import type { SanitizedGesotownData } from '../types/gesotown';

const SAMPLE_GESOTOWN_DATA: SanitizedGesotownData = {
  schemaVersion: 1,
  fetchedAt: '2026-12-29T00:00:00Z',
  sourceName: 'Splatoon3.ink',
  pickupBrandId: 'splash_mob',
  pickupSaleEndTime: '2099-12-31T23:59:59Z',
  items: [
    {
      id: 'geso-1',
      source: 'pickup',
      gearNameJa: 'テストステジャン靴',
      slot: 'shoes',
      brandId: 'splash_mob',
      mainAbilityId: 'stealth_jump',
      additionalSlots: 3,
      price: 12000,
      saleEndTime: '2099-12-31T23:59:59Z',
    },
    {
      id: 'geso-2',
      source: 'limited',
      gearNameJa: 'テストカムバ帽',
      slot: 'head',
      brandId: 'krak_on',
      mainAbilityId: 'comeback',
      additionalSlots: 2,
      price: 8000,
      saleEndTime: '2099-12-31T23:59:59Z',
    },
  ],
};

function mockFetchGesotown(data: SanitizedGesotownData | null = SAMPLE_GESOTOWN_DATA) {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => {
      if (!data) {
        return Promise.reject(new Error('network error'));
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve(data),
      } as Response);
    }),
  );
}

describe('イカギア最安ナビ 完全無劣化（カケラ最小 vs そのまま作成）UI統合テスト', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
    mockFetchGesotown();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('1. 初期表示＆廃止文言チェック：「カケラ最小」「そのまま作成」が表示され、妥協・書き換え系文言が存在しないこと', () => {
    render(<App />);

    // ヘッダーは「持ってるギア」と「?」のみ
    expect(
      screen.getByRole('button', { name: '持ってるギア' }),
    ).toHaveTextContent('0');
    expect(
      screen.getByRole('button', { name: '使い方を表示' }),
    ).toBeInTheDocument();

    // ボトムナビは日常語3タブ
    const nav = screen.getByRole('navigation', { name: 'メインナビゲーション' });
    expect(within(nav).getByRole('button', { name: /① ブキを選ぶ/ })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: /② 設計図/ })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: /③ ゲソタウン/ })).toBeInTheDocument();

    // 初期サンプル（スプラシューター＋.52ガロン）と2プランミニ比較
    expect(screen.getByText('スプラシューター')).toBeInTheDocument();
    expect(screen.getByText('.52ガロン')).toBeInTheDocument();
    expect(
      screen.getByRole('radio', { name: /カケラ最小/ }),
    ).toHaveAttribute('aria-checked', 'true');
    expect(
      screen.getByRole('radio', { name: /そのまま作成/ }),
    ).toHaveAttribute('aria-checked', 'false');

    // 廃止された概念・妥協文言が画面に1つも存在しないこと
    const bodyText = document.body.textContent ?? '';
    for (const forbidden of [
      '自由ギア',
      '手持ちかけら',
      'Ver.12',
      '少し調整して安くする',
      'この変更をやめる',
      'あと少しで兼用できる候補',
      'この入れ替えで兼用する',
      '妥協',
    ]) {
      expect(bodyText).not.toContain(forbidden);
    }
  });

  it('2. 導入ガイドの開閉・再マウント維持・体験デモCTA・免責モーダルが機能すること', () => {
    const { unmount } = render(<App />);

    expect(
      screen.getByRole('region', { name: '使い方ガイド' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'わかった（閉じる）' }));
    expect(window.localStorage.getItem(INTRO_DISMISSED_STORAGE_KEY)).toBe('1');
    expect(
      screen.queryByRole('region', { name: '使い方ガイド' }),
    ).not.toBeInTheDocument();

    unmount();
    render(<App />);
    expect(
      screen.queryByRole('region', { name: '使い方ガイド' }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '使い方を表示' }));
    fireEvent.click(
      screen.getByRole('button', {
        name: /例を見る：2ブキのカケラ最小設計図とそのまま作成を比較/,
      }),
    );
    expect(
      screen.getByRole('region', { name: 'まずこの1着から作る優先ロードマップ' }),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: 'このサイトについて・プライバシー' }),
    );
    expect(
      screen.getByRole('dialog', { name: 'このサイトについて・プライバシー' }),
    ).toBeInTheDocument();
  });

  it('3. 1ブキ選択フロー：2本→1本に減らすと使い回しマトリクスが非表示になり、1ブキ設計図が表示されること', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: '.52ガロンを削除' }));
    expect(screen.queryByText('.52ガロン')).not.toBeInTheDocument();
    expect(
      screen.getByText(
        'もう1本追加すると、複数ブキの使い回し節約プランを自動計算します',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('最安構成プレビュー')).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: /② 設計図/ })[0]);
    expect(
      screen.queryByRole('region', { name: 'ギア使い回しマトリクス' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'まずこの1着から作る優先ロードマップ' }),
    ).toHaveTextContent('STEP 1');
  });

  it('4. タブ1＆タブ2で「カケラ最小」と「そのまま作成」をワンタップ切替でき、ギア数・かけら・ギアカード一覧が即座に切り替わること', () => {
    render(<App />);

    // タブ1：初期はカケラ最小（4ギア）、そのまま作成（6ギア）に切替可能
    const tab1Opt = screen.getByRole('radio', { name: /カケラ最小/ });
    const tab1Raw = screen.getByRole('radio', { name: /そのまま作成/ });
    expect(tab1Opt).toHaveTextContent('4ギア');
    expect(tab1Raw).toHaveTextContent('6ギア');

    fireEvent.click(tab1Raw);
    expect(tab1Raw).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(tab1Opt);
    expect(tab1Opt).toHaveAttribute('aria-checked', 'true');

    // タブ2「② 設計図」へ遷移
    fireEvent.click(screen.getAllByRole('button', { name: /② 設計図/ })[0]);

    const optCard = screen.getByRole('radio', { name: /^カケラ最小/ });
    const rawCard = screen.getByRole('radio', { name: /^そのまま作成/ });
    expect(optCard).toHaveTextContent('4ギア');
    expect(optCard).toHaveTextContent('性能そのまま（0GP差）');
    expect(rawCard).toHaveTextContent('6ギア');
    expect(rawCard).toHaveTextContent('入力どおりに作成');

    // 使い回しマトリクス＆STEP 1ロードマップ（作った！ボタン・ドリンクヒント・(+N)表記なし）
    expect(
      screen.getByRole('region', { name: 'ギア使い回しマトリクス' }),
    ).toBeInTheDocument();
    const roadmap = screen.getByRole('region', {
      name: 'まずこの1着から作る優先ロードマップ',
    });
    expect(roadmap).toHaveTextContent('作業 4着');
    expect(roadmap).toHaveTextContent('STEP 1');
    expect(roadmap).toHaveTextContent('おすすめブランド');
    expect(roadmap.textContent ?? '').toMatch(/[ァ-ヶーa-zA-Z]+（[^）]+）/);
    expect(roadmap.textContent ?? '').not.toContain('ドリンクで1〜2枠');
    expect(roadmap.textContent ?? '').not.toContain('作った！');
    expect(roadmap.textContent ?? '').not.toContain('上書き完了！');
    expect(roadmap.textContent ?? '').not.toContain('(+');

    // 「そのまま作成」へワンタップ切替 → 作業ギアが 4着 → 6着 に即座に更新
    fireEvent.click(rawCard);
    expect(rawCard).toHaveAttribute('aria-checked', 'true');
    expect(roadmap).toHaveTextContent('作業 6着');

    // タブ2画面にも廃止文言が存在しないこと
    const blueprintText = document.body.textContent ?? '';
    for (const forbidden of [
      '少し調整して安くする',
      'この変更をやめる',
      'あと少しで兼用できる候補',
      'この入れ替えで兼用する',
      '作った！（持ってるギアに登録）',
      '上書き完了！（持ってるギアを更新）',
      'ドリンクで1〜2枠',
    ]) {
      expect(blueprintText).not.toContain(forbidden);
    }
  });

  it('5. 設計図の簡素化＆一部所持ギアのサブタップ完成：作った！ボタン・ドリンクヒント・(+N)がなく、ブランド名（つきやすいサブ名）表示とサブタップ更新が機能すること', () => {
    const baseCmp = evaluateMultiWeaponPlanComparison(
      createDefaultMultiWeaponEntries(),
    )!;
    const shoesGear = baseCmp.optimizedResult.physicalGears.find(
      (g) => g.slot === 'shoes',
    )!;
    const partialOwned = createOwnedGearItem({
      slot: 'shoes',
      label: '育成中ステジャ靴',
      main: shoesGear.main,
      subs: [shoesGear.subs[0], null, null],
      now: 1000,
    });
    saveOwnedGearsToStorage([partialOwned]);

    render(<App />);
    expect(
      screen.getByRole('button', { name: '持ってるギア' }),
    ).toHaveTextContent('1');

    fireEvent.click(screen.getAllByRole('button', { name: /② 設計図/ })[0]);

    const roadmap = screen.getByRole('region', {
      name: 'まずこの1着から作る優先ロードマップ',
    });

    // 廃止したボタン・ヒント・(+N)スコアが存在しないこと
    expect(
      screen.queryByRole('button', { name: /作った！|上書き完了！/ }),
    ).toBeNull();
    expect(roadmap.textContent ?? '').not.toContain('ドリンクで1〜2枠');
    expect(roadmap.textContent ?? '').not.toContain('(+');

    // おすすめブランドが「ブランド名（つきやすいサブ名）」形式で表示されること
    expect(roadmap.textContent ?? '').toMatch(/[ァ-ヶーa-zA-Z]+（[^）]+）/);

    // 一部所持ギアカードの未所持サブ2枠をタップ → 既存1件のまま上書き完成して「準備OK・そのまま使用」になること
    const partialCard = Array.from(roadmap.querySelectorAll('article')).find(
      (card) => card.textContent?.includes('育成中ステジャ靴'),
    )!;
    expect(partialCard).toBeDefined();

    for (let i = 0; i < 2; i++) {
      const targetCard = Array.from(roadmap.querySelectorAll('article')).find(
        (card) => card.textContent?.includes('育成中ステジャ靴'),
      )!;
      const unownedBtn = within(targetCard)
        .getAllByRole('button')
        .find((b) => b.getAttribute('aria-pressed') === 'false')!;
      fireEvent.click(unownedBtn);
    }

    expect(
      screen.getByRole('button', { name: '持ってるギア' }),
    ).toHaveTextContent('1');
    expect(screen.getByText('準備OK・そのまま使用')).toBeInTheDocument();
    expect(screen.getByText('追加 0個')).toBeInTheDocument();
  });

  it('6. 持ってるギアモーダルからの登録（完全流用＆再マウント永続化）', () => {
    const baseCmp = evaluateMultiWeaponPlanComparison(
      createDefaultMultiWeaponEntries(),
    )!;
    const slotLabelMap = { head: 'アタマ', clothing: 'フク', shoes: 'クツ' } as const;
    const targetGear = baseCmp.optimizedResult.physicalGears[0];

    const { unmount } = render(<App />);

    fireEvent.click(screen.getByRole('button', { name: '持ってるギア' }));
    const modal = screen.getByRole('dialog', { name: '持ってるギア' });

    fireEvent.click(within(modal).getByRole('button', { name: '持ってるギアを追加' }));
    fireEvent.click(
      within(modal).getByRole('radio', { name: slotLabelMap[targetGear.slot] }),
    );
    fireEvent.change(
      within(modal).getByPlaceholderText('例：汎用ステジャクツ / イカ速フク'),
      { target: { value: 'マイ流用ギア' } },
    );
    fireEvent.click(
      within(modal).getByRole('button', {
        name: `${ABILITY_MAP[targetGear.main].nameJa}を手持ちメインに設定`,
      }),
    );
    targetGear.subs.forEach((subId, idx) => {
      fireEvent.click(
        within(modal).getByRole('button', {
          name: `${ABILITY_MAP[subId].nameJa}を手持ちサブ${idx + 1}に設定`,
        }),
      );
    });
    fireEvent.click(
      within(modal).getByRole('button', { name: '持ってるギアを登録する' }),
    );
    expect(
      screen.getByText('持ってるギア「マイ流用ギア」を登録しました'),
    ).toBeInTheDocument();

    fireEvent.click(within(modal).getByRole('button', { name: '閉じる' }));
    fireEvent.click(screen.getAllByRole('button', { name: /② 設計図/ })[0]);

    expect(screen.getByText('準備OK・そのまま使用')).toBeInTheDocument();
    expect(screen.getByText('追加 0個')).toBeInTheDocument();

    unmount();
    render(<App />);
    expect(
      screen.getByRole('button', { name: '持ってるギア' }),
    ).toHaveTextContent('1');
  });

  it('7. 旧 LocalStorage（v4 freeGears 作成済み救済・customSlotBuild・v1 savedBuilds）の無損失マイグレーション', () => {
    const customPreset = createMultiWeaponEntryFromPreset('splattershot_jr', 'mw-1');
    const legacyV4 = {
      version: 4,
      buildMode: 'custom_slot',
      customSlotBuild: {
        label: '引き継ぎわかば',
        presetId: customPreset.presetId,
        slots: customPreset.slots,
      },
      multiWeaponEntries: [],
      freeGears: [
        {
          id: 'fg-rescued',
          slot: 'shoes',
          label: '救済ステジャ靴',
          main: 'stealth_jump',
          mainOwned: true,
          subs: [
            { abilityId: 'ink_resistance_up', owned: true },
            { abilityId: 'quick_super_jump', owned: true },
            { abilityId: 'sub_resistance_up', owned: true },
          ],
          created: true,
        },
        {
          id: 'fg-not-created',
          slot: 'head',
          label: '未作成ギア',
          main: 'comeback',
          mainOwned: false,
          subs: [
            { abilityId: 'swim_speed_up', owned: false },
            { abilityId: null, owned: false },
            { abilityId: null, owned: false },
          ],
          created: false,
        },
      ],
      inventory: { swim_speed_up: 100 },
      ver12PresetApplied: true,
    };
    window.localStorage.setItem(GEAR_PLAN_STORAGE_KEY, JSON.stringify(legacyV4));

    const legacySaved = {
      version: 1,
      entries: [
        {
          id: 'old-saved-1',
          name: '旧マイ構成わかば',
          mode: 'custom_slot',
          customSlotBuild: {
            label: 'わかばシューター',
            presetId: customPreset.presetId,
            slots: customPreset.slots,
          },
          createdAt: 1000,
          updatedAt: 2000,
        },
        {
          id: 'old-free-1',
          name: '旧自由ギア構成',
          mode: 'free_gears',
          freeGears: [],
          createdAt: 1000,
          updatedAt: 3000,
        },
      ],
    };
    window.localStorage.setItem(
      SAVED_BUILDS_STORAGE_KEY,
      JSON.stringify(legacySaved),
    );

    render(<App />);

    expect(screen.getByText('引き継ぎわかば')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: '持ってるギア' }),
    ).toHaveTextContent('1');
    const savedOwnedRaw = window.localStorage.getItem(OWNED_GEARS_STORAGE_KEY);
    expect(savedOwnedRaw).toContain('救済ステジャ靴');
    expect(savedOwnedRaw).not.toContain('未作成ギア');
    expect(
      screen.getByRole('button', { name: 'マイ構成(1)' }),
    ).toBeInTheDocument();
  });

  it('8. URLシェア後方互換：?splan= は1ブキとして正常復元、?fplan= / ?plan= は終了案内バナーで安全処理されること', () => {
    const one = createMultiWeaponEntryFromPreset('52_gal', 'mw-1');
    const splan = encodeCustomSlotPlanToQuery({
      label: one.label,
      presetId: one.presetId,
      slots: one.slots,
    });
    window.history.replaceState(null, '', `/?splan=${splan}`);

    const { unmount } = render(<App />);
    expect(
      screen.getByText('共有URLの構成（1ブキ）をプレビュー表示中です'),
    ).toBeInTheDocument();
    expect(screen.getByText('ギア設計図（1ブキ）')).toBeInTheDocument();
    unmount();

    window.history.replaceState(null, '', '/?fplan=dummy');
    const r2 = render(<App />);
    expect(
      screen.getByText(
        'この形式の共有URLは終了しました。現在の「ブキを選ぶ」画面をご利用ください',
      ),
    ).toBeInTheDocument();
    r2.unmount();

    window.history.replaceState(null, '', '/?plan=dummy');
    const r3 = render(<App />);
    expect(
      screen.getByText(
        'この形式の共有URLは終了しました。現在の「ブキを選ぶ」画面をご利用ください',
      ),
    ).toBeInTheDocument();
    r3.unmount();

    const mplan = encodeMultiWeaponPlanToQuery(createDefaultMultiWeaponEntries());
    window.history.replaceState(null, '', `/?mplan=${mplan}`);
    render(<App />);
    expect(
      screen.getByText('共有URLの構成（2ブキ）をプレビュー表示中です'),
    ).toBeInTheDocument();
  });

  it('9. マイ構成CRUD（1〜4ブキセットの保存・一覧読み込み・複製）＆ 全160ブキ追加モーダル', () => {
    render(<App />);

    fireEvent.click(
      screen.getByRole('button', { name: /ブキを追加（全160種）/ }),
    );
    const picker = screen.getByRole('dialog', { name: 'ブキを追加（全160種）' });
    fireEvent.change(within(picker).getByPlaceholderText(/ブキ名で検索/), {
      target: { value: 'わかば' },
    });
    fireEvent.click(within(picker).getByRole('button', { name: /わかばシューター/ }));
    expect(screen.getByText('わかばシューター')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    const saveModal = screen.getByRole('dialog', { name: 'マイ構成に保存' });
    fireEvent.change(within(saveModal).getByLabelText('保存する構成名'), {
      target: { value: 'ガチエリア3本柱' },
    });
    fireEvent.click(within(saveModal).getByRole('button', { name: '保存する' }));
    expect(
      screen.getByText('マイ構成「ガチエリア3本柱」を保存しました'),
    ).toBeInTheDocument();
    expect(screen.getByText('編集中：ガチエリア3本柱')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'マイ構成(1)' }));
    const listModal = screen.getByRole('dialog', { name: 'マイ構成' });
    fireEvent.click(
      within(listModal).getByRole('button', {
        name: '「ガチエリア3本柱」を複製',
      }),
    );
    expect(
      within(listModal).getByText('ガチエリア3本柱 のコピー'),
    ).toBeInTheDocument();
  });

  it('10. ゲソタウンタブ：正常取得時の買い時カード表示と取得失敗時の安全フォールバック', async () => {
    const { unmount } = render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /③ ゲソタウン/ }));
    await waitFor(() => {
      expect(screen.getByText('ゲソタウン買い時判定')).toBeInTheDocument();
    });
    expect(
      screen.getByText('現在の表示対象：設計図の作るギア（未所持メイン優先）'),
    ).toBeInTheDocument();
    unmount();

    mockFetchGesotown(null);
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

  it('11. 「空の構成を追加」ボタンで頭・服・足すべて空欄の構成が追加され、未設定12枠ガード・上限4本制御が機能すること', () => {
    render(<App />);

    const addEmptyBtn = screen.getByRole('button', { name: '空の構成を追加' });
    fireEvent.click(addEmptyBtn);

    expect(screen.getByText('空の構成を追加しました')).toBeInTheDocument();
    expect(screen.getByText('3 / 4')).toBeInTheDocument();
    expect(screen.getByText('未設定 12枠')).toBeInTheDocument();
    // メイン所持済みトグルボタンは廃止されていること
    expect(
      screen.queryByRole('switch', { name: /メイン所持済み/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText('未設定の枠があと 12 枠あります'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: '② 設計図を見る →' }),
    ).toBeDisabled();

    fireEvent.click(addEmptyBtn);
    expect(screen.getByText('4 / 4')).toBeInTheDocument();
    expect(addEmptyBtn).toBeDisabled();
  });

  it('12. 同値時（すでにカケラ最小の配置）：重複する2プランカードや「おすすめ」バッジを出さず単一サマリー表示になること', () => {
    const alreadyOptimal: CompleteMultiWeaponEntry = {
      id: 'opt-1',
      label: 'すでに最安ブキ',
      slots: {
        head: {
          main: 'comeback',
          mainOwned: true,
          subs: [
            { abilityId: 'swim_speed_up', owned: false },
            { abilityId: 'intensify_action', owned: false },
            { abilityId: 'ink_resistance_up', owned: false },
          ],
        },
        clothing: {
          main: 'ninja_squid',
          mainOwned: true,
          subs: [
            { abilityId: 'swim_speed_up', owned: false },
            { abilityId: 'intensify_action', owned: false },
            { abilityId: 'quick_super_jump', owned: false },
          ],
        },
        shoes: {
          main: 'stealth_jump',
          mainOwned: true,
          subs: [
            { abilityId: 'swim_speed_up', owned: false },
            { abilityId: 'intensify_action', owned: false },
            { abilityId: 'sub_resistance_up', owned: false },
          ],
        },
      },
    };
    window.localStorage.setItem(
      GEAR_PLAN_STORAGE_KEY,
      JSON.stringify({
        version: 5,
        weaponEntries: [alreadyOptimal],
      }),
    );

    render(<App />);

    // タブ1：重複2プランやおすすめバッジなし、単一サマリーのみ
    expect(
      screen.queryByRole('radio', { name: /カケラ最小/ }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('おすすめ')).not.toBeInTheDocument();
    expect(screen.getByText('すでにカケラ最小の配置です')).toBeInTheDocument();

    // タブ2：同様に重複2プランやおすすめバッジなし
    fireEvent.click(screen.getAllByRole('button', { name: /② 設計図/ })[0]);
    expect(
      screen.queryByRole('radio', { name: /カケラ最小/ }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('おすすめ')).not.toBeInTheDocument();
    expect(screen.getByText('すでにカケラ最小の構成です')).toBeInTheDocument();
  });

  it('13. 設計図のサブ3枠直接タップで所持済ON/OFF・かけら即再計算・準備OK自動移動・再マウント永続化・そのまま作成連動が機能すること', () => {
    const { unmount } = render(<App />);

    // タブ2「② 設計図」へ遷移
    fireEvent.click(screen.getAllByRole('button', { name: /② 設計図/ })[0]);

    const roadmap = screen.getByRole('region', {
      name: 'まずこの1着から作る優先ロードマップ',
    });
    const firstCard = roadmap.querySelector('article')!;
    const getSubButtons = (card: HTMLElement) =>
      within(card)
        .getAllByRole('button')
        .filter((btn) => btn.hasAttribute('aria-pressed'));

    const initialHeaderOwned = screen.getByRole('button', { name: '持ってるギア' });
    expect(initialHeaderOwned).toHaveTextContent('0');

    const initialChunksText = screen.getByText(/^合計 \d+個$/).textContent!;
    const initialChunks = Number(initialChunksText.match(/\d+/)![0]);

    // ① 1枠目をタップ → aria-pressed="true"・所持済・かけら減少・持ってるギア 0→1
    expect(within(firstCard).getByText('サブ（所持済をタップ）')).toBeInTheDocument();
    const subButtons = getSubButtons(firstCard);
    expect(subButtons).toHaveLength(3);
    expect(subButtons[0]).toHaveAttribute('aria-pressed', 'false');
    expect(
      subButtons[0].querySelector('[data-check-state="unchecked"]'),
    ).not.toBeNull();

    fireEvent.click(subButtons[0]);
    expect(initialHeaderOwned).toHaveTextContent('1');
    const afterOneChunks = Number(
      screen.getByText(/^合計 \d+個$/).textContent!.match(/\d+/)![0],
    );
    expect(afterOneChunks).toBeLessThan(initialChunks);

    const cardAfterOne = roadmap.querySelector('article')!;
    const subButtonsAfterOne = getSubButtons(cardAfterOne);
    expect(
      subButtonsAfterOne.some((b) => b.getAttribute('aria-pressed') === 'true'),
    ).toBe(true);
    expect(
      cardAfterOne.querySelector('[data-check-state="checked"]'),
    ).not.toBeNull();
    expect(within(cardAfterOne).getByText('所持済')).toBeInTheDocument();

    // ② 同じ所持済サブをもう1回タップ → 解除・かけら元通り・持ってるギア 1→0（自動削除）
    const ownedBtn = subButtonsAfterOne.find(
      (b) => b.getAttribute('aria-pressed') === 'true',
    )!;
    fireEvent.click(ownedBtn);
    expect(initialHeaderOwned).toHaveTextContent('0');
    const restoredChunks = Number(
      screen.getByText(/^合計 \d+個$/).textContent!.match(/\d+/)![0],
    );
    expect(restoredChunks).toBe(initialChunks);

    // ③ 1着のサブ3枠をすべてタップ → 自動的に「準備OK・そのまま使用」へ移動
    for (let step = 0; step < 3; step++) {
      const currentCard = roadmap.querySelector('article')!;
      const unownedBtn = getSubButtons(currentCard).find(
        (b) => b.getAttribute('aria-pressed') === 'false',
      )!;
      fireEvent.click(unownedBtn);
    }
    expect(screen.getByText('ギアが完成しました！（準備OKに移動）')).toBeInTheDocument();
    expect(screen.getByText('準備OK・そのまま使用')).toBeInTheDocument();
    expect(initialHeaderOwned).toHaveTextContent('1');

    // ④ 準備OKカードのサブを1枠タップ解除 → 再び作業カードへ戻る
    const readyCard = screen
      .getByText('準備OK・そのまま使用')
      .closest('article')!;
    const readySubs = getSubButtons(readyCard);
    expect(readySubs).toHaveLength(3);
    fireEvent.click(readySubs[2]);
    expect(screen.queryByText('準備OK・そのまま使用')).not.toBeInTheDocument();
    expect(initialHeaderOwned).toHaveTextContent('1');

    // ⑤ リロード（再マウント）後も所持済状態と持ってるギア件数が維持されること
    unmount();
    render(<App />);
    expect(
      screen.getByRole('button', { name: '持ってるギア' }),
    ).toHaveTextContent('1');
    fireEvent.click(screen.getAllByRole('button', { name: /② 設計図/ })[0]);
    const roadmapReloaded = screen.getByRole('region', {
      name: 'まずこの1着から作る優先ロードマップ',
    });
    expect(
      within(roadmapReloaded)
        .getAllByRole('button')
        .filter((b) => b.getAttribute('aria-pressed') === 'true').length,
    ).toBeGreaterThanOrEqual(2);

    // ⑥ 「そのまま作成」プランでもサブ枠タップが正常に動作すること
    fireEvent.click(screen.getByRole('radio', { name: /^そのまま作成/ }));
    const rawUnownedBtn = within(roadmapReloaded)
      .getAllByRole('button')
      .find((b) => b.getAttribute('aria-pressed') === 'false')!;
    fireEvent.click(rawUnownedBtn);
    expect(
      screen.getByText(/を「所持済」にしました|ギアが完成しました/),
    ).toBeInTheDocument();
  });

  it('14. レイアウトシフト防止検証：0個化しても上部かけらチップが消えず、3枠完了してもカード位置がワープせず、モーダル削除確認が同行内で差し替わること', () => {
    render(<App />);

    // タブ2「② 設計図」へ遷移
    fireEvent.click(screen.getAllByRole('button', { name: /② 設計図/ })[0]);

    const summaryBox = screen.getByLabelText('この設計図で必要なかけら');
    const initialChipCount = summaryBox.querySelectorAll('[title]').length;
    expect(initialChipCount).toBeGreaterThan(0);

    const roadmap = screen.getByRole('region', {
      name: 'まずこの1着から作る優先ロードマップ',
    });
    const getSubButtons = (card: HTMLElement) =>
      within(card)
        .getAllByRole('button')
        .filter((btn) => btn.hasAttribute('aria-pressed'));

    // 2番目のカードのサブ3枠をすべてタップしても、カードが1番目へワープせず2番目のまま「準備OK・そのまま使用」になること
    const initialCards = Array.from(roadmap.querySelectorAll('article'));
    expect(initialCards.length).toBeGreaterThanOrEqual(2);
    const secondCardSlotTitle = initialCards[1].querySelector('h3')!.textContent;

    for (let i = 0; i < 3; i++) {
      const cardsNow = Array.from(roadmap.querySelectorAll('article'));
      const targetCard = cardsNow[1];
      const unownedBtn = getSubButtons(targetCard).find(
        (b) => b.getAttribute('aria-pressed') === 'false',
      )!;
      fireEvent.click(unownedBtn);
    }

    const cardsAfterComplete = Array.from(roadmap.querySelectorAll('article'));
    expect(cardsAfterComplete[1].querySelector('h3')!.textContent).toBe(
      secondCardSlotTitle,
    );
    expect(
      within(cardsAfterComplete[1]).getByText('準備OK・そのまま使用'),
    ).toBeInTheDocument();
    // 1番目のカードはそのまま作業カードのまま
    expect(within(cardsAfterComplete[0]).getByText('STEP 1')).toBeInTheDocument();

    // 上部「この設計図で必要なかけら」のチップ数は0個化しても1個も減らず、✓0 表示で維持されること
    const afterChipCount = summaryBox.querySelectorAll('[title]').length;
    expect(afterChipCount).toBe(initialChipCount);
    expect(within(summaryBox).getAllByText('✓0').length).toBeGreaterThanOrEqual(
      1,
    );

    // 持ってるギアモーダルの2段階削除が別行を増やさずヘッダー同行内で「削除する」「やめる」へ差し替わること
    fireEvent.click(screen.getByRole('button', { name: '持ってるギア' }));
    const modal = screen.getByRole('dialog', { name: '持ってるギア' });
    const deleteIconBtn = within(modal).getByRole('button', { name: /を削除$/ });
    fireEvent.click(deleteIconBtn);
    expect(
      within(modal).getByRole('button', { name: '削除する' }),
    ).toBeInTheDocument();
    expect(
      within(modal).getByRole('button', { name: 'やめる' }),
    ).toBeInTheDocument();
    expect(
      within(modal).queryByText('本当に削除しますか？'),
    ).not.toBeInTheDocument();
  });
});
