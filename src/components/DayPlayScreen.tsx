import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bike,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Clock,
  FastForward,
  Flame,
  Home,
  Pause,
  Play,
  Sparkles,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  BREAD_LIST,
  BREAD_RECIPES,
  COFFEE_LIST,
  COFFEE_RECIPES,
  DIFFICULTIES,
  STAFF_DEFS,
} from '../game/constants';
import {
  calculateDailyInterest,
  calculateDailyStaffWages,
  consumeIngredients,
  formatWon,
  formatWonCompact,
  getActiveStaffCount,
  getBakeSpeedMultiplier,
  getBaristaMachineSpeedMultiplier,
  getBurnGraceBonus,
  getCafeRenovationStage,
  getCustomerTrafficMultiplier,
  getEspressoDurationMs,
  getGoldenTipBonus,
  getInteriorTipBonus,
  getMaxCustomers,
  getMaxDisplayBreads,
  getOvenSlotCount,
  getPromoterTipBonus,
  hasIngredients,
  resolveCupRecipe,
} from '../game/economy';
import { generateCustomerOrder } from '../game/customers';
import { getEffectiveInterestRate, getRecipeBonuses } from '../game/mergeLab';
import {
  generateDailyMissions,
  generateDeliveryOrder,
  isDeliveryComplete,
} from '../game/missions';
import {
  findNextAutoServeCandidate,
  findNextBaristaTarget,
  pickBreadForAutoBaker,
  stepOvensTick,
} from '../game/simulation';
import { sound } from '../game/sound';
import {
  BreadId,
  CupBuilderState,
  CupTemp,
  CustomerOrder,
  DailyMission,
  DeliveryOrder,
  GameState,
  Inventory,
  MissionMetric,
  OvenSlot,
} from '../game/types';
import { BreadSvg, CoffeeCupSvg, CustomerAvatar, MiniCoffeeBadgeSvg } from './CafeArt';

interface FloatingToast {
  id: number;
  text: string;
  subtext?: string;
  kind: 'cash' | 'tip' | 'warn';
}

const EMPTY_CUP: CupBuilderState = {
  temp: null,
  espressoState: 'none',
  espressoProgress: 0,
  espressoPerfect: false,
  hasWater: false,
  hasMilk: false,
  hasSyrup: false,
};

// Isometric counter chair anchor positions (kept clear of top HUD & side badges!)
const SEAT_POSITIONS: Array<{ left: string; top: string }> = [
  { left: '44%', top: '55%' },
  { left: '64%', top: '50%' },
  { left: '83%', top: '46%' },
  { left: '22%', top: '58%' },
  { left: '53%', top: '74%' },
];

interface DayPlayScreenProps {
  game: GameState;
  muted: boolean;
  onToggleMute: () => void;
  onFinishDay: (
    dayStats: {
      coffeeRevenue: number;
      bakeryRevenue: number;
      tips: number;
      servedCount: number;
      autoServedCount: number;
      missedCount: number;
      bakedCount: number;
      burntCount: number;
      maxCombo: number;
    },
    endCash: number,
    endInventory: Inventory,
  ) => void;
}

