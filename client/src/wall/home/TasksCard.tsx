import type { CalendarCountdown, TasksBoard } from '../../api.ts';
import type { WallPlaceId } from './places.ts';
import { CountdownLine } from '../countdowns/CountdownLine.tsx';

/** A shared, read-only overview of the assignments for the current house day. */
export function TasksCard({ board, countdowns, now, places = [] }: {
  board: TasksBoard | null | undefined;
  onRing: (id: string) => void;
  countdowns?: CalendarCountdown[];
  now?: Date;
  places?: readonly WallPlaceId[];
}) {
  return (
    <section className="wall-card wall-tasks wall-chores" data-wall-card="tasks" aria-label="Today's chores">
      <h2 className="wall-label">Chores <em>today</em></h2>
      {!board ? <p className="wall-tasks-none">Chores are unavailable right now</p> : board.lists.length === 0 ? <p className="wall-tasks-none">No chore lists today</p> : (
        <div className="wall-chores-list" aria-label="Today's chore assignments">
          {board.lists.map((person) => (
            <div className="wall-chores-person" key={person.id}>
              <b>{person.name}</b>
              <span>{person.items.length ? person.items.map((item) => item.name).join(' · ') : 'Nothing scheduled today'}</span>
            </div>
          ))}
        </div>
      )}
      {places.includes('countdown') && <div className="wall-place" data-place="countdown"><CountdownLine countdowns={countdowns} now={now ?? new Date()} /></div>}
    </section>
  );
}
