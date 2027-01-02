import {
  MergeChainId,
  MergeTile,
  SecretRecipeDef,
  SecretRecipeId,
  GameState,
  IngredientId,
} from './types';

export const MERGE_BOARD_SIZE = 16; // 4x4 grid

export const MERGE_TIERS: Record<
  MergeChainId,
  Array<{ level: number; name: string; emoji: string; color: string }>
> = {
  coffee: [
    { level: 1, name: '생두', emoji: '🫘', color: '#e6d5b8' },
    { level: 2, name: '로스팅 원두', emoji: '🔥', color: '#e3b27e' },
    { level: 3, name: '싱글오리진', emoji: '☕', color: '#c4834b' },
    { level: 4, name: '마스터 블렌드', emoji: '🌟', color: '#f5b835' },
  ],
  bakery: [
    { level: 1, name: '밀가루 반죽', emoji: '🌾', color: '#f2e3c6' },
    { level: 2, name: '발효 생지', emoji: '🥖', color: '#e9c183' },
    { level: 3, name: '페이스트리', emoji: '🥐', color: '#dc9447' },
    { level: 4, name: '아티장 골드', emoji: '👑', color: '#f59e0b' },
  ],
};

export const SECRET_RECIPES: SecretRecipeDef[] = [
  {
    id: 'ethiopia_drip',
    name: '에티오피아 스페셜티',
    emoji: '☕',
    chain: 'coffee',
    requiredLevel: 2,
    coffeePriceBonus: 300,
    bakeryPriceBonus: 0,
    interestRateReduction: 0,
    discoveryReward: 35_000,
    description: '커피 전 메뉴 판매가 +₩300 영구 상승',
  },
  {
    id: 'artisan_baguette',
    name: '저온숙성 발효종',
    emoji: '🥖',
    chain: 'bakery',
    requiredLevel: 2,
    coffeePriceBonus: 0,
    bakeryPriceBonus: 300,
    interestRateReduction: 0,
    discoveryReward: 35_000,
    description: '빵 전 메뉴 판매가 +₩300 영구 상승',
  },
  {
    id: 'vienna_einspanner',
    name: '시그니처 아인슈페너',
    emoji: '🍨',
    chain: 'coffee',
    requiredLevel: 3,
    coffeePriceBonus: 500,
    bakeryPriceBonus: 0,
    interestRateReduction: 0,
    discoveryReward: 65_000,
    description: '커피 전 메뉴 판매가 +₩500 영구 상승',
  },
  {
    id: 'truffle_salt_bread',
    name: '고메 트러플 소금빵',
    emoji: '🥐',
    chain: 'bakery',
    requiredLevel: 3,
    coffeePriceBonus: 0,
    bakeryPriceBonus: 500,
    interestRateReduction: 0,
    discoveryReward: 65_000,
    description: '빵 전 메뉴 판매가 +₩500 영구 상승',
  },
  {
    id: 'gold_coldbrew',
    name: '마스터 골드 콜드브루',
    emoji: '🌟',
    chain: 'coffee',
    requiredLevel: 4,
    coffeePriceBonus: 800,
    bakeryPriceBonus: 0,
    interestRateReduction: 0.002,
    discoveryReward: 120_000,
    description: '커피 판매가 +₩800 & 일일 대출 이자율 -0.2%p!',
  },
  {
    id: 'tiramisu_croissant',
    name: '파리지앵 티라미수 크루아상',
    emoji: '👑',
    chain: 'bakery',
    requiredLevel: 4,
    coffeePriceBonus: 0,
    bakeryPriceBonus: 800,
    interestRateReduction: 0.002,
    discoveryReward: 120_000,
    description: '빵 판매가 +₩800 & 일일 대출 이자율 -0.2%p!',
  },
];

export const LV4_SHIP_REWARD = 30_000;

let tileSeq = 1;

export function createEmptyMergeBoard(): Array<MergeTile | null> {
  return Array.from({ length: MERGE_BOARD_SIZE }, () => null);
}

export function getRecipeBonuses(discovered: SecretRecipeId[]): {
  coffeePriceBonus: number;
  bakeryPriceBonus: number;
  interestRateReduction: number;
} {
  let coffeePriceBonus = 0;
  let bakeryPriceBonus = 0;
  let interestRateReduction = 0;

  for (const id of discovered) {
    const def = SECRET_RECIPES.find((r) => r.id === id);
    if (!def) continue;
    coffeePriceBonus += def.coffeePriceBonus;
    bakeryPriceBonus += def.bakeryPriceBonus;
    interestRateReduction += def.interestRateReduction;
  }

  return { coffeePriceBonus, bakeryPriceBonus, interestRateReduction };
}

