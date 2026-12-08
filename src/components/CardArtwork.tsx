import { memo } from 'react';
import { getSuitGlyph, isRedSuit } from '../engine/sort';
import type { Rank, Suit } from '../engine/types';

interface CardArtworkProps {
  rank: Rank;
  suit: Suit;
  size: '2xs' | 'xs' | 'sm' | 'md';
}

const ART_DIMENSIONS = {
  '2xs': 'w-5 h-6 compact-land:w-4 compact-land:h-5',
  xs: 'w-6 h-8 compact-land:w-5 compact-land:h-6',
  sm: 'w-8 h-10 sm:w-10 sm:h-13 compact-land:w-7 compact-land:h-9',
  md: 'w-8 h-10 sm:w-10 sm:h-12 md:w-[48px] md:h-[64px] compact-land:!w-7 compact-land:!h-9',
} as const;

export const CardArtwork = memo(function CardArtwork({
  rank,
  suit,
  size,
}: CardArtworkProps) {
  const dimClass = ART_DIMENSIONS[size];
  const red = isRedSuit(suit);
  const primary = red ? '#c82333' : '#161b22';
  const glyph = getSuitGlyph(suit);

  // Classic Bicycle-style full-bodied Jester holding a mini jester marotte (matches reference!)
  if (rank === 'JOKER') {
    return (
      <svg viewBox="0 0 72 96" className={dimClass} aria-hidden="true" fill="none">
        {/* Three-point Jester Hat with dots & bells */}
        <path
          d="M22 28 C14 18, 17 9, 25 17 C27 7, 36 5, 36 5 C36 5, 45 7, 47 17 C55 9, 58 18, 50 28 Z"
          fill="#222933"
          stroke="#11151b"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        {/* Hat polka dots */}
        <circle cx="24" cy="18" r="1.4" fill="#fbf8f1" />
        <circle cx="36" cy="14" r="1.5" fill="#fbf8f1" />
        <circle cx="48" cy="18" r="1.4" fill="#fbf8f1" />
        <circle cx="31" cy="22" r="1.3" fill="#fbf8f1" />
        <circle cx="41" cy="22" r="1.3" fill="#fbf8f1" />
        {/* Bells at tips */}
        <circle cx="15" cy="14" r="3" fill="#e0a42b" stroke="#11151b" strokeWidth="1.4" />
        <circle cx="36" cy="5" r="3.2" fill="#c82333" stroke="#11151b" strokeWidth="1.4" />
        <circle cx="57" cy="14" r="3" fill="#e0a42b" stroke="#11151b" strokeWidth="1.4" />

        {/* Friendly Clown / Jester Face */}
        <circle cx="36" cy="35" r="10.5" fill="#fffdf8" stroke="#11151b" strokeWidth="1.8" />
        {/* Curly hair puffs */}
        <circle cx="24" cy="34" r="2.8" fill="#1d242e" />
        <circle cx="48" cy="34" r="2.8" fill="#1d242e" />
        {/* Eyes, rosy cheeks, red nose, big grin */}
        <circle cx="32.2" cy="32.8" r="1.4" fill="#11151b" />
        <circle cx="39.8" cy="32.8" r="1.4" fill="#11151b" />
        <circle cx="36" cy="35.5" r="1.9" fill="#c82333" />
        <circle cx="29.5" cy="36.5" r="1.6" fill="#c82333" opacity="0.45" />
        <circle cx="42.5" cy="36.5" r="1.6" fill="#c82333" opacity="0.45" />
        <path
          d="M31 39 Q36 44 41 39"
          stroke="#11151b"
          strokeWidth="1.8"
          strokeLinecap="round"
        />

        {/* Ruffled Collar */}
        <path
          d="M21 46 Q25 52 29 47 Q33 53 36 47 Q39 53 43 47 Q47 52 51 46 Z"
          fill="#222933"
          stroke="#11151b"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* Suit-patterned Jester Tunic */}
        <path
          d="M24 50 L48 50 L51 74 C44 79, 28 79, 21 74 Z"
          fill="#fbf8f1"
          stroke="#11151b"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <line x1="36" y1="50" x2="36" y2="77" stroke="#11151b" strokeWidth="1.2" strokeDasharray="2 2" />
        {/* Suit motifs on tunic */}
        <text x="29" y="61" textAnchor="middle" fontSize="8" fill="#c82333">♥</text>
        <text x="43" y="61" textAnchor="middle" fontSize="8" fill="#11151b">♠</text>
        <text x="29" y="71" textAnchor="middle" fontSize="8" fill="#11151b">♣</text>
        <text x="43" y="71" textAnchor="middle" fontSize="8" fill="#c82333">♦</text>

        {/* Left waving hand */}
        <path
          d="M23 54 L12 49 C10 46, 13 43, 16 46 L23 51"
          fill="#fffdf8"
          stroke="#11151b"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />

        {/* Right arm holding Mini Jester Scepter (Marotte) */}
        <path d="M48 55 L57 50" stroke="#11151b" strokeWidth="2.4" strokeLinecap="round" />
        <line x1="53" y1="76" x2="62" y2="41" stroke="#11151b" strokeWidth="2" strokeLinecap="round" />
        {/* Mini jester head on stick */}
        <circle cx="63" cy="37" r="4.8" fill="#fffdf8" stroke="#11151b" strokeWidth="1.5" />
        <path d="M58 34 L63 27 L68 34" fill="#c82333" stroke="#11151b" strokeWidth="1.2" />
        <circle cx="61.5" cy="36.5" r="0.8" fill="#11151b" />
        <circle cx="64.5" cy="36.5" r="0.8" fill="#11151b" />
        <path d="M61 39 Q63 41 65 39" stroke="#11151b" strokeWidth="1" strokeLinecap="round" />

        {/* Shoes */}
        <ellipse cx="29" cy="83" rx="6" ry="3.2" fill="#c82333" stroke="#11151b" strokeWidth="1.5" />
        <ellipse cx="43" cy="83" rx="6" ry="3.2" fill="#222933" stroke="#11151b" strokeWidth="1.5" />
      </svg>
    );
  }

  // Classic Bicycle-style Royal Court Portrait: KING (K)
  if (rank === 'K') {
    return (
      <svg viewBox="0 0 72 96" className={dimClass} aria-hidden="true" fill="none">
        {/* Double-line rectangular court border */}
        <rect x="6" y="4" width="60" height="88" rx="3" fill="#fffdf7" stroke="#161b22" strokeWidth="1.6" />
        <rect x="9" y="7" width="54" height="82" rx="2" fill="none" stroke="#d99b26" strokeWidth="1" />

        {/* Gold & Crimson Royal Crown */}
        <path
          d="M21 26 L19 14 L28 20 L36 11 L44 20 L53 14 L51 26 Z"
          fill="#f2c037"
          stroke="#161b22"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <rect x="21" y="25" width="30" height="5" fill="#c82333" stroke="#161b22" strokeWidth="1.4" />
        <circle cx="36" cy="27.5" r="1.4" fill="#f2c037" />

        {/* King Head, Curly Hair & Beard */}
        <path d="M23 30 C19 34, 19 42, 23 45 L49 45 C53 42, 53 34, 49 30 Z" fill="#e5b842" stroke="#161b22" strokeWidth="1.4" />
        <ellipse cx="36" cy="38" rx="9" ry="9.5" fill="#f8e6d0" stroke="#161b22" strokeWidth="1.5" />
        {/* Eyes & Mustache/Beard */}
        <circle cx="32.5" cy="36" r="1.1" fill="#161b22" />
        <circle cx="39.5" cy="36" r="1.1" fill="#161b22" />
        <path d="M30 41 Q36 39 42 41" stroke="#161b22" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M28 42 C30 49, 42 49, 44 42" fill="#d8a236" stroke="#161b22" strokeWidth="1.3" />

        {/* Crimson & Gold Royal Robe */}
        <path
          d="M15 86 L18 52 C24 47, 48 47, 54 52 L57 86 Z"
          fill="#c82333"
          stroke="#161b22"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        {/* Gold Center Sash & Collar */}
        <path d="M29 49 L43 49 L46 86 L26 86 Z" fill="#f2c037" stroke="#161b22" strokeWidth="1.4" />
        <line x1="36" y1="50" x2="36" y2="86" stroke="#161b22" strokeWidth="1.2" strokeDasharray="3 3" />
        {/* Royal Sword */}
        <line x1="16" y1="84" x2="21" y2="40" stroke="#161b22" strokeWidth="2.4" strokeLinecap="round" />
        <line x1="14" y1="53" x2="24" y2="54" stroke="#f2c037" strokeWidth="2.8" strokeLinecap="round" />

        {/* Suit Emblem Badge */}
        <circle cx="51" cy="70" r="8" fill="#fffdf7" stroke="#161b22" strokeWidth="1.3" />
        <text x="51" y="74.5" textAnchor="middle" fontSize="13" fontWeight="bold" fill={primary}>
          {glyph}
        </text>
      </svg>
    );
  }

  // Classic Bicycle-style Royal Court Portrait: QUEEN (Q)
  if (rank === 'Q') {
    return (
      <svg viewBox="0 0 72 96" className={dimClass} aria-hidden="true" fill="none">
        {/* Double-line rectangular court border */}
        <rect x="6" y="4" width="60" height="88" rx="3" fill="#fffdf7" stroke="#161b22" strokeWidth="1.6" />
        <rect x="9" y="7" width="54" height="82" rx="2" fill="none" stroke="#d99b26" strokeWidth="1" />

        {/* Royal Veil & Crown */}
        <path d="M21 28 L17 48 L55 48 L51 28 Z" fill="#222933" stroke="#161b22" strokeWidth="1.4" />
        <path
          d="M23 26 L21 15 L29 21 L36 12 L43 21 L51 15 L49 26 Z"
          fill="#f2c037"
          stroke="#161b22"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <rect x="23" y="25" width="26" height="4.5" fill="#c82333" stroke="#161b22" strokeWidth="1.3" />

        {/* Queen Face */}
        <ellipse cx="36" cy="38" rx="8.5" ry="9" fill="#fae9d7" stroke="#161b22" strokeWidth="1.5" />
        <circle cx="32.8" cy="36.5" r="1.1" fill="#161b22" />
        <circle cx="39.2" cy="36.5" r="1.1" fill="#161b22" />
        <path d="M33.5 41.5 Q36 43 38.5 41.5" stroke="#c82333" strokeWidth="1.4" strokeLinecap="round" />

        {/* Queen Crimson & Gold Gown */}
        <path
          d="M15 86 L20 51 C26 47, 46 47, 52 51 L57 86 Z"
          fill="#c82333"
          stroke="#161b22"
          strokeWidth="1.6"
        />
        {/* Ornate Gold Bodice */}
        <polygon points="26,50 46,50 40,76 32,76" fill="#f2c037" stroke="#161b22" strokeWidth="1.4" />
        <circle cx="36" cy="60" r="2.2" fill="#c82333" />
        {/* Held Royal Rose */}
        <line x1="19" y1="84" x2="21" y2="57" stroke="#1b5e3a" strokeWidth="2" strokeLinecap="round" />
        <circle cx="21" cy="54" r="4.2" fill="#c82333" stroke="#161b22" strokeWidth="1.3" />

        {/* Suit Emblem Badge */}
        <circle cx="51" cy="70" r="8" fill="#fffdf7" stroke="#161b22" strokeWidth="1.3" />
        <text x="51" y="74.5" textAnchor="middle" fontSize="13" fontWeight="bold" fill={primary}>
          {glyph}
        </text>
      </svg>
    );
  }

  // Classic Bicycle-style Royal Court Portrait: JACK (J)
  if (rank === 'J') {
    return (
      <svg viewBox="0 0 72 96" className={dimClass} aria-hidden="true" fill="none">
        {/* Double-line rectangular court border */}
        <rect x="6" y="4" width="60" height="88" rx="3" fill="#fffdf7" stroke="#161b22" strokeWidth="1.6" />
        <rect x="9" y="7" width="54" height="82" rx="2" fill="none" stroke="#d99b26" strokeWidth="1" />

        {/* Feathered Page / Knight Cap */}
        <path
          d="M23 26 C24 16, 33 13, 44 16 C48 18, 49 23, 48 26 Z"
          fill="#222933"
          stroke="#161b22"
          strokeWidth="1.5"
        />
        <path
          d="M25 18 C17 14, 19 8, 29 10 C26 13, 25 15, 27 18"
          fill="#f2c037"
          stroke="#161b22"
          strokeWidth="1.3"
        />
        <rect x="22" y="25" width="27" height="4" rx="1.5" fill="#c82333" stroke="#161b22" strokeWidth="1.3" />

        {/* Jack Face (clean-shaven) */}
        <path d="M24 29 L22 42 L50 42 L48 29 Z" fill="#d8a236" stroke="#161b22" strokeWidth="1.3" />
        <ellipse cx="36" cy="37" rx="8.2" ry="8.5" fill="#fae9d7" stroke="#161b22" strokeWidth="1.5" />
        <circle cx="33" cy="35.5" r="1.1" fill="#161b22" />
        <circle cx="39" cy="35.5" r="1.1" fill="#161b22" />
        <path d="M33.5 40.5 H38.5" stroke="#161b22" strokeWidth="1.3" strokeLinecap="round" />

        {/* Jack Tunic (Gold + Crimson) */}
        <path
          d="M16 86 L20 50 C26 46, 46 46, 52 50 L56 86 Z"
          fill="#f2c037"
          stroke="#161b22"
          strokeWidth="1.6"
        />
        <path d="M27 48 L45 48 L47 86 L25 86 Z" fill="#c82333" stroke="#161b22" strokeWidth="1.4" />
        {/* Halberd / Polearm */}
        <line x1="17" y1="85" x2="17" y2="34" stroke="#161b22" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M17 34 L23 39 L17 44 Z" fill="#d99b26" stroke="#161b22" strokeWidth="1.2" />

        {/* Suit Emblem Badge */}
        <circle cx="50" cy="70" r="8" fill="#fffdf7" stroke="#161b22" strokeWidth="1.3" />
        <text x="50" y="74.5" textAnchor="middle" fontSize="13" fontWeight="bold" fill={primary}>
          {glyph}
        </text>
      </svg>
    );
  }

  // Classic Ornate Filigree Ace Emblem (matches Ace of Spades style in reference!)
  if (rank === 'A') {
    return (
      <svg viewBox="0 0 72 96" className={dimClass} aria-hidden="true" fill="none">
        {/* Ornate filigree scroll wreath */}
        <circle cx="36" cy="48" r="24" fill="#fbf6ea" stroke={primary} strokeWidth="1.5" strokeDasharray="3 2" />
        <circle cx="36" cy="48" r="20" fill="none" stroke="#d99b26" strokeWidth="1.5" />
        {/* Filigree side curls */}
        <path
          d="M15 48 C15 33, 27 24, 36 24 C45 24, 57 33, 57 48 C57 63, 45 72, 36 72 C27 72, 15 63, 15 48 Z"
          fill="none"
          stroke={primary}
          strokeWidth="1.2"
          opacity="0.45"
        />
        {/* Large ornate centerpiece glyph */}
        <text
          x="36"
          y="60"
          textAnchor="middle"
          fontSize="38"
          fontWeight="bold"
          fill={primary}
        >
          {glyph}
        </text>
      </svg>
    );
  }

  return null;
});
