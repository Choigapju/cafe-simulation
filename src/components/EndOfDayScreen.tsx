import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  FlaskConical,
  Package,
  Sparkles,
  TrendingDown,
  Users,
  Wrench,
} from 'lucide-react';
import { INGREDIENT_LIST, INGREDIENTS, STAFF_LIST, UPGRADE_DEFS } from '../game/constants';
import {
  calculateDailyInterest,
  calculateDailyStaffWages,
  formatWon,
  formatWonCompact,
  getActiveStaffCount,
  getCafeRenovationStage,
  getCustomerTrafficMultiplier,
  getMaxCustomers,
  getStaffNextCost,
} from '../game/economy';
import { getEffectiveInterestRate } from '../game/mergeLab';
import { sound } from '../game/sound';
import {
  GameState,
  IngredientId,
  MergeChainId,
  SecretRecipeDef,
  StaffRoleId,
  UpgradesState,
} from '../game/types';
import { MergeLabPanel } from './MergeLabPanel';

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

  const stageInfo = getCafeRenovationStage(game);
  const gross = s.coffeeRevenue + s.bakeryRevenue + s.tips;
  const netAfterCosts = gross - s.interestDue - (s.wagesPaid ?? 0);

  return (
    <div className="game-stage-frame overlay-mode">
      <img src={stageInfo.imageUrl} alt={stageInfo.label} className="diorama-bg blurred" />
      <div className="diorama-scrim" />

      <div className="casual-sheet-scroll">
        <div className="glossy-panel">
          <div className="sheet-header-row">
            <img src="./assets/barista-avatar.jpg" alt="사장님" className="mini-portrait" />
            <div>
              <span className="eod-badge">DAY {s.day} 영업 마감</span>
              <h1 className="eod-title">일일 정산 영수증</h1>
            </div>
          </div>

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
            {(s.wagesPaid ?? 0) > 0 && (
              <div className="receipt-row danger-row">
                <span>👥 알바생 일급 지급</span>
                <strong>-{formatWon(s.wagesPaid)}</strong>
              </div>
            )}
            <div className="receipt-divider" />
            <div className="receipt-row total">
              <span>오늘 순수익</span>
              <strong className={netAfterCosts >= 0 ? 'green-txt' : 'red-txt'}>
                {netAfterCosts >= 0 ? '+' : ''}
                {formatWon(netAfterCosts)}
              </strong>
            </div>
          </div>

          <div className="mini-kpi-grid">
            <div className="mini-kpi">
              <small>서빙 성공</small>
              <strong>{s.servedCount}명</strong>
            </div>
            <div className="mini-kpi">
              <small>알바 자동</small>
              <strong className="green-txt">{s.autoServedCount ?? 0}명</strong>
            </div>
            <div className="mini-kpi">
              <small>놓침/탄빵</small>
              <strong className={s.missedCount + s.burntCount > 0 ? 'red-txt' : ''}>
                {s.missedCount}/{s.burntCount}
              </strong>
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
              <strong className="gold-light-txt">{formatWon(game.debt)}</strong>
            </div>
          </div>

          <button
            type="button"
            className="glossy-cta teal full"
            onClick={() => {
              sound.playTap();
              onProceedToMarket();
            }}
          >
            발주 · 알바고용 · 대출상환 <ArrowRight size={18} />
          </button>
        </div>
      </div>
    </div>
  );
};

interface EndOfDayMarketProps {
  game: GameState;
  onBuySupplies: (cart: Partial<Record<IngredientId, number>>) => void;
  onRepayDebt: (amount: number) => void;
  onBuyUpgrade: (key: keyof UpgradesState) => void;
  onHireOrUpgradeStaff: (roleId: StaffRoleId) => void;
  onToggleStaffShift: (roleId: StaffRoleId) => void;
  onSpawnMergeTile: (chain: MergeChainId) => void;
  onMergeTiles: (fromIdx: number, toIdx: number) => SecretRecipeDef | null;
  onShipMaster: (slotIdx: number) => void;
  onConvertIngredient: (id: Extract<IngredientId, 'beans' | 'flour'>) => void;
  onStartNextDay: () => void;
}

