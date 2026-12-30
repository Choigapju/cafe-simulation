import { describe, expect, it } from 'vitest';
import {
  calculateDailyInterest,
  createNewGame,
  getCafeRenovationStage,
  purchaseSupplies,
  purchaseUpgrade,
  repayDebt,
  resolveCupRecipe,
  settleDayEnd,
} from './economy';
import { CupBuilderState } from './types';

describe('cafe economy & loan rules', () => {
  it('calculates rounded daily interest and zero interest when debt is paid off', () => {
    expect(calculateDailyInterest(3_000_000, 0.025)).toBe(75_000);
    expect(calculateDailyInterest(1_000_000, 0.025)).toBe(25_000);
    expect(calculateDailyInterest(0, 0.025)).toBe(0);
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

    // Invalid: water + milk together or unfinished espresso
    expect(resolveCupRecipe({ ...base, hasWater: true, hasMilk: true })).toBeNull();
    expect(resolveCupRecipe({ ...base, espressoState: 'pulling', hasWater: true })).toBeNull();
  });

  it('triggers interest_default bankruptcy if cash at day end cannot cover daily interest', () => {
    const state = createNewGame('standard'); // debt 3,000,000 -> daily interest 75,000
    const settled = settleDayEnd(
      state,
      {
        coffeeRevenue: 30_000,
        bakeryRevenue: 10_000,
        tips: 2_000,
        servedCount: 5,
        missedCount: 2,
        bakedCount: 3,
        burntCount: 1,
        maxCombo: 2,
      },
      50_000, // less than 75,000 interest
      state.inventory,
    );

    expect(settled.phase).toBe('bankrupt');
    expect(settled.bankruptcyReason).toBe('interest_default');
    expect(settled.lastDaySummary?.interestPaid).toBe(false);
  });

  it('deducts interest and advances to day_settlement when cash is sufficient', () => {
    const state = createNewGame('standard');
    const settled = settleDayEnd(
      state,
      {
        coffeeRevenue: 120_000,
        bakeryRevenue: 80_000,
        tips: 15_000,
        servedCount: 18,
        missedCount: 0,
        bakedCount: 12,
        burntCount: 0,
        maxCombo: 7,
      },
      300_000,
      state.inventory,
    );

    expect(settled.phase).toBe('day_settlement');
    expect(settled.cash).toBe(225_000);
    expect(settled.lastDaySummary?.interestDue).toBe(75_000);
    expect(settled.lastDaySummary?.interestPaid).toBe(true);
  });

  it('adds shortfall to debt when buying supplies without enough cash', () => {
    const state = { ...createNewGame('standard'), cash: 5_000, phase: 'eod_market' as const };
    // beans pack = 12,000 -> cash drops to 0, shortfall 7,000 added to debt
    const next = purchaseSupplies(state, { beans: 1 });

    expect(next.cash).toBe(0);
    expect(next.debt).toBe(3_007_000);
    expect(next.inventory.beans).toBe(state.inventory.beans + 10);
    expect(next.phase).toBe('eod_market');
  });

  it('triggers debt_limit_exceeded bankruptcy when emergency debt crosses debtLimit', () => {
    const state = {
      ...createNewGame('speed'), // debtLimit = 1,500,000
      cash: 0,
      debt: 1_495_000,
      phase: 'eod_market' as const,
    };
    const next = purchaseSupplies(state, { beans: 1 }); // +12,000 -> 1,507,000 > 1,500,000

    expect(next.phase).toBe('bankrupt');
    expect(next.bankruptcyReason).toBe('debt_limit_exceeded');
    expect(next.debt).toBe(1_507_000);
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

  it('progresses visual cafe renovation stages as debt is repaid', () => {
    const start = createNewGame('speed'); // initialDebt 1,000,000
    expect(getCafeRenovationStage(start).stage).toBe(1);

    const mid = { ...start, debt: 600_000 }; // 40% repaid
    expect(getCafeRenovationStage(mid).stage).toBe(2);

    const luxury = { ...start, debt: 200_000 }; // 80% repaid
    expect(getCafeRenovationStage(luxury).stage).toBe(3);
  });
});
