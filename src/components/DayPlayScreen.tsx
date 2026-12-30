import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Clock,
  Flame,
  Pause,
  Play,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  AlertTriangle,
  FastForward,
} from 'lucide-react';
import {
  BREAD_LIST,
  BREAD_RECIPES,
  COFFEE_LIST,
  COFFEE_RECIPES,
  DIFFICULTIES,
  MAX_CUSTOMERS,
  MAX_DISPLAY_BREADS,
} from '../game/constants';
import {
  calculateDailyInterest,
  consumeIngredients,
  formatWon,
  getBakeSpeedMultiplier,
  getBurnGraceBonus,
  getEspressoDurationMs,
  getGoldenTipBonus,
  getInteriorTipBonus,
  getOvenSlotCount,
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

  const [elapsedSec, setElapsedSec] = useState(0);
  const [paused, setPaused] = useState(false);
  const [showRecipes, setShowRecipes] = useState(false);
  const [cash, setCash] = useState(game.cash);
  const [inventory, setInventory] = useState<Inventory>({ ...game.inventory });

  const [customers, setCustomers] = useState<CustomerOrder[]>([]);
  const [cup, setCup] = useState<CupBuilderState>(EMPTY_CUP);
  const [displayBreads, setDisplayBreads] = useState<BreadId[]>([]);
  const [selectedBreadIdx, setSelectedBreadIdx] = useState<number | null>(null);

  const ovenCount = getOvenSlotCount(game.upgrades.ovenLevel);
  const [ovens, setOvens] = useState<OvenSlot[]>(() =>
    Array.from({ length: ovenCount }, (_, idx) => ({
      id: idx,
      breadId: null,
      status: 'empty',
      progress: 0,
      readyElapsed: 0,
      burnGrace: 9,
    })),
  );

  const [combo, setCombo] = useState(0);
  const [toasts, setToasts] = useState<FloatingToast[]>([]);

  // Mutable day stats tracked in ref so day-end callback always gets exact numbers
  const statsRef = useRef({
    coffeeRevenue: 0,
    bakeryRevenue: 0,
    tips: 0,
    servedCount: 0,
    missedCount: 0,
    bakedCount: 0,
    burntCount: 0,
    maxCombo: 0,
  });
  const finishedRef = useRef(false);
  const spawnCooldownRef = useRef(1.2);
  const elapsedRef = useRef(0);
  const toastSeqRef = useRef(1);
  const cashRef = useRef(cash);
  const invRef = useRef(inventory);
  cashRef.current = cash;
  invRef.current = inventory;

  const pushToast = useCallback(
    (text: string, kind: FloatingToast['kind'], subtext?: string) => {
      const id = toastSeqRef.current++;
      setToasts((prev) => [...prev.slice(-3), { id, text, subtext, kind }]);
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

  // Main 100ms simulation tick
  useEffect(() => {
    if (paused || showRecipes) return;

    const espressoMs = getEspressoDurationMs(game.upgrades.espressoLevel);
    const bakeSpeed = getBakeSpeedMultiplier(game.upgrades.ovenLevel);
    const burnBonus = getBurnGraceBonus(game.upgrades.ovenLevel);

    const interval = window.setInterval(() => {
      const dt = 0.1;

      // 1. Advance clock
      setElapsedSec((prev) => {
        const next = prev + dt;
        elapsedRef.current = next;
        if (next >= dayDuration) {
          window.setTimeout(() => triggerDayEnd(), 50);
          return dayDuration;
        }
        return next;
      });

      // 2. Espresso pulling progress
      setCup((prev) => {
        if (prev.espressoState !== 'pulling') return prev;
        const step = (100 / espressoMs) * 100; // per 100ms
        const nextProgress = prev.espressoProgress + step;
        if (nextProgress >= 100) {
          sound.playTap();
          return {
            ...prev,
            espressoState: 'done',
            espressoProgress: 100,
          };
        }
        return { ...prev, espressoProgress: nextProgress };
      });

      // 3. Ovens baking & burning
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
          if (slot.status === 'ready') {
            const nextElapsed = slot.readyElapsed + dt;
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

      // 4. Customer patience & spawning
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
          setCombo(0);
          sound.playError();
          pushToast('손님이 기다리다 떠났어요!', 'warn');
        }

        spawnCooldownRef.current -= dt;
        // Stop spawning in final 8 seconds before closing
        const shouldSpawn =
          spawnCooldownRef.current <= 0 &&
          updated.length < MAX_CUSTOMERS &&
          elapsedRef.current < dayDuration - 8;

        if (shouldSpawn) {
          const occupied = new Set(updated.map((c) => c.slotIndex));
          const freeSlot = [0, 1, 2].find((s) => !occupied.has(s));
          if (freeSlot !== undefined) {
            updated.push(
              generateCustomerOrder(freeSlot, game.day, game.upgrades.interiorLevel),
            );
            // Spawn pace speeds up gently across days
            const baseInterval = Math.max(3.6, 6.4 - (game.day - 1) * 0.25);
            spawnCooldownRef.current = baseInterval + Math.random() * 2.2;
          }
        }

        return updated.sort((a, b) => a.slotIndex - b.slotIndex);
      });
    }, 100);

    return () => window.clearInterval(interval);
  }, [
    dayDuration,
    game.day,
    game.upgrades.espressoLevel,
    game.upgrades.interiorLevel,
    game.upgrades.ovenLevel,
    paused,
    pushToast,
    showRecipes,
    triggerDayEnd,
  ]);

  // --- Barista actions ---
  const handleSelectCupTemp = (temp: CupTemp) => {
    sound.playTap();
    setCup({
      ...EMPTY_CUP,
      temp,
    });
  };

  const handleEspressoAction = () => {
    if (!cup.temp) {
      sound.playError();
      pushToast('먼저 HOT 또는 ICE 컵을 선택하세요!', 'warn');
      return;
    }

    if (cup.espressoState === 'none') {
      if (!hasIngredients(inventory, { beans: 1 })) {
        sound.playError();
        pushToast('원두가 부족해요!', 'warn');
        return;
      }
      setInventory((inv) => consumeIngredients(inv, { beans: 1 }));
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
    setInventory((inv) => consumeIngredients(inv, { milk: 1 }));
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
    setInventory((inv) => consumeIngredients(inv, { syrup: 1 }));
    sound.playPour();
    setCup((prev) => ({ ...prev, hasSyrup: true }));
  };

  const handleTrashCup = () => {
    if (cup.temp === null) return;
    sound.playTap();
    setCup(EMPTY_CUP);
  };

  // --- Bakery actions ---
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
    setInventory((inv) => consumeIngredients(inv, recipe.ingredients));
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
      setDisplayBreads((prev) => [...prev, bakedId]);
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

  // --- Serve Customer ---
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
            ? { ...c, patience: Math.max(5, c.patience - 12), feedback: '주문과 달라요!' }
            : c,
        ),
      );
      return;
    }

    // Exact match! Calculate payout + tips
    const coffeePrice = customer.coffeeId ? COFFEE_RECIPES[customer.coffeeId].price : 0;
    const breadPrice = customer.breadId ? BREAD_RECIPES[customer.breadId].price : 0;

    let tip = getInteriorTipBonus(game.upgrades.interiorLevel);
    if (customer.patience >= 65) tip += 500; // fast service tip
    if (customer.coffeeId && cup.espressoPerfect) {
      tip += getGoldenTipBonus(game.upgrades.espressoLevel);
    }
    if (customer.coffeeId && customer.breadId) {
      tip += 400; // set menu satisfaction bonus
    }

    const nextCombo = combo + 1;
    if (nextCombo >= 3) {
      tip += Math.min(1_500, (nextCombo - 2) * 300);
    }

    const totalEarned = coffeePrice + breadPrice + tip;
    statsRef.current.coffeeRevenue += coffeePrice;
    statsRef.current.bakeryRevenue += breadPrice;
    statsRef.current.tips += tip;
    statsRef.current.servedCount += 1;
    statsRef.current.maxCombo = Math.max(statsRef.current.maxCombo, nextCombo);

    setCash((prev) => prev + totalEarned);
    setCombo(nextCombo);
    sound.playCash();
    pushToast(
      `+${formatWon(totalEarned)}`,
      'cash',
      tip > 0 ? `팁 +${formatWon(tip)}${nextCombo >= 3 ? ` · 🔥${nextCombo}콤보` : ''}` : undefined,
    );

    // Clear consumed items from tray & display
    if (customer.coffeeId) {
      setCup(EMPTY_CUP);
    }
    if (customer.breadId && selectedBreadIdx !== null) {
      setDisplayBreads((prev) => prev.filter((_, i) => i !== selectedBreadIdx));
      setSelectedBreadIdx(null);
    }

    // Remove served customer
    setCustomers((prev) => prev.filter((c) => c.id !== customer.id));
  };

  // Clock display: 09:00 to 18:00 (9 hours = 540 in-game minutes)
  const totalInGameMin = Math.floor((elapsedSec / dayDuration) * 540);
  const clockHour = 9 + Math.floor(totalInGameMin / 60);
  const clockMin = totalInGameMin % 60;
  const clockStr = `${String(clockHour).padStart(2, '0')}:${String(clockMin).padStart(2, '0')}`;
  const timeProgress = Math.min(100, (elapsedSec / dayDuration) * 100);
  const interestShortfall = Math.max(0, dailyInterest - cash);

  return (
    <div className="play-shell">
      {/* Top HUD */}
      <header className="hud-bar">
        <div className="hud-top-row">
          <div className="hud-day-badge">
            <span className="day-pill">DAY {game.day}</span>
            <span className="clock-pill">
              <Clock size={14} /> {clockStr}
            </span>
            {combo >= 2 && <span className="combo-pill">🔥 {combo}연속</span>}
          </div>

          <div className="hud-actions">
            <button
              className="icon-btn"
              onClick={() => setShowRecipes(true)}
              title="레시피 보기"
              aria-label="레시피 보기"
            >
              <BookOpen size={17} />
            </button>
            <button
              className="icon-btn"
              onClick={() => setPaused((p) => !p)}
              title={paused ? '재개' : '일시정지'}
              aria-label={paused ? '재개' : '일시정지'}
            >
              {paused ? <Play size={17} /> : <Pause size={17} />}
            </button>
            <button
              className="icon-btn"
              onClick={onToggleMute}
              title={muted ? '소리 켜기' : '음소거'}
              aria-label={muted ? '소리 켜기' : '음소거'}
            >
              {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
            </button>
            <button
              className="icon-btn danger-soft"
              onClick={triggerDayEnd}
              title="영업 조기 마감"
              aria-label="영업 조기 마감"
            >
              <FastForward size={17} />
            </button>
          </div>
        </div>

        <div className="time-track">
          <div className="time-fill" style={{ width: `${timeProgress}%` }} />
        </div>

        <div className="hud-finance-row">
          <div className="finance-chip cash">
            <span className="chip-label">보유 현금</span>
            <strong className="chip-value">{formatWon(cash)}</strong>
          </div>
          <div className={`finance-chip interest ${interestShortfall > 0 ? 'warning' : 'safe'}`}>
            <span className="chip-label">오늘 낼 이자</span>
            <strong className="chip-value">
              {formatWon(dailyInterest)}
              {interestShortfall > 0 ? ' ⚠️' : ' ✓'}
            </strong>
          </div>
          <div className="finance-chip debt">
            <span className="chip-label">남은 빚</span>
            <strong className="chip-value">{formatWon(game.debt)}</strong>
          </div>
        </div>
      </header>

      {/* Floating Toasts */}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast-item ${t.kind}`}>
            <span>{t.text}</span>
            {t.subtext && <small>{t.subtext}</small>}
          </div>
        ))}
      </div>

      {/* Customer Counter */}
      <section className="counter-section">
        <div className="counter-grid">
          {[0, 1, 2].map((slotIdx) => {
            const customer = customers.find((c) => c.slotIndex === slotIdx);
            if (!customer) {
              return (
                <div key={slotIdx} className="customer-slot empty">
                  <span className="empty-seat-dot" />
                  <small>손님 대기중...</small>
                </div>
              );
            }
            const readyToServe = doesTrayMatchCustomer(customer);
            const patienceClass =
              customer.patience > 55 ? 'good' : customer.patience > 25 ? 'mid' : 'low';

            return (
              <button
                key={customer.id}
                type="button"
                className={`customer-card ${readyToServe ? 'match-ready' : ''} ${patienceClass}`}
                onClick={() => handleServeCustomer(customer)}
              >
                <div className="customer-head">
                  <CustomerAvatar archetypeId={customer.archetypeId} mood={customer.mood} size={46} />
                  <div className="customer-meta">
                    <div className="customer-name">{customer.name}</div>
                    <div className="patience-bar">
                      <div
                        className={`patience-fill ${patienceClass}`}
                        style={{ width: `${Math.max(0, customer.patience)}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="order-bubble">
                  {customer.coffeeId && (
                    <div className="order-item-pill">
                      <MiniCoffeeBadgeSvg coffeeId={customer.coffeeId} size={22} />
                      <span>{COFFEE_RECIPES[customer.coffeeId].shortName}</span>
                    </div>
                  )}
                  {customer.breadId && (
                    <div className="order-item-pill bread">
                      <BreadSvg breadId={customer.breadId} size={20} />
                      <span>{BREAD_RECIPES[customer.breadId].shortName}</span>
                    </div>
                  )}
                </div>

                <div className={`serve-cta ${readyToServe ? 'active' : ''}`}>
                  {readyToServe ? '✨ 탭하여 서빙!' : customer.feedback ?? customer.dialogue}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Active Serving Tray Bar */}
      <section className="tray-bar">
        <div className="tray-label">서빙 트레이</div>
        <div className="tray-items">
          <div className={`tray-slot ${resolvedCoffeeId ? 'filled' : ''}`}>
            {resolvedCoffeeId ? (
              <>
                <MiniCoffeeBadgeSvg coffeeId={resolvedCoffeeId} size={24} />
                <span>{COFFEE_RECIPES[resolvedCoffeeId].shortName}</span>
                {cup.espressoPerfect && <Sparkles size={13} className="gold-icon" />}
              </>
            ) : (
              <span className="muted-txt">커피 없음</span>
            )}
          </div>
          <span className="tray-plus">+</span>
          <button
            type="button"
            className={`tray-slot clickable ${selectedBreadId ? 'filled' : ''}`}
            onClick={() => selectedBreadIdx !== null && setSelectedBreadIdx(null)}
            title="선택 취소"
          >
            {selectedBreadId ? (
              <>
                <BreadSvg breadId={selectedBreadId} size={22} />
                <span>{BREAD_RECIPES[selectedBreadId].shortName}</span>
              </>
            ) : (
              <span className="muted-txt">빵 선택</span>
            )}
          </button>
        </div>
      </section>

      {/* Dual Workstation: Barista (Left) + Bakery Oven & Display (Right) */}
      <section className="workstation-grid">
        {/* Barista Coffee Station */}
        <div className="station-panel barista-panel">
          <div className="station-header">
            <h3>☕ 커피 바</h3>
            <button
              type="button"
              className="mini-trash-btn"
              onClick={handleTrashCup}
              disabled={cup.temp === null}
              title="컵 비우기"
            >
              <Trash2 size={14} /> 폐기
            </button>
          </div>

          <div className="barista-preview">
            <CoffeeCupSvg cup={cup} size={74} />
            <div className="cup-status-info">
              <div className="cup-recipe-name">
                {resolvedCoffeeId
                  ? `${COFFEE_RECIPES[resolvedCoffeeId].name} ✓`
                  : cup.temp === null
                    ? '1. 컵을 고르세요'
                    : cup.espressoState === 'none'
                      ? '2. 에스프레소 추출'
                      : cup.espressoState === 'pulling'
                        ? '황금 구간에 멈추세요!'
                        : '3. 물 / 우유 / 시럽'}
              </div>
              {/* Espresso extraction gauge */}
              <div className="espresso-gauge">
                <div className="golden-zone" />
                <div
                  className={`espresso-fill ${cup.espressoPerfect ? 'perfect' : ''}`}
                  style={{ width: `${cup.espressoProgress}%` }}
                />
              </div>
            </div>
          </div>

          {/* Step 1: Cup Temp */}
          <div className="btn-row-2">
            <button
              type="button"
              className={`action-btn hot ${cup.temp === 'hot' ? 'selected' : ''}`}
              onClick={() => handleSelectCupTemp('hot')}
            >
              🔥 HOT 컵
            </button>
            <button
              type="button"
              className={`action-btn ice ${cup.temp === 'ice' ? 'selected' : ''}`}
              onClick={() => handleSelectCupTemp('ice')}
            >
              🧊 ICE 컵
            </button>
          </div>

          {/* Step 2: Espresso Extraction */}
          <button
            type="button"
            className={`action-btn espresso-btn ${
              cup.espressoState === 'pulling'
                ? 'pulling'
                : cup.espressoState === 'done'
                  ? 'done'
                  : ''
            }`}
            onClick={handleEspressoAction}
            disabled={cup.espressoState === 'done'}
          >
            {cup.espressoState === 'pulling' ? (
              <>✨ 지금 멈춤! (골든 크레마)</>
            ) : cup.espressoState === 'done' ? (
              <>✓ 샷 추출 완료 {cup.espressoPerfect ? '✨' : ''}</>
            ) : (
              <>
                🫘 에스프레소 추출 <span className="stock-tag">{inventory.beans}</span>
              </>
            )}
          </button>

          {/* Step 3: Add-ins */}
          <div className="btn-row-3">
            <button
              type="button"
              className={`action-btn addin ${cup.hasWater ? 'selected' : ''}`}
              onClick={handleAddWater}
            >
              💧 물
            </button>
            <button
              type="button"
              className={`action-btn addin ${cup.hasMilk ? 'selected' : ''} ${
                inventory.milk === 0 ? 'out' : ''
              }`}
              onClick={handleAddMilk}
            >
              🥛 우유 <span className="stock-tag">{inventory.milk}</span>
            </button>
            <button
              type="button"
              className={`action-btn addin ${cup.hasSyrup ? 'selected' : ''} ${
                inventory.syrup === 0 ? 'out' : ''
              }`}
              onClick={handleAddSyrup}
            >
              🍯 시럽 <span className="stock-tag">{inventory.syrup}</span>
            </button>
          </div>
        </div>

        {/* Bakery & Oven Station */}
        <div className="station-panel bakery-panel">
          <div className="station-header">
            <h3>🥐 제빵 & 진열대</h3>
            <span className="inv-mini">
              🌾{inventory.flour} 🧈{inventory.butter} 🍫{inventory.choco}
            </span>
          </div>

          {/* Display Case */}
          <div className="display-case">
            <div className="sub-label">진열대 ({displayBreads.length}/{MAX_DISPLAY_BREADS}) · 탭해서 트레이에 담기</div>
            <div className="display-slots">
              {Array.from({ length: MAX_DISPLAY_BREADS }).map((_, idx) => {
                const bId = displayBreads[idx];
                const isSelected = selectedBreadIdx === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    className={`display-slot ${bId ? 'occupied' : ''} ${isSelected ? 'selected' : ''}`}
                    onClick={() => bId && handleSelectDisplayBread(idx)}
                    disabled={!bId}
                    title={bId ? BREAD_RECIPES[bId].name : '빈 진열칸'}
                  >
                    {bId ? (
                      <>
                        <BreadSvg breadId={bId} size={28} />
                        <span className="slot-mini-name">{BREAD_RECIPES[bId].shortName}</span>
                      </>
                    ) : (
                      <span className="empty-dot">·</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Oven Slots */}
          <div className="oven-section">
            <div className="sub-label">
              <Flame size={13} /> 실시간 오븐 ({ovenCount}구) · 완성되면 바로 꺼내세요!
            </div>
            <div className={`oven-grid slots-${ovenCount}`}>
              {ovens.map((slot) => {
                const burnRatio =
                  slot.status === 'ready'
                    ? Math.max(0, 100 - (slot.readyElapsed / slot.burnGrace) * 100)
                    : 0;
                return (
                  <button
                    key={slot.id}
                    type="button"
                    className={`oven-slot ${slot.status}`}
                    onClick={() => handleOvenSlotTap(slot.id)}
                  >
                    {slot.status === 'empty' && <span className="oven-empty">빈 오븐</span>}
                    {slot.status === 'baking' && slot.breadId && (
                      <>
                        <BreadSvg breadId={slot.breadId} size={26} />
                        <div className="oven-bar">
                          <div className="oven-bar-fill" style={{ width: `${slot.progress}%` }} />
                        </div>
                        <small>{Math.round(slot.progress)}%</small>
                      </>
                    )}
                    {slot.status === 'ready' && slot.breadId && (
                      <>
                        <BreadSvg breadId={slot.breadId} size={28} />
                        <strong className="oven-ready-txt">🔔 꺼내기!</strong>
                        <div className="oven-bar burn-bar">
                          <div className="oven-bar-fill burn" style={{ width: `${burnRatio}%` }} />
                        </div>
                      </>
                    )}
                    {slot.status === 'burnt' && slot.breadId && (
                      <>
                        <BreadSvg breadId={slot.breadId} burnt size={26} />
                        <strong className="oven-burnt-txt">🔥 탄 빵 버리기</strong>
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Start Baking Dough Buttons */}
          <div className="dough-row">
            {BREAD_LIST.map((bread) => {
              const canBake = hasIngredients(inventory, bread.ingredients);
              return (
                <button
                  key={bread.id}
                  type="button"
                  className={`dough-btn ${!canBake ? 'out' : ''}`}
                  onClick={() => handleStartBake(bread.id)}
                >
                  <BreadSvg breadId={bread.id} size={24} />
                  <span>{bread.shortName}</span>
                  <small>
                    {bread.id === 'choco_muffin' ? '🌾1 🍫1' : '🌾1 🧈1'}
                  </small>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Low interest warning banner */}
      {interestShortfall > 0 && elapsedSec > dayDuration * 0.45 && (
        <div className="interest-alert-strip">
          <AlertTriangle size={15} />
          <span>
            마감까지 <strong>{formatWon(interestShortfall)}</strong> 더 벌어야 오늘 대출 이자를 낼 수 있어요!
          </span>
        </div>
      )}

      {/* Pause Overlay */}
      {paused && (
        <div className="modal-backdrop">
          <div className="modal-card compact">
            <h2>☕ 잠시 쉬는 중</h2>
            <p>DAY {game.day} 영업이 일시정지되었습니다.</p>
            <button type="button" className="primary-btn" onClick={() => setPaused(false)}>
              영업 재개하기
            </button>
          </div>
        </div>
      )}

      {/* Recipe Book Modal */}
      {showRecipes && (
        <div className="modal-backdrop" onClick={() => setShowRecipes(false)}>
          <div className="modal-card recipe-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>📖 카페 레시피 북</h2>
              <button type="button" className="close-btn" onClick={() => setShowRecipes(false)}>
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
