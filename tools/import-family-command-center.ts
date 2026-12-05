/** Import a *snapshot* of the old dashboard into a freshly seeded database.
 * Prepare and import are separate processes so the seed reads the new config.
 */
import { Database } from 'bun:sqlite';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { openDb } from '../server/db.ts';
import { allMigrations } from '../server/modules/index.ts';
import { userId } from '../server/seed.ts';
import { saveTask, todayKey, type Task } from '../server/modules/tasks/model.ts';
import { taskPictureToStore } from '../shared/tasks-pictures.ts';
import { slugify } from '../server/lib/ids.ts';

type Kid = { id: number; name: string; color: string; symbol: string; sort_order: number };
type Schedule = { id: number; day_name: string; chore: string; icon: string; kid_id: number; sort_order: number };
const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const [mode, sourceArg, outputArg] = process.argv.slice(2);
if (!mode || !sourceArg || !outputArg || !['prepare', 'import'].includes(mode)) throw new Error('usage: bun tools/import-family-command-center.ts prepare|import SNAPSHOT OUTPUT_DIRECTORY');
const sourcePath = resolve(sourceArg), output = resolve(outputArg);
if (!existsSync(sourcePath)) throw new Error('Snapshot does not exist');
const source = new Database(sourcePath, { readonly: true, strict: true });
const kids = source.query<Kid, []>('SELECT id,name,color,symbol,sort_order FROM kids ORDER BY sort_order,id').all();
const schedule = source.query<Schedule, []>('SELECT id,day_name,chore,icon,kid_id,sort_order FROM schedule_items ORDER BY day_name,sort_order,id').all();
if (!kids.length || new Set(kids.map(k => slugify(k.name))).size !== kids.length || kids.some(k => !slugify(k.name) || slugify(k.name) === 'parent')) throw new Error('Family names must have distinct nonempty usernames other than parent');
if (schedule.some(s => !weekdays.includes(s.day_name) || !kids.some(k => k.id === s.kid_id) || !s.chore.trim())) throw new Error('Invalid source schedule; no data imported');

if (mode === 'prepare') {
  mkdirSync(output, { recursive: true, mode: 0o700 });
  const configPath = join(output, 'family.local.json');
  if (existsSync(configPath)) throw new Error('Family config already exists; choose an empty output directory');
  const members = [{ name: 'Parent', username: 'parent', role: 'admin', glyph: '☀', birthday: null, sort: 0, deck: false }, ...kids.map((k, i) => ({ name: k.name, username: slugify(k.name), role: 'member', glyph: k.symbol, color: k.color, birthday: null, sort: (i + 1) * 10, deck: false, earnsKoin: false }))];
  writeFileSync(configPath, JSON.stringify({ houseName: 'Family Dashboard', dailyTitle: 'Family Dashboard', coinName: 'Coins', members, zones: [], habits: [], shop: [] }, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
  const events = source.query('SELECT id,name,event_date,repeats_yearly,sort_order FROM events ORDER BY sort_order,id').all();
  writeFileSync(join(output, 'legacy-events.json'), JSON.stringify(events, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
  writeFileSync(join(output, 'legacy-appearance.json'), JSON.stringify(kids.map(({ id, color, symbol }) => ({ id, color, symbol })), null, 2) + '\n', { mode: 0o600, flag: 'wx' });
  console.log(`Prepared ${kids.length} members, ${schedule.length} schedule entries, and ${events.length} events for review.`);
} else {
  const destination = join(output, 'burrow.sqlite');
  if (!existsSync(destination)) throw new Error('Seed the destination database with the prepared family config first');
  if (resolve(process.env.BURROW_DB ?? '') !== destination) throw new Error('BURROW_DB must name the destination database');
  const db = openDb(destination, allMigrations());
  if (db.query('SELECT 1 FROM tasks_tasks LIMIT 1').get()) throw new Error('Destination already has chores; refusing to overwrite them');
  const people = new Set(db.query<{ id: string }, []>("SELECT id FROM users WHERE role = 'member' AND disabled_at IS NULL").all().map(row => row.id));
  if (people.size !== kids.length || kids.some(k => !people.has(userId(k.name)))) throw new Error('Destination family does not match the snapshot');
  const today = todayKey(), createdAt = new Date().toISOString();
  db.transaction(() => {
    for (const row of schedule) {
      const kid = kids.find(k => k.id === row.kid_id)!;
      const task: Task = { id: `task_legacy_${row.id}`, name: row.chore, picture: taskPictureToStore(row.icon, row.chore), parts: 0, rule: { freq: 'weekly', interval: 1, weekdays: [weekdays.indexOf(row.day_name)] }, anchor: today, mode: 'each', who: [userId(kid.name)], steps: [], habit: false, worth: null, turn_anchor: today, turn_offset: 0, archived_at: null, created_at: createdAt };
      saveTask(db, task, today);
    }
  }).immediate();
  console.log(`Imported ${schedule.length} weekly assignments for ${kids.length} members.`);
  db.close();
}
source.close();
