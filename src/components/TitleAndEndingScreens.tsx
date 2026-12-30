import React from 'react';
import { Award, Coffee, Flame, Play, RotateCcw, ShieldAlert, TrendingDown } from 'lucide-react';
import { DIFFICULTIES } from '../game/constants';
import { formatWon } from '../game/economy';
import { sound } from '../game/sound';
import { DifficultyId, GameState } from '../game/types';

interface TitleScreenProps {
  savedGame: GameState | null;
  onStartNew: (difficulty: DifficultyId) => void;
  onContinue: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  savedGame,
  onStartNew,
  onContinue,
}) => {
  const canContinue =
    savedGame !== null &&
    savedGame.phase !== 'title' &&
    savedGame.phase !== 'victory' &&
    savedGame.phase !== 'bankrupt';

  return (
    <div className="title-shell">
      <div className="title-card">
        <div className="brand-mark">
          <div className="brand-icon">
            <Coffee size={32} />
          </div>
          <span className="brand-tag">MOBILE CAFE TYCOON MVP</span>
        </div>

        <h1 className="game-title">빚갚는 베이커리 카페</h1>
        <p className="game-subtitle">
          대출을 받아 나만의 동네 베이커리 카페를 창업했습니다.
          <br />
          향긋한 커피를 내리고 갓 구운 빵을 팔아 <strong>모든 빚을 완납</strong>하세요!
        </p>

        <div className="rules-grid">
          <div className="rule-pill">
            <Coffee size={18} />
            <div>
              <strong>바리스타 & 제빵</strong>
              <small>에스프레소 황금 추출 + 실시간 오븐 굽기</small>
            </div>
          </div>
          <div className="rule-pill">
            <TrendingDown size={18} />
            <div>
              <strong>마감 발주 & 외상</strong>
              <small>영업 후 원자재 구매 · 부족 현금은 빚에 자동 가산</small>
            </div>
          </div>
          <div className="rule-pill">
            <Flame size={18} />
            <div>
              <strong>파산 조건</strong>
              <small>일일 대출 이자 미납 또는 부채 한도 초과 시 파산!</small>
            </div>
          </div>
        </div>

        {canContinue && savedGame && (
          <button
            type="button"
            className="primary-btn full continue-btn"
            onClick={() => {
              sound.playTap();
              onContinue();
            }}
          >
            <Play size={18} /> 이어하기 (DAY {savedGame.day} · 남은 빚 {formatWon(savedGame.debt)})
          </button>
        )}

        <div className="difficulty-section">
          <h3>새 카페 창업 모드 선택</h3>
          <div className="difficulty-list">
            {(['speed', 'standard', 'hardcore'] as DifficultyId[]).map((id) => {
              const cfg = DIFFICULTIES[id];
              return (
                <button
                  key={id}
                  type="button"
                  className={`diff-card ${id}`}
                  onClick={() => {
                    sound.playCash();
                    onStartNew(id);
                  }}
                >
                  <div className="diff-top">
                    <strong>{cfg.name}</strong>
                    <span className="diff-rate">
                      이자 {(cfg.dailyInterestRate * 100).toFixed(1)}%/일
                    </span>
                  </div>
                  <small>{cfg.subtitle}</small>
                  <div className="diff-nums">
                    <span>창업 대출 {formatWon(cfg.initialDebt)}</span>
                    <span>파산선 {formatWon(cfg.debtLimit)}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

interface EndingScreenProps {
  game: GameState;
  onRestart: () => void;
}

export const VictoryScreen: React.FC<EndingScreenProps> = ({ game, onRestart }) => {
  return (
    <div className="ending-shell victory">
      <div className="ending-card">
        <div className="ending-icon victory">
          <Award size={44} />
        </div>
        <span className="eod-badge success">🎉 ALL DEBT PAID OFF</span>
        <h1>축하합니다! 모든 대출 완납!</h1>
        <p className="ending-desc">
          <strong>{game.day}일</strong> 만에 창업 대출{' '}
          <strong>{formatWon(game.initialDebt)}</strong>을 전부 상환하고
          <br />
          온전한 나만의 베이커리 카페 사장이 되었습니다!
        </p>

        <div className="ending-stats">
          <div>
            <small>총 영업 일수</small>
            <strong>{game.day}일</strong>
          </div>
          <div>
            <small>누적 매출</small>
            <strong>{formatWon(game.stats.totalRevenue)}</strong>
          </div>
          <div>
            <small>누적 팁 수입</small>
            <strong>{formatWon(game.stats.totalTips)}</strong>
          </div>
          <div>
            <small>총 납부 이자</small>
            <strong>{formatWon(game.stats.totalInterestPaid)}</strong>
          </div>
          <div>
            <small>서빙한 손님</small>
            <strong>{game.stats.totalServed}명</strong>
          </div>
          <div>
            <small>구워낸 빵</small>
            <strong>{game.stats.totalBaked}개</strong>
          </div>
        </div>

        <button
          type="button"
          className="primary-btn full"
          onClick={() => {
            sound.playTap();
            onRestart();
          }}
        >
          <RotateCcw size={18} /> 새로운 모드로 다시 도전하기
        </button>
      </div>
    </div>
  );
};

export const BankruptScreen: React.FC<EndingScreenProps> = ({ game, onRestart }) => {
  const isInterest = game.bankruptcyReason === 'interest_default';

  return (
    <div className="ending-shell bankrupt">
      <div className="ending-card">
        <div className="ending-icon bankrupt">
          <ShieldAlert size={44} />
        </div>
        <span className="eod-badge danger">🚨 BANKRUPTCY</span>
        <h1>카페가 파산했습니다...</h1>
        <p className="ending-desc">
          {isInterest ? (
            <>
              DAY {game.day} 마감 정산에서 <strong>일일 대출 이자</strong>를 갚을 현금이 부족해
              은행에서 매장을 압류했습니다.
            </>
          ) : (
            <>
              외상 발주로 누적 부채(<strong>{formatWon(game.debt)}</strong>)가 파산 한도(
              <strong>{formatWon(game.debtLimit)}</strong>)를 초과하여 영업이 중단되었습니다.
            </>
          )}
        </p>

        <div className="ending-stats">
          <div>
            <small>버틴 일수</small>
            <strong>{game.day}일</strong>
          </div>
          <div>
            <small>최종 남은 빚</small>
            <strong className="red-txt">{formatWon(game.debt)}</strong>
          </div>
          <div>
            <small>누적 매출</small>
            <strong>{formatWon(game.stats.totalRevenue)}</strong>
          </div>
          <div>
            <small>서빙 / 놓침</small>
            <strong>
              {game.stats.totalServed} / {game.stats.totalMissed}명
            </strong>
          </div>
        </div>

        <div className="tip-box">
          💡 재도전 팁: 영업 시작과 동시에 오븐에 빵을 미리 구워두고, 에스프레소는 황금 구간에 멈춰
          팁을 챙기세요! 매일 남은 현금으로 원금을 조금씩 갚으면 이자 부담이 빠르게 줄어듭니다.
        </div>

        <button
          type="button"
          className="primary-btn full"
          onClick={() => {
            sound.playTap();
            onRestart();
          }}
        >
          <RotateCcw size={18} /> 다시 창업하기
        </button>
      </div>
    </div>
  );
};
