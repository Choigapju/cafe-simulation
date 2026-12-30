import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Package,
  Sparkles,
  TrendingDown,
  Wrench,
} from 'lucide-react';
import { INGREDIENT_LIST, INGREDIENTS, UPGRADE_DEFS } from '../game/constants';
import { calculateDailyInterest, formatWon } from '../game/economy';
import { sound } from '../game/sound';
import { GameState, IngredientId, UpgradesState } from '../game/types';

interface SettlementProps {
  game: GameState;
  onProceedToMarket: () => void;
}

export const DaySettlementScreen: React.FC<SettlementProps> = ({
  game,
  onProceedToMarket,
}) => {
  const s = game.lastDaySummary;
  if (!s) return null;

  const gross = s.coffeeRevenue + s.bakeryRevenue + s.tips;
  const netAfterInterest = gross - s.interestDue;

  return (
    <div className="eod-shell">
      <div className="eod-card">
        <div className="eod-badge">DAY {s.day} 영업 마감</div>
        <h1 className="eod-title">일일 정산 영수증</h1>

        <div className="receipt-box">
          <div className="receipt-row">
            <span>☕ 커피 매출</span>
            <strong>{formatWon(s.coffeeRevenue)}</strong>
          </div>
          <div className="receipt-row">
            <span>🥐 베이커리 매출</span>
            <strong>{formatWon(s.bakeryRevenue)}</strong>
          </div>
          <div className="receipt-row">
            <span>✨ 손님 팁 수입</span>
            <strong className="green-txt">+{formatWon(s.tips)}</strong>
          </div>
          <div className="receipt-divider" />
          <div className="receipt-row">
            <span>오늘 총 수입</span>
            <strong>{formatWon(gross)}</strong>
          </div>
          <div className="receipt-row danger-row">
            <span>🏦 일일 대출 이자 납부 완료</span>
            <strong>-{formatWon(s.interestDue)}</strong>
          </div>
          <div className="receipt-divider" />
          <div className="receipt-row total">
            <span>오늘 순수익 (이자 차감 후)</span>
            <strong className={netAfterInterest >= 0 ? 'green-txt' : 'red-txt'}>
              {netAfterInterest >= 0 ? '+' : ''}
              {formatWon(netAfterInterest)}
            </strong>
          </div>
        </div>

        <div className="mini-kpi-grid">
          <div className="mini-kpi">
            <small>서빙 성공</small>
            <strong>{s.servedCount}명</strong>
          </div>
          <div className="mini-kpi">
            <small>놓친 손님</small>
            <strong className={s.missedCount > 0 ? 'red-txt' : ''}>{s.missedCount}명</strong>
          </div>
          <div className="mini-kpi">
            <small>탄 빵</small>
            <strong className={s.burntCount > 0 ? 'red-txt' : ''}>{s.burntCount}개</strong>
          </div>
          <div className="mini-kpi">
            <small>최고 콤보</small>
            <strong>{s.maxCombo}연속</strong>
          </div>
        </div>

        <div className="balance-banner">
          <div>
            <small>현재 보유 현금</small>
            <strong>{formatWon(game.cash)}</strong>
          </div>
          <div>
            <small>남은 대출 잔액</small>
            <strong className="red-txt">{formatWon(game.debt)}</strong>
          </div>
        </div>

        <button
          type="button"
          className="primary-btn full"
          onClick={() => {
            sound.playTap();
            onProceedToMarket();
          }}
        >
          원자재 발주 & 대출 상환하기 <ArrowRight size={18} />
        </button>
      </div>
    </div>
  );
};

interface EndOfDayMarketProps {
  game: GameState;
  onBuySupplies: (cart: Partial<Record<IngredientId, number>>) => void;
  onRepayDebt: (amount: number) => void;
  onBuyUpgrade: (key: keyof UpgradesState) => void;
  onStartNextDay: () => void;
}

