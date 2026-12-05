import { describe, expect, test } from 'bun:test';
import { isFamilyLightStatusQuestion } from '../server/family-voice-lights.ts';

describe('shared assistant light status routing', () => {
  test('routes common family light status questions', () => {
    for (const question of ['Which lights are on?', 'WHAT LIGHTS ARE ON', 'Are any lights on?', 'Is the light on?', 'Are lights on?', 'Status of house lights', 'What lights are off?', 'How are the lights doing?', 'Are the stairs lights on?', 'Is the stairs light on?', 'Can you tell me if the stairs lights are on?', 'Hey Jeeves, can you tell me which lights are on?', 'What lights are on right now?', 'What lights do we have on?', 'What is the status of the lights?']) expect(isFamilyLightStatusQuestion(question)).toBe(true);
  });
  test('never treats commands, other devices, or added instructions as a status question', () => {
    for (const question of ['Turn off the lights', 'Which cameras are on?', 'Which lights are on and turn them off', 'Are any locks on?']) expect(isFamilyLightStatusQuestion(question)).toBe(false);
  });
});
