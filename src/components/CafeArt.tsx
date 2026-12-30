import React from 'react';
import { CUSTOMER_ARCHETYPES } from '../game/customers';
import { BreadId, CoffeeId, CupBuilderState } from '../game/types';
import { COFFEE_RECIPES } from '../game/constants';

export const CustomerAvatar: React.FC<{
  archetypeId: string;
  mood: 'happy' | 'neutral' | 'impatient' | 'angry' | 'served';
  size?: number;
}> = ({ archetypeId, mood, size = 56 }) => {
  const arch =
    CUSTOMER_ARCHETYPES.find((a) => a.id === archetypeId) ?? CUSTOMER_ARCHETYPES[0];

  const mouthPath =
    mood === 'happy' || mood === 'served'
      ? 'M24 37 Q32 43 40 37'
      : mood === 'neutral'
        ? 'M26 39 L38 39'
        : 'M25 41 Q32 36 39 41';

  const blushOpacity = mood === 'served' ? 0.55 : mood === 'angry' ? 0.7 : 0.2;
  const blushColor = mood === 'angry' ? '#ef4444' : '#f48b8b';

  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className="avatar-svg">
      <circle cx="32" cy="32" r="30" fill="#f5eadc" stroke="#e2cfb8" strokeWidth="2" />
      {/* Shoulders */}
      <path d="M12 60 Q32 44 52 60 Z" fill={arch.shirt} />
      {/* Hair back */}
      <circle cx="32" cy="27" r="16" fill={arch.hair} />
      {/* Face */}
      <circle cx="32" cy="30" r="14" fill={arch.skin} />
      {/* Hair bangs */}
      <path d="M18 27 Q24 14 32 16 Q42 14 46 27 Q39 21 32 23 Q25 21 18 27 Z" fill={arch.hair} />
      {/* Accessory */}
      {arch.accessory === 'beret' && (
        <ellipse cx="34" cy="14" rx="14" ry="5" fill="#b34949" transform="rotate(-8 34 14)" />
      )}
      {arch.accessory === 'headphones' && (
        <>
          <path d="M16 30 A16 16 0 0 1 48 30" fill="none" stroke="#334155" strokeWidth="3" />
          <rect x="14" y="26" width="4" height="10" rx="2" fill="#334155" />
          <rect x="46" y="26" width="4" height="10" rx="2" fill="#334155" />
        </>
      )}
      {/* Eyes */}
      {mood === 'served' ? (
        <>
          <path d="M23 30 Q26 26 29 30" fill="none" stroke="#2c2420" strokeWidth="2" strokeLinecap="round" />
          <path d="M35 30 Q38 26 41 30" fill="none" stroke="#2c2420" strokeWidth="2" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="26" cy="30" r="2" fill="#2c2420" />
          <circle cx="38" cy="30" r="2" fill="#2c2420" />
          {(mood === 'impatient' || mood === 'angry') && (
            <>
              <line x1="23" y1="25" x2="29" y2="27" stroke="#2c2420" strokeWidth="1.8" strokeLinecap="round" />
              <line x1="41" y1="25" x2="35" y2="27" stroke="#2c2420" strokeWidth="1.8" strokeLinecap="round" />
            </>
          )}
        </>
      )}
      {arch.accessory === 'glasses' && (
        <>
          <circle cx="26" cy="30" r="4.5" fill="none" stroke="#475569" strokeWidth="1.4" />
          <circle cx="38" cy="30" r="4.5" fill="none" stroke="#475569" strokeWidth="1.4" />
          <line x1="30.5" y1="30" x2="33.5" y2="30" stroke="#475569" strokeWidth="1.4" />
        </>
      )}
      {/* Blush */}
      <circle cx="22" cy="34" r="2.6" fill={blushColor} opacity={blushOpacity} />
      <circle cx="42" cy="34" r="2.6" fill={blushColor} opacity={blushOpacity} />
      {/* Mouth */}
      <path d={mouthPath} fill="none" stroke="#5b3428" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
};

