import { sharedHomeAssistant } from './ha.ts';

type LightQuestion = { kind: 'all' } | { kind: 'named'; name: string };

/** Parse read-only questions; device changes never go through this path. */
function parseLightQuestion(text: string): LightQuestion | null {
  const question = text.toLowerCase().trim().replace(/[?.!,]+/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^(?:hey |hi |okay |ok )?jeeves\s+/, '')
    .replace(/^(?:please\s+)?(?:(?:can|could|would) you\s+)?(?:(?:please\s+)?(?:tell|show) me\s+|(?:please\s+)?check\s+)?/, '')
    .replace(/^if (the )?(.+?) (lights?|lamps?) (?:are|is) on$/, 'are $1$2 $3 on')
    .replace(/^if\s+/, '')
    .replace(/\s+(?:please|right now|currently|in the house|at home)$/, '').trim();
  if (/^(?:which|what) lights? (?:are|is) (?:currently |turned )?on$/.test(question)
    || /^(?:which|what) lights? (?:do we|we) have on$/.test(question)
    || /^(?:are|is) (?:any|the) lights? (?:currently |turned )?on$/.test(question)
    || /^(?:what(?: is|'s) (?:the )?status of|check) (?:the )?lights?$/.test(question)) return { kind: 'all' };
  const named = /^(?:are|is) (?:(?:the|my|our) )?([a-z0-9 ]{1,80}?) (?:lights?|lamps?) (?:currently |turned )?on$/.exec(question);
  if (named) return { kind: 'named', name: normalizeName(named[1]!) };
  // Infer broad status requests from their intent and subject rather than a
  // fixed list of sentences. Commands and multi-part requests stay out.
  if (/\b(?:lights?|lamps?|lightbulbs?|bulbs?)\b/.test(question)
    && /\b(?:what|which|are|is|how|status|state|list|tell|show|check)\b/.test(question)
    && !/\b(?:turn|switch|set|dim|change|toggle|activate|deactivate)\b/.test(question)
    && !/\b(?:and|then|also)\b/.test(question)) return { kind: 'all' };
  return null;
}

function normalizeName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
    .replace(/\s+(?:lights?|lamps?|lightbulbs?|bulbs?)$/, '').trim();
}

export function isFamilyLightStatusQuestion(text: string): boolean {
  return parseLightQuestion(text) !== null;
}

export async function familyLightStatus(text: string): Promise<string> {
  const question = parseLightQuestion(text);
  if (!question) return 'I did not understand the light question.';
  try {
    const client = await sharedHomeAssistant(AbortSignal.timeout(8_000));
    if (!client || !client.getSync().fresh) return 'I cannot reach Home Assistant right now.';
    const lights = client.getStates().filter(state => /^light\.[a-z0-9_]+$/.test(state.entity_id));
    if (!lights.length) return 'Home Assistant has no lights to report.';
    const displayName = (light: (typeof lights)[number]) => {
      const name = light.attributes.friendly_name;
      return typeof name === 'string' && name.trim() ? name.trim().slice(0, 80) : light.entity_id.slice(6).replaceAll('_', ' ');
    };
    if (question.kind === 'named') {
      const matches = lights.filter(light => {
        const name = normalizeName(displayName(light));
        return name === question.name || ` ${name} `.includes(` ${question.name} `);
      });
      if (!matches.length) return `I could not find a light named ${question.name}.`;
      if (matches.length > 1) return `More than one light is named ${question.name}. Please ask about all the lights.`;
      const light = matches[0]!;
      if (light.state !== 'on' && light.state !== 'off') return `The ${displayName(light)} light is unavailable.`;
      return `The ${displayName(light)} light is ${light.state}.`;
    }
    const on = lights.filter(light => light.state === 'on');
    const off = lights.filter(light => light.state === 'off');
    const unavailable = lights.filter(light => !['on', 'off'].includes(light.state));
    const summary = (group: typeof lights, state: 'on' | 'off') => {
      if (!group.length) return `No lights are ${state}.`;
      const names = group.slice(0, 8).map(displayName).join(', ');
      return `${names} ${group.length === 1 ? 'is' : 'are'} ${state}.${group.length > 8 ? ` ${group.length - 8} more lights are ${state}.` : ''}`;
    };
    return `${summary(on, 'on')} ${summary(off, 'off')}${unavailable.length ? ` ${unavailable.length === 1 ? 'One light is' : `${unavailable.length} lights are`} unavailable.` : ''}`;

  } catch { return 'I cannot reach Home Assistant right now.'; }
}

export function parseFamilyLightCommand(text: string): { name: string; state: 'on' | 'off' } | null {
  const cleaned = text.toLowerCase().replace(/[?.!,]+/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^(?:hey |hi |okay |ok )?jeeves\s+/, '')
    .replace(/^(?:please\s+)?(?:(?:can|could|would) you\s+)?(?:please\s+)?/, '')
    .replace(/\s+please$/, '');
  const before = /^(?:turn|switch) (on|off) (?:the |my |our )?([a-z0-9 ]{1,80}) (?:lights?|lamps?)$/.exec(cleaned);
  const after = /^(?:turn|switch) (?:the |my |our )?([a-z0-9 ]{1,80}) (?:lights?|lamps?) (on|off)$/.exec(cleaned);
  const name = normalizeName(before ? before[2]! : after?.[1] ?? '');
  const state = before?.[1] ?? after?.[2];
  if (!name || /\b(?:and|then|all|every|except)\b/.test(name) || (state !== 'on' && state !== 'off')) return null;
  return { name, state };
}

export async function familyLightCommand(command: { name: string; state: 'on' | 'off' }): Promise<{ answer: string; target?: string; outcome: string }> {
  try {
    const client = await sharedHomeAssistant(AbortSignal.timeout(8_000));
    if (!client || !client.getSync().fresh) return { answer: 'I cannot reach Home Assistant right now.', outcome: 'unavailable' };
    const matches = client.getStates().filter(light => {
      if (!/^light\.[a-z0-9_]+$/.test(light.entity_id)) return false;
      const name = normalizeName(typeof light.attributes.friendly_name === 'string' ? light.attributes.friendly_name : light.entity_id.slice(6).replaceAll('_', ' '));
      return name === command.name || ` ${name} `.includes(` ${command.name} `);
    });
    if (matches.length !== 1) return { answer: matches.length ? 'I found more than one matching light. Please be more specific.' : `I could not find a light named ${command.name}.`, outcome: 'not_unique' };
    const light = matches[0]!;
    const result = await client.familyLightPower(light.entity_id, command.state);
    if (!result.ok) return { answer: result.message, target: light.entity_id, outcome: result.reason };
    const name = typeof light.attributes.friendly_name === 'string' ? light.attributes.friendly_name.slice(0, 80) : command.name;
    return { answer: result.state?.state === command.state ? `The ${name} light is ${command.state}.` : `I asked Home Assistant to turn the ${name} light ${command.state}, but could not confirm its state.`, target: light.entity_id, outcome: result.state?.state === command.state ? 'confirmed' : 'unconfirmed' };
  } catch { return { answer: 'I could not change that light. Please try again.', outcome: 'error' }; }
}
