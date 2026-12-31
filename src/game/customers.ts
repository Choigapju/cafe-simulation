import { BREAD_LIST, COFFEE_LIST } from './constants';
import { getPatienceMultiplier } from './economy';
import { BreadId, CoffeeId, CustomerOrder } from './types';

export interface CustomerArchetype {
  id: string;
  name: string;
  skin: string;
  hair: string;
  shirt: string;
  accessory?: 'glasses' | 'beret' | 'headphones' | 'scarf';
  basePatienceSec: number;
  greetings: string[];
}

export const CUSTOMER_ARCHETYPES: CustomerArchetype[] = [
  {
    id: 'office',
    name: '김대리',
    skin: '#f6d5b8',
    hair: '#2c2420',
    shirt: '#3c5a77',
    accessory: 'glasses',
    basePatienceSec: 32,
    greetings: ['회의 전 카페인 급해요!', '오늘도 야근 각이에요...', '빠르게 부탁드려요!'],
  },
  {
    id: 'student',
    name: '지민',
    skin: '#fde2c8',
    hair: '#5c3c28',
    shirt: '#d96b6b',
    accessory: 'headphones',
    basePatienceSec: 38,
    greetings: ['공부하면서 먹을 거예요!', '여기 빵 냄새 최고예요~', '달달한 게 당기네요!'],
  },
  {
    id: 'bakery_lover',
    name: '빵순이 수진',
    skin: '#f8d9c0',
    hair: '#8a4f2d',
    shirt: '#e3a857',
    accessory: 'beret',
    basePatienceSec: 36,
    greetings: ['갓 구운 빵 있나요?', '냄새에 이끌려 들어왔어요!', '커피랑 빵 조합 못 참죠~'],
  },
  {
    id: 'freelancer',
    name: '도현',
    skin: '#efd0b5',
    hair: '#1f1f24',
    shirt: '#4e7a5b',
    basePatienceSec: 40,
    greetings: ['작업하기 좋은 분위기네요.', '천천히 내려주셔도 돼요.', '오늘의 커피 한 잔 할게요.'],
  },
  {
    id: 'grandma',
    name: '단골 할머니',
    skin: '#f3d1b7',
    hair: '#c8c6c4',
    shirt: '#8b5e83',
    accessory: 'scarf',
    basePatienceSec: 44,
    greetings: ['사장님 화이팅이에요~', '고소한 냄새가 아주 좋구나!', '따뜻하게 부탁해요~'],
  },
  {
    id: 'blogger',
    name: '디저트 유튜버',
    skin: '#fae0cb',
    hair: '#b05d4f',
    shirt: '#d47c9e',
    accessory: 'beret',
    basePatienceSec: 30,
    greetings: ['비주얼 좋으면 리뷰 올릴게요!', '인스타 핫플 될 것 같아요!', '세트로 주문할게요!'],
  },
];

let orderSeq = 1;

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function generateCustomerOrder(
  slotIndex: number,
  day: number,
  interiorLevel: number,
  promoterLevel = 0,
): CustomerOrder {
  const archetype = pickRandom(CUSTOMER_ARCHETYPES);
  const roll = Math.random();

  // Higher combo order ratio makes revenue more rewarding!
  const comboChance = Math.min(0.72, 0.52 + (day - 1) * 0.04);
  const breadOnlyChance = 0.16;

  let coffeeId: CoffeeId | null = null;
  let breadId: BreadId | null = null;

  if (roll < comboChance) {
    coffeeId = pickRandom(COFFEE_LIST).id;
    breadId = pickRandom(BREAD_LIST).id;
  } else if (roll < comboChance + breadOnlyChance) {
    breadId = pickRandom(BREAD_LIST).id;
  } else {
    coffeeId = pickRandom(COFFEE_LIST).id;
  }

  // Slight patience tightening on later days, offset by interior upgrades & promoter
  const dayFactor = Math.max(0.82, 1 - (day - 1) * 0.015);
  const promoterBonus = promoterLevel >= 2 ? 1.25 : promoterLevel === 1 ? 1.1 : 1.0;
  const maxPatienceSec = Math.round(
    archetype.basePatienceSec *
      dayFactor *
      getPatienceMultiplier(interiorLevel) *
      promoterBonus,
  );

  const arrivalOrder = orderSeq++;
  return {
    id: `cust_${arrivalOrder}`,
    arrivalOrder,
    slotIndex,
    archetypeId: archetype.id,
    name: archetype.name,
    dialogue: pickRandom(archetype.greetings),
    coffeeId,
    breadId,
    patience: 100,
    maxPatienceSec,
    mood: 'happy',
  };
}
