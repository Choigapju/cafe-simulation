import { BREAD_LIST, COFFEE_LIST } from './constants';
import { DailyMission, DeliveryOrder } from './types';

const DELIVERY_CLIENTS = [
  '강남 스타트업 오피스',
  '옆동네 디자인 스튜디오',
  '동네 북카페 모임',
  '병원 간호팀 간식',
  '대학교 동아리방',
];

let deliverySeq = 1;

/**
 * Generate 3 fresh Daily Missions scaled gently to current day & active staff.
 */
export function generateDailyMissions(day: number, activeStaffCount: number): DailyMission[] {
  const serveTarget = 8 + Math.min(12, (day - 1) * 2 + activeStaffCount * 3);
  const breadTarget = 3 + Math.min(6, Math.floor(day / 2) + activeStaffCount);
  const thirdVariant = day % 3;

  const mission3: DailyMission =
    thirdVariant === 0
      ? {
          id: `m_${day}_3`,
          title: '배달 주문 1건 완료하기',
          metric: 'delivery_completed',
          target: 1,
          progress: 0,
          rewardCash: 40_000,
          claimed: false,
        }
      : thirdVariant === 1
        ? {
            id: `m_${day}_3`,
            title: '연속 콤보 4회 달성하기',
            metric: 'max_combo',
            target: 4,
            progress: 0,
            rewardCash: 35_000,
            claimed: false,
          }
        : {
            id: `m_${day}_3`,
            title: '골든 크레마 2회 성공하기',
            metric: 'golden_crema',
            target: 2,
            progress: 0,
            rewardCash: 38_000,
            claimed: false,
          };

  return [
    {
      id: `m_${day}_1`,
      title: `손님 ${serveTarget}명 서빙하기`,
      metric: 'served',
      target: serveTarget,
      progress: 0,
      rewardCash: 30_000 + activeStaffCount * 8_000,
      claimed: false,
    },
    {
      id: `m_${day}_2`,
      title: `갓 구운 빵 ${breadTarget}개 판매하기`,
      metric: 'bread_sold',
      target: breadTarget,
      progress: 0,
      rewardCash: 28_000 + activeStaffCount * 6_000,
      claimed: false,
    },
    mission3,
  ];
}

export function generateDeliveryOrder(day: number): DeliveryOrder {
  const coffee = COFFEE_LIST[Math.floor(Math.random() * COFFEE_LIST.length)];
  const bread = BREAD_LIST[Math.floor(Math.random() * BREAD_LIST.length)];
  const clientName = DELIVERY_CLIENTS[Math.floor(Math.random() * DELIVERY_CLIENTS.length)];

  const coffeeRequired = day >= 4 ? 2 : 1;
  const breadRequired = day >= 3 ? 2 : 1;

  // High-value group delivery payout (~1.75x normal menu value!)
  const baseValue = coffee.price * coffeeRequired + bread.price * breadRequired;
  const rewardCash = Math.round((baseValue * 1.75) / 1000) * 1000;
  const maxTimeSec = 36 + (coffeeRequired + breadRequired) * 4;

  return {
    id: `deliv_${deliverySeq++}`,
    clientName,
    coffeeId: coffee.id,
    coffeeRequired,
    coffeePacked: 0,
    breadId: bread.id,
    breadRequired,
    breadPacked: 0,
    rewardCash,
    timeLeftSec: maxTimeSec,
    maxTimeSec,
  };
}

export function isDeliveryComplete(order: DeliveryOrder): boolean {
  return (
    order.coffeePacked >= order.coffeeRequired &&
    order.breadPacked >= order.breadRequired
  );
}