export const EndOfDayMarketScreen: React.FC<EndOfDayMarketProps> = ({
  game,
  onBuySupplies,
  onRepayDebt,
  onBuyUpgrade,
  onHireOrUpgradeStaff,
  onToggleStaffShift,
  onSpawnMergeTile,
  onMergeTiles,
  onShipMaster,
  onConvertIngredient,
  onStartNextDay,
}) => {
  const [tab, setTab] = useState<'supplies' | 'staff' | 'lab' | 'bank' | 'upgrades'>('supplies');
  const [cart, setCart] = useState<Partial<Record<IngredientId, number>>>({});
  const stageInfo = useMemo(() => getCafeRenovationStage(game), [game]);

  const activeStaffCount = getActiveStaffCount(game.staff);
  const dailyWages = calculateDailyStaffWages(game.staff);
  const trafficBoostPct = Math.round((getCustomerTrafficMultiplier(game.staff) - 1) * 100);
  const maxSeats = getMaxCustomers(game.staff, game.upgrades.interiorLevel);

  const cartTotal = useMemo(() => {
    return Object.entries(cart).reduce((sum, [id, packs]) => {
      const def = INGREDIENTS[id as IngredientId];
      return sum + def.packPrice * (packs ?? 0);
    }, 0);
  }, [cart]);

  const shortfall = Math.max(0, cartTotal - game.cash);
  const projectedDebt = game.debt + shortfall;
  const wouldBankrupt = projectedDebt > game.debtLimit;

  const debtRiskPct = Math.min(100, Math.round((game.debt / game.debtLimit) * 100));
  const effectiveRate = getEffectiveInterestRate(game);
  const tomorrowInterest = calculateDailyInterest(game.debt, effectiveRate);

  const adjustCart = (id: IngredientId, delta: number) => {
    sound.playTap();
    setCart((prev) => {
      const next = Math.max(0, (prev[id] ?? 0) + delta);
      return { ...prev, [id]: next };
    });
  };

  const applyRecommendedBundle = () => {
    sound.playTap();
    // Scale recommended stock automatically with hired staff so automation never stalls
    const staffBonus = activeStaffCount * 8;
    const rec: Partial<Record<IngredientId, number>> = {};
    for (const item of INGREDIENT_LIST) {
      const baseTarget = item.id === 'beans' || item.id === 'flour' ? 18 : 12;
      const target = baseTarget + staffBonus;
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
    game.inventory.beans < 6 || game.inventory.flour < 5 || game.inventory.milk < 4;

  return (
    <div className="game-stage-frame overlay-mode">
      <img src={stageInfo.imageUrl} alt={stageInfo.label} className="diorama-bg blurred" />
      <div className="diorama-scrim" />

      <div className="casual-sheet-scroll">
        <div className="glossy-panel">
          {/* Top Balance Pills */}
          <div className="market-top-pills">
            <span className="eod-badge">
              DAY {game.day} 마감 · Stage {stageInfo.stage}
            </span>
            <div className="market-mini-bals">
              <span className="mini-bal cash">🪙 {formatWonCompact(game.cash)}</span>
              <span className="mini-bal debt">🏦 {formatWonCompact(game.debt)}</span>
            </div>
          </div>

          {/* 5 Glossy Tabs */}
          <div className="eod-tabs five">
            <button
              type="button"
              className={`eod-tab ${tab === 'supplies' ? 'active' : ''}`}
              onClick={() => {
                sound.playTap();
                setTab('supplies');
              }}
            >
              <Package size={13} /> 발주
            </button>
            <button
              type="button"
              className={`eod-tab ${tab === 'staff' ? 'active' : ''}`}
              onClick={() => {
                sound.playTap();
                setTab('staff');
              }}
            >
              <Users size={13} /> 알바{activeStaffCount > 0 ? `(${activeStaffCount})` : ''}
            </button>
            <button
              type="button"
              className={`eod-tab ${tab === 'lab' ? 'active' : ''}`}
              onClick={() => {
                sound.playTap();
                setTab('lab');
              }}
            >
              <FlaskConical size={13} /> 연구{game.researchEnergy > 0 ? `⚡` : ''}
            </button>
            <button
              type="button"
              className={`eod-tab ${tab === 'bank' ? 'active' : ''}`}
              onClick={() => {
                sound.playTap();
                setTab('bank');
              }}
            >
              <Building2 size={13} /> 대출
            </button>
            <button
              type="button"
              className={`eod-tab ${tab === 'upgrades' ? 'active' : ''}`}
              onClick={() => {
                sound.playTap();
                setTab('upgrades');
              }}
            >
              <Wrench size={13} /> 시설
            </button>
          </div>

          {/* Tab 1: Supplies */}
          {tab === 'supplies' && (
            <div className="tab-body">
              <div className="supply-toolbar">
                <p className="hint-txt">
                  현금 부족 시 부족분은 빚에 가산됩니다.
                  {activeStaffCount > 0 && ' (알바 인원에 맞춰 넉넉히 발주 추천!)'}
                </p>
                <button
                  type="button"
                  className="glossy-btn xs gold"
                  onClick={applyRecommendedBundle}
                >
                  <Sparkles size={13} /> 추천 자동담기
                </button>
              </div>

              <div className="supply-grid">
                {INGREDIENT_LIST.map((item) => {
                  const qty = cart[item.id] ?? 0;
                  const stock = game.inventory[item.id];
                  return (
                    <div key={item.id} className={`supply-card ${stock <= 5 ? 'low-stock' : ''}`}>
                      <div className="supply-info">
                        <div className="supply-name">
                          <span className="supply-emoji">{item.emoji}</span>
                          <div>
                            <strong>{item.name}</strong>
                            <small>
                              +{item.packSize}
                              {item.unitLabel} · {formatWon(item.packPrice)}
                            </small>
                          </div>
                        </div>
                        <span className={`stock-pill ${stock <= 5 ? 'low' : ''}`}>
                          {stock}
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

              <div
                className={`checkout-bar ${
                  wouldBankrupt ? 'danger' : shortfall > 0 ? 'warn' : ''
                }`}
              >
                <div className="checkout-info">
                  <div>
                    합계: <strong>{formatWon(cartTotal)}</strong>
                  </div>
                  {shortfall > 0 && (
                    <small className="debt-add-note">
                      <AlertTriangle size={12} /> 빚 +{formatWon(shortfall)} 추가 (예상{' '}
                      {formatWon(projectedDebt)})
                      {wouldBankrupt ? ' 🚨파산!' : ''}
                    </small>
                  )}
                </div>
                <button
                  type="button"
                  className={`glossy-cta sm ${wouldBankrupt ? 'coral' : 'teal'}`}
                  disabled={cartTotal === 0}
                  onClick={handleConfirmPurchase}
                >
                  {wouldBankrupt ? '한도초과 발주' : shortfall > 0 ? '외상 발주' : '현금 발주'}
                </button>
              </div>
            </div>
          )}

          {/* Tab 2: Staff Hiring & Automation */}
          {tab === 'staff' && (
            <div className="tab-body">
              <div className="staff-overview-banner">
                <div>
                  <small>손님 유입 & 좌석</small>
                  <strong>
                    +{trafficBoostPct}% · 최대 {maxSeats}석
                  </strong>
                </div>
                <div>
                  <small>내일 예상 알바 일급</small>
                  <strong className="amber-txt">{formatWon(dailyWages)} / 일</strong>
                </div>
              </div>

              <p className="hint-txt">
                ✨ <strong>알바 1명 이상 출근 시</strong> 선착순 자동 서빙! 현금이 부족해도{' '}
                <strong>부족분을 대출(빚)에 추가해 선투자</strong>할 수 있으며, Lv.3 달성 시
                알바생이 <strong>2인 팀으로 증원</strong>됩니다.
              </p>

              <div className="upgrade-list">
                {STAFF_LIST.map((def) => {
                  const member = game.staff[def.id];
                  const isHired = member.level > 0;
                  const isMax = member.level >= 3;
                  const cost = isMax ? 0 : getStaffNextCost(def.id, member.level);
                  const borrowNeed = Math.max(0, cost - game.cash);
                  const wouldExceed = borrowNeed > 0 && game.debt + borrowNeed > game.debtLimit;
                  const currentWage = isHired
                    ? def.dailyWages[member.level - 1]
                    : def.dailyWages[0];

                  return (
                    <div
                      key={def.id}
                      className={`staff-card ${isHired ? (member.active ? 'working' : 'off') : ''}`}
                    >
                      <div className="staff-card-top">
                        <div className="upgrade-top">
                          <span className="upgrade-emoji">{def.emoji}</span>
                          <div className="upgrade-info">
                            <strong>
                              {def.name} · {def.roleTitle}
                              {isHired && (
                                <span className="lv-pill">
                                  Lv.{member.level}
                                  {member.level >= 3 ? ' (2인팀)' : ''}
                                </span>
                              )}
                            </strong>
                            <small>
                              {isHired ? def.descriptions[member.level - 1] : def.descriptions[0]}
                            </small>
                            {isHired && !isMax && (
                              <div className="next-desc">
                                Lv.{member.level + 1}: {def.descriptions[member.level]}
                              </div>
                            )}
                            <div className="wage-line">
                              일급 {formatWon(currentWage)}/일
                              {!isMax && borrowNeed > 0 && (
                                <span className={wouldExceed ? 'red-txt' : 'amber-txt'}>
                                  {' '}
                                  · {wouldExceed ? '🚨 파산 한도 초과!' : `대출 +${formatWonCompact(borrowNeed)}`}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="staff-card-actions">
                        {isHired && (
                          <button
                            type="button"
                            className={`shift-toggle-btn ${member.active ? 'on' : 'off'}`}
                            onClick={() => {
                              sound.playTap();
                              onToggleStaffShift(def.id);
                            }}
                          >
                            {member.active ? '출근중 ✓' : '휴무 (일급 ₩0)'}
                          </button>
                        )}
                        <button
                          type="button"
                          className={`glossy-btn sm ${
                            isMax
                              ? 'done'
                              : wouldExceed
                                ? 'danger-sm'
                                : borrowNeed > 0
                                  ? 'leverage'
                                  : isHired
                                    ? 'gold'
                                    : 'cream'
                          }`}
                          disabled={isMax}
                          onClick={() => {
                            sound.playPerfect();
                            onHireOrUpgradeStaff(def.id);
                          }}
                        >
                          {isMax ? (
                            <>
                              <CheckCircle2 size={14} /> MAX
                            </>
                          ) : wouldExceed ? (
                            `🚨 한도초과 (${formatWonCompact(cost)})`
                          ) : borrowNeed > 0 ? (
                            `💳 대출 ${isHired ? (member.level === 2 ? '추가고용' : 'Lv.2') : '고용'} ${formatWonCompact(cost)}`
                          ) : isHired ? (
                            `${member.level === 2 ? '추가고용 Lv.3' : '숙련 Lv.2'} · ${formatWonCompact(cost)}`
                          ) : (
                            `고용하기 · ${formatWonCompact(cost)}`
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Tab 3: Merge Lab */}
          {tab === 'lab' && (
            <MergeLabPanel
              game={game}
              onSpawnTile={onSpawnMergeTile}
              onMergeTiles={onMergeTiles}
              onShipMaster={onShipMaster}
              onConvertIngredient={onConvertIngredient}
            />
          )}

          {/* Tab 4: Bank / Loan */}
          {tab === 'bank' && (
            <div className="tab-body">
              <div className="bank-summary-card">
                <div className="bank-row">
                  <span>남은 대출 잔액</span>
                  <strong className="big-debt">{formatWon(game.debt)}</strong>
                </div>
                <div className="bank-row">
                  <span>내일 예상 이자 ({(effectiveRate * 100).toFixed(1)}%)</span>
                  <strong className="amber-txt">{formatWon(tomorrowInterest)} / 일</strong>
                </div>

                <div className="progress-group">
                  <div className="progress-label">
                    <span>완납 달성률 (리노베이션 Stage {stageInfo.stage}/3)</span>
                    <strong>{stageInfo.repaidPct}%</strong>
                  </div>
                  <div className="progress-track">
                    <div
                      className="progress-fill green"
                      style={{ width: `${stageInfo.repaidPct}%` }}
                    />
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
                  <TrendingDown size={15} /> 원금 상환 (내일 이자 즉시 감소!)
                </h4>
                <div className="repay-grid">
                  {[50_000, 100_000, 300_000, 500_000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      className="glossy-btn sm cream"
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
                    className="glossy-cta teal full span-2"
                    disabled={game.cash === 0}
                    onClick={() => {
                      sound.playCash();
                      onRepayDebt(Math.min(game.cash, game.debt));
                    }}
                  >
                    {game.cash >= game.debt
                      ? `🎉 ${formatWon(game.debt)} 전액 완납!`
                      : `현금 최대 상환 (${formatWon(game.cash)})`}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Tab 4: Upgrades / Renovation */}
          {tab === 'upgrades' && (
            <div className="tab-body">
              <div className="renovation-preview">
                <img src={stageInfo.imageUrl} alt={stageInfo.label} />
                <div>
                  <strong>
                    현재 매장: Stage {stageInfo.stage} · {stageInfo.label}
                  </strong>
                  <small>대출 상환률과 인테리어 업그레이드에 따라 카페가 멋지게 리노베이션됩니다!</small>
                </div>
              </div>

              <p className="hint-txt">
                오븐·커피 머신을 증설하면 회전율이 대폭 상승합니다! 현금이 부족하면{' '}
                <strong>부족분을 빚에 더해 선투자</strong>할 수 있습니다.
              </p>

              <div className="upgrade-list">
                {UPGRADE_DEFS.map((u) => {
                  const lv = game.upgrades[u.key];
                  const isMax = lv >= u.maxLevel;
                  const price = isMax ? 0 : u.prices[lv - 1];
                  const borrowNeed = Math.max(0, price - game.cash);
                  const wouldExceed = borrowNeed > 0 && game.debt + borrowNeed > game.debtLimit;

                  return (
                    <div key={u.key} className="upgrade-card">
                      <div className="upgrade-top">
                        <span className="upgrade-emoji">{u.emoji}</span>
                        <div className="upgrade-info">
                          <strong>
                            {u.name} <span className="lv-pill">Lv.{lv}</span>
                          </strong>
                          <small>{u.descriptions[lv - 1]}</small>
                          {!isMax && <div className="next-desc">다음: {u.descriptions[lv]}</div>}
                          {!isMax && borrowNeed > 0 && (
                            <div className={`wage-line ${wouldExceed ? 'red-txt' : 'amber-txt'}`}>
                              {wouldExceed
                                ? '🚨 파산 한도 초과 위험!'
                                : `💳 부족분 +${formatWon(borrowNeed)} 대출로 증설`}
                            </div>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        className={`glossy-btn sm ${
                          isMax
                            ? 'done'
                            : wouldExceed
                              ? 'danger-sm'
                              : borrowNeed > 0
                                ? 'leverage'
                                : 'gold'
                        }`}
                        disabled={isMax}
                        onClick={() => {
                          sound.playPerfect();
                          onBuyUpgrade(u.key);
                        }}
                      >
                        {isMax ? (
                          <>
                            <CheckCircle2 size={14} /> MAX
                          </>
                        ) : wouldExceed ? (
                          `🚨 ${formatWonCompact(price)}`
                        ) : borrowNeed > 0 ? (
                          `💳 ${formatWonCompact(price)}`
                        ) : (
                          formatWonCompact(price)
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
                <AlertTriangle size={14} /> 원두/우유/밀가루 재고가 적어요! 발주 후 오픈하세요.
              </div>
            )}
            <button
              type="button"
              className="glossy-cta gold full"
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
    </div>
  );
};
