import { describe, expect, it } from 'vitest';
import type { FreeGearItem } from '../../../types/gear';
import { createVer12Inventory } from '../cost';
import {
  createDefaultFreeGears,
  evaluateFreeGears,
  freeGearsToPhysicalPlans,
  getFreeGearDisplayName,
  getMissingFreeGearsSummary,
  isFreeGearItemComplete,
  isFreeGearsComplete,
} from '../freeGearCost';

describe('ギアを自由につくる 評価・ガードロジック (freeGearCost)', () => {
  it('複数ギア（アタマ2個＋クツ1個）の合算コスト・所持済差分・在庫過不足・単体即作成可能判定が正確なこと', () => {
    const items: FreeGearItem[] = [
      // アタマ1: メイン所持(0) + イカ速1.3（1枠所持 → 残り50）
      {
        id: 'g1',
        slot: 'head',
        label: '汎用イカ速頭',
        main: 'swim_speed_up',
        mainOwned: true,
        subs: [
          { abilityId: 'swim_speed_up', owned: true },
          { abilityId: 'swim_speed_up', owned: false },
          { abilityId: 'swim_speed_up', owned: false },
        ],
        created: false,
      },
      // アタマ2: メイン未所持（ラストスパート 15×3=45）+ お守り3種未所持（30）= 75
      {
        id: 'g2',
        slot: 'head',
        label: '',
        main: 'last_ditch_effort',
        mainOwned: false,
        subs: [
          { abilityId: 'ink_resistance_up', owned: false },
          { abilityId: 'quick_super_jump', owned: false },
          { abilityId: 'sub_resistance_up', owned: false },
        ],
        created: false,
      },
      // クツ1: メイン所持(0) + 安全靴1未所持(10) + スパ短2所持(0) = 10
      {
        id: 'g3',
        slot: 'shoes',
        label: 'ステジャクツ',
        main: 'stealth_jump',
        mainOwned: true,
        subs: [
          { abilityId: 'ink_resistance_up', owned: false },
          { abilityId: 'quick_super_jump', owned: true },
          { abilityId: 'quick_super_jump', owned: true },
        ],
        created: false,
      },
    ];

    expect(isFreeGearsComplete(items)).toBe(true);
    expect(getFreeGearDisplayName(items[1], 1)).toBe('アタマ #2');

    // 在庫：安全靴10だけ所持 → g3 単体は今すぐ作れる（true）、g1・g2 は作れない（false）
    const ev = evaluateFreeGears(items, { ink_resistance_up: 10 })!;
    expect(ev).not.toBeNull();
    expect(ev.totalGearCount).toBe(3);
    expect(ev.activeGearCount).toBe(3);
    expect(ev.doneGearCount).toBe(0);
    expect(ev.totalChunksNeededSum).toBe(50 + 75 + 10); // 135
    expect(ev.totalShortageSum).toBe(125); // 安全靴20必要なうち10所持 → 10不足、計125

    expect(ev.items[0].canCraftNowWithInventory).toBe(false);
    expect(ev.items[1].canCraftNowWithInventory).toBe(false);
    expect(ev.items[2].canCraftNowWithInventory).toBe(true);

    // Ver.12在庫ならすべて即作成可能・不足0
    const ver12Ev = evaluateFreeGears(items, createVer12Inventory())!;
    expect(ver12Ev.totalShortageSum).toBe(0);
    expect(ver12Ev.items.every((i) => i.canCraftNowWithInventory)).toBe(true);
  });

  it('created=true および全枠所持済（completed）のギアが合算コスト・ゲソタウン照合から除外されること', () => {
    const items: FreeGearItem[] = [
      // created=true → 合算・ゲソタウンから除外
      {
        id: 'done-created',
        slot: 'clothing',
        label: '作成済みフク',
        main: 'swim_speed_up',
        mainOwned: false,
        subs: [
          { abilityId: 'swim_speed_up', owned: false },
          { abilityId: 'swim_speed_up', owned: false },
          { abilityId: 'swim_speed_up', owned: false },
        ],
        created: true,
      },
      // 全枠所持済（completed=true）→ 合算・ゲソタウンから除外
      {
        id: 'done-owned',
        slot: 'head',
        label: '完成済みアタマ',
        main: 'comeback',
        mainOwned: true,
        subs: [
          { abilityId: 'ink_resistance_up', owned: true },
          { abilityId: 'quick_super_jump', owned: true },
          { abilityId: 'sub_resistance_up', owned: true },
        ],
        created: false,
      },
      // 未作成・未完了（クツ：メイン未所持45 + アク強2未所持30 = 75）→ 唯一の対象
      {
        id: 'active-shoes',
        slot: 'shoes',
        label: 'ステジャアク強靴',
        main: 'stealth_jump',
        mainOwned: false,
        subs: [
          { abilityId: 'intensify_action', owned: false },
          { abilityId: 'intensify_action', owned: false },
          { abilityId: 'quick_super_jump', owned: true },
        ],
        created: false,
      },
    ];

    const ev = evaluateFreeGears(items)!;
    expect(ev.activeGearCount).toBe(1);
    expect(ev.doneGearCount).toBe(2);
    expect(ev.totalChunksNeededSum).toBe(75);
    expect(ev.allDone).toBe(false);

    const plans = freeGearsToPhysicalPlans(items, ev);
    expect(plans).toHaveLength(1);
    expect(plans[0].id).toBe('free-active-shoes');
    expect(plans[0].usedByWeapons).toEqual(['active-shoes']);
    expect(plans[0].needsMain).toBe(true);
    // 未所持サブ（intensify_action×2）に基づきバラズシが最上位推薦される
    expect(plans[0].recommendedBrands[0].brandId).toBe('barazushi');
  });

  it('0件または1枠でも null がある場合は仕様Aガードにより evaluateFreeGears=null・freeGearsToPhysicalPlans=[] になること', () => {
    expect(isFreeGearsComplete([])).toBe(false);
    expect(evaluateFreeGears([])).toBeNull();
    expect(freeGearsToPhysicalPlans([])).toEqual([]);

    const partial: FreeGearItem[] = [
      ...createDefaultFreeGears(),
      {
        id: 'free-3',
        slot: 'head',
        label: '未完アタマ',
        main: null,
        mainOwned: false,
        subs: [
          { abilityId: 'swim_speed_up', owned: false },
          { abilityId: null, owned: false },
          { abilityId: null, owned: false },
        ],
        created: false,
      },
    ];

    expect(isFreeGearItemComplete(partial[0])).toBe(true);
    expect(isFreeGearItemComplete(partial[2])).toBe(false);
    expect(isFreeGearsComplete(partial)).toBe(false);

    const missing = getMissingFreeGearsSummary(partial);
    expect(missing.totalMissingSlots).toBe(3);
    expect(missing.missingItems).toHaveLength(1);
    expect(missing.missingItems[0]).toMatchObject({
      id: 'free-3',
      index: 2,
      slot: 'head',
      displayName: '未完アタマ',
      missingCount: 3,
    });

    expect(evaluateFreeGears(partial)).toBeNull();
    expect(freeGearsToPhysicalPlans(partial)).toEqual([]);
  });
});
