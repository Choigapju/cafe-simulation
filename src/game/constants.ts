import {
  BreadId,
  BreadRecipe,
  CoffeeId,
  CoffeeRecipe,
  DifficultyConfig,
  DifficultyId,
  IngredientDef,
  IngredientId,
  Inventory,
} from './types';

export const DIFFICULTIES: Record<DifficultyId, DifficultyConfig> = {
  speed: {
    id: 'speed',
    name: '스피드 체험',
    subtitle: '대출 100만원 · 빠른 완납 체험 (약 4~6일)',
    initialDebt: 1_000_000,
    debtLimit: 1_500_000,
    dailyInterestRate: 0.025,
    initialCash: 160_000,
    dayDurationSec: 75,
  },
  standard: {
    id: 'standard',
    name: '표준 창업',
    subtitle: '대출 300만원 · 밸런스 경영 (약 10~14일)',
    initialDebt: 3_000_000,
    debtLimit: 4_200_000,
    dailyInterestRate: 0.025,
    initialCash: 220_000,
    dayDurationSec: 85,
  },
  hardcore: {
    id: 'hardcore',
    name: '고금리 영끌',
    subtitle: '대출 500만원 · 연일 숨막히는 이자 3.5%',
    initialDebt: 5_000_000,
    debtLimit: 6_500_000,
    dailyInterestRate: 0.035,
    initialCash: 280_000,
    dayDurationSec: 90,
  },
};

export const INITIAL_INVENTORY: Inventory = {
  beans: 14,
  milk: 10,
  syrup: 8,
  flour: 10,
  butter: 8,
  choco: 6,
};

export const INGREDIENTS: Record<IngredientId, IngredientDef> = {
  beans: {
    id: 'beans',
    name: '스페셜티 원두',
    category: 'coffee',
    unitLabel: '샷',
    packSize: 10,
    packPrice: 12_000,
    emoji: '🫘',
  },
  milk: {
    id: 'milk',
    name: '신선한 우유',
    category: 'coffee',
    unitLabel: '잔',
    packSize: 8,
    packPrice: 8_000,
    emoji: '🥛',
  },
  syrup: {
    id: 'syrup',
    name: '바닐라 시럽',
    category: 'coffee',
    unitLabel: '펌프',
    packSize: 8,
    packPrice: 7_000,
    emoji: '🍯',
  },
  flour: {
    id: 'flour',
    name: '유기농 밀가루',
    category: 'bakery',
    unitLabel: '회',
    packSize: 10,
    packPrice: 9_000,
    emoji: '🌾',
  },
  butter: {
    id: 'butter',
    name: '발효 버터',
    category: 'bakery',
    unitLabel: '회',
    packSize: 8,
    packPrice: 10_000,
    emoji: '🧈',
  },
  choco: {
    id: 'choco',
    name: '벨기에 초콜릿',
    category: 'bakery',
    unitLabel: '회',
    packSize: 6,
    packPrice: 9_000,
    emoji: '🍫',
  },
};

export const INGREDIENT_LIST: IngredientDef[] = Object.values(INGREDIENTS);

export const COFFEE_RECIPES: Record<CoffeeId, CoffeeRecipe> = {
  hot_americano: {
    id: 'hot_americano',
    name: '따뜻한 아메리카노',
    shortName: 'HOT 아메',
    temp: 'hot',
    needsWater: true,
    needsMilk: false,
    needsSyrup: false,
    price: 4_500,
    ingredients: { beans: 1 },
  },
  ice_americano: {
    id: 'ice_americano',
    name: '아이스 아메리카노',
    shortName: 'ICE 아메',
    temp: 'ice',
    needsWater: true,
    needsMilk: false,
    needsSyrup: false,
    price: 4_800,
    ingredients: { beans: 1 },
  },
  caffe_latte: {
    id: 'caffe_latte',
    name: '카페 라떼',
    shortName: 'HOT 라떼',
    temp: 'hot',
    needsWater: false,
    needsMilk: true,
    needsSyrup: false,
    price: 5_500,
    ingredients: { beans: 1, milk: 1 },
  },
  ice_latte: {
    id: 'ice_latte',
    name: '아이스 카페 라떼',
    shortName: 'ICE 라떼',
    temp: 'ice',
    needsWater: false,
    needsMilk: true,
    needsSyrup: false,
    price: 5_800,
    ingredients: { beans: 1, milk: 1 },
  },
  vanilla_latte: {
    id: 'vanilla_latte',
    name: '바닐라 라떼',
    shortName: 'HOT 바닐라',
    temp: 'hot',
    needsWater: false,
    needsMilk: true,
    needsSyrup: true,
    price: 6_200,
    ingredients: { beans: 1, milk: 1, syrup: 1 },
  },
  ice_vanilla_latte: {
    id: 'ice_vanilla_latte',
    name: '아이스 바닐라 라떼',
    shortName: 'ICE 바닐라',
    temp: 'ice',
    needsWater: false,
    needsMilk: true,
    needsSyrup: true,
    price: 6_500,
    ingredients: { beans: 1, milk: 1, syrup: 1 },
  },
};

