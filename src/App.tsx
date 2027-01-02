import React, { useEffect, useState } from 'react';
import { SAVE_STORAGE_KEY } from './game/constants';
import {
  createNewGame,
  hireOrUpgradeStaff,
  normalizeGameState,
  purchaseSupplies,
  purchaseUpgrade,
  repayDebt,
  settleDayEnd,
  toggleStaffShift,
} from './game/economy';
import {
  convertIngredientToEnergy,
  mergeBoardTiles,
  shipMasterTile,
  spawnMergeTile,
} from './game/mergeLab';
import { sound } from './game/sound';
import {
  DifficultyId,
  GameState,
  IngredientId,
  Inventory,
  MergeChainId,
  SecretRecipeDef,
  StaffRoleId,
  UpgradesState,
} from './game/types';
import { DayPlayScreen } from './components/DayPlayScreen';
import { DaySettlementScreen, EndOfDayMarketScreen } from './components/EndOfDayScreen';
import { BankruptScreen, TitleScreen, VictoryScreen } from './components/TitleAndEndingScreens';

function loadSavedGame(): GameState | null {
  try {
    const raw = localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return null;
    return normalizeGameState(JSON.parse(raw) as GameState);
  } catch {
    return null;
  }
}

export const App: React.FC = () => {
  const [savedGame, setSavedGame] = useState<GameState | null>(() => loadSavedGame());
  const [game, setGame] = useState<GameState | null>(null);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    if (!game) return;
    try {
      localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(game));
      setSavedGame(game);
    } catch {
      // ignore storage quota issues
    }
  }, [game]);

  const handleToggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      sound.muted = next;
      return next;
    });
  };

  const handleStartNew = (difficulty: DifficultyId) => {
    setGame(createNewGame(difficulty));
  };

  const handleContinue = () => {
    if (savedGame) {
      setGame(normalizeGameState(savedGame));
    }
  };

  const handleFinishDay = (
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
  ) => {
    setGame((prev) => {
      if (!prev) return prev;
      const settled = settleDayEnd(prev, dayStats, endCash, endInventory);
      if (settled.phase === 'bankrupt') {
        sound.playError();
      } else {
        sound.playCash();
      }
      return settled;
    });
  };

  const handleProceedToMarket = () => {
    setGame((prev) => (prev ? { ...prev, phase: 'eod_market' } : prev));
  };

  const handleBuySupplies = (cart: Partial<Record<IngredientId, number>>) => {
    setGame((prev) => {
      if (!prev) return prev;
      const next = purchaseSupplies(prev, cart);
      if (next.phase === 'bankrupt') {
        sound.playError();
      }
      return next;
    });
  };

  const handleRepayDebt = (amount: number) => {
    setGame((prev) => {
      if (!prev) return prev;
      const next = repayDebt(prev, amount);
      if (next.phase === 'victory') {
        sound.playVictory();
      }
      return next;
    });
  };

  const handleBuyUpgrade = (key: keyof UpgradesState) => {
    setGame((prev) => {
      if (!prev) return prev;
      const next = purchaseUpgrade(prev, key);
      if (next.phase === 'bankrupt') sound.playError();
      return next;
    });
  };

  const handleHireOrUpgradeStaff = (roleId: StaffRoleId) => {
    setGame((prev) => {
      if (!prev) return prev;
      const next = hireOrUpgradeStaff(prev, roleId);
      if (next.phase === 'bankrupt') sound.playError();
      return next;
    });
  };

  const handleToggleStaffShift = (roleId: StaffRoleId) => {
    setGame((prev) => (prev ? toggleStaffShift(prev, roleId) : prev));
  };

  const handleSpawnMergeTile = (chain: MergeChainId) => {
    setGame((prev) => (prev ? spawnMergeTile(prev, chain) : prev));
  };

  const handleMergeTiles = (fromIdx: number, toIdx: number): SecretRecipeDef | null => {
    if (!game) return null;
    const { nextState, newlyDiscovered } = mergeBoardTiles(game, fromIdx, toIdx);
    setGame(nextState);
    return newlyDiscovered;
  };

  const handleShipMaster = (slotIdx: number) => {
    setGame((prev) => (prev ? shipMasterTile(prev, slotIdx) : prev));
  };

  const handleConvertIngredient = (id: Extract<IngredientId, 'beans' | 'flour'>) => {
    setGame((prev) => (prev ? convertIngredientToEnergy(prev, id) : prev));
  };

  const handleStartNextDay = () => {
    setGame((prev) =>
      prev
        ? {
            ...prev,
            day: prev.day + 1,
            phase: 'day_active',
          }
        : prev,
    );
  };

  const handleBackToTitle = () => {
    localStorage.removeItem(SAVE_STORAGE_KEY);
    setSavedGame(null);
    setGame(null);
  };

  if (!game || game.phase === 'title') {
    return (
      <div className="app-viewport">
        <TitleScreen
          savedGame={savedGame}
          onStartNew={handleStartNew}
          onContinue={handleContinue}
        />
      </div>
    );
  }

  return (
    <div className="app-viewport">
      {game.phase === 'day_active' && (
        <DayPlayScreen
          key={`day-${game.day}`}
          game={game}
          muted={muted}
          onToggleMute={handleToggleMute}
          onFinishDay={handleFinishDay}
        />
      )}
      {game.phase === 'day_settlement' && (
        <DaySettlementScreen game={game} onProceedToMarket={handleProceedToMarket} />
      )}
      {game.phase === 'eod_market' && (
        <EndOfDayMarketScreen
          game={game}
          onBuySupplies={handleBuySupplies}
          onRepayDebt={handleRepayDebt}
          onBuyUpgrade={handleBuyUpgrade}
          onHireOrUpgradeStaff={handleHireOrUpgradeStaff}
          onToggleStaffShift={handleToggleStaffShift}
          onSpawnMergeTile={handleSpawnMergeTile}
          onMergeTiles={handleMergeTiles}
          onShipMaster={handleShipMaster}
          onConvertIngredient={handleConvertIngredient}
          onStartNextDay={handleStartNextDay}
        />
      )}
      {game.phase === 'victory' && <VictoryScreen game={game} onRestart={handleBackToTitle} />}
      {game.phase === 'bankrupt' && <BankruptScreen game={game} onRestart={handleBackToTitle} />}
    </div>
  );
};

export default App;
