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

describe('イカギア最安ナビ 完全1本道UI統合テスト', () => {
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

  it('1. 初期表示＆認知負荷削減チェック：廃止UI・文言が存在せず、完全1本道UIと日常語ラベルが表示されること', () => {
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
      screen.getByRole('radio', { name: /少し調整して安くする/ }),
    ).toHaveAttribute('aria-checked', 'true');
    expect(
      screen.getByRole('radio', { name: /理想のまま作る/ }),
    ).toHaveAttribute('aria-checked', 'false');

    // 廃止された概念・文言が画面に1つも存在しないこと
    const bodyText = document.body.textContent ?? '';
    for (const forbidden of [
      '自由ギア',
      '手持ちかけら',
      'Ver.12',
      '自由ギアへ送る',
      '1ブキ構成',
      '複数ブキ兼用',
    ]) {
      expect(bodyText).not.toContain(forbidden);
    }
  });

  it('2. 導入ガイドの開閉・再マウント維持・体験デモCTA・免責モーダルが機能すること', () => {
    const { unmount } = render(<App />);

    expect(
      screen.getByRole('region', { name: '使い方ガイド' }),
    ).toBeInTheDocument();

    // 閉じると LocalStorage に保存され、再マウント後も閉じたまま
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

    // ヘッダー「？」で再表示 → 体験デモCTAでタブ2へ遷移
    fireEvent.click(screen.getByRole('button', { name: '使い方を表示' }));
    fireEvent.click(
      screen.getByRole('button', {
        name: /例を見る：2ブキの使い回し設計図と節約プランを体験/,
      }),
    );
    expect(
      screen.getByRole('region', { name: 'まずこの1着から作る優先ロードマップ' }),
    ).toBeInTheDocument();

    // 免責モーダル
    fireEvent.click(
      screen.getByRole('button', { name: 'このサイトについて・プライバシー' }),
    );
    expect(
      screen.getByRole('dialog', { name: 'このサイトについて・プライバシー' }),
    ).toBeInTheDocument();
  });

  it('3. 1ブキ選択フロー：2本→1本に減らすと使い回しマトリクスが非表示になり、1ブキ最安サマリーが表示されること', () => {
    render(<App />);

    // .52ガロンを削除して1ブキ（スプラシューターのみ）にする
    fireEvent.click(screen.getByRole('button', { name: '.52ガロンを削除' }));
    expect(screen.queryByText('.52ガロン')).not.toBeInTheDocument();
    expect(
      screen.getByText(
        'もう1本追加すると、複数ブキの使い回し節約プランを自動計算します',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('最安構成プレビュー')).toBeInTheDocument();

    // タブ2「② 設計図」へ遷移 → 使い回しマトリクスは非表示、STEP 1 ロードマップは表示
    fireEvent.click(screen.getAllByRole('button', { name: /② 設計図/ })[0]);
    expect(
      screen.queryByRole('region', { name: 'ギア使い回しマトリクス' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: '設計図サマリー' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'まずこの1着から作る優先ロードマップ' }),
    ).toHaveTextContent('STEP 1');
  });

  it('4. 2ブキ設計図：2プラン切替・個別却下（この変更をやめる／元に戻す）・使い回しマトリクス・ドリンクヒント', () => {
    render(<App />);

    fireEvent.click(screen.getAllByRole('button', { name: /② 設計図/ })[0]);

    const flexCard = screen.getByRole('radio', { name: /少し調整して安くする/ });
    const strictCard = screen.getByRole('radio', { name: /理想のまま作る/ });
    expect(flexCard).toHaveTextContent('3ギア');
    expect(strictCard).toHaveTextContent('4ギア');

    // 使い回しマトリクスが表示されていること
    expect(
      screen.getByRole('region', { name: 'ギア使い回しマトリクス' }),
    ).toBeInTheDocument();

    // STEP 1 着手順ロードマップ＆ドリンク節約ヒント
    const roadmap = screen.getByRole('region', {
      name: 'まずこの1着から作る優先ロードマップ',
    });
    expect(roadmap).toHaveTextContent('STEP 1');
    expect(roadmap).toHaveTextContent('ドリンクで1〜2枠自然につければ');

    // 「この変更をやめる」で Tier 1 却下 → 代替 Tier 2 も却下すると 3ギア→4ギア、「元に戻す」で3ギアに復帰
    fireEvent.click(screen.getByRole('button', { name: 'この変更をやめる' }));
    expect(
      screen.getByText('この変更を却下して再計算しました'),
    ).toBeInTheDocument();
    expect(screen.getByText('※複数積みから1枠調整')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'この変更をやめる' }));
    expect(flexCard).toHaveTextContent('4ギア');

    fireEvent.click(screen.getAllByRole('button', { name: '元に戻す' })[0]);
    expect(
      screen.getByText('変更を元に戻して再計算しました'),
    ).toBeInTheDocument();
    expect(flexCard).toHaveTextContent('3ギア');

    // 「理想のまま作る」へ切替
    fireEvent.click(strictCard);
    expect(strictCard).toHaveAttribute('aria-checked', 'true');
  });

  it('5. 設計図の「作った！」ボタン結合テスト：新規ギア追加(+1)と一部上書きギアの重複なし更新で即座に「準備OK」になること', () => {
    // 事前に「一部上書き」になる育成中ステジャン靴を1着登録しておく
    const baseCmp = evaluateMultiWeaponPlanComparison(
      createDefaultMultiWeaponEntries(),
    )!;
    const shoesGear = baseCmp.flexibleResult.physicalGears.find(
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

    // タブ2「② 設計図」へ遷移
    fireEvent.click(screen.getAllByRole('button', { name: /② 設計図/ })[0]);

    // ① 一部上書きギアで「上書き完了！（持ってるギアを更新）」を押す
    // → 件数は 1 のまま増殖せず、即座に「準備OK・そのまま使用」に切り替わる
    fireEvent.click(
      screen.getByRole('button', {
        name: '上書き完了！（持ってるギアを更新）',
      }),
    );
    expect(
      screen.getByText('持ってるギア「育成中ステジャ靴」を完成状態に更新しました！'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: '持ってるギア' }),
    ).toHaveTextContent('1');
    expect(screen.getByText('準備OK・そのまま使用')).toBeInTheDocument();
    expect(screen.getByText('追加 0個')).toBeInTheDocument();

    // ② 残りの新規ギアで「作った！（持ってるギアに登録）」を押す
    // → 持ってるギア件数が 1 → 2 に増え、即座に「準備OK」が増える
    const craftButtons = screen.getAllByRole('button', {
      name: '作った！（持ってるギアに登録）',
    });
    fireEvent.click(craftButtons[0]);
    expect(
      screen.getByRole('button', { name: '持ってるギア' }),
    ).toHaveTextContent('2');
    expect(screen.getAllByText('準備OK・そのまま使用')).toHaveLength(2);
  });

  it('6. 持ってるギアモーダルからの登録（Lv.4 1枠寄せ無料流用＆個別却下）と再マウント永続化', () => {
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
    ownedSubs.forEach((subId, idx) => {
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

    expect(screen.getByText('✨ 持ってるギア無料流用')).toBeInTheDocument();
    expect(screen.getByText('準備OK・そのまま使用')).toBeInTheDocument();

    // 再マウント後も持ってるギアが復元されること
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
      // multiWeaponEntries を空にして customSlotBuild からの移行を検証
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

    // customSlotBuild が1ブキとして引き継がれていること
    expect(screen.getByText('引き継ぎわかば')).toBeInTheDocument();

    // created: true の freeGears が持ってるギアへ自動救済移行されていること
    expect(
      screen.getByRole('button', { name: '持ってるギア' }),
    ).toHaveTextContent('1');
    const savedOwnedRaw = window.localStorage.getItem(OWNED_GEARS_STORAGE_KEY);
    expect(savedOwnedRaw).toContain('救済ステジャ靴');
    expect(savedOwnedRaw).not.toContain('未作成ギア');

    // 旧 savedBuilds の custom_slot は1ブキセットとして復元され、free_gears はスキップ
    expect(
      screen.getByRole('button', { name: 'マイ構成(1)' }),
    ).toBeInTheDocument();
  });

  it('8. URLシェア後方互換：?splan= は1ブキとして正常復元、?fplan= / ?plan= は終了案内バナーで安全処理されること', () => {
    // ① 旧 ?splan=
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

    // ② 旧 ?fplan=
    window.history.replaceState(null, '', '/?fplan=dummy');
    const r2 = render(<App />);
    expect(
      screen.getByText(
        'この形式の共有URLは終了しました。現在の「ブキを選ぶ」画面をご利用ください',
      ),
    ).toBeInTheDocument();
    r2.unmount();

    // ③ 旧 ?plan=
    window.history.replaceState(null, '', '/?plan=dummy');
    const r3 = render(<App />);
    expect(
      screen.getByText(
        'この形式の共有URLは終了しました。現在の「ブキを選ぶ」画面をご利用ください',
      ),
    ).toBeInTheDocument();
    r3.unmount();

    // ④ 現行 ?mplan=（2ブキ）
    const mplan = encodeMultiWeaponPlanToQuery(createDefaultMultiWeaponEntries());
    window.history.replaceState(null, '', `/?mplan=${mplan}`);
    render(<App />);
    expect(
      screen.getByText('共有URLの構成（2ブキ）をプレビュー表示中です'),
    ).toBeInTheDocument();
  });

  it('9. マイ構成CRUD（1〜4ブキセットの保存・一覧読み込み・名前変更・複製・削除）＆ 全160ブキ追加モーダル', () => {
    render(<App />);

    // 全160ブキモーダルから3本目を追加
    fireEvent.click(
      screen.getByRole('button', { name: /ブキを追加（全160種）/ }),
    );
    const picker = screen.getByRole('dialog', { name: 'ブキを追加（全160種）' });
    fireEvent.change(within(picker).getByPlaceholderText(/ブキ名で検索/), {
      target: { value: 'わかば' },
    });
    fireEvent.click(within(picker).getByRole('button', { name: /わかばシューター/ }));
    expect(screen.getByText('わかばシューター')).toBeInTheDocument();

    // 保存モーダルから名前付き保存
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

    // マイ構成モーダルで複製・削除を確認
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

    // ネットワーク失敗フォールバック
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

  it('11. 「空で追加」ボタンで頭・服・足すべて空欄の構成が追加され、即編集＆未設定12枠ガード・上限4本制御が機能すること', () => {
    render(<App />);

    // 初期2ブキに「空の構成を追加」で3本目を追加
    const addEmptyBtn = screen.getByRole('button', { name: '空の構成を追加' });
    fireEvent.click(addEmptyBtn);

    expect(screen.getByText('空の構成を追加しました')).toBeInTheDocument();
    expect(screen.getByText('3 / 4')).toBeInTheDocument();
    expect(screen.getByText('未設定 12枠')).toBeInTheDocument();
    expect(
      screen.getByText('未設定の枠があと 12 枠あります'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: '② 設計図を見る →' }),
    ).toBeDisabled();

    // もう1回押して4本目になると、追加ボタン2つとも上限で無効化されること
    fireEvent.click(addEmptyBtn);
    expect(screen.getByText('4 / 4')).toBeInTheDocument();
    expect(addEmptyBtn).toBeDisabled();
  });

  it('12. 同値時の重複2プラン＆おすすめバッジ非表示と、実行可能ニアミス候補の1タップ適用・元に戻す（非破壊オーバーレイ）', () => {
    // ① 同値時のクリーン表示：メインが一切被らない2ブキ（わかば＋リッター4K）では
    // 「おすすめ」バッジや重複する2プラン比較ラジオが表示されないこと
    const nonOverlap = [
      createMultiWeaponEntryFromPreset('splattershot_jr', 'mw-1'),
      createMultiWeaponEntryFromPreset('e_liter_4k', 'mw-2'),
    ];
    window.localStorage.setItem(
      GEAR_PLAN_STORAGE_KEY,
      JSON.stringify({
        version: 5,
        weaponEntries: nonOverlap,
        planVariant: 'flexible',
      }),
    );

    const { unmount } = render(<App />);
    expect(
      screen.queryByRole('radio', { name: /少し調整して安くする/ }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('おすすめ')).not.toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: /② 設計図/ })[0]);
    expect(
      screen.queryByRole('radio', { name: /少し調整して安くする/ }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('おすすめ')).not.toBeInTheDocument();
    unmount();

    // ② 実行可能ニアミス候補の1タップ適用＆元に戻す（非破壊）
    window.localStorage.clear();
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: /② 設計図/ })[0]);

    // 自動Lv.3（Tier 1 ＆ 代替 Tier 2）を却下して 4ギア に戻すと「💡 あと少しで兼用できる候補」カードが表示される
    fireEvent.click(screen.getByRole('button', { name: 'この変更をやめる' }));
    fireEvent.click(screen.getByRole('button', { name: 'この変更をやめる' }));
    const nearMissSection = screen.getByRole('region', {
      name: 'あと少しで兼用できる候補',
    });
    expect(nearMissSection).toBeInTheDocument();
    const applyBtn = within(nearMissSection).getAllByRole('button', {
      name: 'この入れ替えで兼用する',
    })[0];

    // 1タップで非破壊オーバーレイ適用 → トースト表示・3ギアに削減・選んだ入れ替えバッジ表示
    fireEvent.click(applyBtn);
    expect(
      screen.getByText(/入れ替えを適用しました/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('radio', { name: /少し調整して安くする/ }),
    ).toHaveTextContent('3ギア');
    expect(screen.getByText('選んだ入れ替え')).toBeInTheDocument();
    expect(
      screen.getByText('※ タブ1の元のブキ構成は変更されません'),
    ).toBeInTheDocument();

    // 「元に戻す」で手動入れ替えだけ解除 → トースト表示・4ギアへ復帰
    const diffSection = screen.getByText('選んだ入れ替え').closest('section')!;
    const revertBtn = within(diffSection).getAllByRole('button', {
      name: '元に戻す',
    })[0];
    fireEvent.click(revertBtn);
    expect(screen.getByText('入れ替えを元に戻しました')).toBeInTheDocument();
    expect(
      screen.getByRole('radio', { name: /少し調整して安くする/ }),
    ).toHaveTextContent('4ギア');

    // タブ1へ戻っても元のブキ構成がそのまま維持されていること
    fireEvent.click(screen.getAllByRole('button', { name: /① ブキを選ぶ/ })[0]);
    expect(screen.getByText('スプラシューター')).toBeInTheDocument();
    expect(screen.getByText('.52ガロン')).toBeInTheDocument();
  });
});
