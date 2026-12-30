import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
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
} from 'lucide-react';
import {
  BREAD_LIST,
  BREAD_RECIPES,
  COFFEE_LIST,
  COFFEE_RECIPES,
  DIFFICULTIES,
  MAX_DISPLAY_BREADS,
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
  getBurnGraceBonus,
  getCafeRenovationStage,
  getCustomerTrafficMultiplier,
  getEspressoDurationMs,
  getGoldenTipBonus,
  getInteriorTipBonus,
  getMaxCustomers,
  getOvenSlotCount,
  getPromoterTipBonus,
  hasIngredients,
  resolveCupRecipe,
} from '../game/economy';
import { generateCustomerOrder } from '../game/customers';
import { sound } from '../game/sound';
import {
  BreadId,
  CupBuilderState,
  CupTemp,
  CustomerOrder,
  GameState,
  Inventory,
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

// Isometric counter chair anchor positions (3 standard seats + 4th seat unlocked by Promoter staff)
const SEAT_POSITIONS: Array<{ left: string; top: string }> = [
  { left: '46%', top: '47%' },
  { left: '66%', top: '43%' },
  { left: '84%', top: '39%' },
  { left: '24%', top: '53%' },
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
  const dailyInterest = calculateDailyInterest(game.debt, game.dailyInterestRate);
  const dailyWages = calculateDailyStaffWages(game.staff);
  const activeStaffCount = getActiveStaffCount(game.staff);
  const maxCustomers = getMaxCustomers(game.staff);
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
  const [cash, setCash] = useState(game.cash);
  const [inventory, setInventory] = useState<Inventory>({ ...game.inventory });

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
  const comboRef = useRef(combo);
  cashRef.current = cash;
  invRef.current = inventory;
  customersRef.current = customers;
  displayRef.current = displayBreads;
  ovensRef.current = ovens;
  comboRef.current = combo;

  // Staff timers
  const bakerCooldownRef = useRef(0.8);
  const baristaElapsedRef = useRef(0);
  const promoterCooldownRef = useRef(1.2);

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

  const resolvedCoffeeId = useMemo(() => resolveCupRecipe(cup), [cup]);
  const selectedBreadId =
    selectedBreadIdx !== null && displayBreads[selectedBreadIdx]
      ? displayBreads[selectedBreadIdx]
      : null;

  const triggerDayEnd = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onFinishDay({ ...statsRef.current }, cashRef.current, { ...invRef.current });
  }, [onFinishDay]);

  // Main 100ms simulation + staff automation tick
  useEffect(() => {
    if (paused || showRecipes) return;

    const espressoMs = getEspressoDurationMs(game.upgrades.espressoLevel);
    const bakeSpeed =
      getBakeSpeedMultiplier(game.upgrades.ovenLevel) * (bakerLevel >= 2 ? 1.18 : 1);
    const burnBonus = getBurnGraceBonus(game.upgrades.ovenLevel);
    const baristaCycleSec = baristaLevel >= 2 ? 3.5 : 5.5;
    const bakerCycleSec = bakerLevel >= 2 ? 0.9 : 1.5;
    const promoterCycleSec = promoterLevel >= 2 ? 1.0 : 1.8;

    const interval = window.setInterval(() => {
      const dt = 0.1;

      // 1. Clock
      setElapsedSec((prev) => {
        const next = prev + dt;
        elapsedRef.current = next;
        if (next >= dayDuration) {
          window.setTimeout(() => triggerDayEnd(), 50);
          return dayDuration;
        }
        return next;
      });

      // 2. Player espresso extraction
      setCup((prev) => {
        if (prev.espressoState !== 'pulling') return prev;
        const step = (100 / espressoMs) * 100;
        const nextProgress = prev.espressoProgress + step;
        if (nextProgress >= 100) {
          sound.playTap();
          return { ...prev, espressoState: 'done', espressoProgress: 100 };
        }
        return { ...prev, espressoProgress: nextProgress };
      });

      // 3. Ovens baking, burning, and Auto-Baker pulling finished bread!
      let pulledBreads: BreadId[] = [];
      let currentDisplayLen = displayRef.current.length;

      setOvens((prev) =>
        prev.map((slot) => {
          if (slot.status === 'baking' && slot.breadId) {
            const recipe = BREAD_RECIPES[slot.breadId];
            const duration = recipe.bakeSeconds / bakeSpeed;
            const nextProg = slot.progress + (dt / duration) * 100;
            if (nextProg >= 100) {
              sound.playOvenDing();
              return {
                ...slot,
                status: 'ready',
                progress: 100,
                readyElapsed: 0,
                burnGrace: recipe.burnGraceSeconds + burnBonus,
              };
            }
            return { ...slot, progress: nextProg };
          }
          if (slot.status === 'ready' && slot.breadId) {
            const nextElapsed = slot.readyElapsed + dt;
            // Auto-Baker (민지) pulls finished bread safely before it burns!
            const pullDelay = bakerLevel >= 2 ? 0.3 : 0.7;
            if (
              bakerLevel > 0 &&
              nextElapsed >= pullDelay &&
              currentDisplayLen + pulledBreads.length < MAX_DISPLAY_BREADS
            ) {
              pulledBreads.push(slot.breadId);
              statsRef.current.bakedCount += 1;
              return {
                ...slot,
                breadId: null,
                status: 'empty',
                progress: 0,
                readyElapsed: 0,
              };
            }
            if (nextElapsed >= slot.burnGrace) {
              statsRef.current.burntCount += 1;
              sound.playError();
              return { ...slot, status: 'burnt', readyElapsed: slot.burnGrace };
            }
            return { ...slot, readyElapsed: nextElapsed };
          }
          return slot;
        }),
      );

      if (pulledBreads.length > 0) {
        sound.playTap();
        setDisplayBreads((prev) => {
          const next = [...prev, ...pulledBreads].slice(0, MAX_DISPLAY_BREADS);
          displayRef.current = next;
          return next;
        });
      }

      // 4. Auto-Baker (민지) loads dough into empty ovens automatically
      if (bakerLevel > 0) {
        bakerCooldownRef.current -= dt;
        if (bakerCooldownRef.current <= 0) {
          bakerCooldownRef.current = bakerCycleSec;
          const emptySlot = ovensRef.current.find((o) => o.status === 'empty');
          const bakingCount = ovensRef.current.filter(
            (o) => o.status === 'baking' || o.status === 'ready',
          ).length;

          if (emptySlot && displayRef.current.length + bakingCount < MAX_DISPLAY_BREADS) {
            // Prioritize bread currently requested by seated customers
            const wantedBread = customersRef.current
              .map((c) => c.breadId)
              .find(
                (bId): bId is BreadId =>
                  bId !== null &&
                  !displayRef.current.includes(bId) &&
                  !ovensRef.current.some((o) => o.breadId === bId) &&
                  hasIngredients(invRef.current, BREAD_RECIPES[bId].ingredients),
              );

            // Otherwise bake whichever bread we have least of on display
            const fallbackBread = [...BREAD_LIST]
              .sort(
                (a, b) =>
                  displayRef.current.filter((x) => x === a.id).length -
                  displayRef.current.filter((x) => x === b.id).length,
              )
              .find((b) => hasIngredients(invRef.current, b.ingredients))?.id;

            const chosen = wantedBread ?? fallbackBread;
            if (chosen) {
              const nextInv = consumeIngredients(invRef.current, BREAD_RECIPES[chosen].ingredients);
              invRef.current = nextInv;
              setInventory(nextInv);
              setOvens((prev) =>
                prev.map((slot) =>
                  slot.id === emptySlot.id
                    ? {
                        ...slot,
                        breadId: chosen,
                        status: 'baking',
                        progress: 0,
                        readyElapsed: 0,
                      }
                    : slot,
                ),
              );
            }
          }
        }
      }

      // 5. Auto-Barista (현우) brews coffee and auto-serves waiting customers
      if (baristaLevel > 0) {
        const hasCoffeeCustomer = customersRef.current.some((c) => c.coffeeId !== null);
        if (hasCoffeeCustomer) {
          baristaElapsedRef.current += dt;
          setBaristaProgress(Math.min(100, (baristaElapsedRef.current / baristaCycleSec) * 100));

          if (baristaElapsedRef.current >= baristaCycleSec) {
            baristaElapsedRef.current = 0;
            setBaristaProgress(0);

            // Find most urgent customer whose coffee (+ optional bread in display) can be served
            const sorted = [...customersRef.current].sort((a, b) => a.patience - b.patience);
            const target = sorted.find((c) => {
              if (!c.coffeeId) return false;
              const coffeeOk = hasIngredients(
                invRef.current,
                COFFEE_RECIPES[c.coffeeId].ingredients,
              );
              if (!coffeeOk) return false;
              if (c.breadId) {
                return displayRef.current.includes(c.breadId);
              }
              return true;
            });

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

              const coffeePrice = COFFEE_RECIPES[target.coffeeId].price;
              const breadPrice = target.breadId ? BREAD_RECIPES[target.breadId].price : 0;
              const goldenRoll = baristaLevel >= 2 && Math.random() < 0.5;
              let tip =
                getInteriorTipBonus(game.upgrades.interiorLevel) +
                getPromoterTipBonus(game.staff);
              if (target.patience >= 60) tip += 400;
              if (goldenRoll) tip += getGoldenTipBonus(game.upgrades.espressoLevel);
              if (target.breadId) tip += 400;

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

              cashRef.current += totalEarned;
              setCash(cashRef.current);
              sound.playCash();
              pushToast(
                `${STAFF_DEFS.barista.emoji} 현우 +${formatWon(totalEarned)}`,
                'cash',
                goldenRoll ? '✨ 알바 골든 크레마!' : '자동 서빙 완료',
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

      // 6. Promoter / Hall Manager (소라) auto-serves bread-only customers from display
      if (promoterLevel > 0) {
        promoterCooldownRef.current -= dt;
        if (promoterCooldownRef.current <= 0) {
          promoterCooldownRef.current = promoterCycleSec;
          const sorted = [...customersRef.current].sort((a, b) => a.patience - b.patience);
          const breadTarget = sorted.find(
            (c) => c.coffeeId === null && c.breadId !== null && displayRef.current.includes(c.breadId),
          );

          if (breadTarget && breadTarget.breadId) {
            const bIdx = displayRef.current.indexOf(breadTarget.breadId);
            if (bIdx !== -1) {
              const nextDisp = displayRef.current.filter((_, i) => i !== bIdx);
              displayRef.current = nextDisp;
              setDisplayBreads(nextDisp);
              setSelectedBreadIdx((prev) =>
                prev === null ? null : prev === bIdx ? null : prev > bIdx ? prev - 1 : prev,
              );

              const breadPrice = BREAD_RECIPES[breadTarget.breadId].price;
              const tip =
                getInteriorTipBonus(game.upgrades.interiorLevel) +
                getPromoterTipBonus(game.staff) +
                (breadTarget.patience >= 60 ? 400 : 0);

              const nextCombo = comboRef.current + 1;
              comboRef.current = nextCombo;
              setCombo(nextCombo);

              const totalEarned = breadPrice + tip;
              statsRef.current.bakeryRevenue += breadPrice;
              statsRef.current.tips += tip;
              statsRef.current.servedCount += 1;
              statsRef.current.autoServedCount += 1;
              statsRef.current.maxCombo = Math.max(statsRef.current.maxCombo, nextCombo);

              cashRef.current += totalEarned;
              setCash(cashRef.current);
              sound.playCash();
              pushToast(
                `${STAFF_DEFS.promoter.emoji} 소라 +${formatWon(totalEarned)}`,
                'cash',
                '빵 자동 서빙!',
              );

              const remaining = customersRef.current.filter((c) => c.id !== breadTarget.id);
              customersRef.current = remaining;
              setCustomers(remaining);
            }
          }
        }
      }

      // 7. Customer patience & dynamic spawning (scales up cleanly with hired staff!)
      setCustomers((prev) => {
        let lostAny = false;
        const updated: CustomerOrder[] = [];

        for (const c of prev) {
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
          updated.push({ ...c, patience: nextPatience, mood });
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
          updated.length < maxCustomers &&
          elapsedRef.current < dayDuration - 6;

        if (shouldSpawn) {
          const occupied = new Set(updated.map((c) => c.slotIndex));
          const slotList = maxCustomers >= 4 ? [0, 1, 2, 3] : [0, 1, 2];
          const freeSlot = slotList.find((s) => !occupied.has(s));
          if (freeSlot !== undefined) {
            updated.push(
              generateCustomerOrder(
                freeSlot,
                game.day,
                game.upgrades.interiorLevel,
                promoterLevel,
              ),
            );
            const rawBase = Math.max(2.6, 4.3 - (game.day - 1) * 0.12);
            const adjusted = Math.max(1.3, rawBase / trafficMultiplier);
            spawnCooldownRef.current = adjusted + Math.random() * 1.1;
          }
        }

        const sorted = updated.sort((a, b) => a.slotIndex - b.slotIndex);
        customersRef.current = sorted;
        return sorted;
      });
    }, 100);

    return () => window.clearInterval(interval);
  }, [
    bakerLevel,
    baristaLevel,
    dayDuration,
    game.day,
    game.staff,
    game.upgrades.espressoLevel,
    game.upgrades.interiorLevel,
    game.upgrades.ovenLevel,
    maxCustomers,
    paused,
    promoterLevel,
    pushToast,
    showRecipes,
    trafficMultiplier,
    triggerDayEnd,
  ]);

  // --- Player Barista actions ---
  const handleSelectCupTemp = (temp: CupTemp) => {
    sound.playTap();
    setCup({ ...EMPTY_CUP, temp });
  };

  const handleEspressoAction = () => {
    if (!cup.temp) {
      sound.playError();
      pushToast('먼저 HOT / ICE 컵을 골라주세요!', 'warn');
      return;
    }

    if (cup.espressoState === 'none') {
      if (!hasIngredients(inventory, { beans: 1 })) {
        sound.playError();
        pushToast('원두가 부족해요!', 'warn');
        return;
      }
      setInventory((inv) => {
        const next = consumeIngredients(inv, { beans: 1 });
        invRef.current = next;
        return next;
      });
      sound.playEspressoStart();
      setCup((prev) => ({
        ...prev,
        espressoState: 'pulling',
        espressoProgress: 0,
        espressoPerfect: false,
      }));
      return;
    }

    if (cup.espressoState === 'pulling') {
      const inGoldenZone = cup.espressoProgress >= 66 && cup.espressoProgress <= 94;
      if (inGoldenZone) {
        sound.playPerfect();
        pushToast('✨ 골든 크레마!', 'tip', '완벽 추출 보너스 적용');
      } else {
        sound.playTap();
      }
      setCup((prev) => ({
        ...prev,
        espressoState: 'done',
        espressoProgress: 100,
        espressoPerfect: inGoldenZone,
      }));
    }
  };

  const handleAddWater = () => {
    if (!cup.temp || cup.espressoState !== 'done') {
      sound.playError();
      pushToast('에스프레소를 먼저 추출하세요!', 'warn');
      return;
    }
    if (cup.hasWater) return;
    sound.playPour();
    setCup((prev) => ({ ...prev, hasWater: true }));
  };

  const handleAddMilk = () => {
    if (!cup.temp || cup.espressoState !== 'done') {
      sound.playError();
      pushToast('에스프레소를 먼저 추출하세요!', 'warn');
      return;
    }
    if (cup.hasMilk) return;
    if (!hasIngredients(inventory, { milk: 1 })) {
      sound.playError();
      pushToast('우유가 부족해요!', 'warn');
      return;
    }
    setInventory((inv) => {
      const next = consumeIngredients(inv, { milk: 1 });
      invRef.current = next;
      return next;
    });
    sound.playPour();
    setCup((prev) => ({ ...prev, hasMilk: true }));
  };

  const handleAddSyrup = () => {
    if (!cup.temp || cup.espressoState !== 'done') {
      sound.playError();
      pushToast('에스프레소를 먼저 추출하세요!', 'warn');
      return;
    }
    if (cup.hasSyrup) return;
    if (!hasIngredients(inventory, { syrup: 1 })) {
      sound.playError();
      pushToast('시럽이 부족해요!', 'warn');
      return;
    }
    setInventory((inv) => {
      const next = consumeIngredients(inv, { syrup: 1 });
      invRef.current = next;
      return next;
    });
    sound.playPour();
    setCup((prev) => ({ ...prev, hasSyrup: true }));
  };

  const handleTrashCup = () => {
    if (cup.temp === null) return;
    sound.playTap();
    setCup(EMPTY_CUP);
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
    setOvens((prev) =>
      prev.map((slot, i) =>
        i === emptyIdx
          ? {
              ...slot,
              breadId,
              status: 'baking',
              progress: 0,
              readyElapsed: 0,
            }
          : slot,
      ),
    );
  };

  const handleOvenSlotTap = (slotId: number) => {
    const slot = ovens.find((o) => o.id === slotId);
    if (!slot) return;

    if (slot.status === 'burnt') {
      sound.playTap();
      setOvens((prev) =>
        prev.map((o) =>
          o.id === slotId
            ? { ...o, breadId: null, status: 'empty', progress: 0, readyElapsed: 0 }
            : o,
        ),
      );
      pushToast('탄 빵을 버렸어요', 'warn');
      return;
    }

    if (slot.status === 'ready' && slot.breadId) {
      if (displayBreads.length >= MAX_DISPLAY_BREADS) {
        sound.playError();
        pushToast('빵 진열대가 가득 찼어요! (최대 6개)', 'warn');
        return;
      }
      const bakedId = slot.breadId;
      statsRef.current.bakedCount += 1;
      sound.playPerfect();
      setDisplayBreads((prev) => {
        const next = [...prev, bakedId];
        displayRef.current = next;
        return next;
      });
      setOvens((prev) =>
        prev.map((o) =>
          o.id === slotId
            ? { ...o, breadId: null, status: 'empty', progress: 0, readyElapsed: 0 }
            : o,
        ),
      );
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

    const coffeePrice = customer.coffeeId ? COFFEE_RECIPES[customer.coffeeId].price : 0;
    const breadPrice = customer.breadId ? BREAD_RECIPES[customer.breadId].price : 0;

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

    const totalEarned = coffeePrice + breadPrice + tip;
    statsRef.current.coffeeRevenue += coffeePrice;
    statsRef.current.bakeryRevenue += breadPrice;
    statsRef.current.tips += tip;
    statsRef.current.servedCount += 1;
    statsRef.current.maxCombo = Math.max(statsRef.current.maxCombo, nextCombo);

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

  // Clock
  const totalInGameMin = Math.floor((elapsedSec / dayDuration) * 540);
  const clockHour = 9 + Math.floor(totalInGameMin / 60);
  const clockMin = totalInGameMin % 60;
  const clockStr = `${String(clockHour).padStart(2, '0')}:${String(clockMin).padStart(2, '0')}`;
  const timeProgress = Math.min(100, (elapsedSec / dayDuration) * 100);
  const interestShortfall = Math.max(0, dailyInterest - cash);

  const readyOvenSlot = ovens.find((o) => o.status === 'ready');
  const burntOvenSlot = ovens.find((o) => o.status === 'burnt');
  const seatIndices = maxCustomers >= 4 ? [0, 1, 2, 3] : [0, 1, 2];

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
            aria-label={paused ? '재개' : '일시정지'}
          >
            {paused ? <Play size={16} /> : <Pause size={16} />}
          </button>
          <button
            type="button"
            className="glossy-circle-btn coral"
            onClick={onToggleMute}
            aria-label={muted ? '소리 켜기' : '음소거'}
          >
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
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
            setShowRecipes(true);
          }}
        >
          <div className="float-badge-icon teal">
            <BookOpen size={20} />
          </div>
          <span className="float-badge-label">레시피</span>
        </button>

        <div className="float-badge-btn static">
          <div className="float-badge-icon gold">
            <Home size={19} />
            <span className="badge-pip">{stageInfo.stage}</span>
          </div>
          <span className="float-badge-label">상환 {stageInfo.repaidPct}%</span>
        </div>

        {activeStaffCount > 0 && (
          <div className="float-badge-btn static">
            <div className="float-badge-icon purple">
              <Users size={19} />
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
              <Flame size={20} />
            </div>
            <span className="float-badge-label">{combo}연속!</span>
          </div>
        )}
      </aside>

      {/* Right Floating Glossy Side Badges */}
      <aside className="side-badges right">
        <div className="float-badge-btn static">
          <div className="float-badge-icon clock-orb">
            <Clock size={19} />
          </div>
          <span className="float-badge-label">{clockStr}</span>
          <div className="mini-time-track">
            <div className="mini-time-fill" style={{ width: `${timeProgress}%` }} />
          </div>
        </div>

        <button
          type="button"
          className="float-badge-btn"
          onClick={triggerDayEnd}
          title="영업 조기 마감"
        >
          <div className="float-badge-icon coral">
            <FastForward size={18} />
          </div>
          <span className="float-badge-label">영업마감</span>
        </button>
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
            <span>{STAFF_DEFS.promoter.emoji} 소라 4석·모객</span>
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
            onClick={() => handleOvenSlotTap((readyOvenSlot ?? burntOvenSlot)!.id)}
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
              onClick={() => handleServeCustomer(customer)}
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

          <div className="dock-display-mini">
            {Array.from({ length: MAX_DISPLAY_BREADS }).map((_, idx) => {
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
