import {
  BASE_MAX_CUSTOMERS,
  COFFEE_LIST,
  DIFFICULTIES,
  INGREDIENTS,
  INITIAL_INVENTORY,
  INITIAL_STAFF,
  MAX_CUSTOMERS_CAP,
  MAX_DISPLAY_BREADS,
  MAX_DISPLAY_BREADS_EXPANDED,
  STAFF_DEFS,
  STAFF_LIST,
  UPGRADE_DEFS,
} from './constants';
import {
  createEmptyMergeBoard,
  getEffectiveInterestRate,
} from './mergeLab';
import {
  CoffeeId,
  CupBuilderState,
  DaySummary,
  DifficultyId,
  GameState,
  IngredientId,
  Inventory,
  StaffRoleId,
  StaffState,
  UpgradesState,
} from './types';

export function cloneInitialStaff(): StaffState {
  return {
    baker: { ...INITIAL_STAFF.baker },
    barista: { ...INITIAL_STAFF.barista },
    promoter: { ...INITIAL_STAFF.promoter },
  };
}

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
    staff: cloneInitialStaff(),
    mergeBoard: createEmptyMergeBoard(),
    researchEnergy: 6,
    discoveredRecipes: [],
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
 * Migrate any older localStorage save seamlessly so `staff` is always populated.
 */
export function normalizeGameState(raw: GameState): GameState {
  return {
    ...raw,
    staff: {
      baker: raw.staff?.baker ?? { level: 0, active: true },
      barista: raw.staff?.barista ?? { level: 0, active: true },
      promoter: raw.staff?.promoter ?? { level: 0, active: true },
    },
    mergeBoard:
      Array.isArray(raw.mergeBoard) && raw.mergeBoard.length === 16
        ? raw.mergeBoard
        : createEmptyMergeBoard(),
    researchEnergy: typeof raw.researchEnergy === 'number' ? raw.researchEnergy : 6,
    discoveredRecipes: Array.isArray(raw.discoveredRecipes) ? raw.discoveredRecipes : [],
  };
}

export function calculateDailyStaffWages(staff: StaffState): number {
  return STAFF_LIST.reduce((sum, def) => {
    const member = staff[def.id];
    if (!member || member.level <= 0 || !member.active) return sum;
    return sum + def.dailyWages[member.level - 1];
  }, 0);
}

export function getActiveStaffCount(staff: StaffState): number {
  return STAFF_LIST.filter((d) => staff[d.id]?.level > 0 && staff[d.id]?.active).length;
}

export function getCustomerTrafficMultiplier(staff: StaffState): number {
  let bonus = 0;
  for (const def of STAFF_LIST) {
    const member = staff[def.id];
    if (member && member.level > 0 && member.active) {
      bonus += def.trafficBonus[member.level - 1];
    }
  }
  return 1 + bonus;
}

export function getMaxCustomers(staff: StaffState, interiorLevel = 1): number {
  let seats = BASE_MAX_CUSTOMERS;
  if (staff.promoter.active && staff.promoter.level >= 1) seats += 1;
  if (staff.promoter.active && staff.promoter.level >= 3) seats += 1;
  if (interiorLevel >= 4) seats += 1;
  return Math.min(MAX_CUSTOMERS_CAP, seats);
}

export function getPromoterTipBonus(staff: StaffState): number {
  if (!staff.promoter.active || staff.promoter.level <= 0) return 0;
  if (staff.promoter.level >= 3) return 1200;
  return staff.promoter.level >= 2 ? 800 : 400;
}