export const DayPlayScreen: React.FC<DayPlayScreenProps> = ({
  game,
  muted,
  onToggleMute,
  onFinishDay,
}) => {
  const difficultyCfg = DIFFICULTIES[game.difficulty];
  const dayDuration = difficultyCfg.dayDurationSec;
  const effectiveInterestRate = getEffectiveInterestRate(game);
  const dailyInterest = calculateDailyInterest(game.debt, effectiveInterestRate);
  const recipeBonuses = useMemo(
    () => getRecipeBonuses(game.discoveredRecipes),
    [game.discoveredRecipes],
  );
  const dailyWages = calculateDailyStaffWages(game.staff);
  const activeStaffCount = getActiveStaffCount(game.staff);
  const maxCustomers = getMaxCustomers(game.staff, game.upgrades.interiorLevel);
  const maxDisplayBreads = getMaxDisplayBreads(game.upgrades.ovenLevel);
  const trafficMultiplier = getCustomerTrafficMultiplier(game.staff);
  const stageInfo = useMemo(() => getCafeRenovationStage(game), [game]);

  const bakerActive = game.staff.baker.level > 0 && game.staff.baker.active;
  const bakerLevel = bakerActive ? game.staff.baker.level : 0;
  const baristaActive = game.staff.barista.level > 0 && game.staff.barista.active;
  const baristaLevel = baristaActive ? game.staff.barista.level : 0;
  const promoterActive = game.staff.promoter.level > 0 && game.staff.promoter.active;
  const promoterLevel = promoterActive ? game.staff.promoter.level : 0;

  const [elapsedSec, setElapsedSec] = useState(0);
  const [paused, setPaused] = useState(false);
  const [showRecipes, setShowRecipes] = useState(false);
  const [showMissions, setShowMissions] = useState(false);
  const [cash, setCash] = useState(game.cash);
  const [inventory, setInventory] = useState<Inventory>({ ...game.inventory });

  const [missions, setMissions] = useState<DailyMission[]>(() =>
    generateDailyMissions(game.day, activeStaffCount),
  );
  const [delivery, setDelivery] = useState<DeliveryOrder | null>(null);

  const [customers, setCustomers] = useState<CustomerOrder[]>([]);
  const [cup, setCup] = useState<CupBuilderState>(EMPTY_CUP);
  const [displayBreads, setDisplayBreads] = useState<BreadId[]>([]);
  const [selectedBreadIdx, setSelectedBreadIdx] = useState<number | null>(null);
  const [baristaProgress, setBaristaProgress] = useState(0);

  const ovenCount = getOvenSlotCount(game.upgrades.ovenLevel);
  const [ovens, setOvens] = useState<OvenSlot[]>(() =>
    Array.from({ length: ovenCount }, (_, idx) => ({
      id: idx,
      breadId: null,
      status: 'empty',
      progress: 0,
      readyElapsed: 0,
      burnGrace: 9.5,
    })),
  );

  const [combo, setCombo] = useState(0);
  const [toasts, setToasts] = useState<FloatingToast[]>([]);

  const statsRef = useRef({
    coffeeRevenue: 0,
    bakeryRevenue: 0,
    tips: 0,
    servedCount: 0,
    autoServedCount: 0,
    missedCount: 0,
    bakedCount: 0,
    burntCount: 0,
    maxCombo: 0,
  });
  const finishedRef = useRef(false);
  const spawnCooldownRef = useRef(0.6);
  const elapsedRef = useRef(0);
  const toastSeqRef = useRef(1);

  // Refs synced with latest state for deterministic staff automation inside the tick
  const cashRef = useRef(cash);
  const invRef = useRef(inventory);
  const customersRef = useRef(customers);
  const displayRef = useRef(displayBreads);
  const ovensRef = useRef(ovens);
  const cupRef = useRef(cup);
  const comboRef = useRef(combo);
  const missionsRef = useRef(missions);
  const deliveryRef = useRef(delivery);
  const deliveryTriggersRef = useRef({ first: false, second: false });
  const rushAnnouncedRef = useRef(false);
  cashRef.current = cash;
  invRef.current = inventory;
  customersRef.current = customers;
  displayRef.current = displayBreads;
  ovensRef.current = ovens;
  cupRef.current = cup;
  comboRef.current = combo;
  missionsRef.current = missions;
  deliveryRef.current = delivery;

  // Staff timers
  const bakerCooldownRef = useRef(0.5);
  const baristaElapsedRef = useRef(0);
  const autoServeCooldownRef = useRef(0.45);

  const pushToast = useCallback(
    (text: string, kind: FloatingToast['kind'], subtext?: string) => {
      const id = toastSeqRef.current++;
      setToasts((prev) => [...prev.slice(-2), { id, text, subtext, kind }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 1700);
    },
    [],
  );

  const updateMissionProgress = useCallback(
    (metric: MissionMetric, amount: number, mode: 'add' | 'max' = 'add') => {
      let justCompleted: DailyMission | null = null;
      const next = missionsRef.current.map((m) => {
        if (m.metric !== metric) return m;
        const nextProg =
          mode === 'max' ? Math.max(m.progress, amount) : m.progress + amount;
        if (m.progress < m.target && nextProg >= m.target) {
          justCompleted = { ...m, progress: nextProg };
        }
        return { ...m, progress: Math.min(m.target, nextProg) };
      });
      missionsRef.current = next;
      setMissions(next);
      if (justCompleted) {
        const doneMission = justCompleted as DailyMission;
        sound.playPerfect();
        pushToast(`📋 미션 달성!`, 'tip', `${doneMission.title} (보상 받기)`);
      }
    },
    [pushToast],
  );

  const handleClaimMission = (missionId: string) => {
    const target = missionsRef.current.find((m) => m.id === missionId);
    if (!target || target.claimed || target.progress < target.target) return;
    const next = missionsRef.current.map((m) =>
      m.id === missionId ? { ...m, claimed: true } : m,
    );
    missionsRef.current = next;
    setMissions(next);
    cashRef.current += target.rewardCash;
    setCash(cashRef.current);
    statsRef.current.tips += target.rewardCash;
    sound.playCash();
    pushToast(`+${formatWon(target.rewardCash)}`, 'cash', '일일 미션 보상 수령!');
  };

  const resolvedCoffeeId = useMemo(() => resolveCupRecipe(cup), [cup]);
  const selectedBreadId =
    selectedBreadIdx !== null && displayBreads[selectedBreadIdx]
      ? displayBreads[selectedBreadIdx]
      : null;

  const triggerDayEnd = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    // Auto-claim any completed but unclaimed daily mission rewards before interest check!
    let autoBonus = 0;
    for (const m of missionsRef.current) {
      if (!m.claimed && m.progress >= m.target) {
        autoBonus += m.rewardCash;
      }
    }
    if (autoBonus > 0) {
      cashRef.current += autoBonus;
      statsRef.current.tips += autoBonus;
    }
    onFinishDay({ ...statsRef.current }, cashRef.current, { ...invRef.current });
  }, [onFinishDay]);

  // Main 100ms simulation + staff automation tick
  useEffect(() => {
    if (paused || showRecipes || showMissions) return;

    const espressoMs = getEspressoDurationMs(game.upgrades.espressoLevel);
    const bakeSpeed =
      getBakeSpeedMultiplier(game.upgrades.ovenLevel) *
      (bakerLevel >= 3 ? 1.32 : bakerLevel >= 2 ? 1.18 : 1);
    const burnBonus = getBurnGraceBonus(game.upgrades.ovenLevel);
    const baseBaristaSec = baristaLevel >= 3 ? 2.1 : baristaLevel >= 2 ? 3.4 : 5.2;
    const baristaCycleSec =
      baseBaristaSec / getBaristaMachineSpeedMultiplier(game.upgrades.espressoLevel);
    const bakerCycleSec = bakerLevel >= 3 ? 0.45 : bakerLevel >= 2 ? 0.65 : 1.0;
    const autoServeCycleSec =
      promoterLevel >= 3 ? 0.22 : promoterLevel >= 2 ? 0.3 : promoterLevel === 1 ? 0.45 : 0.6;

    const interval = window.setInterval(() => {
      const dt = 0.1;

      // 1. Clock & Lunch Rush / Group Delivery event triggers
      const nextElapsed = Math.min(dayDuration, elapsedRef.current + dt);
      elapsedRef.current = nextElapsed;
      setElapsedSec(nextElapsed);
      if (nextElapsed >= dayDuration) {
        window.setTimeout(() => triggerDayEnd(), 50);
        return;
      }

      const dayRatio = nextElapsed / dayDuration;
      const inLunchRush = dayRatio >= 0.33 && dayRatio <= 0.56;
      if (inLunchRush && !rushAnnouncedRef.current) {
        rushAnnouncedRef.current = true;
        sound.playOvenDing();
        pushToast('⚡ 런치 피크 타임 시작!', 'tip', '손님 폭증 · 모든 팁 +50%!');
      }

      // Group Delivery order triggers (around 10:48 and 14:35)
      if (
        !deliveryTriggersRef.current.first &&
        dayRatio >= 0.19 &&
        deliveryRef.current === null
      ) {
        deliveryTriggersRef.current.first = true;
        const freshDeliv = generateDeliveryOrder(game.day);
        deliveryRef.current = freshDeliv;
        setDelivery(freshDeliv);
        sound.playOvenDing();
        pushToast('🛵 오피스 단체 배달 콜!', 'tip', `${freshDeliv.clientName} (+${formatWon(freshDeliv.rewardCash)})`);
      } else if (
        !deliveryTriggersRef.current.second &&
        dayRatio >= 0.62 &&
        deliveryRef.current === null
      ) {
        deliveryTriggersRef.current.second = true;
        const freshDeliv = generateDeliveryOrder(game.day);
        deliveryRef.current = freshDeliv;
        setDelivery(freshDeliv);
        sound.playOvenDing();
        pushToast('🛵 오후 단체 배달 콜!', 'tip', `${freshDeliv.clientName} (+${formatWon(freshDeliv.rewardCash)})`);
      }

      // Tick active delivery countdown
      if (deliveryRef.current) {
        const nextLeft = deliveryRef.current.timeLeftSec - dt;
        if (nextLeft <= 0) {
          deliveryRef.current = null;
          setDelivery(null);
          sound.playError();
          pushToast('🛵 배달 주문 시간이 초과되었어요!', 'warn');
        } else {
          const updatedDeliv = { ...deliveryRef.current, timeLeftSec: nextLeft };
          deliveryRef.current = updatedDeliv;
          setDelivery(updatedDeliv);
        }
      }

      // 2. Player espresso extraction (synced with cupRef)
      if (cupRef.current.espressoState === 'pulling') {
        const step = (100 / espressoMs) * 100;
        const nextProgress = cupRef.current.espressoProgress + step;
        const nextCup: CupBuilderState =
          nextProgress >= 100
            ? { ...cupRef.current, espressoState: 'done', espressoProgress: 100 }
            : { ...cupRef.current, espressoProgress: nextProgress };
        if (nextProgress >= 100) sound.playTap();
        cupRef.current = nextCup;
        setCup(nextCup);
      }

      // 3. Ovens baking, burning, and Auto-Baker pulling finished bread synchronously!
      const ovenTick = stepOvensTick(ovensRef.current, displayRef.current.length, {
        dt,
        bakeSpeed,
        burnBonus,
        bakerLevel,
        maxDisplayBreads,
      });

      if (ovenTick.dingCount > 0) sound.playOvenDing();
      if (ovenTick.burntCount > 0) {
        statsRef.current.burntCount += ovenTick.burntCount;
        sound.playError();
      }

      let latestOvens = ovenTick.nextOvens;
      ovensRef.current = latestOvens;
      setOvens(latestOvens);

      if (ovenTick.pulledBreads.length > 0) {
        statsRef.current.bakedCount += ovenTick.pulledBreads.length;
        const nextDisplay = [...displayRef.current, ...ovenTick.pulledBreads].slice(
          0,
          maxDisplayBreads,
        );
        displayRef.current = nextDisplay;
        setDisplayBreads(nextDisplay);
        sound.playPerfect();
      }

      // 4. Order-driven Auto-Baker (민지): ONLY bakes bread matching waiting customer orders!
      // Lv.3 (2-person team) can load up to 2 empty ovens in a single pass!
      if (bakerLevel > 0) {
        bakerCooldownRef.current -= dt;
        if (bakerCooldownRef.current <= 0) {
          bakerCooldownRef.current = bakerCycleSec;
          const loadsPerCycle = bakerLevel >= 3 ? 2 : 1;

          for (let load = 0; load < loadsPerCycle; load++) {
            const emptySlot = latestOvens.find((o) => o.status === 'empty');
            const bakingCount = latestOvens.filter(
              (o) => o.status === 'baking' || o.status === 'ready',
            ).length;

            if (!emptySlot || displayRef.current.length + bakingCount >= maxDisplayBreads) {
              break;
            }

            const chosen = pickBreadForAutoBaker(
              customersRef.current,
              displayRef.current,
              latestOvens,
              invRef.current,
            );
            if (!chosen) break;

            const nextInv = consumeIngredients(invRef.current, BREAD_RECIPES[chosen].ingredients);
            invRef.current = nextInv;
            setInventory(nextInv);
            latestOvens = latestOvens.map((slot) =>
              slot.id === emptySlot.id
                ? {
                    ...slot,
                    breadId: chosen,
                    status: 'baking' as const,
                    progress: 0,
                    readyElapsed: 0,
                  }
                : slot,
            );
            ovensRef.current = latestOvens;
            setOvens(latestOvens);
          }
        }
      }

      // 5. Auto-Barista (현우): brews coffee and auto-serves earliest-arrived matching customer (FIFO)
      if (baristaLevel > 0) {
        const hasCoffeeCustomer = customersRef.current.some((c) => c.coffeeId !== null);
        if (hasCoffeeCustomer) {
          baristaElapsedRef.current += dt;
          setBaristaProgress(Math.min(100, (baristaElapsedRef.current / baristaCycleSec) * 100));

          if (baristaElapsedRef.current >= baristaCycleSec) {
            baristaElapsedRef.current = 0;
            setBaristaProgress(0);

            const target = findNextBaristaTarget(
              customersRef.current,
              displayRef.current,
              invRef.current,
            );

            if (target && target.coffeeId) {
              const nextInv = consumeIngredients(
                invRef.current,
                COFFEE_RECIPES[target.coffeeId].ingredients,
              );
              invRef.current = nextInv;
              setInventory(nextInv);

              if (target.breadId) {
                const bIdx = displayRef.current.indexOf(target.breadId);
                if (bIdx !== -1) {
                  const nextDisp = displayRef.current.filter((_, i) => i !== bIdx);
                  displayRef.current = nextDisp;
                  setDisplayBreads(nextDisp);
                  setSelectedBreadIdx((prev) =>
                    prev === null ? null : prev === bIdx ? null : prev > bIdx ? prev - 1 : prev,
                  );
                }
              }

              const coffeePrice =
                COFFEE_RECIPES[target.coffeeId].price + recipeBonuses.coffeePriceBonus;
              const breadPrice = target.breadId
                ? BREAD_RECIPES[target.breadId].price + recipeBonuses.bakeryPriceBonus
                : 0;
              const goldenChance = baristaLevel >= 3 ? 0.75 : baristaLevel >= 2 ? 0.5 : 0;
              const goldenRoll = goldenChance > 0 && Math.random() < goldenChance;
              let tip =
                getInteriorTipBonus(game.upgrades.interiorLevel) +
                getPromoterTipBonus(game.staff);
              if (target.patience >= 60) tip += 400;
              if (goldenRoll) tip += getGoldenTipBonus(game.upgrades.espressoLevel);
              if (target.breadId) tip += 400;
              if (inLunchRush) tip = Math.round(tip * 1.5);

              const nextCombo = comboRef.current + 1;
              comboRef.current = nextCombo;
              setCombo(nextCombo);

              const totalEarned = coffeePrice + breadPrice + tip;
              statsRef.current.coffeeRevenue += coffeePrice;
              statsRef.current.bakeryRevenue += breadPrice;
              statsRef.current.tips += tip;
              statsRef.current.servedCount += 1;
              statsRef.current.autoServedCount += 1;
              statsRef.current.maxCombo = Math.max(statsRef.current.maxCombo, nextCombo);

              updateMissionProgress('served', 1);
              if (target.breadId) updateMissionProgress('bread_sold', 1);
              if (goldenRoll) updateMissionProgress('golden_crema', 1);
              updateMissionProgress('max_combo', nextCombo, 'max');

              cashRef.current += totalEarned;
              setCash(cashRef.current);
              sound.playCash();
              pushToast(
                `${STAFF_DEFS.barista.emoji} 현우 +${formatWon(totalEarned)}`,
                'cash',
                goldenRoll ? '✨ 알바 골든 크레마!' : '선착순 자동 서빙',
              );

              const remaining = customersRef.current.filter((c) => c.id !== target.id);
              customersRef.current = remaining;
              setCustomers(remaining);
            }
          }
        } else {
          baristaElapsedRef.current = Math.max(0, baristaElapsedRef.current - dt * 0.5);
          setBaristaProgress(Math.min(100, (baristaElapsedRef.current / baristaCycleSec) * 100));
        }
      }

      // 6. Universal FIFO Auto-Serving whenever >= 1 active staff member is on shift!
      // Serves bread-only orders AND any ready coffee/combo orders in strict arrival order.
      // At Lv.3 Promoter (2-person team), also auto-packs ready items into active Group Delivery!
      if (activeStaffCount > 0) {
        autoServeCooldownRef.current -= dt;
        if (autoServeCooldownRef.current <= 0) {
          autoServeCooldownRef.current = autoServeCycleSec;

          if (promoterLevel >= 3 && deliveryRef.current) {
            const curD = deliveryRef.current;
            let packed = false;
            let nextC = curD.coffeePacked;
            let nextB = curD.breadPacked;

            if (nextC < curD.coffeeRequired && resolveCupRecipe(cupRef.current) === curD.coffeeId) {
              nextC += 1;
              cupRef.current = EMPTY_CUP;
              setCup(EMPTY_CUP);
              packed = true;
            }
            if (nextB < curD.breadRequired) {
              const bIdx = displayRef.current.indexOf(curD.breadId);
              if (bIdx !== -1) {
                nextB += 1;
                const nextDisp = displayRef.current.filter((_, i) => i !== bIdx);
                displayRef.current = nextDisp;
                setDisplayBreads(nextDisp);
                setSelectedBreadIdx((prev) =>
                  prev === null ? null : prev === bIdx ? null : prev > bIdx ? prev - 1 : prev,
                );
                updateMissionProgress('bread_sold', 1);
                packed = true;
              }
            }

            if (packed) {
              const updatedD: DeliveryOrder = {
                ...curD,
                coffeePacked: nextC,
                breadPacked: nextB,
              };
              if (isDeliveryComplete(updatedD)) {
                deliveryRef.current = null;
                setDelivery(null);
                cashRef.current += updatedD.rewardCash;
                setCash(cashRef.current);
                statsRef.current.coffeeRevenue += Math.round(updatedD.rewardCash * 0.55);
                statsRef.current.bakeryRevenue += Math.round(updatedD.rewardCash * 0.45);
                statsRef.current.servedCount += 1;
                statsRef.current.autoServedCount += 1;
                updateMissionProgress('served', 1);
                updateMissionProgress('delivery_completed', 1);
                sound.playVictory();
                pushToast(
                  `${STAFF_DEFS.promoter.emoji} 소라 배달완료 +${formatWon(updatedD.rewardCash)}`,
                  'cash',
                  updatedD.clientName,
                );
              } else {
                deliveryRef.current = updatedD;
                setDelivery(updatedD);
                sound.playPerfect();
              }
            }
          }

          const readyCoffeeId = resolveCupRecipe(cupRef.current);
          const candidate = findNextAutoServeCandidate(
            customersRef.current,
            readyCoffeeId,
            displayRef.current,
          );

          if (candidate) {
            const { customer: target, usesPlayerCoffee, breadDisplayIdx } = candidate;
            const usedGolden = usesPlayerCoffee && cupRef.current.espressoPerfect;

            if (usesPlayerCoffee) {
              cupRef.current = EMPTY_CUP;
              setCup(EMPTY_CUP);
            }

            if (breadDisplayIdx !== null) {
              const nextDisp = displayRef.current.filter((_, i) => i !== breadDisplayIdx);
              displayRef.current = nextDisp;
              setDisplayBreads(nextDisp);
              setSelectedBreadIdx((prev) =>
                prev === null
                  ? null
                  : prev === breadDisplayIdx
                    ? null
                    : prev > breadDisplayIdx
                      ? prev - 1
                      : prev,
              );
            }

            const coffeePrice = target.coffeeId
              ? COFFEE_RECIPES[target.coffeeId].price + recipeBonuses.coffeePriceBonus
              : 0;
            const breadPrice = target.breadId
              ? BREAD_RECIPES[target.breadId].price + recipeBonuses.bakeryPriceBonus
              : 0;

            let tip =
              getInteriorTipBonus(game.upgrades.interiorLevel) +
              getPromoterTipBonus(game.staff);
            if (target.patience >= 65) tip += 500;
            if (usedGolden) tip += getGoldenTipBonus(game.upgrades.espressoLevel);
            if (target.coffeeId && target.breadId) tip += 500;

            const nextCombo = comboRef.current + 1;
            if (nextCombo >= 3) {
              tip += Math.min(1_800, (nextCombo - 2) * 350);
            }
            if (inLunchRush) tip = Math.round(tip * 1.5);
            comboRef.current = nextCombo;
            setCombo(nextCombo);

            const totalEarned = coffeePrice + breadPrice + tip;
            statsRef.current.coffeeRevenue += coffeePrice;
            statsRef.current.bakeryRevenue += breadPrice;
            statsRef.current.tips += tip;
            statsRef.current.servedCount += 1;
            statsRef.current.autoServedCount += 1;
            statsRef.current.maxCombo = Math.max(statsRef.current.maxCombo, nextCombo);

            updateMissionProgress('served', 1);
            if (target.breadId) updateMissionProgress('bread_sold', 1);
            if (usedGolden) updateMissionProgress('golden_crema', 1);
            updateMissionProgress('max_combo', nextCombo, 'max');

            cashRef.current += totalEarned;
            setCash(cashRef.current);
            sound.playCash();

            const serverDef = promoterActive
              ? STAFF_DEFS.promoter
              : !usesPlayerCoffee && bakerActive
                ? STAFF_DEFS.baker
                : baristaActive
                  ? STAFF_DEFS.barista
                  : STAFF_DEFS.baker;

            pushToast(
              `${serverDef.emoji} ${serverDef.name} +${formatWon(totalEarned)}`,
              'cash',
              tip > 0 ? `선착순 자동 서빙 · 팁 +${formatWon(tip)}` : '선착순 자동 서빙',
            );

            const remaining = customersRef.current.filter((c) => c.id !== target.id);
            customersRef.current = remaining;
            setCustomers(remaining);
          }
        }
      }

      // 7. Customer patience & dynamic spawning (synchronous from ref, zero StrictMode double-fire)
      let lostAny = false;
      const updatedCustomers: CustomerOrder[] = [];

      for (const c of customersRef.current) {
        if (c.mood === 'served') continue;
        const drain = (dt / c.maxPatienceSec) * 100;
        const nextPatience = c.patience - drain;
        if (nextPatience <= 0) {
          lostAny = true;
          statsRef.current.missedCount += 1;
          continue;
        }
        const mood: CustomerOrder['mood'] =
          nextPatience > 55 ? 'happy' : nextPatience > 25 ? 'neutral' : 'impatient';
        updatedCustomers.push({ ...c, patience: nextPatience, mood });
      }

      if (lostAny) {
        comboRef.current = 0;
        setCombo(0);
        sound.playError();
        pushToast('손님이 기다리다 떠났어요!', 'warn');
      }

      spawnCooldownRef.current -= dt;
      const shouldSpawn =
        spawnCooldownRef.current <= 0 &&
        updatedCustomers.length < maxCustomers &&
        elapsedRef.current < dayDuration - 6;

      if (shouldSpawn) {
        const occupied = new Set(updatedCustomers.map((c) => c.slotIndex));
        const slotList = Array.from({ length: maxCustomers }, (_, i) => i);
        const freeSlot = slotList.find((s) => !occupied.has(s));
        if (freeSlot !== undefined) {
          updatedCustomers.push(
            generateCustomerOrder(
              freeSlot,
              game.day,
              game.upgrades.interiorLevel,
              promoterLevel,
            ),
          );
          const rawBase = Math.max(2.6, 4.3 - (game.day - 1) * 0.12);
          const rushSpeed = inLunchRush ? 1.35 : 1.0;
          const adjusted = Math.max(0.85, rawBase / (trafficMultiplier * rushSpeed));
          spawnCooldownRef.current = adjusted + Math.random() * 0.85;
        }
      }

      const sortedCustomers = updatedCustomers.sort((a, b) => a.slotIndex - b.slotIndex);
      customersRef.current = sortedCustomers;
      setCustomers(sortedCustomers);
    }, 100);

    return () => window.clearInterval(interval);
  }, [
    activeStaffCount,
    bakerActive,
    bakerLevel,
    baristaActive,
    baristaLevel,
    dayDuration,
    game.day,
    game.staff,
    game.upgrades.espressoLevel,
    game.upgrades.interiorLevel,
    game.upgrades.ovenLevel,
    maxCustomers,
    maxDisplayBreads,
    paused,
    promoterActive,
    promoterLevel,
    pushToast,
    recipeBonuses.bakeryPriceBonus,
    recipeBonuses.coffeePriceBonus,
    showMissions,
    showRecipes,
    trafficMultiplier,
    triggerDayEnd,
    updateMissionProgress,
  ]);

  // --- Player Barista actions ---
  const updateCup = (next: CupBuilderState) => {
    cupRef.current = next;
    setCup(next);
  };

  const handleSelectCupTemp = (temp: CupTemp) => {
    sound.playTap();
    updateCup({ ...EMPTY_CUP, temp });
  };

  const handleEspressoAction = () => {
    const cur = cupRef.current;
    if (!cur.temp) {
      sound.playError();
      pushToast('먼저 HOT / ICE 컵을 골라주세요!', 'warn');
      return;
    }

    if (cur.espressoState === 'none') {
      if (!hasIngredients(invRef.current, { beans: 1 })) {
        sound.playError();
        pushToast('원두가 부족해요!', 'warn');
        return;
      }
      const nextInv = consumeIngredients(invRef.current, { beans: 1 });
      invRef.current = nextInv;
      setInventory(nextInv);
      sound.playEspressoStart();
      updateCup({
        ...cur,
        espressoState: 'pulling',
        espressoProgress: 0,
        espressoPerfect: false,
      });
      return;
    }

    if (cur.espressoState === 'pulling') {
      const inGoldenZone = cur.espressoProgress >= 66 && cur.espressoProgress <= 94;
      if (inGoldenZone) {
        sound.playPerfect();
        pushToast('✨ 골든 크레마!', 'tip', '완벽 추출 보너스 적용');
      } else {
        sound.playTap();
      }
      updateCup({
        ...cur,
        espressoState: 'done',
        espressoProgress: 100,
        espressoPerfect: inGoldenZone,
      });
    }
  };

  const handleAddWater = () => {
    const cur = cupRef.current;
    if (!cur.temp || cur.espressoState !== 'done') {
      sound.playError();
      pushToast('에스프레소를 먼저 추출하세요!', 'warn');
      return;
    }
    if (cur.hasWater) return;
    sound.playPour();
    updateCup({ ...cur, hasWater: true });
  };

  const handleAddMilk = () => {
    const cur = cupRef.current;
    if (!cur.temp || cur.espressoState !== 'done') {
      sound.playError();
      pushToast('에스프레소를 먼저 추출하세요!', 'warn');
      return;
    }
    if (cur.hasMilk) return;
    if (!hasIngredients(invRef.current, { milk: 1 })) {
      sound.playError();
      pushToast('우유가 부족해요!', 'warn');
      return;
    }
    const nextInv = consumeIngredients(invRef.current, { milk: 1 });
    invRef.current = nextInv;
    setInventory(nextInv);
    sound.playPour();
    updateCup({ ...cur, hasMilk: true });
  };

  const handleAddSyrup = () => {
    const cur = cupRef.current;
    if (!cur.temp || cur.espressoState !== 'done') {
      sound.playError();
      pushToast('에스프레소를 먼저 추출하세요!', 'warn');
      return;
    }
    if (cur.hasSyrup) return;
    if (!hasIngredients(invRef.current, { syrup: 1 })) {
      sound.playError();
      pushToast('시럽이 부족해요!', 'warn');
      return;
    }
    const nextInv = consumeIngredients(invRef.current, { syrup: 1 });
    invRef.current = nextInv;
    setInventory(nextInv);
    sound.playPour();
    updateCup({ ...cur, hasSyrup: true });
  };

  const handleTrashCup = () => {
    if (cupRef.current.temp === null) return;
    sound.playTap();
    updateCup(EMPTY_CUP);
  };

  // --- Player Bakery actions ---
  const handleStartBake = (breadId: BreadId) => {
    const emptyIdx = ovens.findIndex((o) => o.status === 'empty');
    if (emptyIdx === -1) {
      sound.playError();
      pushToast('오븐이 모두 사용 중이에요!', 'warn');
      return;
    }
    const recipe = BREAD_RECIPES[breadId];
    if (!hasIngredients(inventory, recipe.ingredients)) {
      sound.playError();
      pushToast(`${recipe.shortName} 재료가 부족해요!`, 'warn');
      return;
    }
    setInventory((inv) => {
      const next = consumeIngredients(inv, recipe.ingredients);
      invRef.current = next;
      return next;
    });
    sound.playTap();
    const nextOvens = ovensRef.current.map((slot, i) =>
      i === emptyIdx
        ? {
            ...slot,
            breadId,
            status: 'baking' as const,
            progress: 0,
            readyElapsed: 0,
          }
        : slot,
    );
    ovensRef.current = nextOvens;
    setOvens(nextOvens);
  };

  const handleOvenSlotTap = (slotId: number) => {
    const slot = ovensRef.current.find((o) => o.id === slotId);
    if (!slot) return;

    if (slot.status === 'burnt') {
      sound.playTap();
      const nextOvens = ovensRef.current.map((o) =>
        o.id === slotId
          ? { ...o, breadId: null, status: 'empty' as const, progress: 0, readyElapsed: 0 }
          : o,
      );
      ovensRef.current = nextOvens;
      setOvens(nextOvens);
      pushToast('탄 빵을 버렸어요', 'warn');
      return;
    }

    if (slot.status === 'ready' && slot.breadId) {
      if (displayRef.current.length >= maxDisplayBreads) {
        sound.playError();
        pushToast(`빵 진열대가 가득 찼어요! (최대 ${maxDisplayBreads}개)`, 'warn');
        return;
      }
      const bakedId = slot.breadId;
      statsRef.current.bakedCount += 1;
      sound.playPerfect();
      const nextDisplay = [...displayRef.current, bakedId];
      displayRef.current = nextDisplay;
      setDisplayBreads(nextDisplay);
      const nextOvens = ovensRef.current.map((o) =>
        o.id === slotId
          ? { ...o, breadId: null, status: 'empty' as const, progress: 0, readyElapsed: 0 }
          : o,
      );
      ovensRef.current = nextOvens;
      setOvens(nextOvens);
    }
  };

  const handleSelectDisplayBread = (idx: number) => {
    sound.playTap();
    setSelectedBreadIdx((prev) => (prev === idx ? null : idx));
  };

  // --- Player Serve Customer ---
  const doesTrayMatchCustomer = (customer: CustomerOrder): boolean => {
    const coffeeOk =
      customer.coffeeId === null || customer.coffeeId === resolvedCoffeeId;
    const breadOk =
      customer.breadId === null || customer.breadId === selectedBreadId;
    const hasSomethingOrdered =
      customer.coffeeId !== null || customer.breadId !== null;
    return hasSomethingOrdered && coffeeOk && breadOk;
  };

  const handleServeCustomer = (customer: CustomerOrder) => {
    if (!resolvedCoffeeId && !selectedBreadId) {
      sound.playError();
      pushToast('먼저 커피나 빵을 준비해 주세요!', 'warn');
      return;
    }

    if (!doesTrayMatchCustomer(customer)) {
      sound.playError();
      pushToast('주문하신 메뉴와 달라요!', 'warn');
      setCustomers((prev) =>
        prev.map((c) =>
          c.id === customer.id
            ? { ...c, patience: Math.max(5, c.patience - 12), feedback: '다른 메뉴예요!' }
            : c,
        ),
      );
      return;
    }

    const coffeePrice = customer.coffeeId
      ? COFFEE_RECIPES[customer.coffeeId].price + recipeBonuses.coffeePriceBonus
      : 0;
    const breadPrice = customer.breadId
      ? BREAD_RECIPES[customer.breadId].price + recipeBonuses.bakeryPriceBonus
      : 0;

    const inLunchRushNow =
      elapsedRef.current / dayDuration >= 0.33 && elapsedRef.current / dayDuration <= 0.56;

    let tip =
      getInteriorTipBonus(game.upgrades.interiorLevel) +
      getPromoterTipBonus(game.staff);
    if (customer.patience >= 65) tip += 500;
    if (customer.coffeeId && cup.espressoPerfect) {
      tip += getGoldenTipBonus(game.upgrades.espressoLevel);
    }
    if (customer.coffeeId && customer.breadId) {
      tip += 500;
    }

    const nextCombo = combo + 1;
    if (nextCombo >= 3) {
      tip += Math.min(1_800, (nextCombo - 2) * 350);
    }
    if (inLunchRushNow) tip = Math.round(tip * 1.5);

    const totalEarned = coffeePrice + breadPrice + tip;
    statsRef.current.coffeeRevenue += coffeePrice;
    statsRef.current.bakeryRevenue += breadPrice;
    statsRef.current.tips += tip;
    statsRef.current.servedCount += 1;
    statsRef.current.maxCombo = Math.max(statsRef.current.maxCombo, nextCombo);

    updateMissionProgress('served', 1);
    if (customer.breadId) updateMissionProgress('bread_sold', 1);
    if (customer.coffeeId && cup.espressoPerfect) updateMissionProgress('golden_crema', 1);
    updateMissionProgress('max_combo', nextCombo, 'max');

    cashRef.current += totalEarned;
    setCash(cashRef.current);
    comboRef.current = nextCombo;
    setCombo(nextCombo);
    sound.playCash();
    pushToast(
      `+${formatWon(totalEarned)}`,
      'cash',
      tip > 0 ? `팁 +${formatWon(tip)}${nextCombo >= 3 ? ` · 🔥${nextCombo}콤보` : ''}` : undefined,
    );

    if (customer.coffeeId) {
      cupRef.current = EMPTY_CUP;
      setCup(EMPTY_CUP);
    }
    if (customer.breadId && selectedBreadIdx !== null) {
      setDisplayBreads((prev) => {
        const next = prev.filter((_, i) => i !== selectedBreadIdx);
        displayRef.current = next;
        return next;
      });
      setSelectedBreadIdx(null);
    }

    setCustomers((prev) => {
      const next = prev.filter((c) => c.id !== customer.id);
      customersRef.current = next;
      return next;
    });
  };

  // --- Pack Group Delivery Order (1-tap smart packing from cup & display!) ---
  const canPackDeliveryCoffee =
    delivery !== null &&
    delivery.coffeePacked < delivery.coffeeRequired &&
    resolvedCoffeeId === delivery.coffeeId;
  const canPackDeliveryBread =
    delivery !== null &&
    delivery.breadPacked < delivery.breadRequired &&
    displayBreads.includes(delivery.breadId);
  const canPackAnyDelivery = canPackDeliveryCoffee || canPackDeliveryBread;

  const handlePackDelivery = () => {
    const curDeliv = deliveryRef.current;
    if (!curDeliv) return;

    let packedSomething = false;
    let nextCoffeePacked = curDeliv.coffeePacked;
    let nextBreadPacked = curDeliv.breadPacked;

    if (
      nextCoffeePacked < curDeliv.coffeeRequired &&
      resolveCupRecipe(cupRef.current) === curDeliv.coffeeId
    ) {
      nextCoffeePacked += 1;
      cupRef.current = EMPTY_CUP;
      setCup(EMPTY_CUP);
      packedSomething = true;
    }

    if (nextBreadPacked < curDeliv.breadRequired) {
      const bIdx = displayRef.current.indexOf(curDeliv.breadId);
      if (bIdx !== -1) {
        nextBreadPacked += 1;
        const nextDisp = displayRef.current.filter((_, i) => i !== bIdx);
        displayRef.current = nextDisp;
        setDisplayBreads(nextDisp);
        setSelectedBreadIdx((prev) =>
          prev === null ? null : prev === bIdx ? null : prev > bIdx ? prev - 1 : prev,
        );
        updateMissionProgress('bread_sold', 1);
        packedSomething = true;
      }
    }

    if (!packedSomething) {
      sound.playError();
      pushToast('배달에 맞는 커피나 진열 빵을 먼저 준비해 주세요!', 'warn');
      return;
    }

    const updated: DeliveryOrder = {
      ...curDeliv,
      coffeePacked: nextCoffeePacked,
      breadPacked: nextBreadPacked,
    };

    if (isDeliveryComplete(updated)) {
      deliveryRef.current = null;
      setDelivery(null);
      cashRef.current += updated.rewardCash;
      setCash(cashRef.current);
      statsRef.current.coffeeRevenue += Math.round(updated.rewardCash * 0.55);
      statsRef.current.bakeryRevenue += Math.round(updated.rewardCash * 0.45);
      statsRef.current.servedCount += 1;
      updateMissionProgress('served', 1);
      updateMissionProgress('delivery_completed', 1);
      sound.playVictory();
      pushToast(`🛵 배달 완료! +${formatWon(updated.rewardCash)}`, 'cash', updated.clientName);
    } else {
      deliveryRef.current = updated;
      setDelivery(updated);
      sound.playPerfect();
      pushToast('🛵 배달 봉투에 담았어요!', 'tip');
    }
  };

  // Clock
  const totalInGameMin = Math.floor((elapsedSec / dayDuration) * 540);
  const clockHour = 9 + Math.floor(totalInGameMin / 60);
  const clockMin = totalInGameMin % 60;
  const clockStr = `${String(clockHour).padStart(2, '0')}:${String(clockMin).padStart(2, '0')}`;
  const timeProgress = Math.min(100, (elapsedSec / dayDuration) * 100);
  const isLunchRush = elapsedSec / dayDuration >= 0.33 && elapsedSec / dayDuration <= 0.56;
  const interestShortfall = Math.max(0, dailyInterest - cash);
  const claimableMissionsCount = missions.filter(
    (m) => !m.claimed && m.progress >= m.target,
  ).length;
  const completedMissionsCount = missions.filter((m) => m.progress >= m.target).length;

  const readyOvenSlot = ovens.find((o) => o.status === 'ready');
  const burntOvenSlot = ovens.find((o) => o.status === 'burnt');
  const seatIndices = Array.from({ length: maxCustomers }, (_, i) => i);

  return (
    <div className="game-stage-frame">
      {/* Full-bleed Isometric Cafe Diorama Background */}
      <img
        src={stageInfo.imageUrl}
        alt={stageInfo.label}
        className="diorama-bg"
        draggable={false}
      />
      <div className="diorama-vignette" />

      {/* Top Glossy Mobile Game Resource HUD */}
      <header className="casual-top-hud">
        <div className="avatar-badge-wrap">
          <div className="avatar-frame">
            <img src="./assets/barista-avatar.jpg" alt="사장님" />
          </div>
          <span className="day-level-pip">D{game.day}</span>
        </div>

        <div className="resource-pills">
          <div className="res-pill cash">
            <span className="res-orb gold">₩</span>
            <div className="res-text">
              <small>현금</small>
              <strong>{formatWonCompact(cash)}</strong>
            </div>
          </div>

          <div className="res-pill debt">
            <span className="res-orb ruby">빚</span>
            <div className="res-text">
              <small>남은 대출</small>
              <strong>{formatWonCompact(game.debt)}</strong>
            </div>
          </div>

          <div className={`res-pill interest ${interestShortfall > 0 ? 'warn' : 'safe'}`}>
            <span className="res-orb teal">%</span>
            <div className="res-text">
              <small>이자</small>
              <strong>{formatWonCompact(dailyInterest)}</strong>
            </div>
          </div>
        </div>

        <div className="top-circle-btns">
          <button
            type="button"
            className="glossy-circle-btn teal"
            onClick={() => setPaused((p) => !p)}
            title={paused ? '재개' : '일시정지'}
            aria-label={paused ? '재개' : '일시정지'}
          >
            {paused ? <Play size={15} /> : <Pause size={15} />}
          </button>
          <button
            type="button"
            className="glossy-circle-btn gold-btn"
            onClick={onToggleMute}
            title={muted ? '소리 켜기' : '음소거'}
            aria-label={muted ? '소리 켜기' : '음소거'}
          >
            {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </button>
          <button
            type="button"
            className="glossy-circle-btn coral"
            onClick={triggerDayEnd}
            title="영업 조기 마감"
            aria-label="영업 조기 마감"
          >
            <FastForward size={15} />
          </button>
        </div>
      </header>

      {/* Left Floating Glossy Side Badges */}
      <aside className="side-badges left">
        <button
          type="button"
          className="float-badge-btn"
          onClick={() => {
            sound.playTap();
            setShowMissions(true);
          }}
        >
          <div className={`float-badge-icon ${claimableMissionsCount > 0 ? 'gold pulse' : 'teal'}`}>
            <ClipboardList size={19} />
            {claimableMissionsCount > 0 && (
              <span className="badge-pip">{claimableMissionsCount}</span>
            )}
          </div>
          <span className="float-badge-label">
            미션 {completedMissionsCount}/{missions.length}
          </span>
        </button>

        <button
          type="button"
          className="float-badge-btn"
          onClick={() => {
            sound.playTap();
            setShowRecipes(true);
          }}
        >
          <div className="float-badge-icon teal">
            <BookOpen size={19} />
          </div>
          <span className="float-badge-label">레시피</span>
        </button>

        <div className="float-badge-btn static">
          <div className="float-badge-icon gold">
            <Home size={18} />
            <span className="badge-pip">{stageInfo.stage}</span>
          </div>
          <span className="float-badge-label">상환 {stageInfo.repaidPct}%</span>
        </div>

        {activeStaffCount > 0 && (
          <div className="float-badge-btn static">
            <div className="float-badge-icon purple">
              <Users size={18} />
              <span className="badge-pip">{activeStaffCount}</span>
            </div>
            <span className="float-badge-label">
              일급 {formatWonCompact(dailyWages)}
            </span>
          </div>
        )}

        {combo >= 2 && (
          <div className="float-badge-btn combo-pop">
            <div className="float-badge-icon flame">
              <Flame size={19} />
            </div>
            <span className="float-badge-label">{combo}연속!</span>
          </div>
        )}
      </aside>

      {/* Right Floating Glossy Side Badges (early-close moved to Top HUD so Seat 2 is never covered!) */}
      <aside className="side-badges right">
        <div className="float-badge-btn static">
          <div className="float-badge-icon clock-orb">
            <Clock size={18} />
          </div>
          <span className="float-badge-label">{clockStr}</span>
          <div className="mini-time-track">
            <div className="mini-time-fill" style={{ width: `${timeProgress}%` }} />
          </div>
        </div>

        {isLunchRush && (
          <div className="float-badge-btn static">
            <div className="float-badge-icon flame">
              <Zap size={17} />
            </div>
            <span className="float-badge-label">피크 팁+50%</span>
          </div>
        )}
      </aside>

      {/* Floating Toasts */}
      <div className="toast-stack casual" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast-item ${t.kind}`}>
            <span>{t.text}</span>
            {t.subtext && <small>{t.subtext}</small>}
          </div>
        ))}
      </div>

      {/* World-Space Isometric Interactive Layer */}
      <div className="diorama-world-layer">
        {/* Active Staff Working Badges on Diorama */}
        {baristaActive && (
          <div className="staff-world-badge barista-pos">
            <span>{STAFF_DEFS.barista.emoji} 현우 Lv.{baristaLevel}</span>
            <div className="staff-prog-track">
              <div className="staff-prog-fill" style={{ width: `${baristaProgress}%` }} />
            </div>
          </div>
        )}
        {bakerActive && (
          <div className="staff-world-badge baker-pos">
            <span>{STAFF_DEFS.baker.emoji} 민지 자동제빵</span>
          </div>
        )}
        {promoterActive && (
          <div className="staff-world-badge promoter-pos">
            <span>
              {STAFF_DEFS.promoter.emoji} 소라 {maxCustomers}석·모객
            </span>
          </div>
        )}

        {/* Espresso Machine Live Bubble (left counter) */}
        {cup.temp !== null && (
          <div className="world-callout espresso-callout">
            <div className="world-pill-bubble">
              <CoffeeCupSvg cup={cup} size={38} />
              {cup.espressoState === 'pulling' && (
                <span className="world-mini-tag pulling">추출중</span>
              )}
              {resolvedCoffeeId && (
                <span className="world-mini-tag ready">
                  {cup.espressoPerfect ? '✨완벽' : '완성'}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Oven Live Alert Callout (right oven) */}
        {(readyOvenSlot || burntOvenSlot) && (
          <button
            type="button"
            className={`world-callout oven-callout ${burntOvenSlot ? 'burnt' : 'ready'}`}
            onPointerDown={(e) => {
              e.preventDefault();
              handleOvenSlotTap((readyOvenSlot ?? burntOvenSlot)!.id);
            }}
          >
            <div className="world-speech-bubble small">
              <BreadSvg
                breadId={(readyOvenSlot ?? burntOvenSlot)!.breadId!}
                burnt={!readyOvenSlot}
                size={28}
              />
              <span>{readyOvenSlot ? '🔔 꺼내기!' : '🔥 탄 빵!'}</span>
            </div>
          </button>
        )}

        {/* Seated Customers with Glossy Order Speech Bubbles */}
        {seatIndices.map((slotIdx) => {
          const customer = customers.find((c) => c.slotIndex === slotIdx);
          if (!customer) return null;

          const pos = SEAT_POSITIONS[slotIdx];
          const readyToServe = doesTrayMatchCustomer(customer);
          const patienceClass =
            customer.patience > 55 ? 'good' : customer.patience > 25 ? 'mid' : 'low';

          return (
            <button
              key={customer.id}
              type="button"
              className={`seat-customer ${readyToServe ? 'match-ready' : ''} ${patienceClass}`}
              style={{ left: pos.left, top: pos.top }}
              onPointerDown={(e) => {
                e.preventDefault();
                handleServeCustomer(customer);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleServeCustomer(customer);
                }
              }}
            >
              <div className={`order-speech-bubble ${readyToServe ? 'ready' : ''}`}>
                <div className="speech-items">
                  {customer.coffeeId && (
                    <div className="speech-item">
                      <MiniCoffeeBadgeSvg coffeeId={customer.coffeeId} size={26} />
                      <span>{COFFEE_RECIPES[customer.coffeeId].shortName}</span>
                    </div>
                  )}
                  {customer.breadId && (
                    <div className="speech-item">
                      <BreadSvg breadId={customer.breadId} size={24} />
                      <span>{BREAD_RECIPES[customer.breadId].shortName}</span>
                    </div>
                  )}
                </div>
                <div className="speech-patience">
                  <div
                    className={`patience-fill ${patienceClass}`}
                    style={{ width: `${Math.max(0, customer.patience)}%` }}
                  />
                </div>
                {readyToServe && <div className="serve-now-chip">✨ 서빙!</div>}
              </div>

              <div className="seat-avatar-ring">
                <CustomerAvatar
                  archetypeId={customer.archetypeId}
                  mood={customer.mood}
                  size={42}
                />
                <span className="seat-name-tag">{customer.name}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Active Office Group Delivery Strip */}
      {delivery && (
        <div className={`delivery-floating-strip ${canPackAnyDelivery ? 'pack-ready' : ''}`}>
          <div className="deliv-left">
            <span className="deliv-icon">
              <Bike size={16} />
            </span>
            <div className="deliv-meta">
              <div className="deliv-title">
                <strong>{delivery.clientName}</strong>
                <span className="deliv-timer">{Math.ceil(delivery.timeLeftSec)}초</span>
              </div>
              <div className="deliv-reqs">
                <span
                  className={
                    delivery.coffeePacked >= delivery.coffeeRequired ? 'done' : ''
                  }
                >
                  ☕ {COFFEE_RECIPES[delivery.coffeeId].shortName} {delivery.coffeePacked}/
                  {delivery.coffeeRequired}
                </span>
                <span
                  className={
                    delivery.breadPacked >= delivery.breadRequired ? 'done' : ''
                  }
                >
                  🥐 {BREAD_RECIPES[delivery.breadId].shortName} {delivery.breadPacked}/
                  {delivery.breadRequired}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            className={`glossy-btn xs ${canPackAnyDelivery ? 'done pulse-btn' : 'gold'}`}
            onPointerDown={(e) => {
              e.preventDefault();
              handlePackDelivery();
            }}
          >
            {canPackAnyDelivery ? '✨ 담기!' : `+${formatWonCompact(delivery.rewardCash)}`}
          </button>
        </div>
      )}

      {/* Low Interest Warning Pill */}
      {interestShortfall > 0 && elapsedSec > dayDuration * 0.45 && (
        <div className="floating-interest-warn">
          <AlertTriangle size={14} />
          <span>
            오늘 이자까지 <strong>{formatWon(interestShortfall)}</strong> 부족!
          </span>
        </div>
      )}

      {/* Bottom Glossy 3D Mobile Action Dock */}
      <section className="casual-bottom-dock">
        <div className="dock-tray-strip">
          <div className="dock-tray-pair">
            <div className={`glossy-tray-slot ${resolvedCoffeeId ? 'filled' : ''}`}>
              {resolvedCoffeeId ? (
                <>
                  <MiniCoffeeBadgeSvg coffeeId={resolvedCoffeeId} size={22} />
                  <span>{COFFEE_RECIPES[resolvedCoffeeId].shortName}</span>
                  {cup.espressoPerfect && <Sparkles size={12} className="gold-icon" />}
                </>
              ) : (
                <span className="tray-empty-txt">☕ 커피</span>
              )}
            </div>
            <button
              type="button"
              className={`glossy-tray-slot ${selectedBreadId ? 'filled' : ''}`}
              onClick={() => selectedBreadIdx !== null && setSelectedBreadIdx(null)}
            >
              {selectedBreadId ? (
                <>
                  <BreadSvg breadId={selectedBreadId} size={20} />
                  <span>{BREAD_RECIPES[selectedBreadId].shortName}</span>
                </>
              ) : (
                <span className="tray-empty-txt">🥐 빵</span>
              )}
            </button>
          </div>

          <div className={`dock-display-mini slots-${maxDisplayBreads}`}>
            {Array.from({ length: maxDisplayBreads }).map((_, idx) => {
              const bId = displayBreads[idx];
              const isSelected = selectedBreadIdx === idx;
              return (
                <button
                  key={idx}
                  type="button"
                  className={`mini-showcase-slot ${bId ? 'occupied' : ''} ${
                    isSelected ? 'selected' : ''
                  }`}
                  onClick={() => bId && handleSelectDisplayBread(idx)}
                  disabled={!bId}
                  title={bId ? BREAD_RECIPES[bId].name : '빈 진열칸'}
                >
                  {bId ? <BreadSvg breadId={bId} size={22} /> : <span className="dot">·</span>}
                </button>
              );
            })}
          </div>
        </div>

        <div className="dock-stations">
          {/* Left: Barista Station */}
          <div className="dock-card barista">
            <div className="dock-card-head">
              <span>☕ 커피 바</span>
              <button
                type="button"
                className="dock-trash"
                onClick={handleTrashCup}
                disabled={cup.temp === null}
              >
                <Trash2 size={13} />
              </button>
            </div>

            <div className="espresso-gauge compact">
              <div className="golden-zone" />
              <div
                className={`espresso-fill ${cup.espressoPerfect ? 'perfect' : ''}`}
                style={{ width: `${cup.espressoProgress}%` }}
              />
            </div>

            <div className="dock-row-2">
              <button
                type="button"
                className={`glossy-btn sm warm ${cup.temp === 'hot' ? 'active' : ''}`}
                onClick={() => handleSelectCupTemp('hot')}
              >
                🔥 HOT
              </button>
              <button
                type="button"
                className={`glossy-btn sm ice ${cup.temp === 'ice' ? 'active' : ''}`}
                onClick={() => handleSelectCupTemp('ice')}
              >
                🧊 ICE
              </button>
            </div>

            <button
              type="button"
              className={`glossy-btn full espresso ${
                cup.espressoState === 'pulling'
                  ? 'pulling'
                  : cup.espressoState === 'done'
                    ? 'done'
                    : ''
              }`}
              onClick={handleEspressoAction}
              disabled={cup.espressoState === 'done'}
            >
              {cup.espressoState === 'pulling'
                ? '✨ 지금 멈춤!'
                : cup.espressoState === 'done'
                  ? `✓ 추출완료${cup.espressoPerfect ? '✨' : ''}`
                  : `🫘 샷 추출 (${inventory.beans})`}
            </button>

            <div className="dock-row-3">
              <button
                type="button"
                className={`glossy-btn xs cream ${cup.hasWater ? 'active' : ''}`}
                onClick={handleAddWater}
              >
                💧물
              </button>
              <button
                type="button"
                className={`glossy-btn xs cream ${cup.hasMilk ? 'active' : ''} ${
                  inventory.milk === 0 ? 'out' : ''
                }`}
                onClick={handleAddMilk}
              >
                🥛{inventory.milk}
              </button>
              <button
                type="button"
                className={`glossy-btn xs cream ${cup.hasSyrup ? 'active' : ''} ${
                  inventory.syrup === 0 ? 'out' : ''
                }`}
                onClick={handleAddSyrup}
              >
                🍯{inventory.syrup}
              </button>
            </div>
          </div>

          {/* Right: Bakery & Live Oven */}
          <div className="dock-card bakery">
            <div className="dock-card-head">
              <span>🥐 오븐 ({ovenCount}구)</span>
              <span className="dock-inv-mini">
                🌾{inventory.flour} 🧈{inventory.butter} 🍫{inventory.choco}
              </span>
            </div>

            <div className={`dock-oven-row slots-${ovenCount}`}>
              {ovens.map((slot) => {
                const burnRatio =
                  slot.status === 'ready'
                    ? Math.max(0, 100 - (slot.readyElapsed / slot.burnGrace) * 100)
                    : 0;
                return (
                  <button
                    key={slot.id}
                    type="button"
                    className={`dock-oven-slot ${slot.status}`}
                    onClick={() => handleOvenSlotTap(slot.id)}
                  >
                    {slot.status === 'empty' && <span className="oven-empty-txt">빈칸</span>}
                    {slot.status === 'baking' && slot.breadId && (
                      <>
                        <BreadSvg breadId={slot.breadId} size={20} />
                        <div className="oven-bar">
                          <div className="oven-bar-fill" style={{ width: `${slot.progress}%` }} />
                        </div>
                      </>
                    )}
                    {slot.status === 'ready' && slot.breadId && (
                      <>
                        <BreadSvg breadId={slot.breadId} size={22} />
                        <span className="oven-pull-txt">🔔꺼내!</span>
                        <div className="oven-bar burn-bar">
                          <div className="oven-bar-fill burn" style={{ width: `${burnRatio}%` }} />
                        </div>
                      </>
                    )}
                    {slot.status === 'burnt' && slot.breadId && (
                      <>
                        <BreadSvg breadId={slot.breadId} burnt size={20} />
                        <span className="oven-burn-txt">폐기</span>
                      </>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="dock-row-3 dough">
              {BREAD_LIST.map((bread) => {
                const canBake = hasIngredients(inventory, bread.ingredients);
                return (
                  <button
                    key={bread.id}
                    type="button"
                    className={`glossy-btn xs dough-btn-3d ${!canBake ? 'out' : ''}`}
                    onClick={() => handleStartBake(bread.id)}
                  >
                    <BreadSvg breadId={bread.id} size={20} />
                    <span>{bread.shortName}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Pause Modal */}
      {paused && (
        <div className="modal-backdrop">
          <div className="glossy-modal compact">
            <h2>☕ 잠시 쉬는 중</h2>
            <p>DAY {game.day} 영업이 일시정지되었습니다.</p>
            <button
              type="button"
              className="glossy-cta teal full"
              onClick={() => setPaused(false)}
            >
              영업 계속하기
            </button>
          </div>
        </div>
      )}

      {/* Daily Missions Modal */}
      {showMissions && (
        <div className="modal-backdrop" onClick={() => setShowMissions(false)}>
          <div className="glossy-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>📋 DAY {game.day} 일일 미션</h2>
              <button
                type="button"
                className="glossy-btn xs cream"
                onClick={() => setShowMissions(false)}
              >
                닫기
              </button>
            </div>
            <p className="hint-txt">
              미션을 달성하면 즉시 현금 보상을 받을 수 있어요! (마감 시 미수령 보상 자동 지급)
            </p>
            <div className="mission-list">
              {missions.map((m) => {
                const done = m.progress >= m.target;
                const pct = Math.min(100, Math.round((m.progress / m.target) * 100));
                return (
                  <div key={m.id} className={`mission-card ${done ? 'done' : ''}`}>
                    <div className="mission-top">
                      <strong>{m.title}</strong>
                      <span className="mission-reward">+{formatWon(m.rewardCash)}</span>
                    </div>
                    <div className="mission-bar-row">
                      <div className="progress-track">
                        <div className="progress-fill green" style={{ width: `${pct}%` }} />
                      </div>
                      <small>
                        {m.progress}/{m.target}
                      </small>
                    </div>
                    {done && (
                      <button
                        type="button"
                        className={`glossy-btn xs ${m.claimed ? 'done' : 'gold'}`}
                        disabled={m.claimed}
                        onClick={() => handleClaimMission(m.id)}
                      >
                        {m.claimed ? (
                          <>
                            <CheckCircle2 size={13} /> 수령 완료
                          </>
                        ) : (
                          `🎁 ${formatWon(m.rewardCash)} 보상 받기`
                        )}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Recipe Book Modal */}
      {showRecipes && (
        <div className="modal-backdrop" onClick={() => setShowRecipes(false)}>
          <div className="glossy-modal recipe-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>📖 카페 레시피 북</h2>
              <button
                type="button"
                className="glossy-btn xs cream"
                onClick={() => setShowRecipes(false)}
              >
                닫기
              </button>
            </div>
            <div className="recipe-section">
              <h4>커피 메뉴 (6종)</h4>
              <div className="recipe-list">
                {COFFEE_LIST.map((r) => (
                  <div key={r.id} className="recipe-row">
                    <MiniCoffeeBadgeSvg coffeeId={r.id} size={26} />
                    <div className="recipe-info">
                      <strong>{r.name}</strong>
                      <small>
                        {r.temp.toUpperCase()} 컵 + 에스프레소
                        {r.needsWater ? ' + 물' : ''}
                        {r.needsMilk ? ' + 우유' : ''}
                        {r.needsSyrup ? ' + 시럽' : ''}
                      </small>
                    </div>
                    <span className="recipe-price">{formatWon(r.price)}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="recipe-section">
              <h4>베이커리 메뉴 (3종)</h4>
              <div className="recipe-list">
                {BREAD_LIST.map((b) => (
                  <div key={b.id} className="recipe-row">
                    <BreadSvg breadId={b.id} size={26} />
                    <div className="recipe-info">
                      <strong>{b.name}</strong>
                      <small>
                        {b.id === 'choco_muffin' ? '밀가루 1 + 초콜릿 1' : '밀가루 1 + 버터 1'} ·{' '}
                        {b.bakeSeconds}초 굽기
                      </small>
                    </div>
                    <span className="recipe-price">{formatWon(b.price)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
