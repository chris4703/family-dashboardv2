import type { WallDoor, WallPanel } from '../contract.ts';
import { houseClock, houseDay } from './header.ts';
import { todayCard } from './today.ts';
import { readNote } from '../note/ink.ts';
import { NoteSheet } from '../note/NoteSheet.tsx';
import './family-dashboard.css';

/** A read-only overview. The existing doors keep their own authentication. */
export function FamilyDashboard({ panel, now, lost, onDoor, onVoice, onNote, under }: {
  panel: WallPanel | null; now: Date; lost: string | null;
  onDoor: (door: WallDoor) => void; onVoice?: () => void; onNote?: () => void; under: boolean;
}) {
  const clock = houseClock(now);
  const blocks = panel?.blocks;
  const lists = blocks?.tasks?.lists ?? [];
  const calendar = blocks?.calendar ? todayCard(blocks.calendar, now) : null;
  const weather = blocks?.map?.weather?.now;
  const dinner = blocks?.grocery?.dinner?.find(item => item.day === houseDay(now));
  const note = blocks?.owlery?.note;
  const strokes = note?.expires_at && Date.parse(note.expires_at) <= now.getTime() ? [] : readNote(note)?.strokes ?? [];
  return <div className="family-dashboard" inert={under}>
    <header className="family-dashboard-header">
      <div><p className="family-dashboard-kicker">Our family · together today</p><h1>Good to see you.</h1><p>Everything we need for the day, in one place.</p></div>
      <div className="family-dashboard-clock"><strong>{clock.time} <small>{clock.half}</small></strong><span>{clock.date}</span></div>
    </header>
    {lost && <p className="family-dashboard-status" role="status">{lost}</p>}
    <main className="family-dashboard-grid">
      <section className="family-dashboard-card family-dashboard-chores" aria-label="Today's chores">
        <div className="family-dashboard-card-title"><h2>Today's chores</h2><span>At a glance</span></div>
        {!blocks?.tasks ? <p>Chores are unavailable right now.</p> : lists.length === 0 ? <p>No chore lists today.</p> : <>
          {lists.slice(0, 5).map(person => <div className="family-dashboard-person" key={person.id}>
            <span className="family-dashboard-avatar" style={person.color ? { boxShadow: `inset 0 0 0 5px ${person.color}` } : undefined} aria-hidden="true">{person.glyph || person.name.slice(0, 1).toUpperCase()}</span>
            <strong>{person.name}</strong><span>{person.items.length ? person.items.slice(0, 4).map(item => item.name).join(' · ') : 'Nothing scheduled'}{person.items.length > 4 ? ` · +${person.items.length - 4} more` : ''}</span>
          </div>)}
          {lists.length > 5 && <p>+{lists.length - 5} more people in Family</p>}
        </>}
      </section>
      <section className="family-dashboard-card family-dashboard-today" aria-label="Weather and calendar">
        <div className="family-dashboard-weather"><span aria-hidden="true">◌</span><strong>{weather?.temperature != null ? `${weather.temperature}°${weather.unit ?? ''}` : '—'}</strong><p>{weather?.condition ?? 'Weather unavailable'}{weather?.stale ? ' · last reported' : ''}</p></div>
        <div className="family-dashboard-card-title"><h2>Coming up</h2><span>Today</span></div>
        {!calendar ? <p>Calendar unavailable right now.</p> : <>
          {calendar.rows.slice(0, 3).map(row => <div className="family-dashboard-event" key={row.id}><time>{row.time}</time><strong>{row.title}</strong></div>)}
          {calendar.empty && <p>{calendar.empty}</p>}{calendar.more && <p>{calendar.more}</p>}
          {calendar.notices.map(notice => <p className="family-dashboard-notice" key={notice}>{notice}</p>)}
        </>}
      </section>
      <div className="family-dashboard-bottom"><section className="family-dashboard-card"><h2>Tonight's dinner</h2><p>{dinner?.dish ?? 'Dinner has not been planned yet.'}</p></section>
        <button type="button" className="family-dashboard-card family-dashboard-note" onClick={onNote} aria-label="Open the family drawing board"><h2>Family note</h2>{strokes.length ? <NoteSheet strokes={strokes} className="family-dashboard-note-ink" /> : <p>Leave a family note</p>}<span>Tap to draw</span></button></div>
    </main>
    <footer className="family-dashboard-footer"><span>A little more organized, together.</span><nav aria-label="Family dashboard"><button onClick={onVoice}>🎙 Assistant</button><button onClick={() => onDoor('day')}>Calendar & groceries</button><button onClick={() => onDoor('family')}>Family & tasks</button><button onClick={() => onDoor('house')}>The house</button><a href="/panel?original=1">All dashboard features</a></nav></footer>
  </div>;
}
