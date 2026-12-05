import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { TasksCard } from '../client/src/wall/home/TasksCard.tsx';
import type { TasksBoard } from '../client/src/api.ts';

describe('family chore overview', () => {
  test('shows each person and their assignments without progress counts', () => {
    const board = { day: '2026-12-05', current_part: 'morning', lists: [
      { id: 'a', name: 'Alex', items: [{ name: 'Dishes', done: true }, { name: 'Laundry', done: false }] },
      { id: 'b', name: 'Sam', items: [] },
    ] } as unknown as TasksBoard;
    const html = renderToStaticMarkup(<TasksCard board={board} onRing={() => {}} />);
    for (const value of ['Alex', 'Dishes', 'Laundry', 'Sam', 'Nothing scheduled today']) expect(html).toContain(value);
    expect(html).not.toContain('1 of 2');
    expect(html).not.toContain('data-wall-ring');
    expect(html).not.toContain('Tap your name');
  });
  test('distinguishes an unavailable board from an empty one', () => {
    const unavailable = renderToStaticMarkup(<TasksCard board={null} onRing={() => {}} />);
    const empty = renderToStaticMarkup(<TasksCard board={{ day: '', current_part: 'anytime', lists: [] }} onRing={() => {}} />);
    expect(unavailable).toContain('Chores are unavailable right now');
    expect(empty).toContain('No chore lists today');
  });
});
