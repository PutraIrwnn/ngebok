import { memo } from 'react';
import type { AvatarId } from '../profile/profileStore';

interface PlayerAvatarProps {
  playerId: string;
  avatarId?: AvatarId;
  size?: 'sm' | 'md' | 'lg';
  isBute?: boolean;
  isActive?: boolean;
}

const SIZE_CLASSES = {
  sm: 'w-9 h-9',
  md: 'w-11 h-11',
  lg: 'w-12 h-12',
} as const;

function resolveAvatarId(playerId: string, avatarId?: AvatarId): AvatarId {
  if (avatarId) return avatarId;
  if (playerId === 'p1') return 'cap';
  if (playerId === 'p2') return 'batik';
  if (playerId === 'p3') return 'hijab';
  return 'beanie';
}

export const PlayerAvatar = memo(function PlayerAvatar({
  playerId,
  avatarId,
  size = 'md',
  isBute = false,
  isActive = false,
}: PlayerAvatarProps) {
  const chosen = resolveAvatarId(playerId, avatarId);
  const ringClass = isBute
    ? 'border-red-800/80 bg-[#2a1515] grayscale opacity-75'
    : isActive
      ? 'border-[#c69032] bg-[#143326]'
      : 'border-[#3c594a] bg-[#0f261d]';

  return (
    <div
      className={`relative rounded-full border-2 overflow-hidden shrink-0 transition-all duration-200 ${SIZE_CLASSES[size]} ${ringClass}`}
      aria-hidden="true"
    >
      {chosen === 'cap' ? (
        /* Kamu / Topi Santai — Casual confident player with amber cap & emerald jacket */
        <svg viewBox="0 0 64 64" className="w-full h-full" fill="none">
          <circle cx="32" cy="32" r="32" fill="#173e2f" />
          {/* Shoulders / Jacket */}
          <path d="M10 64 C12 49, 21 44, 32 44 C43 44, 52 49, 54 64 Z" fill="#25684c" stroke="#101815" strokeWidth="1.5" />
          <path d="M25 45 L32 54 L39 45" fill="#e0a42b" />
          {/* Neck */}
          <rect x="27" y="38" width="10" height="8" rx="3" fill="#e5b38c" />
          {/* Face */}
          <circle cx="32" cy="30" r="12" fill="#f0c4a0" stroke="#2c1b12" strokeWidth="1.3" />
          {/* Eyes & confident grin */}
          <circle cx="27.5" cy="29.5" r="1.5" fill="#1d120c" />
          <circle cx="36.5" cy="29.5" r="1.5" fill="#1d120c" />
          <path d="M25.5 26.5 Q27.5 25 29.5 26.5" stroke="#1d120c" strokeWidth="1.3" strokeLinecap="round" />
          <path d="M34.5 26.5 Q36.5 25 38.5 26.5" stroke="#1d120c" strokeWidth="1.3" strokeLinecap="round" />
          <path d="M27.5 34.5 Q32 38 36.5 34.5" stroke="#8a3c28" strokeWidth="1.6" strokeLinecap="round" />
          {/* Hair + Stylish Cap */}
          <path d="M20 26 C20 17, 26 14, 32 14 C38 14, 44 17, 44 26 Z" fill="#c87b1e" stroke="#1d120c" strokeWidth="1.3" />
          <path d="M18 25 H46" stroke="#1d120c" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M32 23 L48 24.5" stroke="#e0a42b" strokeWidth="3" strokeLinecap="round" />
        </svg>
      ) : chosen === 'batik' ? (
        /* Batik Ronda — Santai pos-ronda buddy with glasses & batik shirt */
        <svg viewBox="0 0 64 64" className="w-full h-full" fill="none">
          <circle cx="32" cy="32" r="32" fill="#281c14" />
          {/* Batik shirt */}
          <path d="M10 64 C12 49, 21 44, 32 44 C43 44, 52 49, 54 64 Z" fill="#8b4528" stroke="#1a100a" strokeWidth="1.5" />
          <path d="M26 44 L32 55 L38 44" fill="#d99b26" opacity="0.8" />
          {/* Neck */}
          <rect x="27" y="38" width="10" height="8" rx="3" fill="#d9a179" />
          {/* Face */}
          <circle cx="32" cy="30" r="12" fill="#e6b18a" stroke="#2c1b12" strokeWidth="1.3" />
          {/* Neat dark hair */}
          <path d="M20 27 C20 16, 44 16, 44 27 C41 22, 23 22, 20 27 Z" fill="#231c18" />
          {/* Round glasses */}
          <circle cx="27" cy="29.5" r="4" fill="#ffffff" fillOpacity="0.18" stroke="#1d120c" strokeWidth="1.4" />
          <circle cx="37" cy="29.5" r="4" fill="#ffffff" fillOpacity="0.18" stroke="#1d120c" strokeWidth="1.4" />
          <line x1="31" y1="29.5" x2="33" y2="29.5" stroke="#1d120c" strokeWidth="1.3" />
          <circle cx="27" cy="29.5" r="1.2" fill="#1d120c" />
          <circle cx="37" cy="29.5" r="1.2" fill="#1d120c" />
          {/* Friendly mustache & smile */}
          <path d="M28 34.5 Q32 33 36 34.5" stroke="#231c18" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M29 37 Q32 39 35 37" stroke="#7c3523" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      ) : chosen === 'hijab' ? (
        /* Hijab Ceria — Cekatan & ekspresif female player with warm hijab & bright smile */
        <svg viewBox="0 0 64 64" className="w-full h-full" fill="none">
          <circle cx="32" cy="32" r="32" fill="#19332b" />
          {/* Outfit / Tunic */}
          <path d="M10 64 C12 49, 21 44, 32 44 C43 44, 52 49, 54 64 Z" fill="#1e6f5c" stroke="#0d2620" strokeWidth="1.5" />
          {/* Hijab wrap */}
          <path
            d="M17 48 C15 26, 21 13, 32 13 C43 13, 49 26, 47 48 C42 44, 22 44, 17 48 Z"
            fill="#d46a4c"
            stroke="#2a140e"
            strokeWidth="1.4"
          />
          {/* Face */}
          <circle cx="32" cy="30.5" r="10.8" fill="#f3cbb0" stroke="#2c1b12" strokeWidth="1.2" />
          {/* Expressive eyes & rosy cheeks */}
          <circle cx="28" cy="29.5" r="1.4" fill="#1d120c" />
          <circle cx="36" cy="29.5" r="1.4" fill="#1d120c" />
          <circle cx="25.5" cy="32.5" r="1.8" fill="#d96b6b" opacity="0.45" />
          <circle cx="38.5" cy="32.5" r="1.8" fill="#d96b6b" opacity="0.45" />
          <path d="M28.5 34.5 Q32 37.5 35.5 34.5" stroke="#a63d33" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      ) : chosen === 'kopi' ? (
        /* Juragan Kopi — Warm pos-ronda host with peci & cheerful grin */
        <svg viewBox="0 0 64 64" className="w-full h-full" fill="none">
          <circle cx="32" cy="32" r="32" fill="#2b1b12" />
          <path d="M10 64 C12 49, 21 44, 32 44 C43 44, 52 49, 54 64 Z" fill="#6b3e26" stroke="#180d07" strokeWidth="1.5" />
          <path d="M26 45 L32 56 L38 45" fill="#e7cf9e" />
          <rect x="27" y="38" width="10" height="8" rx="3" fill="#dfb08a" />
          <circle cx="32" cy="30.5" r="11.5" fill="#ebc09b" stroke="#231812" strokeWidth="1.3" />
          {/* Classic Peci */}
          <path d="M20 24 C21 15, 43 15, 44 24 Z" fill="#181514" stroke="#c69032" strokeWidth="1.2" />
          <circle cx="27.5" cy="30" r="1.5" fill="#1d120c" />
          <circle cx="36.5" cy="30" r="1.5" fill="#1d120c" />
          <path d="M27.5 35 Q32 38.5 36.5 35" stroke="#7c3523" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      ) : chosen === 'jawara' ? (
        /* Jawara Poh — Gold headband & confident poker smile */
        <svg viewBox="0 0 64 64" className="w-full h-full" fill="none">
          <circle cx="32" cy="32" r="32" fill="#132e24" />
          <path d="M10 64 C12 49, 21 44, 32 44 C43 44, 52 49, 54 64 Z" fill="#9c2f2a" stroke="#180909" strokeWidth="1.5" />
          <rect x="27" y="38" width="10" height="8" rx="3" fill="#dfb08a" />
          <circle cx="32" cy="30" r="11.8" fill="#f0c4a0" stroke="#231812" strokeWidth="1.3" />
          <path d="M20 26 C21 15, 43 15, 44 26 Z" fill="#1c1816" />
          {/* Brass Headband */}
          <rect x="20" y="21.5" width="24" height="4" rx="2" fill="#c69032" stroke="#2c1b12" strokeWidth="1" />
          <circle cx="27.5" cy="30" r="1.5" fill="#1d120c" />
          <circle cx="36.5" cy="30" r="1.5" fill="#1d120c" />
          <path d="M25.5 27 L29.5 28" stroke="#1d120c" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M38.5 27 L34.5 28" stroke="#1d120c" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M27.5 34.5 Q32 38 37 34" stroke="#7c3523" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      ) : (
        /* Beanie Taktis — Kalkulatif strategist with beanie & dark vest */
        <svg viewBox="0 0 64 64" className="w-full h-full" fill="none">
          <circle cx="32" cy="32" r="32" fill="#16222c" />
          {/* Dark hoodie / vest */}
          <path d="M10 64 C12 49, 21 44, 32 44 C43 44, 52 49, 54 64 Z" fill="#2c3a47" stroke="#10161c" strokeWidth="1.5" />
          <path d="M24 45 L32 58 L40 45" fill="#1e2832" />
          {/* Neck */}
          <rect x="27" y="38" width="10" height="8" rx="3" fill="#deb08a" />
          {/* Face */}
          <circle cx="32" cy="30.5" r="11.5" fill="#eab992" stroke="#231812" strokeWidth="1.3" />
          {/* Knit Beanie */}
          <path d="M20 26 C20 15, 44 15, 44 26 Z" fill="#3a6b8c" stroke="#14232e" strokeWidth="1.3" />
          <rect x="19" y="23" width="26" height="4.5" rx="2" fill="#2b526d" stroke="#14232e" strokeWidth="1.2" />
          {/* Sharp eyebrows & smirk */}
          <path d="M25.5 28 L30 29" stroke="#1d120c" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M38.5 28 L34 29" stroke="#1d120c" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="27.8" cy="31" r="1.4" fill="#1d120c" />
          <circle cx="36.2" cy="31" r="1.4" fill="#1d120c" />
          <path d="M28.5 36 Q33 37.5 36.5 35" stroke="#7c3523" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      )}
    </div>
  );
});
