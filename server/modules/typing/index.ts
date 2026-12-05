import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { audit } from '../../audit.ts';
import type { DB } from '../../db.ts';
import { badRequest, forbidden, json } from '../../lib/http.ts';
import { rid } from '../../lib/ids.ts';
import { inNets } from '../../lib/nets.ts';
import { fileText } from '../../lib/restore.ts';
import type { BurrowModule, ExportFile, PanelApiCtx, RestorePeople } from '../../module.ts';
import { dayOf, tz } from '../calendar/time.ts';

import { PASSAGES } from '../../../shared/family-typing.ts';

type Run = { id: string; user_id: string; day: string; seconds: number; correct: number; attempted: number; wpm: number; accuracy: number; created_at: string };
type Person = { id: string; name: string; glyph: string };
const activePeople = (db: DB) => db.query<Person, []>("SELECT id, name, glyph FROM users WHERE disabled_at IS NULL AND role IN ('admin','member') ORDER BY sort, name").all();
export function weekStart(day: string): string {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  return date.toISOString().slice(0, 10);
}
export function typingBoard(db: DB, at = Date.now()) {
  const day = dayOf(at, tz());
  const week = weekStart(day);
  const scores = db.query<Pick<Run, 'user_id' | 'wpm' | 'accuracy' | 'created_at'>, [string, string]>('SELECT user_id, wpm, accuracy, created_at FROM family_typing_runs WHERE day >= ? AND day <= ? ORDER BY wpm DESC, accuracy DESC, created_at ASC').all(week, day);
  const best = new Map<string, typeof scores[number]>();
  for (const score of scores) if (!best.has(score.user_id)) best.set(score.user_id, score);
  return { week, people: activePeople(db).map(person => ({ ...person, best: best.get(person.id)?.wpm ?? null, accuracy: best.get(person.id)?.accuracy ?? null })) };
}
const WALL = { kind: 'agent' as const, id: 'panel', name: 'Kitchen panel', scopes: [] };
export async function typingPanelApi(ctx: PanelApiCtx): Promise<Response | null> {
  if (!inNets(ctx.ip, process.env.BURROW_WALL_NETS)) throw forbidden('Typing is available on the home network.');
  if (ctx.method === 'GET' && ctx.subPath === '/board') return json(typingBoard(ctx.db));
  if (ctx.method !== 'POST' || ctx.subPath !== '/runs') return null;
  const body = await ctx.body<{ user_id?: unknown; passage?: unknown; typed?: unknown; seconds?: unknown }>();
  if (!body || typeof body.user_id !== 'string' || !activePeople(ctx.db).some(p => p.id === body.user_id)) throw badRequest('Choose a family member.');
  if (typeof body.passage !== 'number' || !Number.isInteger(body.passage) || body.passage < 0 || body.passage >= PASSAGES.length) throw badRequest('Choose a valid passage.');
  if (typeof body.typed !== 'string' || body.typed.length < 1 || body.typed.length > PASSAGES[body.passage]!.length) throw badRequest('Type some of the passage first.');
  if (typeof body.seconds !== 'number' || !Number.isFinite(body.seconds) || body.seconds < 1 || body.seconds > 30) throw badRequest('Practice duration is invalid.');
  const typed = body.typed;
  const target = PASSAGES[body.passage]!;
  const correct = Array.from(typed).filter((char, index) => char === target[index]).length;
  const attempted = typed.length;
  const seconds = Math.round(body.seconds * 10) / 10;
  const wpm = Math.round((correct / 5) / (seconds / 60) * 10) / 10;
  const accuracy = Math.round(correct / attempted * 100);
  const at = new Date();
  const run: Run = { id: rid('typ'), user_id: body.user_id, day: dayOf(at.getTime(), tz()), seconds, correct, attempted, wpm, accuracy, created_at: at.toISOString() };
  ctx.db.transaction(() => {
    ctx.db.query('INSERT INTO family_typing_runs (id,user_id,day,seconds,correct,attempted,wpm,accuracy,created_at) VALUES (?,?,?,?,?,?,?,?,?)').run(run.id, run.user_id, run.day, run.seconds, run.correct, run.attempted, run.wpm, run.accuracy, run.created_at);
    audit(ctx.db, WALL, 'typing.run.save', run.id, {});
  }).immediate();
  return json({ run, board: typingBoard(ctx.db, at.getTime()) });
}
function exportTyping(db: DB): ExportFile[] {
  const rows = db.query<Run & { username: string | null; name: string }, []>('SELECT r.*, u.username, u.name FROM family_typing_runs r JOIN users u ON u.id = r.user_id ORDER BY r.created_at, r.id').all();
  return [{ path: 'typing/runs.json', content: JSON.stringify(rows.map(({ user_id: _userId, ...row }) => row), null, 2) + '\n' }];
}
function restoreTyping(db: DB, files: readonly ExportFile[], people: RestorePeople): void {
  const content = fileText(files, 'typing/runs.json');
  if (content === undefined) return;
  const rows: unknown = JSON.parse(content);
  if (!Array.isArray(rows)) throw new Error('typing/runs.json must contain an array');
  const insert = db.query('INSERT INTO family_typing_runs (id,user_id,day,seconds,correct,attempted,wpm,accuracy,created_at) VALUES (?,?,?,?,?,?,?,?,?)');
  for (const value of rows) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('typing/runs.json has a malformed row');
    const r = value as Record<string, unknown>;
    const id = people.byUsername(r.username) ?? people.byName(r.name);
    if (!id || typeof r.id !== 'string' || typeof r.day !== 'string' || typeof r.created_at !== 'string' || ![r.seconds, r.correct, r.attempted, r.wpm, r.accuracy].every(v => typeof v === 'number' && Number.isFinite(v))) throw new Error('typing/runs.json has a malformed row');
    insert.run(r.id, id, r.day, r.seconds as number, r.correct as number, r.attempted as number, r.wpm as number, r.accuracy as number, r.created_at);
  }
}
export const typing: BurrowModule = {
  id: 'typing', title: 'Family Typing', nav: { label: 'Family Typing', glyph: '⌨', href: '/panel', order: 91 },
  migrations: [{ name: 'typing/001_family.sql', sql: readFileSync(join(import.meta.dir, 'schema.sql'), 'utf8') }],
  routes: [], widget: () => null, panelApi: typingPanelApi, exportContent: exportTyping, restore: restoreTyping,
};
