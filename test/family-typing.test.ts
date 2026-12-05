import { afterEach, describe, expect, test } from 'bun:test';
import { createApp } from '../server/app.ts';
import { seedUsers } from '../server/seed.ts';
import { peopleInDb } from '../server/lib/restore.ts';
import { PASSAGES } from '../shared/family-typing.ts';
import { typing, typingBoard, weekStart } from '../server/modules/typing/index.ts';

const before = process.env.BURROW_WALL_NETS;
afterEach(() => { if (before === undefined) delete process.env.BURROW_WALL_NETS; else process.env.BURROW_WALL_NETS = before; });
function app() { const instance = createApp(':memory:'); seedUsers(instance.db); return instance; }
function request(instance: ReturnType<typeof app>, path: string, body?: unknown, ip = '192.168.7.2') {
  return instance.fetch(new Request(`http://family.test/api/panel/m/typing${path}`, { method: body === undefined ? 'GET' : 'POST', headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }), ip);
}

describe('family typing', () => {
  test('saves real scores, reports weekly bests and survives export/restore', async () => {
    process.env.BURROW_WALL_NETS = '192.168.7.0/24';
    const a = app();
    const board = await (await request(a, '/board')).json();
    expect(board.people.length).toBeGreaterThan(0);
    const user = board.people[0];
    const response = await request(a, '/runs', { user_id: user.id, passage: 0, typed: PASSAGES[0].slice(0, 25), seconds: 15 });
    expect(response.status).toBe(200);
    const saved = await response.json();
    expect(saved.run.wpm).toBe(20);
    expect(saved.run.accuracy).toBe(100);
    expect(saved.board.people.find((p: { id: string }) => p.id === user.id).best).toBe(20);
    const files = typing.exportContent(a.db);
    const b = app();
    typing.restore!(b.db, files, peopleInDb(b.db), undefined as never);
    expect(typingBoard(b.db).people.find(p => p.name === user.name)?.best).toBe(20);
    a.db.close(); b.db.close();
  });
  test('blocks off-network requests and rejects invalid input without saving', async () => {
    process.env.BURROW_WALL_NETS = '192.168.7.0/24';
    const instance = app();
    expect((await request(instance, '/board', undefined, '10.0.0.3')).status).toBe(403);
    expect((await request(instance, '/runs', { user_id: 'nobody', passage: 0, typed: 'abc', seconds: 10 })).status).toBe(400);
    expect(instance.db.query('SELECT * FROM family_typing_runs').all()).toHaveLength(0);
    instance.db.close();
  });
  test('uses Monday as the start of the household week', () => {
    expect(weekStart('2026-12-06')).toBe('2026-11-30');
    expect(weekStart('2026-12-07')).toBe('2026-12-07');
  });
});
