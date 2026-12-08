import type { BotPersonaId, SoloDifficulty } from './types';
import type { AvatarId } from '../profile/profileStore';

export interface BotPersonaMeta {
  id: BotPersonaId;
  seatName: string;
  shortName: string;
  avatarId: AvatarId;
  style: string;
  badgeEmoji: string;
  desc: string;
  skillLabel?: string;
}

export const SOLO_DIFFICULTY_OPTIONS: readonly {
  id: SoloDifficulty;
  label: string;
  badge: string;
  desc: string;
}[] = [
  {
    id: 'EASY',
    label: 'Easy',
    badge: 'Santai',
    desc: 'Bot santai, kadang boros Poh/Joker & salah buang.',
  },
  {
    id: 'MEDIUM',
    label: 'Medium',
    badge: 'Normal',
    desc: 'Bot seimbang ala pos ronda, cocok buat pemanasan.',
  },
  {
    id: 'HARD',
    label: 'Hard',
    badge: 'Jago',
    desc: 'Bot hemat Poh, jaga kombinasi tangan & ketat soal Self-Lock.',
  },
  {
    id: 'EXTREME',
    label: 'Extreme',
    badge: 'Squad Teman',
    desc: 'Mode terpisah melawan squad spesial: Hazri, Ikwan, Yoga & Rizky!',
  },
] as const;

export const BOT_PERSONAS: Record<BotPersonaId, BotPersonaMeta> = {
  budi: {
    id: 'budi',
    seatName: 'Bot Budi',
    shortName: 'Budi',
    avatarId: 'batik',
    style: 'Santai',
    badgeEmoji: '☕',
    desc: 'Hemat Poh & main sabar.',
  },
  sari: {
    id: 'sari',
    seatName: 'Bot Sari',
    shortName: 'Sari',
    avatarId: 'hijab',
    style: 'Cekatan',
    badgeEmoji: '⚡',
    desc: 'Agresif berburu Seri & Set.',
  },
  raka: {
    id: 'raka',
    seatName: 'Bot Raka',
    shortName: 'Raka',
    avatarId: 'beanie',
    style: 'Taktis',
    badgeEmoji: '🎯',
    desc: 'Jaga tempo & buang kartu mati terisolasi.',
  },
  hazri: {
    id: 'hazri',
    seatName: 'Bot Hazri',
    shortName: 'Hazri',
    avatarId: 'beanie',
    style: 'Trik Curang',
    badgeEmoji: '🃏',
    desc: 'Spesialis sulap: tiba-tiba ada Joker ke-5 di kartu (harusnya cuma 4)!',
    skillLabel: 'Joker Ke-5',
  },
  ikwan: {
    id: 'ikwan',
    seatName: 'Bot Ikwan',
    shortName: 'Ikwan',
    avatarId: 'kopi',
    style: 'Pendiam Maut',
    badgeEmoji: '🤢',
    desc: 'Pendiam ga banyak aksi tau-tau kartu habis — pasif muntah Americano saat menang!',
    skillLabel: 'Pasif Americano',
  },
  yoga: {
    id: 'yoga',
    seatName: 'Bot Yoga',
    shortName: 'Yoga',
    avatarId: 'jawara',
    style: 'Gertak Jago',
    badgeEmoji: '🗣️',
    desc: 'Suka ngeroasting & gertak lawan, tapi beneran jago turun & nempel meja.',
    skillLabel: 'Psycho Taunt',
  },
  rizky: {
    id: 'rizky',
    seatName: 'Bot Rizky',
    shortName: 'Rizky',
    avatarId: 'batik',
    style: 'Grandmaster',
    badgeEmoji: '🧊',
    desc: 'Paling tenang di meja, menghitung sinergi kartu & ngunci Self-Lock.',
    skillLabel: 'Taktik Dingin',
  },
};

export const STANDARD_BOT_IDS: readonly [BotPersonaId, BotPersonaId, BotPersonaId] = [
  'budi',
  'sari',
  'raka',
];

export const EXTREME_BOT_POOL: readonly BotPersonaId[] = [
  'hazri',
  'ikwan',
  'yoga',
  'rizky',
];

export function pickRandomExtremeTrio(
  rng: () => number = Math.random
): [BotPersonaId, BotPersonaId, BotPersonaId] {
  const pool = [...EXTREME_BOT_POOL];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i]!;
    pool[i] = pool[j]!;
    pool[j] = tmp;
  }
  return [pool[0]!, pool[1]!, pool[2]!];
}

export function getBotAvatarId(personaId?: BotPersonaId): AvatarId | undefined {
  return personaId ? BOT_PERSONAS[personaId]?.avatarId : undefined;
}

const YOGA_OPEN_TAUNTS = [
  'Baru segitu bukaannya? Santai bos! 😎',
  'Liat nih cara buka seri yang bener 🔥',
  'Minggir dulu, Yoga mau unjuk gigi!',
] as const;

const YOGA_PRESSURE_TAUNTS = [
  'Gampang banget meja lu bang! 😜',
  'Senggol dikit dong bosku! 💥',
  'Jangan bengong aja, kartu gua mau abis nih!',
  'Tuh kan, kena tempel juga meja lu! 🔥',
] as const;

const RIZKY_CALM_TAUNTS = [
  'Tenang, masih masuk hitungan. 🧊',
  'Langkah sesuai rencana.',
  'Sabar… pelan tapi pasti habis. 🎯',
] as const;

export function pickYogaTaunt(kind: 'open' | 'pressure', seed: number): string {
  const list = kind === 'open' ? YOGA_OPEN_TAUNTS : YOGA_PRESSURE_TAUNTS;
  return list[Math.abs(seed) % list.length]!;
}

export function pickRizkyTaunt(seed: number): string {
  return RIZKY_CALM_TAUNTS[Math.abs(seed) % RIZKY_CALM_TAUNTS.length]!;
}
