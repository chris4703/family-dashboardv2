import type { DB } from './db.ts';
import { currentHomeAssistant, sharedHomeAssistant } from './ha.ts';
import { MODULES } from './modules/index.ts';
import { houseTimeZone } from './modules/calendar/time.ts';

type SafeChore = { name: string; done: boolean; part: string };
type SafePerson = { name: string; chores: SafeChore[]; omitted: number };

/** Limit shared, model-visible information to today's public chore chart. */
export function safeChores(value: unknown): SafePerson[] | null {
  if (!value || typeof value !== 'object' || !Array.isArray((value as { lists?: unknown }).lists)) return null;
  const lists = (value as { lists: unknown[] }).lists;
  return lists.slice(0, 6).flatMap(person => {
    if (!person || typeof person !== 'object') return [];
    const row = person as { name?: unknown; items?: unknown };
    if (typeof row.name !== 'string' || !Array.isArray(row.items)) return [];
    const chores = row.items.slice(0, 8).flatMap(item => {
      if (!item || typeof item !== 'object') return [];
      const task = item as { name?: unknown; done?: unknown; part?: unknown };
      if (typeof task.name !== 'string') return [];
      return [{ name: task.name.slice(0, 80), done: task.done === true, part: typeof task.part === 'string' ? task.part.slice(0, 30) : '' }];
    });
    return [{ name: row.name.slice(0, 50), chores, omitted: Math.max(0, row.items.length - 8) }];
  });
}

/** Never include cameras, locks, TV, garage, device attributes, or tokens. */
export function safeLights(states: readonly { entity_id: string; state: string; attributes: Record<string, unknown> }[], rooms: ReadonlyMap<string, string> = new Map()) {
  return states.filter(item => /^light\.[a-z0-9_]+$/.test(item.entity_id)).slice(0, 24).map(item => ({
    name: typeof item.attributes.friendly_name === 'string' ? item.attributes.friendly_name.slice(0, 80) : item.entity_id.slice(6).replaceAll('_', ' '),
    state: item.state === 'on' || item.state === 'off' ? item.state : 'unavailable',
    room: rooms.get(item.entity_id) ?? null,
  }));
}

export async function familyVoiceContext(db: DB, ip: string, today = new Date()) {
  let chores: SafePerson[] | null = null;
  try {
    const panel = MODULES.find(module => module.id === 'tasks')?.panel;
    if (panel) chores = safeChores(await panel({ db, userId: '', today, ip }));
  } catch { /* report unavailable, never pretend there are no chores */ }
  let home = currentHomeAssistant();
  if (!home?.getSync().fresh) { try { home = await sharedHomeAssistant(AbortSignal.timeout(8_000)); } catch { /* report unavailable */ } }
  let rooms = new Map<string, string>();
  if (home?.getSync().fresh) { try { rooms = await home.familyLightRooms(); } catch { /* room names optional */ } }
  const lights = home?.getSync().fresh ? safeLights(home.getStates(), rooms) : null;
  return { date: new Intl.DateTimeFormat('en-CA', { timeZone: houseTimeZone(), year: 'numeric', month: '2-digit', day: '2-digit' }).format(today), time_zone: houseTimeZone(), chores_today: chores, lights };
}