export function getStaffNextCost(roleId: StaffRoleId, currentLevel: number): number {
  const def = STAFF_DEFS[roleId];
  if (currentLevel <= 0) return def.hireCost;
  if (currentLevel === 1) return def.upgradeCosts[0];
  if (currentLevel === 2) return def.upgradeCosts[1];
  return 0;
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
    autoServedCount?: number;
    missedCount: number;
    bakedCount: number;
    burntCount: number;
    maxCombo: number;
  },
  endCash: number,
  endInventory: Inventory,
): GameState {
  const effectiveRate = getEffectiveInterestRate(state);
  const interestDue = calculateDailyInterest(state.debt, effectiveRate);
  const wagesDue = calculateDailyStaffWages(state.staff);
  const canPayInterest = endCash >= interestDue;
  // Earn research energy every completed day (+6 base + 1 per 5 served customers, max +10)
  const earnedEnergy = Math.min(10, 6 + Math.floor(dayStats.servedCount / 5));

  const summary: DaySummary = {
    day: state.day,
    coffeeRevenue: dayStats.coffeeRevenue,
    bakeryRevenue: dayStats.bakeryRevenue,
    tips: dayStats.tips,
    servedCount: dayStats.servedCount,
    autoServedCount: dayStats.autoServedCount ?? 0,
    missedCount: dayStats.missedCount,
    burntCount: dayStats.burntCount,
    maxCombo: dayStats.maxCombo,
    interestDue,
    interestPaid: canPayInterest,
    wagesPaid: canPayInterest ? wagesDue : 0,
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

  // Pay interest first, then pay staff wages (if cash short for wages, shortfall adds to debt)
  let nextCash = endCash - interestDue;
  let nextDebt = state.debt;
  if (nextCash >= wagesDue) {
    nextCash -= wagesDue;
  } else {
    const wageShortfall = wagesDue - nextCash;
    nextCash = 0;
    nextDebt += wageShortfall;
  }

  const peakDebt = Math.max(nextStats.peakDebt, nextDebt);

  if (nextDebt > state.debtLimit) {
    return {
      ...state,
      cash: nextCash,
      debt: nextDebt,
      inventory: endInventory,
      lastDaySummary: summary,
      stats: { ...nextStats, peakDebt },
      phase: 'bankrupt',
      bankruptcyReason: 'debt_limit_exceeded',
    };
  }

  return {
    ...state,
    cash: nextCash,
    debt: nextDebt,
    inventory: endInventory,
    researchEnergy: state.researchEnergy + earnedEnergy,
    lastDaySummary: summary,
    stats: { ...nextStats, peakDebt },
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
 * Shared payment helper: pays from cash first, and adds any shortfall directly to debt!
 * If resulting debt exceeds debtLimit -> triggers bankruptcy ('debt_limit_exceeded').
 */
function spendCashOrBorrow(
  state: GameState,
  cost: number,
  applyUpdate: (base: GameState) => GameState,
): GameState {
  let nextCash = state.cash;
  let nextDebt = state.debt;

  if (nextCash >= cost) {
    nextCash -= cost;
  } else {
    const shortfall = cost - nextCash;
    nextCash = 0;
    nextDebt += shortfall;
  }

  const peakDebt = Math.max(state.stats.peakDebt, nextDebt);
  const updated = applyUpdate({
    ...state,
    cash: nextCash,
    debt: nextDebt,
    stats: { ...state.stats, peakDebt },
  });

  if (nextDebt > state.debtLimit) {
    return {
      ...updated,
      phase: 'bankrupt',
      bankruptcyReason: 'debt_limit_exceeded',
    };
  }

  return updated;
}

/**
 * Purchase an equipment upgrade (can borrow shortfall into debt!).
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
  return spendCashOrBorrow(state, price, (base) => ({
    ...base,
    upgrades: {
      ...base.upgrades,
      [upgradeKey]: currentLevel + 1,
    },
  }));
}

/**
 * Hire or expand a part-time staff team up to Lv.3 (can borrow shortfall into debt!).
 */
export function hireOrUpgradeStaff(
  state: GameState,
  roleId: StaffRoleId,
): GameState {
  const current = state.staff[roleId];
  if (current.level >= 3) return state;

  const cost = getStaffNextCost(roleId, current.level);
  if (cost <= 0) return state;

  return spendCashOrBorrow(state, cost, (base) => ({
    ...base,
    staff: {
      ...base.staff,
      [roleId]: {
        level: current.level + 1,
        active: true,
      },
    },
  }));
}

/**
 * Toggle whether a hired staff member works tomorrow (day off saves daily wage).
 */
export function toggleStaffShift(
  state: GameState,
  roleId: StaffRoleId,
): GameState {
  const current = state.staff[roleId];
  if (current.level <= 0) return state;

  return {
    ...state,
    staff: {
      ...state.staff,
      [roleId]: {
        ...current,
        active: !current.active,
      },
    },
  };
}

export function getEspressoDurationMs(level: number): number {
  if (level >= 4) return 750;
  if (level === 3) return 1100;
  if (level === 2) return 1500;
  return 2200;
}

export function getBaristaMachineSpeedMultiplier(espressoLevel: number): number {
  if (espressoLevel >= 4) return 1.45;
  if (espressoLevel === 3) return 1.25;
  return 1.0;
}

export function getGoldenTipBonus(level: number): number {
  if (level >= 4) return 1800;
  if (level === 3) return 1400;
  if (level === 2) return 1000;
  return 700;
}

export function getOvenSlotCount(level: number): number {
  if (level >= 4) return 6;
  if (level === 3) return 4;
  if (level === 2) return 3;
  return 2;
}

export function getMaxDisplayBreads(ovenLevel: number): number {
  return ovenLevel >= 3 ? MAX_DISPLAY_BREADS_EXPANDED : MAX_DISPLAY_BREADS;
}

export function getBakeSpeedMultiplier(level: number): number {
  if (level >= 4) return 1.55;
  if (level === 3) return 1.35;
  if (level === 2) return 1.18;
  return 1.0;
}

export function getBurnGraceBonus(level: number): number {
  if (level >= 4) return 6;
  if (level === 3) return 4;
  return 0;
}

export function getPatienceMultiplier(level: number): number {
  if (level >= 4) return 1.55;
  if (level === 3) return 1.4;
  if (level === 2) return 1.2;
  return 1.0;
}

export function getInteriorTipBonus(level: number): number {
  if (level >= 4) return 1100;
  if (level === 3) return 700;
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