export const BreadSvg: React.FC<{
  breadId: BreadId;
  burnt?: boolean;
  size?: number;
}> = ({ breadId, burnt = false, size = 36 }) => {
  if (burnt) {
    return (
      <svg width={size} height={size} viewBox="0 0 48 48">
        <ellipse cx="24" cy="29" rx="16" ry="11" fill="#2d2622" />
        <ellipse cx="24" cy="25" rx="13" ry="8" fill="#443b35" />
        <path d="M16 15 Q18 9 15 5M24 13 Q27 7 24 3M32 15 Q35 9 32 5" stroke="#9ca3af" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      </svg>
    );
  }

  if (breadId === 'croissant') {
    return (
      <svg width={size} height={size} viewBox="0 0 48 48">
        <path
          d="M8 31 C8 19, 17 14, 24 14 C31 14, 40 19, 40 31 C36 35, 31 33, 29 29 C27 31, 21 31, 19 29 C17 33, 12 35, 8 31 Z"
          fill="#d98c3f"
          stroke="#9d581c"
          strokeWidth="2"
        />
        <path d="M18 16 Q16 24 19 29" fill="none" stroke="#f5c68a" strokeWidth="2" strokeLinecap="round" />
        <path d="M30 16 Q32 24 29 29" fill="none" stroke="#f5c68a" strokeWidth="2" strokeLinecap="round" />
        <path d="M24 14 L24 29" fill="none" stroke="#b56722" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }

  if (breadId === 'salt_bread') {
    return (
      <svg width={size} height={size} viewBox="0 0 48 48">
        <ellipse cx="24" cy="28" rx="17" ry="10" fill="#e5a95e" stroke="#a66927" strokeWidth="2" />
        <path d="M14 23 Q24 17 34 23" fill="none" stroke="#f7d7a3" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M17 29 Q24 25 31 29" fill="none" stroke="#c07e34" strokeWidth="1.6" strokeLinecap="round" />
        {/* Flaky salt crystals */}
        <rect x="20" y="21" width="2.5" height="2.5" rx="0.5" fill="#ffffff" />
        <rect x="26" y="20" width="2.5" height="2.5" rx="0.5" fill="#ffffff" />
        <rect x="23" y="24" width="2.2" height="2.2" rx="0.5" fill="#ffffff" />
      </svg>
    );
  }

  // choco_muffin
  return (
    <svg width={size} height={size} viewBox="0 0 48 48">
      <path d="M14 27 L17 40 L31 40 L34 27 Z" fill="#c98a5b" stroke="#8c5832" strokeWidth="1.8" />
      <path
        d="M11 27 C11 16, 17 12, 24 12 C31 12, 37 16, 37 27 Z"
        fill="#5c361e"
        stroke="#3b2111"
        strokeWidth="2"
      />
      <circle cx="19" cy="20" r="2.1" fill="#2c170b" />
      <circle cx="28" cy="18" r="2.1" fill="#2c170b" />
      <circle cx="24" cy="24" r="2.2" fill="#2c170b" />
      <circle cx="31" cy="24" r="1.8" fill="#2c170b" />
    </svg>
  );
};

export const CoffeeCupSvg: React.FC<{
  cup: CupBuilderState;
  size?: number;
}> = ({ cup, size = 76 }) => {
  const clipId = React.useId();
  const isIce = cup.temp === 'ice';
  const hasLiquid =
    cup.espressoState !== 'none' || cup.hasWater || cup.hasMilk || cup.hasSyrup;

  // Determine fill color based on ingredients
  let mainColor = '#4a2c1d';
  if (cup.hasMilk && cup.hasSyrup) {
    mainColor = '#d7b083';
  } else if (cup.hasMilk) {
    mainColor = '#c5976d';
  } else if (cup.hasWater) {
    mainColor = '#5b3421';
  }

  const fillHeight = !cup.temp
    ? 0
    : cup.hasWater || cup.hasMilk
      ? 40
      : cup.espressoState === 'done'
        ? 18
        : cup.espressoState === 'pulling'
          ? Math.max(4, Math.round((cup.espressoProgress / 100) * 18))
          : 0;

  return (
    <svg width={size} height={size} viewBox="0 0 80 80" className="cup-svg">
      {/* Steam or Straw */}
      {cup.temp === 'hot' && hasLiquid && (
        <g stroke="#b89b82" strokeWidth="2.4" fill="none" strokeLinecap="round" opacity="0.8">
          <path d="M30 16 Q27 10 31 6" />
          <path d="M40 14 Q37 8 41 4" />
          <path d="M50 16 Q47 10 51 6" />
        </g>
      )}
      {isIce && (
        <path d="M46 6 L42 26" stroke="#2f8f83" strokeWidth="3.5" strokeLinecap="round" />
      )}

      {/* Cup silhouette */}
      {cup.temp === null ? (
        <path
          d="M22 24 L27 66 L53 66 L58 24 Z"
          fill="none"
          stroke="#c9b49c"
          strokeWidth="2.2"
          strokeDasharray="4 4"
        />
      ) : (
        <>
          <defs>
            <clipPath id={clipId}>
              <path d="M22 24 L27 66 L53 66 L58 24 Z" />
            </clipPath>
          </defs>
          {/* Cup background */}
          <path
            d="M22 24 L27 66 L53 66 L58 24 Z"
            fill={isIce ? '#edf7fa' : '#fffaf2'}
            stroke="#593c28"
            strokeWidth="2.4"
          />
          {/* Liquid layer */}
          {fillHeight > 0 && (
            <g clipPath={`url(#${clipId})`}>
              <rect
                x="18"
                y={66 - fillHeight}
                width="44"
                height={fillHeight + 2}
                fill={mainColor}
              />
              {/* Syrup ribbon */}
              {cup.hasSyrup && (
                <rect x="18" y="58" width="44" height="8" fill="#e9b452" opacity="0.85" />
              )}
              {/* Golden crema top */}
              {cup.espressoPerfect && (
                <rect
                  x="18"
                  y={66 - fillHeight}
                  width="44"
                  height="4.5"
                  fill="#f3c669"
                />
              )}
              {/* Ice cubes */}
              {isIce && (
                <g fill="#ffffff" opacity="0.72" stroke="#bae6fd" strokeWidth="1">
                  <rect x="28" y="30" width="9" height="9" rx="2" transform="rotate(-10 32 34)" />
                  <rect x="41" y="32" width="9" height="9" rx="2" transform="rotate(14 45 36)" />
                  <rect x="34" y="42" width="8" height="8" rx="2" transform="rotate(6 38 46)" />
                </g>
              )}
            </g>
          )}
          {/* Sleeve for hot cup */}
          {cup.temp === 'hot' && (
            <path d="M24 41 L56 41 L54.5 55 L25.5 55 Z" fill="#c78d57" opacity="0.9" />
          )}
          {/* Rim */}
          <rect x="19" y="21" width="42" height="5" rx="2.5" fill={isIce ? '#d9eef5' : '#6f4e37'} />
          {/* Espresso pulling stream */}
          {cup.espressoState === 'pulling' && (
            <rect x="38.5" y="10" width="3" height="50" fill="#4a2614" opacity="0.85" />
          )}
        </>
      )}
    </svg>
  );
};

export const MiniCoffeeBadgeSvg: React.FC<{ coffeeId: CoffeeId; size?: number }> = ({
  coffeeId,
  size = 28,
}) => {
  const r = COFFEE_RECIPES[coffeeId];
  const cup: CupBuilderState = {
    temp: r.temp,
    espressoState: 'done',
    espressoProgress: 100,
    espressoPerfect: false,
    hasWater: r.needsWater,
    hasMilk: r.needsMilk,
    hasSyrup: r.needsSyrup,
  };
  return <CoffeeCupSvg cup={cup} size={size} />;
};
