import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { WallHeader } from '../client/src/wall/home/WallHeader.tsx';
import { frontStart, frontStep, NO_HOLDS } from '../client/src/wall/front/front.ts';

test('the header offers an immediate newspaper button', () => {
  const html = renderToStaticMarkup(createElement(WallHeader, { now: new Date(), lost: null, onNewspaper: () => {} }));
  expect(html).toContain('Show newspaper');
});

test('manual opening works at night, closes on touch, and respects active holds', () => {
  const night = { ...NO_HOLDS, night: true };
  const opened = frontStep(frontStart(0), { kind: 'open', at: 1000, holds: night });
  expect(opened.phase).toBe('front');
  expect(frontStep(opened, { kind: 'tick', at: 2000, holds: night }).phase).toBe('front');
  expect(frontStep(opened, { kind: 'touch', at: 2000, onLead: false }).phase).toBe('leaving');
  expect(frontStep(frontStart(0), { kind: 'open', at: 1000, holds: { ...NO_HOLDS, ringing: true } }).phase).toBe('board');
  expect(frontStep(opened, { kind: 'tick', at: 2000, holds: { ...night, ringing: true } }).phase).toBe('board');
});
