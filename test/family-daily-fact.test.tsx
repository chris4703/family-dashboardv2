import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { DailyFactCard, FAMILY_FACTS, factForDay } from '../client/src/wall/home/DailyFactCard.tsx';

describe('family fact of the day', () => {
  test('is stable during a day and changes the next day', () => {
    expect(factForDay('2026-12-05')).toBe(factForDay('2026-12-05'));
    expect(factForDay('2026-12-05')).not.toBe(factForDay('2026-12-06'));
    expect(FAMILY_FACTS.length).toBeGreaterThanOrEqual(30);
  });
  test('renders a fact rather than the original verse card', () => {
    const html = renderToStaticMarkup(<DailyFactCard now={new Date('2026-12-05T20:00:00Z')} />);
    expect(html).toContain('Fun fact');
    expect(html).not.toContain('This week');
    expect(html).not.toContain('Today’s Bread');
  });
});
