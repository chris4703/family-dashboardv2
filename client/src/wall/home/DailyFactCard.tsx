import { useRef } from 'react';
import { houseDay } from './header.ts';
import { useFitText, VERSE_SIZES } from './fit.ts';

/** A small offline collection; the same house date always gets the same fact. */
export const FAMILY_FACTS = [
  'Octopuses have three hearts.',
  'A day on Venus is longer than a year on Venus.',
  'Honeybees communicate the direction of food with a waggle dance.',
  'The Eiffel Tower can grow taller in warm weather as its metal expands.',
  'A group of flamingos is called a flamboyance.',
  'The Moon is slowly moving farther away from Earth.',
  'Bananas are berries, but strawberries are not, according to botanical definitions.',
  'Sea otters have the densest fur of any mammal.',
  'Sound cannot travel through the vacuum of space.',
  'Wombat poop is famously cube-shaped.',
  'An adult giraffe has the same number of neck vertebrae as a human: seven.',
  'The largest volcano in the solar system is Olympus Mons on Mars.',
  'A hummingbird can fly backward.',
  'Saturn is less dense than water.',
  'The heart of a blue whale can weigh hundreds of pounds.',
  'Some turtles can breathe through their rear ends while underwater.',
  'Rainbows are full circles, though the ground usually hides the lower half.',
  'Antarctica is the largest desert on Earth.',
  'Sharks existed before trees appeared on Earth.',
  'Koalas have fingerprints that resemble human fingerprints.',
  'The shortest war on record lasted less than an hour.',
  'Jellyfish have no brain, heart, or bones.',
  'Identical twins have different fingerprints.',
  'The Sun contains most of the mass in our solar system.',
  'A group of crows is called a murder.',
  'Sloths spend much of their lives in trees.',
  'Some frogs can survive being partially frozen during winter.',
  'Venus is the hottest planet in our solar system.',
  'The Amazon River flows into the Atlantic Ocean.',
  'Bamboo is a type of grass.',
] as const;

export function factForDay(day: string): string {
  const dayNumber = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
  return FAMILY_FACTS[((dayNumber % FAMILY_FACTS.length) + FAMILY_FACTS.length) % FAMILY_FACTS.length] ?? FAMILY_FACTS[0];
}

export function DailyFactCard({ now }: { now: Date }) {
  const fact = factForDay(houseDay(now));
  const text = useRef<HTMLParagraphElement>(null);
  useFitText(text, VERSE_SIZES, fact);
  return <section className="wall-card wall-verse" data-wall-card="verse" aria-label="Fun fact of the day">
    <h2 className="wall-label">Fun fact <em>of the day</em></h2>
    <p ref={text} className="wall-v">{fact}</p>
  </section>;
}
