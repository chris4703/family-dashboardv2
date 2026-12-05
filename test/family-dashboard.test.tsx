import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { FamilyDashboard } from '../client/src/wall/home/FamilyDashboard.tsx';
import type { WallPanel } from '../client/src/wall/contract.ts';

describe('family dashboard overview', () => {
  test('shows assigned chores and limits long lists with a count', () => {
    const panel = { blocks: { tasks: { lists: [{ id: 'one', name: 'Alex', items: [
      { name: 'Dishes' }, { name: 'Laundry' }, { name: 'Floors' }, { name: 'Mail' }, { name: 'Plants' },
    ] }] } } } as unknown as WallPanel;
    const html = renderToStaticMarkup(<FamilyDashboard panel={panel} now={new Date('2026-12-04T15:00:00Z')} lost={null} onDoor={() => {}} under={false} />);
    expect(html).toContain('Alex');
    expect(html).toContain('Dishes');
    expect(html).toContain('+1 more');
    expect(html).not.toContain('Plants');
  });
  test('distinguishes unavailable data from an empty list', () => {
    const html = renderToStaticMarkup(<FamilyDashboard panel={null} now={new Date('2026-12-04T15:00:00Z')} lost="Connection lost" onDoor={() => {}} under={false} />);
    expect(html).toContain('Chores are unavailable right now.');
    expect(html).toContain('Calendar unavailable right now.');
    expect(html).toContain('Connection lost');
  });
});
