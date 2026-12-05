import { useEffect, useRef, useState } from 'react';
import { call } from '../../api.ts';
import { PASSAGES } from '../../../../shared/family-typing.ts';
import { useWallHold } from '../hold.ts';
import './family-typing.css';

type Person = { id: string; name: string; glyph: string; best: number | null; accuracy: number | null };
type Board = { week: string; people: Person[] };
type Result = { wpm: number; accuracy: number; correct: number; attempted: number };
type Phase = 'ready' | 'playing' | 'saving' | 'result' | 'error';
const ROUND_SECONDS = 30;

export function FamilyTyping() {
  const [board, setBoard] = useState<Board | null>(null);
  const [selected, setSelected] = useState('');
  const [phase, setPhase] = useState<Phase>('ready');
  const [passage, setPassage] = useState(() => Math.floor(Math.random() * PASSAGES.length));
  const [typed, setTyped] = useState('');
  const [remaining, setRemaining] = useState(ROUND_SECONDS);
  const [result, setResult] = useState<Result | null>(null);
  const [message, setMessage] = useState('');
  const [started, setStarted] = useState<number | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const submitting = useRef(false);
  const finishedSeconds = useRef<number | null>(null);
  const draft = useRef({ typed: '', started: null as number | null });
  const person = board?.people.find(p => p.id === selected);
  const text = PASSAGES[passage]!;
  useWallHold(phase === 'playing' || phase === 'saving', 'typing practice is in progress');

  useEffect(() => { let live = true; call<Board>('/api/panel/m/typing/board').then(value => { if (live) setBoard(value); }).catch(() => { if (live) setMessage('Could not load the family scoreboard. Please try again.'); }); return () => { live = false; }; }, []);
  useEffect(() => { if (phase === 'playing') input.current?.focus(); }, [phase]);

  const save = (current: string, startAt: number | null) => {
    if (submitting.current) return;
    if (!current || startAt === null) { setPhase('ready'); setMessage('Type a little before finishing.'); return; }
    submitting.current = true;
    const seconds = finishedSeconds.current ?? Math.min(ROUND_SECONDS, Math.max(1, (Date.now() - startAt) / 1000));
    finishedSeconds.current = seconds;
    setPhase('saving');
    void call<{ run: Result; board: Board }>('/api/panel/m/typing/runs', { method: 'POST', body: JSON.stringify({ user_id: selected, passage, typed: current, seconds }) })
      .then(answer => { setResult(answer.run); setBoard(answer.board); setPhase('result'); setMessage(''); })
      .catch(() => { setMessage('Could not save this score. Check the connection and try again.'); setPhase('error'); })
      .finally(() => { submitting.current = false; });
  };
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    if (phase !== 'playing' || started === null) return;
    const timer = window.setInterval(() => {
      const left = Math.max(0, ROUND_SECONDS - (Date.now() - started) / 1000);
      setRemaining(Math.ceil(left));
      if (left <= 0) saveRef.current(draft.current.typed, started);
    }, 100);
    return () => window.clearInterval(timer);
  }, [phase, started]);

  const start = () => {
    if (!selected) { setMessage('Choose your name to start.'); return; }
    setPassage(previous => (previous + 1 + Math.floor(Math.random() * (PASSAGES.length - 1))) % PASSAGES.length);
    setTyped(''); draft.current = { typed: '', started: null }; finishedSeconds.current = null; setStarted(null); setRemaining(ROUND_SECONDS); setResult(null); setMessage(''); setPhase('playing');
  };
  const change = (value: string) => {
    const next = value.slice(0, text.length).replace(/[\r\n]/g, '');
    const firstAt = draft.current.started ?? (next.length ? Date.now() : null);
    draft.current = { typed: next, started: firstAt };
    setTyped(next);
    if (started === null && firstAt !== null) setStarted(firstAt);
    if (next.length === text.length && firstAt !== null) save(next, firstAt);
  };
  const ordered = [...(board?.people ?? [])].sort((a, b) => (b.best ?? -1) - (a.best ?? -1));
  return <section className="family-typing" aria-label="Family typing game" data-family-typing="">
    <div className="family-typing-intro"><div><h2>Family typing</h2><p>Practice a little. Get better together.</p></div><span>30 seconds · physical keyboard</span></div>
    <div className="family-typing-grid">
      <div className="family-typing-card family-typing-practice">
        {phase === 'ready' && <><p className="family-typing-kicker">A quick practice</p><h3>{person ? `Ready, ${person.name}?` : 'Choose your name'}</h3><div className="family-typing-people">{board?.people.map(p => <button type="button" key={p.id} aria-pressed={selected === p.id} onClick={() => { setSelected(p.id); setMessage(''); }}>{p.name}</button>)}</div><p>Use the connected keyboard. The clock starts when you type.</p><button className="family-typing-primary" type="button" onClick={start} disabled={!board}>Start practice</button></>}
        {phase === 'playing' && <><p className="family-typing-kicker">Practice in progress · {person?.name}</p><h3>Type the words below</h3><p className="family-typing-prompt" aria-label={text}>{Array.from(text).map((char, index) => <span key={index} className={index < typed.length ? (typed[index] === char ? 'right' : 'wrong') : index === typed.length ? 'next' : undefined}>{char}</span>)}</p><label className="family-typing-input-label" htmlFor="family-typing-input">Type here</label><textarea id="family-typing-input" ref={input} value={typed} onChange={event => change(event.currentTarget.value)} onPaste={event => event.preventDefault()} autoComplete="off" autoCapitalize="off" spellCheck={false} rows={2} /><div className="family-typing-actions"><strong>{remaining} seconds left</strong><button type="button" onClick={() => save(draft.current.typed, draft.current.started)}>Finish practice</button></div><p>Backspace corrects a mistake. Your score uses the final text.</p></>}
        {phase === 'saving' && <><h3>Saving your score…</h3><p>Please wait a moment.</p></>}
        {phase === 'result' && result && <><p className="family-typing-kicker">Nice work</p><h3>Great practice, {person?.name}!</h3><div className="family-typing-result"><strong>{result.wpm} <small>words per minute</small></strong><strong>{result.accuracy}% <small>accuracy</small></strong></div><div className="family-typing-actions"><button className="family-typing-primary" type="button" onClick={start}>Play again</button><button type="button" onClick={() => { setPhase('ready'); setSelected(''); }}>Choose another person</button></div></>}
        {phase === 'error' && <><h3>Score not saved</h3><p>Your practice is still here.</p><button type="button" onClick={() => save(draft.current.typed, draft.current.started)}>Try saving again</button><button type="button" onClick={() => setPhase('ready')}>Back</button></>}
        {message && <p className="family-typing-message" role="status">{message}</p>}
      </div>
      <aside className="family-typing-card family-typing-score"><p className="family-typing-kicker">This week</p><h3>Family scoreboard</h3>{!board ? <p>Loading scores…</p> : ordered.length === 0 ? <p>No family members are available.</p> : <div className="family-typing-rows">{ordered.map(p => <div key={p.id} className="family-typing-row"><b>{p.name}</b><span>{p.best === null ? 'Ready for a first run' : `${p.best} WPM · ${p.accuracy}%`}</span></div>)}</div>}<p>Each person’s best score this week. A new week starts Monday.</p></aside>
    </div>
  </section>;
}
