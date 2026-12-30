import React from 'react';
import { Award, Play, RotateCcw, ShieldAlert } from 'lucide-react';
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
    <div className="game-stage-frame title-mode">
      <img
        src="./assets/cafe-stage-1.jpg"
        alt="창업 초기 카페"
        className="diorama-bg"
        draggable={false}
      />
      <div className="title-gradient-overlay" />

      <div className="title-content-wrap">
        <div className="title-hero">
          <div className="hero-avatar-ring">
            <img src="./assets/barista-avatar.jpg" alt="사장님" />
          </div>
          <span className="hero-chip">BAKERY CAFE TYCOON</span>
          <h1 className="hero-title">빚갚는 베이커리 카페</h1>
          <p className="hero-sub">
            낡은 카페를 대출로 창업해 커피를 내리고 빵을 구워
            <br />
            <strong>모든 빚을 완납하고 핫플로 리노베이션</strong>하세요!
          </p>
        </div>

        <div className="glossy-panel compact-gap">
          {canContinue && savedGame && (
            <button
              type="button"
              className="glossy-cta teal full"
              onClick={() => {
                sound.playTap();
                onContinue();
              }}
            >
              <Play size={18} /> 이어하기 (DAY {savedGame.day} · 빚 {formatWon(savedGame.debt)})
            </button>
          )}

          <div className="difficulty-section">
            <h3>새 카페 창업 모드</h3>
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
                      <span>대출 {formatWon(cfg.initialDebt)}</span>
                      <span>파산선 {formatWon(cfg.debtLimit)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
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
    <div className="game-stage-frame overlay-mode">
      <img src="./assets/cafe-stage-3.jpg" alt="완납 핫플 카페" className="diorama-bg" />
      <div className="diorama-scrim light" />

      <div className="casual-sheet-scroll center">
        <div className="glossy-panel center-panel">
          <div className="ending-icon victory">
            <Award size={42} />
          </div>
          <span className="eod-badge success">🎉 ALL DEBT PAID OFF</span>
          <h1 className="ending-title">축하합니다! 모든 대출 완납!</h1>
          <p className="ending-desc">
            <strong>{game.day}일</strong> 만에 창업 대출{' '}
            <strong>{formatWon(game.initialDebt)}</strong>을 전부 상환하고
            <br />
            최고의 베이커리 카페 사장이 되었습니다!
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
              <small>누적 팁</small>
              <strong>{formatWon(game.stats.totalTips)}</strong>
            </div>
            <div>
              <small>총 납부 이자</small>
              <strong>{formatWon(game.stats.totalInterestPaid)}</strong>
            </div>
            <div>
              <small>서빙 손님</small>
              <strong>{game.stats.totalServed}명</strong>
            </div>
            <div>
              <small>구워낸 빵</small>
              <strong>{game.stats.totalBaked}개</strong>
            </div>
          </div>

          <button
            type="button"
            className="glossy-cta gold full"
            onClick={() => {
              sound.playTap();
              onRestart();
            }}
          >
            <RotateCcw size={18} /> 새 모드로 다시 도전
          </button>
        </div>
      </div>
    </div>
  );
};

export const BankruptScreen: React.FC<EndingScreenProps> = ({ game, onRestart }) => {
  const isInterest = game.bankruptcyReason === 'interest_default';

  return (
    <div className="game-stage-frame overlay-mode">
      <img src="./assets/cafe-stage-1.jpg" alt="파산 매장" className="diorama-bg blurred" />
      <div className="diorama-scrim dark" />

      <div className="casual-sheet-scroll center">
        <div className="glossy-panel center-panel">
          <div className="ending-icon bankrupt">
            <ShieldAlert size={42} />
          </div>
          <span className="eod-badge danger">🚨 BANKRUPTCY</span>
          <h1 className="ending-title">카페가 파산했습니다...</h1>
          <p className="ending-desc">
            {isInterest ? (
              <>
                DAY {game.day} 마감 정산에서 <strong>일일 대출 이자</strong>를 갚을 현금이 부족해
                매장이 압류되었습니다.
              </>
            ) : (
              <>
                누적 부채(<strong>{formatWon(game.debt)}</strong>)가 파산 한도(
                <strong>{formatWon(game.debtLimit)}</strong>)를 초과했습니다.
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
            💡 팁: 오픈 즉시 오븐에 빵을 먼저 구워두고, 에스프레소는 황금 구간에서 멈춰 팁을
            챙기세요! 여유 현금으로 매일 원금을 갚으면 이자가 빠르게 줄어듭니다.
          </div>

          <button
            type="button"
            className="glossy-cta coral full"
            onClick={() => {
              sound.playTap();
              onRestart();
            }}
          >
            <RotateCcw size={18} /> 다시 창업하기
          </button>
        </div>
      </div>
    </div>
  );
};
