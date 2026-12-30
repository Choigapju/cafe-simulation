import {
  COFFEE_LIST,
  DIFFICULTIES,
  INGREDIENTS,
  INITIAL_INVENTORY,
  UPGRADE_DEFS,
} from './constants';
import {
  CoffeeId,
  CupBuilderState,
  DaySummary,
  DifficultyId,
  GameState,
  IngredientId,
  Inventory,
  UpgradesState,
} from './types';

export function createNewGame(difficulty: DifficultyId): GameState {
  const cfg = DIFFICULTIES[difficulty];
  return {
    difficulty,
    phase: 'day_active',
    day: 1,
    cash: cfg.initialCash,
    debt: cfg.initialDebt,
    initialDebt: cfg.initialDebt,
    debtLimit: cfg.debtLimit,
    dailyInterestRate: cfg.dailyInterestRate,
    inventory: { ...INITIAL_INVENTORY },
    upgrades: {
      espressoLevel: 1,
      ovenLevel: 1,
      interiorLevel: 1,
    },
    lastDaySummary: null,
    bankruptcyReason: null,
    stats: {
      totalRevenue: 0,
      totalTips: 0,
      totalInterestPaid: 0,
      totalServed: 0,
      totalMissed: 0,
      totalBaked: 0,
      totalBurnt: 0,
      peakDebt: cfg.initialDebt,
    },
  };
}

/**
 * Daily loan interest rounded to nearest ₩1,000 (minimum ₩1,000 if debt > 0).
 */
export function calculateDailyInterest(debt: number, rate: number): number {
  if (debt <= 0) return 0;
  const raw = debt * rate;
  return Math.max(1_000, Math.round(raw / 1_000) * 1_000);
}

/**
 * Resolve built cup ingredients into a valid CoffeeId (or null if incomplete/invalid).
 */
export function resolveCupRecipe(cup: CupBuilderState): CoffeeId | null {
  if (!cup.temp || cup.espressoState !== 'done') return null;
  const match = COFFEE_LIST.find(
    (r) =>
      r.temp === cup.temp &&
      r.needsWater === cup.hasWater &&
      r.needsMilk === cup.hasMilk &&
      r.needsSyrup === cup.hasSyrup,
  );
  return match ? match.id : null;
}

export function hasIngredients(
  inventory: Inventory,
  required: Partial<Record<IngredientId, number>>,
): boolean {
  for (const [key, qty] of Object.entries(required)) {
    const id = key as IngredientId;
    if ((inventory[id] ?? 0) < (qty ?? 0)) return false;
  }
  return true;
}

export function consumeIngredients(
  inventory: Inventory,
  required: Partial<Record<IngredientId, number>>,
): Inventory {
  const next = { ...inventory };
  for (const [key, qty] of Object.entries(required)) {
    const id = key as IngredientId;
    next[id] = Math.max(0, (next[id] ?? 0) - (qty ?? 0));
  }
  return next;
}

/**
 * Settle end of workday:
 * - Deducts daily loan interest from cash.
 * - If cash < dailyInterest -> BANKRUPTCY ('interest_default').
 */
export function settleDayEnd(
  state: GameState,
  dayStats: {
    coffeeRevenue: number;
    bakeryRevenue: number;
    tips: number;
    servedCount: number;
    missedCount: number;
    bakedCount: number;
    burntCount: number;
    maxCombo: number;
  },
  endCash: number,
  endInventory: Inventory,
): GameState {
  const interestDue = calculateDailyInterest(state.debt, state.dailyInterestRate);
  const canPayInterest = endCash >= interestDue;

  const summary: DaySummary = {
    day: state.day,
    coffeeRevenue: dayStats.coffeeRevenue,
    bakeryRevenue: dayStats.bakeryRevenue,
    tips: dayStats.tips,
    servedCount: dayStats.servedCount,
    missedCount: dayStats.missedCount,
    burntCount: dayStats.burntCount,
    maxCombo: dayStats.maxCombo,
    interestDue,
    interestPaid: canPayInterest,
  };

  const nextStats = {
    totalRevenue:
      state.stats.totalRevenue + dayStats.coffeeRevenue + dayStats.bakeryRevenue,
    totalTips: state.stats.totalTips + dayStats.tips,
    totalInterestPaid:
      state.stats.totalInterestPaid + (canPayInterest ? interestDue : 0),
    totalServed: state.stats.totalServed + dayStats.servedCount,
    totalMissed: state.stats.totalMissed + dayStats.missedCount,
    totalBaked: state.stats.totalBaked + dayStats.bakedCount,
    totalBurnt: state.stats.totalBurnt + dayStats.burntCount,
    peakDebt: Math.max(state.stats.peakDebt, state.debt),
  };

  if (!canPayInterest) {
    return {
      ...state,
      cash: endCash,
      inventory: endInventory,
      lastDaySummary: summary,
      stats: nextStats,
      phase: 'bankrupt',
      bankruptcyReason: 'interest_default',
    };
  }

  return {
    ...state,
    cash: endCash - interestDue,
    inventory: endInventory,
    lastDaySummary: summary,
    stats: nextStats,
    phase: 'day_settlement',
  };
}

/**
 * Purchase raw ingredients at end-of-day market.
 * If cash is insufficient, the shortfall is automatically added to debt!
 * If resulting debt > debtLimit -> BANKRUPTCY ('debt_limit_exceeded').
 */
