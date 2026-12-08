export type EmoteId = 'laugh' | 'fire' | 'shock' | 'clap' | 'shush' | 'salty';

export interface TableEmote {
  id: EmoteId;
  emoji: string;
  label: string;
}

export const TABLE_EMOTES: readonly TableEmote[] = [
  { id: 'laugh', emoji: '😂', label: 'Wkwk!' },
  { id: 'fire', emoji: '🔥', label: 'Gas!' },
  { id: 'shock', emoji: '😱', label: 'Waduh!' },
  { id: 'clap', emoji: '👏', label: 'Mantap!' },
  { id: 'shush', emoji: '🤫', label: 'Sstt...' },
  { id: 'salty', emoji: '😤', label: 'Buntu!' },
] as const;

const EMOTE_BY_ID = new Map<string, TableEmote>(
  TABLE_EMOTES.map((e) => [e.id, e])
);

export function getTableEmote(emoteId: string): TableEmote | null {
  return EMOTE_BY_ID.get(emoteId) ?? null;
}
