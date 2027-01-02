import { BREAD_RECIPES, COFFEE_RECIPES, MAX_DISPLAY_BREADS } from './constants';
import { hasIngredients } from './economy';
import { BreadId, CoffeeId, CustomerOrder, Inventory, OvenSlot } from './types';

export interface OvenTickResult {
  nextOvens: OvenSlot[];
  pulledBreads: BreadId[];
  dingCount: number;
  burntCount: number;
}

/**
 * Pure, deterministic single-tick update for all oven slots.
 * Keeps React state updates free of side-effects and guarantees auto-pulled breads
 * are always returned synchronously so they can be added to the display case.
 */
export function stepOvensTick(
  ovens: OvenSlot[],
  currentDisplayCount: number,
  params: {
    dt: number;
    bakeSpeed: number;
    burnBonus: number;
    bakerLevel: number;
    maxDisplayBreads?: number;
  },
): OvenTickResult {
  const {
    dt,
    bakeSpeed,
    burnBonus,
    bakerLevel,
    maxDisplayBreads = MAX_DISPLAY_BREADS,
  } = params;
  const pulledBreads: BreadId[] = [];
  let dingCount = 0;
  let burntCount = 0;

  const nextOvens = ovens.map((slot) => {
    if (slot.status === 'baking' && slot.breadId) {
      const recipe = BREAD_RECIPES[slot.breadId];
      const duration = recipe.bakeSeconds / bakeSpeed;
      const nextProg = slot.progress + (dt / duration) * 100;
      if (nextProg >= 100) {
        dingCount += 1;
        return {
          ...slot,
          status: 'ready' as const,
          progress: 100,
          readyElapsed: 0,
          burnGrace: recipe.burnGraceSeconds + burnBonus,
        };
      }
      return { ...slot, progress: nextProg };
    }

    if (slot.status === 'ready' && slot.breadId) {
      const nextElapsed = slot.readyElapsed + dt;
      const pullDelay = bakerLevel >= 3 ? 0.15 : bakerLevel >= 2 ? 0.3 : 0.7;

      if (
        bakerLevel > 0 &&
        nextElapsed >= pullDelay &&
        currentDisplayCount + pulledBreads.length < maxDisplayBreads
      ) {
        pulledBreads.push(slot.breadId);
        return {
          ...slot,
          breadId: null,
          status: 'empty' as const,
          progress: 0,
          readyElapsed: 0,
        };
      }

      if (nextElapsed >= slot.burnGrace) {
        burntCount += 1;
        return {
          ...slot,
          status: 'burnt' as const,
          readyElapsed: slot.burnGrace,
        };
      }

      return { ...slot, readyElapsed: nextElapsed };
    }

    return slot;
  });

  return { nextOvens, pulledBreads, dingCount, burntCount };
}

/**
 * Order-driven Auto-Baker selector:
 * Only bakes breads that are actively ordered by seated customers (FIFO order)
 * and not already covered by breads in the display case or currently baking/ready in ovens.
 * Never bakes random breads when no matching customer order exists -> zero wasted ingredients!
 */
export function pickBreadForAutoBaker(
  customers: CustomerOrder[],
  displayBreads: BreadId[],
  ovens: OvenSlot[],
  inventory: Inventory,
): BreadId | null {
  const fifoCustomers = [...customers].sort((a, b) => a.arrivalOrder - b.arrivalOrder);

  // Track available supply per bread type (already displayed + currently baking/ready in ovens)
  const supply: Record<BreadId, number> = {
    croissant: 0,
    salt_bread: 0,
    choco_muffin: 0,
  };

  for (const b of displayBreads) {
    supply[b] += 1;
  }
  for (const o of ovens) {
    if (o.breadId && (o.status === 'baking' || o.status === 'ready')) {
      supply[o.breadId] += 1;
    }
  }

  for (const customer of fifoCustomers) {
    if (!customer.breadId) continue;
    const bId = customer.breadId;
    if (supply[bId] > 0) {
      // This customer's bread demand is already covered by existing supply
      supply[bId] -= 1;
      continue;
    }
    if (hasIngredients(inventory, BREAD_RECIPES[bId].ingredients)) {
      return bId;
    }
  }

  return null;
}

/**
 * FIFO auto-serve selector when at least 1 staff member is active:
 * Finds the earliest-arrived customer whose full order is ready right now
 * using ready display breads and/or the player's finished coffee cup.
 */
export function findNextAutoServeCandidate(
  customers: CustomerOrder[],
  resolvedCoffeeId: CoffeeId | null,
  displayBreads: BreadId[],
): { customer: CustomerOrder; usesPlayerCoffee: boolean; breadDisplayIdx: number | null } | null {
  const fifoCustomers = [...customers].sort((a, b) => a.arrivalOrder - b.arrivalOrder);

  for (const customer of fifoCustomers) {
    const needsCoffee = customer.coffeeId !== null;
    const needsBread = customer.breadId !== null;
    if (!needsCoffee && !needsBread) continue;

    if (needsCoffee && resolvedCoffeeId !== customer.coffeeId) {
      continue;
    }

    let breadDisplayIdx: number | null = null;
    if (needsBread && customer.breadId) {
      const idx = displayBreads.indexOf(customer.breadId);
      if (idx === -1) continue;
      breadDisplayIdx = idx;
    }

    return {
      customer,
      usesPlayerCoffee: needsCoffee,
      breadDisplayIdx,
    };
  }

  return null;
}

/**
 * FIFO auto-barista selector (현우):
 * Finds the earliest-arrived customer needing coffee whose coffee ingredients
 * (and display bread if a combo order) are currently available.
 */
export function findNextBaristaTarget(
  customers: CustomerOrder[],
  displayBreads: BreadId[],
  inventory: Inventory,
): CustomerOrder | null {
  const fifoCustomers = [...customers].sort((a, b) => a.arrivalOrder - b.arrivalOrder);

  for (const customer of fifoCustomers) {
    if (!customer.coffeeId) continue;
    const coffeeOk = hasIngredients(inventory, COFFEE_RECIPES[customer.coffeeId].ingredients);
    if (!coffeeOk) continue;
    if (customer.breadId && !displayBreads.includes(customer.breadId)) continue;
    return customer;
  }

  return null;
}
