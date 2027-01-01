import { HISTORY_PAGE, api } from './api';
import { ChatMessage, GameEvent } from './types';

/** Algo que se contó o se dijo en la partida, listo para leer, buscar o guardar */
export interface StoryEntry {
  id: string;
  at: string;
  /** Quién lo dice; sin él, es la narración */
  who?: string;
  text: string;
}

/** Todas las tandas, desde la más nueva hasta el principio. `oldest` dice cuál es el más antiguo de una tanda */
async function everything<T extends { id: string }>(page: (before?: string) => Promise<T[]>, oldest: (items: T[]) => T): Promise<T[]> {
  const all: T[] = [];
  for (let before: string | undefined = undefined; ;) {
    const items = await page(before);
    all.push(...items);
    if (items.length < HISTORY_PAGE) return all;
    before = oldest(items).id;
  }
}

const inOrder = (entries: StoryEntry[]) => entries.sort((a, b) => a.at.localeCompare(b.at));

export async function loadStory(campaignId: string, token: string): Promise<StoryEntry[]> {
  const events = await everything<GameEvent>((before) => api.getEventHistory(campaignId, token, before), (items) => items[items.length - 1]);
  return inOrder(events.map(({ id, createdAt, text, resolution, cancelled }) => ({
    id,
    at: createdAt,
    text: `${text}${resolution ? `\nResultado: ${resolution}` : ''}${cancelled ? '\n(Decisión retirada)' : ''}`,
  })));
}

export async function loadChat(campaignId: string, token: string): Promise<StoryEntry[]> {
  const messages = await everything<ChatMessage>((before) => api.getChatHistory(campaignId, token, before), (items) => items[0]);
  return inOrder(messages.map((m) => ({
    id: m.id,
    at: m.createdAt,
    who: `${m.speaker ?? m.character?.name ?? m.author?.displayName ?? 'Alguien'}${m.channel === 'MASTER_PRIVATE' ? ' (en privado)' : ''}`,
    text: m.text,
  })));
}

export const mergeStory = (...parts: StoryEntry[][]) => inOrder(parts.flat());

export const dayOf = (at: string) => new Date(at).toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const timeOf = (at: string) => new Date(at).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });

/** Para leerlo fuera del juego: un texto con un apartado por día */
export function storyAsText(title: string, entries: StoryEntry[]): string {
  const lines = [title, '='.repeat(title.length)];
  let day = '';
  for (const entry of entries) {
    if (dayOf(entry.at) !== day) {
      day = dayOf(entry.at);
      lines.push('', `--- ${day} ---`);
    }
    lines.push('', entry.who ? `${entry.who}: ${entry.text}` : entry.text);
  }
  return `${lines.join('\n')}\n`.replace(/\r?\n/g, '\r\n'); // también para el Bloc de notas antiguo
}

export function saveAsFile(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name.replace(/[\\/:*?"<>|]/g, ' ').trim() || 'Historia'}.txt`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
