import { describe, expect, test } from 'bun:test';
import { safeChores, safeLights } from '../server/family-voice-context.ts';

describe('family voice context boundaries', () => {
  test('shares chore names and completion, without identifiers or private notes', () => {
    const result = safeChores({ lists: [{ id: 'private-id', name: 'Alex', items: [{ name: 'Dishes', done: false, part: 'evening', note: 'private note', id: 'private-task' }] }] });
    expect(result).toEqual([{ name: 'Alex', chores: [{ name: 'Dishes', done: false, part: 'evening' }], omitted: 0 }]);
    expect(safeChores(null)).toBeNull();
  });
  test('only shares names and state for lights, excluding cameras, locks and attributes', () => {
    expect(safeLights([
      { entity_id: 'light.kitchen', state: 'on', attributes: { friendly_name: 'Kitchen', secret: 'hidden' } },
      { entity_id: 'camera.front', state: 'on', attributes: { friendly_name: 'Camera' } },
      { entity_id: 'lock.front', state: 'locked', attributes: { friendly_name: 'Lock' } },
      { entity_id: 'light.hall', state: 'unknown', attributes: {} },
    ])).toEqual([{ name: 'Kitchen', state: 'on', room: null }, { name: 'hall', state: 'unavailable', room: null }]);
  });
});