export function purchaseSupplies(
  state: GameState,
  cart: Partial<Record<IngredientId, number>>,
): GameState {
  let totalCost = 0;
  const nextInventory = { ...state.inventory };

  for (const [key, packs] of Object.entries(cart)) {
    const count = packs ?? 0;
    if (count <= 0) continue;
    const def = INGREDIENTS[key as IngredientId];
    totalCost += def.packPrice * count;
    nextInventory[def.id] += def.packSize * count;
  }

  if (totalCost === 0) return state;

  let nextCash = state.cash;
  let nextDebt = state.debt;

  if (nextCash >= totalCost) {
    nextCash -= totalCost;
  } else {
    const shortfall = totalCost - nextCash;
    nextCash = 0;
    nextDebt += shortfall;
  }

  const peakDebt = Math.max(state.stats.peakDebt, nextDebt);

  if (nextDebt > state.debtLimit) {
    return {
      ...state,
      cash: nextCash,
      debt: nextDebt,
      inventory: nextInventory,
      stats: { ...state.stats, peakDebt },
      phase: 'bankrupt',
      bankruptcyReason: 'debt_limit_exceeded',
    };
  }

  return {
    ...state,
    cash: nextCash,
    debt: nextDebt,
    inventory: nextInventory,
    stats: { ...state.stats, peakDebt },
  };
}

/**
 * Repay loan principal using available cash.
 * If debt reaches 0 -> VICTORY!
 */
export function repayDebt(state: GameState, requestedAmount: number): GameState {
  if (requestedAmount <= 0 || state.cash <= 0 || state.debt <= 0) return state;

  const actualPayment = Math.min(requestedAmount, state.cash, state.debt);
  const nextCash = state.cash - actualPayment;
  const nextDebt = state.debt - actualPayment;

  return {
    ...state,
    cash: nextCash,
    debt: nextDebt,
    phase: nextDebt === 0 ? 'victory' : state.phase,
  };
}

/**
 * Purchase an equipment upgrade (cash only — cannot finance upgrades on emergency debt).
 */
export function purchaseUpgrade(
  state: GameState,
  upgradeKey: keyof UpgradesState,
): GameState {
  const def = UPGRADE_DEFS.find((u) => u.key === upgradeKey);
  if (!def) return state;

  const currentLevel = state.upgrades[upgradeKey];
  if (currentLevel >= def.maxLevel) return state;

  const price = def.prices[currentLevel - 1];
  if (state.cash < price) return state;

  return {
    ...state,
    cash: state.cash - price,
    upgrades: {
      ...state.upgrades,
      [upgradeKey]: currentLevel + 1,
    },
  };
}

export function getEspressoDurationMs(level: number): number {
  if (level >= 3) return 1200;
  if (level === 2) return 1600;
  return 2200;
}

export function getGoldenTipBonus(level: number): number {
  if (level >= 3) return 1400;
  if (level === 2) return 1000;
  return 700;
}

export function getOvenSlotCount(level: number): number {
  return level >= 2 ? 3 : 2;
}

export function getBakeSpeedMultiplier(level: number): number {
  if (level >= 3) return 1.35;
  if (level === 2) return 1.18;
  return 1.0;
}

export function getBurnGraceBonus(level: number): number {
  return level >= 3 ? 4 : 0;
}

export function getPatienceMultiplier(level: number): number {
  if (level >= 3) return 1.4;
  if (level === 2) return 1.2;
  return 1.0;
}

export function getInteriorTipBonus(level: number): number {
  if (level >= 3) return 700;
  if (level === 2) return 300;
  return 0;
}

export function formatWon(amount: number): string {
  return `₩${Math.round(amount).toLocaleString('ko-KR')}`;
}

export function formatWonCompact(amount: number): string {
  const abs = Math.abs(amount);
  if (abs >= 1_000_000) {
    const man = Math.round(amount / 10_000);
    return `${man.toLocaleString('ko-KR')}만`;
  }
  if (abs >= 10_000) {
    const man = amount / 10_000;
    return `${Number.isInteger(man) ? man : man.toFixed(1)}만`;
  }
  return `${Math.round(amount).toLocaleString('ko-KR')}`;
}

export function getCafeRenovationStage(state: GameState): {
  stage: 1 | 2 | 3;
  label: string;
  imageUrl: string;
  repaidPct: number;
} {
  const repaidPct = Math.max(
    0,
    Math.min(100, Math.round(((state.initialDebt - state.debt) / state.initialDebt) * 100)),
  );

  if (state.debt <= 0 || repaidPct >= 75 || state.upgrades.interiorLevel >= 3) {
    return {
      stage: 3,
      label: '핫플 베이커리',
      imageUrl: './assets/cafe-stage-3.jpg',
      repaidPct,
    };
  }

  if (
    repaidPct >= 35 ||
    state.upgrades.interiorLevel >= 2 ||
    (state.upgrades.espressoLevel >= 2 && state.upgrades.ovenLevel >= 2)
  ) {
    return {
      stage: 2,
      label: '리모델링 카페',
      imageUrl: './assets/cafe-stage-2.jpg',
      repaidPct,
    };
  }

  return {
    stage: 1,
    label: '창업 초기 매장',
    imageUrl: './assets/cafe-stage-1.jpg',
    repaidPct,
  };
}