export function getEffectiveInterestRate(state: GameState): number {
  const { interestRateReduction } = getRecipeBonuses(state.discoveredRecipes);
  return Math.max(0.005, Number((state.dailyInterestRate - interestRateReduction).toFixed(4)));
}

/**
 * Spawn a new Lv1 merge tile onto the first empty slot of the 4x4 board (costs 1 energy).
 */
export function spawnMergeTile(
  state: GameState,
  chain: MergeChainId,
): GameState {
  if (state.researchEnergy < 1) return state;
  const emptyIdx = state.mergeBoard.findIndex((cell) => cell === null);
  if (emptyIdx === -1) return state;

  const nextBoard = [...state.mergeBoard];
  nextBoard[emptyIdx] = {
    id: `tile_${Date.now()}_${tileSeq++}`,
    chain,
    level: 1,
  };

  return {
    ...state,
    researchEnergy: state.researchEnergy - 1,
    mergeBoard: nextBoard,
  };
}

/**
 * Convert 1 spare raw ingredient (beans or flour) into +2 research energy (Foodstars-inspired!).
 */
export function convertIngredientToEnergy(
  state: GameState,
  ingredientId: Extract<IngredientId, 'beans' | 'flour'>,
): GameState {
  if ((state.inventory[ingredientId] ?? 0) < 1) return state;
  return {
    ...state,
    inventory: {
      ...state.inventory,
      [ingredientId]: state.inventory[ingredientId] - 1,
    },
    researchEnergy: state.researchEnergy + 2,
  };
}

/**
 * Merge two identical tiles (same chain & level < 4) on the 4x4 board.
 * Automatically discovers matching Secret Recipes and awards discovery bonus cash!
 */
export function mergeBoardTiles(
  state: GameState,
  fromIdx: number,
  toIdx: number,
): { nextState: GameState; mergedLevel: number | null; newlyDiscovered: SecretRecipeDef | null } {
  if (fromIdx === toIdx) {
    return { nextState: state, mergedLevel: null, newlyDiscovered: null };
  }
  const source = state.mergeBoard[fromIdx];
  const target = state.mergeBoard[toIdx];

  if (!source || !target) {
    return { nextState: state, mergedLevel: null, newlyDiscovered: null };
  }
  if (source.chain !== target.chain || source.level !== target.level || source.level >= 4) {
    return { nextState: state, mergedLevel: null, newlyDiscovered: null };
  }

  const nextLevel = source.level + 1;
  const nextBoard = [...state.mergeBoard];
  nextBoard[fromIdx] = null;
  nextBoard[toIdx] = {
    id: `tile_${Date.now()}_${tileSeq++}`,
    chain: source.chain,
    level: nextLevel,
  };

  // Check if this unlocks a Secret Recipe in the Cookbook!
  const matchingRecipe = SECRET_RECIPES.find(
    (r) =>
      r.chain === source.chain &&
      r.requiredLevel === nextLevel &&
      !state.discoveredRecipes.includes(r.id),
  );

  const nextDiscovered = matchingRecipe
    ? [...state.discoveredRecipes, matchingRecipe.id]
    : state.discoveredRecipes;
  const rewardCash = matchingRecipe ? matchingRecipe.discoveryReward : 0;

  return {
    nextState: {
      ...state,
      cash: state.cash + rewardCash,
      mergeBoard: nextBoard,
      discoveredRecipes: nextDiscovered,
    },
    mergedLevel: nextLevel,
    newlyDiscovered: matchingRecipe ?? null,
  };
}

/**
 * Ship/sell a completed Lv4 master tile for bonus cash and free up its board slot!
 */
export function shipMasterTile(state: GameState, slotIdx: number): GameState {
  const tile = state.mergeBoard[slotIdx];
  if (!tile || tile.level < 4) return state;

  const nextBoard = [...state.mergeBoard];
  nextBoard[slotIdx] = null;

  return {
    ...state,
    cash: state.cash + LV4_SHIP_REWARD,
    mergeBoard: nextBoard,
  };
}
