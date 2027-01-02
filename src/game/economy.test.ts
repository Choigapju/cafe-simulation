import { describe, expect, it } from 'vitest';
import {
  calculateDailyInterest,
  calculateDailyStaffWages,
  createNewGame,
  getCafeRenovationStage,
  getCustomerTrafficMultiplier,
  getMaxCustomers,
  getMaxDisplayBreads,
  getOvenSlotCount,
  hireOrUpgradeStaff,
  normalizeGameState,
  purchaseSupplies,
  purchaseUpgrade,
  repayDebt,
  resolveCupRecipe,
  settleDayEnd,
  toggleStaffShift,
} from './economy';
import { CupBuilderState, CustomerOrder, GameState, OvenSlot } from './types';
import {
  convertIngredientToEnergy,
  getEffectiveInterestRate,
  getRecipeBonuses,
  LV4_SHIP_REWARD,
  mergeBoardTiles,
  shipMasterTile,
  spawnMergeTile,
} from './mergeLab';
import {
  generateDailyMissions,
  generateDeliveryOrder,
  isDeliveryComplete,
} from './missions';
import {
  findNextAutoServeCandidate,
  findNextBaristaTarget,
  pickBreadForAutoBaker,
  stepOvensTick,
} from './simulation';

describe('cafe economy, loan & staff automation rules', () => {
  it('calculates rounded daily interest and zero interest when debt is paid off', () => {
    expect(calculateDailyInterest(3_000_000, 0.018)).toBe(54_000);
    expect(calculateDailyInterest(1_000_000, 0.018)).toBe(18_000);
    expect(calculateDailyInterest(0, 0.018)).toBe(0);
  });

  it('resolves all 6 coffee recipes accurately and rejects invalid combinations', () => {
    const base: CupBuilderState = {
      temp: 'ice',
      espressoState: 'done',
      espressoProgress: 100,
      espressoPerfect: false,
      hasWater: false,
      hasMilk: false,
      hasSyrup: false,
    };

    expect(resolveCupRecipe({ ...base, temp: 'hot', hasWater: true })).toBe('hot_americano');
    expect(resolveCupRecipe({ ...base, temp: 'ice', hasWater: true })).toBe('ice_americano');
    expect(resolveCupRecipe({ ...base, temp: 'hot', hasMilk: true })).toBe('caffe_latte');
    expect(resolveCupRecipe({ ...base, temp: 'ice', hasMilk: true })).toBe('ice_latte');
    expect(resolveCupRecipe({ ...base, temp: 'hot', hasMilk: true, hasSyrup: true })).toBe(
      'vanilla_latte',
    );
    expect(resolveCupRecipe({ ...base, temp: 'ice', hasMilk: true, hasSyrup: true })).toBe(
      'ice_vanilla_latte',
    );

    expect(resolveCupRecipe({ ...base, hasWater: true, hasMilk: true })).toBeNull();
    expect(resolveCupRecipe({ ...base, espressoState: 'pulling', hasWater: true })).toBeNull();
  });

  it('triggers interest_default bankruptcy if cash at day end cannot cover daily interest', () => {
    const state = createNewGame('standard'); // debt 3,000,000 @ 1.8% -> daily interest 54,000
    const settled = settleDayEnd(
      state,
      {
        coffeeRevenue: 20_000,
        bakeryRevenue: 10_000,
        tips: 2_000,
        servedCount: 4,
        missedCount: 2,
        bakedCount: 3,
        burntCount: 1,
        maxCombo: 2,
      },
      40_000, // less than 54,000 interest
      state.inventory,
    );

    expect(settled.phase).toBe('bankrupt');
    expect(settled.bankruptcyReason).toBe('interest_default');
    expect(settled.lastDaySummary?.interestPaid).toBe(false);
  });

  it('deducts interest and staff wages on day settlement when cash is sufficient', () => {
    let state = { ...createNewGame('standard'), cash: 300_000 };
    state = hireOrUpgradeStaff(state, 'baker'); // hire cost 140,000, daily wage 18,000

    const settled = settleDayEnd(
      state,
      {
        coffeeRevenue: 140_000,
        bakeryRevenue: 110_000,
        tips: 20_000,
        servedCount: 22,
        autoServedCount: 6,
        missedCount: 0,
        bakedCount: 14,
        burntCount: 0,
        maxCombo: 8,
      },
      300_000,
      state.inventory,
    );

    expect(settled.phase).toBe('day_settlement');
    // 300,000 - 54,000 interest - 18,000 baker wage = 228,000
    expect(settled.cash).toBe(228_000);
    expect(settled.lastDaySummary?.interestDue).toBe(54_000);
    expect(settled.lastDaySummary?.wagesPaid).toBe(18_000);
    expect(settled.lastDaySummary?.autoServedCount).toBe(6);
  });

  it('adds shortfall to debt when buying supplies without enough cash', () => {
    const state = { ...createNewGame('standard'), cash: 5_000, phase: 'eod_market' as const };
    const next = purchaseSupplies(state, { beans: 1 });

    expect(next.cash).toBe(0);
    expect(next.debt).toBe(3_007_000);
    expect(next.inventory.beans).toBe(state.inventory.beans + 10);
    expect(next.phase).toBe('eod_market');
  });

  it('triggers debt_limit_exceeded bankruptcy when emergency debt crosses debtLimit', () => {
    const state = {
      ...createNewGame('speed'), // debtLimit = 1,600,000
      cash: 0,
      debt: 1_595_000,
      phase: 'eod_market' as const,
    };
    const next = purchaseSupplies(state, { beans: 1 });

    expect(next.phase).toBe('bankrupt');
    expect(next.bankruptcyReason).toBe('debt_limit_exceeded');
    expect(next.debt).toBe(1_607_000);
  });

  it('clears the game (victory) when debt is completely repaid to 0', () => {
    const state = {
      ...createNewGame('speed'),
      cash: 1_200_000,
      debt: 1_000_000,
      phase: 'eod_market' as const,
    };
    const cleared = repayDebt(state, 1_000_000);

    expect(cleared.debt).toBe(0);
    expect(cleared.cash).toBe(200_000);
    expect(cleared.phase).toBe('victory');
  });

  it('allows upgrading equipment with sufficient cash', () => {
    const state = { ...createNewGame('standard'), cash: 250_000 };
    const upgraded = purchaseUpgrade(state, 'ovenLevel');
    expect(upgraded.upgrades.ovenLevel).toBe(2);
    expect(upgraded.cash).toBe(50_000);
  });

  it('hires staff, expands seats and traffic, and supports shift toggling to save wages', () => {
    let state = { ...createNewGame('standard'), cash: 500_000 };
    expect(getMaxCustomers(state.staff)).toBe(3);
    expect(calculateDailyStaffWages(state.staff)).toBe(0);

    state = hireOrUpgradeStaff(state, 'promoter'); // cost 150,000, wage 20,000
    expect(state.staff.promoter.level).toBe(1);
    expect(state.cash).toBe(350_000);
    expect(getMaxCustomers(state.staff)).toBe(4);
    expect(getCustomerTrafficMultiplier(state.staff)).toBeGreaterThan(1.3);
    expect(calculateDailyStaffWages(state.staff)).toBe(20_000);

    // Toggle day off -> saves daily wage & reverts to 3 seats for that day
    state = toggleStaffShift(state, 'promoter');
    expect(state.staff.promoter.active).toBe(false);
    expect(calculateDailyStaffWages(state.staff)).toBe(0);
    expect(getMaxCustomers(state.staff)).toBe(3);
  });

  it('migrates older localStorage saves without staff cleanly', () => {
    const legacy = { ...createNewGame('standard') } as Partial<GameState>;
    delete legacy.staff;
    const migrated = normalizeGameState(legacy as GameState);
    expect(migrated.staff.baker.level).toBe(0);
    expect(migrated.staff.barista.level).toBe(0);
    expect(migrated.staff.promoter.level).toBe(0);
  });

  it('progresses visual cafe renovation stages as debt is repaid', () => {
    const start = createNewGame('speed');
    expect(getCafeRenovationStage(start).stage).toBe(1);

    const mid = { ...start, debt: 600_000 };
    expect(getCafeRenovationStage(mid).stage).toBe(2);

    const luxury = { ...start, debt: 200_000 };
    expect(getCafeRenovationStage(luxury).stage).toBe(3);
  });

  it('auto-baker pulls finished bread synchronously into display without losing it', () => {
    const ovens: OvenSlot[] = [
      {
        id: 0,
        breadId: 'croissant',
        status: 'ready',
        progress: 100,
        readyElapsed: 0.65,
        burnGrace: 9.5,
      },
      {
        id: 1,
        breadId: 'salt_bread',
        status: 'ready',
        progress: 100,
        readyElapsed: 0.65,
        burnGrace: 10,
      },
    ];

    const res = stepOvensTick(ovens, 2, {
      dt: 0.1,
      bakeSpeed: 1,
      burnBonus: 0,
      bakerLevel: 1,
    });

    expect(res.pulledBreads).toEqual(['croissant', 'salt_bread']);
    expect(res.nextOvens[0].status).toBe('empty');
    expect(res.nextOvens[1].status).toBe('empty');

    // If display is already full (6/6), auto-baker does NOT discard the bread
    const fullRes = stepOvensTick(ovens, 6, {
      dt: 0.1,
      bakeSpeed: 1,
      burnBonus: 0,
      bakerLevel: 1,
    });
    expect(fullRes.pulledBreads).toEqual([]);
    expect(fullRes.nextOvens[0].status).toBe('ready');
    expect(fullRes.nextOvens[0].breadId).toBe('croissant');
  });

  it('order-driven auto-baker never wastes ingredients when no bread is ordered, and matches exact demand', () => {
    const inv = createNewGame('standard').inventory;
    const emptyOvens: OvenSlot[] = [
      { id: 0, breadId: null, status: 'empty', progress: 0, readyElapsed: 0, burnGrace: 9 },
      { id: 1, breadId: null, status: 'empty', progress: 0, readyElapsed: 0, burnGrace: 9 },
    ];

    const coffeeOnlyCustomer: CustomerOrder = {
      id: 'c1',
      arrivalOrder: 1,
      slotIndex: 0,
      archetypeId: 'office',
      name: '김대리',
      dialogue: '',
      coffeeId: 'ice_americano',
      breadId: null,
      patience: 90,
      maxPatienceSec: 32,
      mood: 'happy',
    };

    // No bread ordered -> returns null (zero waste!)
    expect(pickBreadForAutoBaker([], [], emptyOvens, inv)).toBeNull();
    expect(pickBreadForAutoBaker([coffeeOnlyCustomer], [], emptyOvens, inv)).toBeNull();

    // Two customers order breads: arrivalOrder 2 wants salt_bread, arrivalOrder 3 wants croissant
    const cust2: CustomerOrder = { ...coffeeOnlyCustomer, id: 'c2', arrivalOrder: 2, breadId: 'salt_bread', coffeeId: null };
    const cust3: CustomerOrder = { ...coffeeOnlyCustomer, id: 'c3', arrivalOrder: 3, breadId: 'croissant' };

    // Picks earliest-arrived unfulfilled bread first (salt_bread)
    expect(pickBreadForAutoBaker([cust3, cust2], [], emptyOvens, inv)).toBe('salt_bread');

    // Once salt_bread is already baking in oven 0, picks croissant for cust3
    const oneBaking: OvenSlot[] = [
      { ...emptyOvens[0], breadId: 'salt_bread', status: 'baking', progress: 30 },
      emptyOvens[1],
    ];
    expect(pickBreadForAutoBaker([cust3, cust2], [], oneBaking, inv)).toBe('croissant');

    // Once both are covered (1 baking + 1 displayed), returns null -> no extra waste!
    expect(pickBreadForAutoBaker([cust3, cust2], ['croissant'], oneBaking, inv)).toBeNull();
  });

  it('auto-serves customers in strict FIFO arrival order for both bread-only and coffee/combo orders', () => {
    const inv = createNewGame('standard').inventory;
    const baseCustomer: CustomerOrder = {
      id: 'c1',
      arrivalOrder: 1,
      slotIndex: 0,
      archetypeId: 'office',
      name: '손님1',
      dialogue: '',
      coffeeId: null,
      breadId: 'croissant',
      patience: 80,
      maxPatienceSec: 32,
      mood: 'happy',
    };

    const earlierBread: CustomerOrder = { ...baseCustomer, id: 'c_early', arrivalOrder: 5, patience: 95 };
    const laterBread: CustomerOrder = { ...baseCustomer, id: 'c_late', arrivalOrder: 8, patience: 30 };

    // Even though laterBread has lower patience, FIFO picks earlierBread first!
    const breadServe = findNextAutoServeCandidate([laterBread, earlierBread], null, ['croissant']);
    expect(breadServe?.customer.id).toBe('c_early');
    expect(breadServe?.usesPlayerCoffee).toBe(false);
    expect(breadServe?.breadDisplayIdx).toBe(0);

    // Coffee + bread combo ready from player cup + display -> serves earliest matching customer
    const earlyCombo: CustomerOrder = {
      ...baseCustomer,
      id: 'c_combo_early',
      arrivalOrder: 10,
      coffeeId: 'ice_americano',
      breadId: 'salt_bread',
    };
    const lateCombo: CustomerOrder = {
      ...earlyCombo,
      id: 'c_combo_late',
      arrivalOrder: 12,
    };

    const comboServe = findNextAutoServeCandidate(
      [lateCombo, earlyCombo],
      'ice_americano',
      ['salt_bread'],
    );
    expect(comboServe?.customer.id).toBe('c_combo_early');
    expect(comboServe?.usesPlayerCoffee).toBe(true);
    expect(comboServe?.breadDisplayIdx).toBe(0);

    // Auto-barista (현우) also strictly picks earliest-arrived fulfillable coffee customer
    const baristaTarget = findNextBaristaTarget([lateCombo, earlyCombo], ['salt_bread'], inv);
    expect(baristaTarget?.id).toBe('c_combo_early');
  });

  it('supports 4x4 Merge Lab spawning, merging, secret recipe discovery, energy conversion, and Lv4 shipping', () => {
    let state = createNewGame('standard');
    const startCash = state.cash;
    const startEnergy = state.researchEnergy;

    // Convert 1 bean -> +2 energy
    state = convertIngredientToEnergy(state, 'beans');
    expect(state.researchEnergy).toBe(startEnergy + 2);
    expect(state.inventory.beans).toBe(createNewGame('standard').inventory.beans - 1);

    // Spawn 2 Lv1 coffee tiles (slots 0 & 1) and merge into Lv2 -> discovers ethiopia_drip!
    state = spawnMergeTile(state, 'coffee');
    state = spawnMergeTile(state, 'coffee');
    expect(state.mergeBoard[0]?.level).toBe(1);
    expect(state.mergeBoard[1]?.level).toBe(1);

    const mergeRes = mergeBoardTiles(state, 0, 1);
    expect(mergeRes.mergedLevel).toBe(2);
    expect(mergeRes.newlyDiscovered?.id).toBe('ethiopia_drip');
    expect(mergeRes.nextState.discoveredRecipes).toContain('ethiopia_drip');
    expect(mergeRes.nextState.cash).toBe(startCash + 35_000);
    expect(getRecipeBonuses(mergeRes.nextState.discoveredRecipes).coffeePriceBonus).toBe(300);

    // Discovering Lv4 gold_coldbrew reduces effective daily interest rate by 0.2%p
    const withLv4: GameState = {
      ...mergeRes.nextState,
      discoveredRecipes: ['ethiopia_drip', 'gold_coldbrew'],
      mergeBoard: mergeRes.nextState.mergeBoard.map((c, idx) =>
        idx === 0 ? { id: 'lv4_test', chain: 'coffee', level: 4 } : c,
      ),
    };
    expect(getEffectiveInterestRate(withLv4)).toBe(0.016);

    // Ship Lv4 tile -> clears slot and grants LV4_SHIP_REWARD
    const shipped = shipMasterTile(withLv4, 0);
    expect(shipped.mergeBoard[0]).toBeNull();
    expect(shipped.cash).toBe(withLv4.cash + LV4_SHIP_REWARD);
  });

  it('generates daily missions and tracks group delivery completion', () => {
    const missions = generateDailyMissions(2, 1);
    expect(missions).toHaveLength(3);
    expect(missions.every((m) => m.target > 0 && m.rewardCash > 0 && !m.claimed)).toBe(true);

    const order = generateDeliveryOrder(3);
    expect(isDeliveryComplete(order)).toBe(false);

    const completed = {
      ...order,
      coffeePacked: order.coffeeRequired,
      breadPacked: order.breadRequired,
    };
    expect(isDeliveryComplete(completed)).toBe(true);
  });

  it('allows borrowing into debt for staff hiring & equipment upgrades, and triggers bankruptcy past debtLimit', () => {
    // Low cash (50,000), borrow remaining 150,000 to buy Lv2 oven (200,000)
    let state = { ...createNewGame('standard'), cash: 50_000 }; // debt 3,000,000, limit 4,500,000
    state = purchaseUpgrade(state, 'ovenLevel');
    expect(state.upgrades.ovenLevel).toBe(2);
    expect(state.cash).toBe(0);
    expect(state.debt).toBe(3_150_000);
    expect(state.phase).toBe('day_active');

    // Expand oven up to Lv4 -> 6 oven slots & 8 display slots!
    state = purchaseUpgrade(state, 'ovenLevel'); // Lv3: +380,000 -> 3,530,000
    state = purchaseUpgrade(state, 'ovenLevel'); // Lv4: +620,000 -> 4,150,000
    expect(getOvenSlotCount(state.upgrades.ovenLevel)).toBe(6);
    expect(getMaxDisplayBreads(state.upgrades.ovenLevel)).toBe(8);

    // Borrow to hire & expand promoter to Lv3 (5 seats!)
    let teamState = { ...createNewGame('standard'), cash: 1_000_000 };
    teamState = hireOrUpgradeStaff(teamState, 'promoter'); // Lv1
    teamState = hireOrUpgradeStaff(teamState, 'promoter'); // Lv2
    teamState = hireOrUpgradeStaff(teamState, 'promoter'); // Lv3 (2-person team)
    expect(teamState.staff.promoter.level).toBe(3);
    expect(getMaxCustomers(teamState.staff, teamState.upgrades.interiorLevel)).toBe(5);

    // Pushing debt past debtLimit via leverage triggers debt_limit_exceeded bankruptcy
    const risky = { ...createNewGame('speed'), cash: 0, debt: 1_550_000 }; // limit 1,600,000
    const bankrupt = hireOrUpgradeStaff(risky, 'baker'); // +140,000 -> 1,690,000 > 1,600,000
    expect(bankrupt.phase).toBe('bankrupt');
    expect(bankrupt.bankruptcyReason).toBe('debt_limit_exceeded');
  });
});
