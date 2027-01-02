import React, { useState } from 'react';
import { Sparkles, Zap, PackageCheck, BookOpen } from 'lucide-react';
import {
  LV4_SHIP_REWARD,
  MERGE_TIERS,
  SECRET_RECIPES,
  getRecipeBonuses,
} from '../game/mergeLab';
import { formatWon } from '../game/economy';
import { sound } from '../game/sound';
import { GameState, IngredientId, MergeChainId, SecretRecipeDef } from '../game/types';

interface MergeLabPanelProps {
  game: GameState;
  onSpawnTile: (chain: MergeChainId) => void;
  onMergeTiles: (fromIdx: number, toIdx: number) => SecretRecipeDef | null;
  onShipMaster: (slotIdx: number) => void;
  onConvertIngredient: (id: Extract<IngredientId, 'beans' | 'flour'>) => void;
}

export const MergeLabPanel: React.FC<MergeLabPanelProps> = ({
  game,
  onSpawnTile,
  onMergeTiles,
  onShipMaster,
  onConvertIngredient,
}) => {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const bonuses = getRecipeBonuses(game.discoveredRecipes);
  const hasEmptySlot = game.mergeBoard.some((c) => c === null);
  const selectedTile = selectedIdx !== null ? game.mergeBoard[selectedIdx] : null;

  const showTempBanner = (msg: string) => {
    setBanner(msg);
    window.setTimeout(() => {
      setBanner((prev) => (prev === msg ? null : prev));
    }, 2600);
  };

  const handleCellTap = (idx: number) => {
    const tapped = game.mergeBoard[idx];

    if (selectedIdx === null) {
      if (!tapped) return;
      sound.playTap();
      setSelectedIdx(idx);
      return;
    }

    // Tapped same tile again -> if Lv4, ship it for bonus cash; else deselect
    if (selectedIdx === idx) {
      if (tapped && tapped.level >= 4) {
        sound.playCash();
        onShipMaster(idx);
        setSelectedIdx(null);
        showTempBanner(`📦 마스터 레시피 출하! +${formatWon(LV4_SHIP_REWARD)}`);
      } else {
        setSelectedIdx(null);
      }
      return;
    }

    const source = game.mergeBoard[selectedIdx];
    if (
      source &&
      tapped &&
      source.chain === tapped.chain &&
      source.level === tapped.level &&
      source.level < 4
    ) {
      const discovered = onMergeTiles(selectedIdx, idx);
      setSelectedIdx(null);
      if (discovered) {
        sound.playVictory();
        showTempBanner(
          `🎉 신메뉴 발견: ${discovered.emoji} ${discovered.name}! (+${formatWon(
            discovered.discoveryReward,
          )})`,
        );
      } else {
        sound.playPerfect();
      }
      return;
    }

    // Otherwise switch selection to tapped tile (if non-empty) or clear
    if (tapped) {
      sound.playTap();
      setSelectedIdx(idx);
    } else {
      setSelectedIdx(null);
    }
  };

  return (
    <div className="tab-body">
      {/* Energy & Permanent Bonuses Header */}
      <div className="merge-header-card">
        <div className="energy-pill">
          <Zap size={16} />
          <span>
            연구 에너지 <strong>{game.researchEnergy}</strong>
          </span>
        </div>
        <div className="convert-btns">
          <button
            type="button"
            className="mini-convert-btn"
            disabled={game.inventory.beans < 1}
            onClick={() => {
              sound.playTap();
              onConvertIngredient('beans');
            }}
            title="남는 원두 1개로 연구 에너지 +2 충전"
          >
            🫘1→⚡+2
          </button>
          <button
            type="button"
            className="mini-convert-btn"
            disabled={game.inventory.flour < 1}
            onClick={() => {
              sound.playTap();
              onConvertIngredient('flour');
            }}
            title="남는 밀가루 1개로 연구 에너지 +2 충전"
          >
            🌾1→⚡+2
          </button>
        </div>
      </div>

      {banner && <div className="merge-discovery-banner">{banner}</div>}

      {/* Spawn Generators */}
      <div className="merge-generators">
        <button
          type="button"
          className="glossy-btn sm warm"
          disabled={game.researchEnergy < 1 || !hasEmptySlot}
          onClick={() => {
            sound.playTap();
            onSpawnTile('coffee');
          }}
        >
          🫘 커피 연구 생성 (⚡1)
        </button>
        <button
          type="button"
          className="glossy-btn sm gold"
          disabled={game.researchEnergy < 1 || !hasEmptySlot}
          onClick={() => {
            sound.playTap();
            onSpawnTile('bakery');
          }}
        >
          🌾 제빵 연구 생성 (⚡1)
        </button>
      </div>

      <p className="hint-txt">
        같은 단계의 재료를 순서대로 탭해 합성(Lv1→Lv4)하세요! 새 단계 발견 시{' '}
        <strong>장려금 + 영구 판매가 상승</strong>!
        {selectedTile && selectedTile.level >= 4 && (
          <strong className="green-txt"> (한 번 더 탭하면 +₩30,000 출하!)</strong>
        )}
      </p>

      {/* 4x4 Interactive Merge Grid */}
      <div className="merge-grid-4x4">
        {game.mergeBoard.map((tile, idx) => {
          const isSelected = selectedIdx === idx;
          const isPartner =
            selectedTile !== null &&
            selectedIdx !== idx &&
            tile !== null &&
            tile.chain === selectedTile.chain &&
            tile.level === selectedTile.level &&
            tile.level < 4;

          const tierInfo = tile ? MERGE_TIERS[tile.chain][tile.level - 1] : null;

          return (
            <button
              key={idx}
              type="button"
              className={`merge-cell ${tile ? `filled lv-${tile.level} ${tile.chain}` : 'empty'} ${
                isSelected ? 'selected' : ''
              } ${isPartner ? 'merge-partner' : ''}`}
              onClick={() => handleCellTap(idx)}
            >
              {tile && tierInfo ? (
                <>
                  <span className="merge-lv-tag">Lv.{tile.level}</span>
                  <span className="merge-emoji">{tierInfo.emoji}</span>
                  <span className="merge-name">{tierInfo.name}</span>
                  {tile.level >= 4 && isSelected && (
                    <span className="ship-chip">
                      <PackageCheck size={10} /> 출하
                    </span>
                  )}
                </>
              ) : (
                <span className="merge-empty-dot">+</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Secret Recipe Cookbook */}
      <div className="cookbook-section">
        <div className="cookbook-head">
          <h4>
            <BookOpen size={14} /> 시크릿 레시피 도감 ({game.discoveredRecipes.length}/
            {SECRET_RECIPES.length})
          </h4>
          <span className="bonus-summary-tag">
            <Sparkles size={12} /> 커피+{formatWon(bonuses.coffeePriceBonus)} · 빵+
            {formatWon(bonuses.bakeryPriceBonus)}
            {bonuses.interestRateReduction > 0 &&
              ` · 이자-${(bonuses.interestRateReduction * 100).toFixed(1)}%p`}
          </span>
        </div>

        <div className="cookbook-grid">
          {SECRET_RECIPES.map((rec) => {
            const unlocked = game.discoveredRecipes.includes(rec.id);
            return (
              <div key={rec.id} className={`cookbook-card ${unlocked ? 'unlocked' : 'locked'}`}>
                <span className="cb-emoji">{unlocked ? rec.emoji : '❓'}</span>
                <div className="cb-info">
                  <strong>{unlocked ? rec.name : `${rec.chain === 'coffee' ? '커피' : '제빵'} Lv.${rec.requiredLevel} 합성`}</strong>
                  <small>{rec.description}</small>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
