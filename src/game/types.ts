export type DifficultyId = 'speed' | 'standard' | 'hardcore';

export type IngredientId = 'beans' | 'milk' | 'syrup' | 'flour' | 'butter' | 'choco';

export type CoffeeId =
  | 'hot_americano'
  | 'ice_americano'
  | 'caffe_latte'
  | 'ice_latte'
  | 'vanilla_latte'
  | 'ice_vanilla_latte';

export type BreadId = 'croissant' | 'salt_bread' | 'choco_muffin';

export type CupTemp = 'hot' | 'ice';

export type ScreenPhase =
  | 'title'
  | 'day_active'
  | 'day_settlement'
  | 'eod_market'
  | 'victory'
  | 'bankrupt';

export type BankruptcyReason = 'interest_default' | 'debt_limit_exceeded';

export type Inventory = Record<IngredientId, number>;

export interface DifficultyConfig {
  id: DifficultyId;
  name: string;
  subtitle: string;
  initialDebt: number;
  debtLimit: number;
  dailyInterestRate: number;
  initialCash: number;
  dayDurationSec: number;
}

export interface IngredientDef {
  id: IngredientId;
  name: string;
  category: 'coffee' | 'bakery';
  unitLabel: string;
  packSize: number;
  packPrice: number;
  emoji: string;
}

export interface CoffeeRecipe {
  id: CoffeeId;
  name: string;
  shortName: string;
  temp: CupTemp;
  needsWater: boolean;
  needsMilk: boolean;
  needsSyrup: boolean;
  price: number;
  ingredients: Partial<Record<IngredientId, number>>;
}

export interface BreadRecipe {
  id: BreadId;
  name: string;
  shortName: string;
  price: number;
  bakeSeconds: number;
  burnGraceSeconds: number;
  ingredients: Partial<Record<IngredientId, number>>;
  color: string;
}

export interface CupBuilderState {
  temp: CupTemp | null;
  espressoState: 'none' | 'pulling' | 'done';
  espressoProgress: number; // 0 to 100
  espressoPerfect: boolean;
  hasWater: boolean;
  hasMilk: boolean;
  hasSyrup: boolean;
}

export interface OvenSlot {
  id: number;
  breadId: BreadId | null;
  status: 'empty' | 'baking' | 'ready' | 'burnt';
  progress: number; // 0..100 while baking
  readyElapsed: number; // seconds elapsed while ready
  burnGrace: number; // seconds before burning
}

export interface ServingTray {
  coffeeId: CoffeeId | null;
  coffeePerfect: boolean;
  breadId: BreadId | null;
}

export interface CustomerOrder {
  id: string;
  arrivalOrder: number;
  slotIndex: number;
  archetypeId: string;
  name: string;
  dialogue: string;
  coffeeId: CoffeeId | null;
  breadId: BreadId | null;
  patience: number; // 0..100
  maxPatienceSec: number;
  mood: 'happy' | 'neutral' | 'impatient' | 'angry' | 'served';
  feedback?: string;
}

export interface DaySummary {
  day: number;
  coffeeRevenue: number;
  bakeryRevenue: number;
  tips: number;
  servedCount: number;
  autoServedCount: number;
  missedCount: number;
  burntCount: number;
  maxCombo: number;
  interestDue: number;
  interestPaid: boolean;
  wagesPaid: number;
}

export type MergeChainId = 'coffee' | 'bakery';

export interface MergeTile {
  id: string;
  chain: MergeChainId;
  level: number; // 1..4
}

export type SecretRecipeId =
  | 'ethiopia_drip'
  | 'artisan_baguette'
  | 'vienna_einspanner'
  | 'truffle_salt_bread'
  | 'gold_coldbrew'
  | 'tiramisu_croissant';

export interface SecretRecipeDef {
  id: SecretRecipeId;
  name: string;
  emoji: string;
  chain: MergeChainId;
  requiredLevel: number;
  coffeePriceBonus: number;
  bakeryPriceBonus: number;
  interestRateReduction: number; // e.g. 0.002 = -0.2%p
  discoveryReward: number;
  description: string;
}

export type MissionMetric =
  | 'served'
  | 'bread_sold'
  | 'ice_sold'
  | 'golden_crema'
  | 'max_combo'
  | 'delivery_completed';

export interface DailyMission {
  id: string;
  title: string;
  metric: MissionMetric;
  target: number;
  progress: number;
  rewardCash: number;
  claimed: boolean;
}

export interface DeliveryOrder {
  id: string;
  clientName: string;
  coffeeId: CoffeeId;
  coffeeRequired: number;
  coffeePacked: number;
  breadId: BreadId;
  breadRequired: number;
  breadPacked: number;
  rewardCash: number;
  timeLeftSec: number;
  maxTimeSec: number;
}
export interface UpgradesState {
  espressoLevel: number; // 1..3
  ovenLevel: number; // 1..3
  interiorLevel: number; // 1..3
}

export type StaffRoleId = 'baker' | 'barista' | 'promoter';

export interface StaffMemberState {
  level: number; // 0 = not hired, 1 = hired, 2 = skilled
  active: boolean; // can toggle day off to save daily wage
}

export type StaffState = Record<StaffRoleId, StaffMemberState>;

export interface StaffDef {
  id: StaffRoleId;
  name: string;
  roleTitle: string;
  emoji: string;
  hireCost: number;
  upgradeCosts: [number, number]; // Lv1->Lv2, Lv2->Lv3 (additional hire!)
  dailyWages: [number, number, number]; // Lv1, Lv2, Lv3
  trafficBonus: [number, number, number]; // Lv1, Lv2, Lv3
  descriptions: [string, string, string]; // Lv1, Lv2, Lv3
}

export interface LifetimeStats {
  totalRevenue: number;
  totalTips: number;
  totalInterestPaid: number;
  totalServed: number;
  totalMissed: number;
  totalBaked: number;
  totalBurnt: number;
  peakDebt: number;
}

export interface GameState {
  difficulty: DifficultyId;
  phase: ScreenPhase;
  day: number;
  cash: number;
  debt: number;
  initialDebt: number;
  debtLimit: number;
  dailyInterestRate: number;
  inventory: Inventory;
  upgrades: UpgradesState;
  staff: StaffState;
  mergeBoard: Array<MergeTile | null>; // 16 slots (4x4)
  researchEnergy: number;
  discoveredRecipes: SecretRecipeId[];
  lastDaySummary: DaySummary | null;
  bankruptcyReason: BankruptcyReason | null;
  stats: LifetimeStats;
}