export const EndOfDayMarketScreen: React.FC<EndOfDayMarketProps> = ({
  game,
  onBuySupplies,
  onRepayDebt,
  onBuyUpgrade,
  onStartNextDay,
}) => {
  const [tab, setTab] = useState<'supplies' | 'bank' | 'upgrades'>('supplies');
  const [cart, setCart] = useState<Partial<Record<IngredientId, number>>>({});

  const cartTotal = useMemo(() => {
    return Object.entries(cart).reduce((sum, [id, packs]) => {
      const def = INGREDIENTS[id as IngredientId];
      return sum + def.packPrice * (packs ?? 0);
    }, 0);
  }, [cart]);

  const shortfall = Math.max(0, cartTotal - game.cash);
  const projectedDebt = game.debt + shortfall;
  const wouldBankrupt = projectedDebt > game.debtLimit;

  const debtProgressPct = Math.max(
    0,
    Math.min(100, Math.round(((game.initialDebt - game.debt) / game.initialDebt) * 100)),
  );
  const debtRiskPct = Math.min(100, Math.round((game.debt / game.debtLimit) * 100));
  const tomorrowInterest = calculateDailyInterest(game.debt, game.dailyInterestRate);

  const adjustCart = (id: IngredientId, delta: number) => {
    sound.playTap();
    setCart((prev) => {
      const next = Math.max(0, (prev[id] ?? 0) + delta);
      return { ...prev, [id]: next };
    });
  };

  const applyRecommendedBundle = () => {
    sound.playTap();
    const rec: Partial<Record<IngredientId, number>> = {};
    for (const item of INGREDIENT_LIST) {
      const target = item.id === 'beans' || item.id === 'flour' ? 14 : 10;
      const missing = Math.max(0, target - game.inventory[item.id]);
      if (missing > 0) {
        rec[item.id] = Math.ceil(missing / item.packSize);
      }
    }
    setCart(rec);
  };

  const handleConfirmPurchase = () => {
    if (cartTotal <= 0) return;
    sound.playCash();
    onBuySupplies(cart);
    setCart({});
  };

  const lowStockWarning =
    game.inventory.beans < 4 || game.inventory.flour < 3 || game.inventory.milk < 3;

  return (
    <div className="eod-shell">
      <div className="eod-card wide">
        {/* Finance Header */}
        <div className="market-header">
          <div>
            <span className="eod-badge">DAY {game.day} 마감 준비</span>
            <h2 className="market-title">내일 영업 준비 & 대출 관리</h2>
          </div>
          <div className="market-balances">
            <div className="bal-box cash">
              <small>현금</small>
              <strong>{formatWon(game.cash)}</strong>
            </div>
            <div className="bal-box debt">
              <small>남은 빚 (한도 {formatWon(game.debtLimit)})</small>
              <strong>{formatWon(game.debt)}</strong>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="eod-tabs">
          <button
            type="button"
            className={`eod-tab ${tab === 'supplies' ? 'active' : ''}`}
            onClick={() => {
              sound.playTap();
              setTab('supplies');
            }}
          >
            <Package size={16} /> 원자재 발주
          </button>
          <button
            type="button"
            className={`eod-tab ${tab === 'bank' ? 'active' : ''}`}
            onClick={() => {
              sound.playTap();
              setTab('bank');
            }}
          >
            <Building2 size={16} /> 대출 상환
          </button>
          <button
            type="button"
            className={`eod-tab ${tab === 'upgrades' ? 'active' : ''}`}
            onClick={() => {
              sound.playTap();
              setTab('upgrades');
            }}
          >
            <Wrench size={16} /> 장비 업그레이드
          </button>
        </div>

        {/* Tab 1: Supplies */}
        {tab === 'supplies' && (
          <div className="tab-body">
            <div className="supply-toolbar">
              <p className="hint-txt">
                현금이 부족해도 발주할 수 있지만, <strong>부족분은 자동으로 빚에 추가</strong>됩니다.
              </p>
              <button type="button" className="secondary-btn sm" onClick={applyRecommendedBundle}>
                <Sparkles size={14} /> 부족 재료 자동 담기
              </button>
            </div>

            <div className="supply-grid">
              {INGREDIENT_LIST.map((item) => {
                const qty = cart[item.id] ?? 0;
                const stock = game.inventory[item.id];
                return (
                  <div key={item.id} className={`supply-card ${stock <= 3 ? 'low-stock' : ''}`}>
                    <div className="supply-info">
                      <div className="supply-name">
                        <span className="supply-emoji">{item.emoji}</span>
                        <div>
                          <strong>{item.name}</strong>
                          <small>
                            +{item.packSize}
                            {item.unitLabel} / {formatWon(item.packPrice)}
                          </small>
                        </div>
                      </div>
                      <span className={`stock-pill ${stock <= 3 ? 'low' : ''}`}>
                        보유 {stock}
                        {item.unitLabel}
                      </span>
                    </div>

                    <div className="qty-stepper">
                      <button
                        type="button"
                        onClick={() => adjustCart(item.id, -1)}
                        disabled={qty === 0}
                      >
                        −
                      </button>
                      <span>{qty}팩</span>
                      <button type="button" onClick={() => adjustCart(item.id, 1)}>
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Cart checkout bar */}
            <div className={`checkout-bar ${wouldBankrupt ? 'danger' : shortfall > 0 ? 'warn' : ''}`}>
              <div className="checkout-info">
                <div>
                  발주 합계: <strong>{formatWon(cartTotal)}</strong>
                </div>
                {shortfall > 0 && (
                  <small className="debt-add-note">
                    <AlertTriangle size={13} /> 현금 부족분{' '}
                    <strong>+{formatWon(shortfall)}</strong>이 빚에 추가됨 (예상 부채{' '}
                    {formatWon(projectedDebt)})
                    {wouldBankrupt ? ' — 🚨 파산 한도 초과!' : ''}
                  </small>
                )}
              </div>
              <button
                type="button"
                className={`primary-btn ${wouldBankrupt ? 'danger-btn' : ''}`}
                disabled={cartTotal === 0}
                onClick={handleConfirmPurchase}
              >
                {wouldBankrupt ? '위험! 한도초과 발주' : shortfall > 0 ? '외상 발주하기' : '현금 발주하기'}
              </button>
            </div>
          </div>
        )}

        {/* Tab 2: Bank / Loan Repayment */}
        {tab === 'bank' && (
          <div className="tab-body">
            <div className="bank-summary-card">
              <div className="bank-row">
                <span>남은 대출 원금 + 추가 부채</span>
                <strong className="big-debt">{formatWon(game.debt)}</strong>
              </div>
              <div className="bank-row">
                <span>내일 예상 일일 이자 ({(game.dailyInterestRate * 100).toFixed(1)}%)</span>
                <strong className="amber-txt">{formatWon(tomorrowInterest)} / 일</strong>
              </div>

              <div className="progress-group">
                <div className="progress-label">
                  <span>완납 달성률</span>
                  <strong>{debtProgressPct}%</strong>
                </div>
                <div className="progress-track">
                  <div className="progress-fill green" style={{ width: `${debtProgressPct}%` }} />
                </div>
              </div>

              <div className="progress-group">
                <div className="progress-label">
                  <span>파산 위험도 (한도 {formatWon(game.debtLimit)})</span>
                  <strong className={debtRiskPct >= 80 ? 'red-txt' : ''}>{debtRiskPct}%</strong>
                </div>
                <div className="progress-track">
                  <div
                    className={`progress-fill ${debtRiskPct >= 80 ? 'red' : 'amber'}`}
                    style={{ width: `${debtRiskPct}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="repay-section">
              <h4>
                <TrendingDown size={16} /> 보유 현금으로 원금 상환 (상환 시 내일 이자 즉시 감소!)
              </h4>
              <div className="repay-grid">
                {[50_000, 100_000, 300_000, 500_000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    className="repay-btn"
                    disabled={game.cash < Math.min(amt, game.debt) || game.cash === 0}
                    onClick={() => {
                      sound.playCash();
                      onRepayDebt(amt);
                    }}
                  >
                    -{formatWon(amt)}
                  </button>
                ))}
                <button
                  type="button"
                  className="repay-btn highlight"
                  disabled={game.cash === 0}
                  onClick={() => {
                    sound.playCash();
                    onRepayDebt(Math.min(game.cash, game.debt));
                  }}
                >
                  {game.cash >= game.debt
                    ? `🎉 ${formatWon(game.debt)} 전액 완납하기!`
                    : `보유 현금 최대 상환 (${formatWon(game.cash)})`}
                </button>
              </div>
              <p className="hint-txt">
                💡 팁: 내일 원자재를 먼저 사두고 남은 여유 현금으로 대출을 갚으면 안전해요!
              </p>
            </div>
          </div>
        )}

        {/* Tab 3: Equipment Upgrades */}
        {tab === 'upgrades' && (
          <div className="tab-body">
            <p className="hint-txt">
              장비 업그레이드는 현금으로만 가능하며, 매출 속도와 팁 수익을 크게 높여줍니다.
            </p>
            <div className="upgrade-list">
              {UPGRADE_DEFS.map((u) => {
                const lv = game.upgrades[u.key];
                const isMax = lv >= u.maxLevel;
                const price = isMax ? 0 : u.prices[lv - 1];
                const canAfford = !isMax && game.cash >= price;

                return (
                  <div key={u.key} className="upgrade-card">
                    <div className="upgrade-top">
                      <span className="upgrade-emoji">{u.emoji}</span>
                      <div className="upgrade-info">
                        <strong>
                          {u.name} <span className="lv-pill">Lv.{lv}</span>
                        </strong>
                        <small>{u.descriptions[lv - 1]}</small>
                        {!isMax && (
                          <div className="next-desc">다음 단계: {u.descriptions[lv]}</div>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      className={`upgrade-btn ${isMax ? 'maxed' : ''}`}
                      disabled={!canAfford}
                      onClick={() => {
                        sound.playPerfect();
                        onBuyUpgrade(u.key);
                      }}
                    >
                      {isMax ? (
                        <>
                          <CheckCircle2 size={15} /> MAX
                        </>
                      ) : (
                        `업그레이드 ${formatWon(price)}`
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Footer CTA */}
        <div className="eod-footer">
          {lowStockWarning && (
            <div className="footer-warn">
              <AlertTriangle size={15} /> 원두/우유/밀가루 재고가 부족해요! 발주 후 오픈하는 걸 추천해요.
            </div>
          )}
          <button
            type="button"
            className="primary-btn full open-day-btn"
            onClick={() => {
              sound.playTap();
              onStartNextDay();
            }}
          >
            ☕ DAY {game.day + 1} 카페 오픈하기 <ArrowRight size={18} />
          </button>
        </div>
      </div>
    </div>
  );
};
