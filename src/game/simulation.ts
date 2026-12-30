import { BREAD_RECIPES, MAX_DISPLAY_BREADS } from './constants';
import { BreadId, OvenSlot } from './types';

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
  },
): OvenTickResult {
  const { dt, bakeSpeed, burnBonus, bakerLevel } = params;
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
      const pullDelay = bakerLevel >= 2 ? 0.3 : 0.7;

      if (
        bakerLevel > 0 &&
        nextElapsed >= pullDelay &&
        currentDisplayCount + pulledBreads.length < MAX_DISPLAY_BREADS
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
