import { describe, expect, test } from 'bun:test';
import { anyStale } from '../server/modules/calendar/feeds.ts';
import type { CalendarFeed } from '../server/modules/calendar/types.ts';
import { calendarHeard } from '../client/src/wall/front/front.ts';
import { houseDay } from '../client/src/wall/home/header.ts';
import type { CalendarDayView } from '../client/src/api.ts';

const now = new Date('2026-12-05T18:00:00Z');
const family: CalendarFeed = { id: 'family', label: 'Family', person: null, state: 'connected', account_email: null, last_synced_at: now.toISOString(), last_error: null, stale: false };
const unused: CalendarFeed = { ...family, id: 'work', label: 'Work', state: 'not_connected', last_synced_at: null, stale: true };

describe('family calendar on the newspaper', () => {
  test('an unused work feed does not hide a fresh family calendar', () => {
    const feeds = [family, unused];
    const calendar = { date: houseDay(now), stale: anyStale(feeds), feeds } as CalendarDayView;
    expect(calendar.stale).toBe(false);
    expect(calendarHeard(calendar, now)).toBe(true);
  });
  test('a genuinely stale or unavailable configured feed still reports a problem', () => {
    expect(anyStale([unused])).toBe(true);
    expect(anyStale([{ ...family, stale: true }, unused])).toBe(true);
    expect(anyStale([family, { ...unused, state: 'disconnected' }])).toBe(true);
  });
});