export const COFFEE_LIST: CoffeeRecipe[] = Object.values(COFFEE_RECIPES);

export const BREAD_RECIPES: Record<BreadId, BreadRecipe> = {
  croissant: {
    id: 'croissant',
    name: '버터 크루아상',
    shortName: '크루아상',
    price: 4_500,
    bakeSeconds: 6.0,
    burnGraceSeconds: 9.0,
    ingredients: { flour: 1, butter: 1 },
    color: '#d98c3f',
  },
  salt_bread: {
    id: 'salt_bread',
    name: '소금빵',
    shortName: '소금빵',
    price: 4_000,
    bakeSeconds: 5.0,
    burnGraceSeconds: 9.5,
    ingredients: { flour: 1, butter: 1 },
    color: '#e0a458',
  },
  choco_muffin: {
    id: 'choco_muffin',
    name: '초코 머핀',
    shortName: '초코머핀',
    price: 5_000,
    bakeSeconds: 7.0,
    burnGraceSeconds: 8.5,
    ingredients: { flour: 1, choco: 1 },
    color: '#6b4226',
  },
};

export const BREAD_LIST: BreadRecipe[] = Object.values(BREAD_RECIPES);

export interface UpgradeDef {
  key: 'espressoLevel' | 'ovenLevel' | 'interiorLevel';
  name: string;
  emoji: string;
  maxLevel: number;
  prices: [number, number]; // cost for Lv2, Lv3
  descriptions: [string, string, string];
}

export const UPGRADE_DEFS: UpgradeDef[] = [
  {
    key: 'espressoLevel',
    name: '에스프레소 머신',
    emoji: '☕',
    maxLevel: 3,
    prices: [180_000, 360_000],
    descriptions: [
      '기본 머신 (추출 2.2초)',
      '듀얼 보일러 (추출 1.6초 · 골든 크레마 팁 +50%)',
      '하이엔드 머신 (추출 1.2초 · 골든 크레마 팁 2배)',
    ],
  },
  {
    key: 'ovenLevel',
    name: '베이커리 데크 오븐',
    emoji: '🥐',
    maxLevel: 3,
    prices: [200_000, 400_000],
    descriptions: [
      '2구 기본 오븐 (진열대 6칸)',
      '3구 컨벡션 오븐 (슬롯 +1 · 굽기 15% 단축)',
      '스팀 데크 오븐 (3구 · 굽기 30% 단축 · 타기 여유 +4초)',
    ],
  },
  {
    key: 'interiorLevel',
    name: '매장 인테리어 & BGM',
    emoji: '🪴',
    maxLevel: 3,
    prices: [160_000, 320_000],
    descriptions: [
      '아담한 동네 카페 (기본 손님 인내심)',
      '감성 우드톤 (손님 인내심 +20% · 기본 팁 +₩300)',
      '핫플 베이커리 (손님 인내심 +40% · 기본 팁 +₩700)',
    ],
  },
];

export const MAX_DISPLAY_BREADS = 6;
export const MAX_CUSTOMERS = 3;
export const SAVE_STORAGE_KEY = 'debt_free_bakery_cafe_v1';
