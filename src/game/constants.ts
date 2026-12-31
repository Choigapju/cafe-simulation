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
  StaffDef,
  StaffRoleId,
  StaffState,
} from './types';

export const DIFFICULTIES: Record<DifficultyId, DifficultyConfig> = {
  speed: {
    id: 'speed',
    name: '스피드 체험',
    subtitle: '대출 100만원 · 쾌적한 완납 체험 (약 4~6일)',
    initialDebt: 1_000_000,
    debtLimit: 1_600_000,
    dailyInterestRate: 0.018,
    initialCash: 200_000,
    dayDurationSec: 75,
  },
  standard: {
    id: 'standard',
    name: '표준 창업',
    subtitle: '대출 300만원 · 알바 고용으로 성장하는 밸런스 경영',
    initialDebt: 3_000_000,
    debtLimit: 4_500_000,
    dailyInterestRate: 0.018,
    initialCash: 260_000,
    dayDurationSec: 90,
  },
  hardcore: {
    id: 'hardcore',
    name: '고금리 영끌',
    subtitle: '대출 500만원 · 2.8% 고금리 압박 챌린지',
    initialDebt: 5_000_000,
    debtLimit: 7_000_000,
    dailyInterestRate: 0.028,
    initialCash: 350_000,
    dayDurationSec: 95,
  },
};

export const INITIAL_INVENTORY: Inventory = {
  beans: 18,
  milk: 12,
  syrup: 10,
  flour: 14,
  butter: 10,
  choco: 8,
};

export const INITIAL_STAFF: StaffState = {
  baker: { level: 0, active: true },
  barista: { level: 0, active: true },
  promoter: { level: 0, active: true },
};

export const STAFF_DEFS: Record<StaffRoleId, StaffDef> = {
  baker: {
    id: 'baker',
    name: '민지',
    roleTitle: '제빵 알바',
    emoji: '👩‍🍳',
    hireCost: 140_000,
    upgradeCost: 240_000,
    dailyWages: [18_000, 28_000],
    trafficBonus: [0.22, 0.38],
    descriptions: [
      '손님 주문 확인 후 필요한 빵만 자동 제빵·진열 (재료 낭비 ZERO!) + 선착순 자동 서빙 · 유입 +22%',
      '초고속 주문 맞춤 제빵 + 오븐 효율 상승 + 선착순 자동 서빙 · 유입 +38%',
    ],
  },
  barista: {
    id: 'barista',
    name: '현우',
    roleTitle: '바리스타 알바',
    emoji: '👨‍🍳',
    hireCost: 160_000,
    upgradeCost: 280_000,
    dailyWages: [22_000, 34_000],
    trafficBonus: [0.25, 0.42],
    descriptions: [
      '5.5초마다 먼저 온 손님 순서로 커피·세트 자동 제조 & 서빙 · 유입 +25%',
      '3.5초마다 선착순 자동 서빙 + 50% 확률 골든 크레마 팁! · 유입 +42%',
    ],
  },
  promoter: {
    id: 'promoter',
    name: '소라',
    roleTitle: '홀 매니저 & 홍보',
    emoji: '🛎️',
    hireCost: 150_000,
    upgradeCost: 260_000,
    dailyWages: [20_000, 30_000],
    trafficBonus: [0.35, 0.55],
    descriptions: [
      '최대 동시 손님 4명 확장 · 선착순 고속 자동 서빙 + 팁 +₩400 · 유입 +35%',
      '손님 4명 + 최속 자동 서빙 + 팁 +₩800 + 인내심 보너스 · 유입 +55%',
    ],
  },
};

export const STAFF_LIST: StaffDef[] = Object.values(STAFF_DEFS);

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
    price: 4_800,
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
    price: 5_200,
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
    price: 5_800,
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
    price: 6_200,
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
    price: 6_500,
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
    price: 6_800,
    ingredients: { beans: 1, milk: 1, syrup: 1 },
  },
};

export const COFFEE_LIST: CoffeeRecipe[] = Object.values(COFFEE_RECIPES);

export const BREAD_RECIPES: Record<BreadId, BreadRecipe> = {
  croissant: {
    id: 'croissant',
    name: '버터 크루아상',
    shortName: '크루아상',
    price: 4_800,
    bakeSeconds: 5.5,
    burnGraceSeconds: 9.5,
    ingredients: { flour: 1, butter: 1 },
    color: '#d98c3f',
  },
  salt_bread: {
    id: 'salt_bread',
    name: '소금빵',
    shortName: '소금빵',
    price: 4_500,
    bakeSeconds: 4.6,
    burnGraceSeconds: 10.0,
    ingredients: { flour: 1, butter: 1 },
    color: '#e0a458',
  },
  choco_muffin: {
    id: 'choco_muffin',
    name: '초코 머핀',
    shortName: '초코머핀',
    price: 5_400,
    bakeSeconds: 6.4,
    burnGraceSeconds: 9.0,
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
export const BASE_MAX_CUSTOMERS = 3;
export const MAX_CUSTOMERS_WITH_PROMOTER = 4;
export const SAVE_STORAGE_KEY = 'debt_free_bakery_cafe_v1';
