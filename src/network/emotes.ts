export type EmoteId =
  | 'laugh'
  | 'colok'
  | 'gc'
  | 'hebat'
  | 'fire'
  | 'shock'
  | 'clap'
  | 'shush'
  | 'salty';

export interface TableEmote {
  id: EmoteId;
  emoji: string;
  label: string;
}

export const TABLE_EMOTES: readonly TableEmote[] = [
  { id: 'laugh', emoji: '😂', label: 'Wkwk!' },
  { id: 'colok', emoji: '📌', label: 'Nyolok teroos' },
  { id: 'gc', emoji: '⏳', label: 'Cepetan GC!' },
  { id: 'hebat', emoji: '🫡', label: 'Mainnya Hebat' },
  { id: 'fire', emoji: '🔥', label: 'Mau Habis!' },
  { id: 'shock', emoji: '😱', label: 'Kena Bute!' },
  { id: 'clap', emoji: '👏', label: 'Cakep!' },
  { id: 'shush', emoji: '🤫', label: 'Simpen Poh!' },
  { id: 'salty', emoji: '😤', label: 'Buntu!' },
] as const;

const EMOTE_BY_ID = new Map<string, TableEmote>(
  TABLE_EMOTES.map((e) => [e.id, e])
);

export function getTableEmote(emoteId: string): TableEmote | null {
  return EMOTE_BY_ID.get(emoteId) ?? null;
}
