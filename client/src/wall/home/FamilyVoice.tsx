import { useEffect, useRef, useState } from 'react';
import './family-voice.css';

type SpeechEvent = Event & { results: ArrayLike<ArrayLike<{ transcript: string }>> };
type Recognition = { lang: string; interimResults: boolean; onresult: ((e: SpeechEvent) => void) | null; onerror: (() => void) | null; onend: (() => void) | null; start(): void; stop(): void; abort(): void };
type RecognitionWindow = Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
type Phase = 'ready' | 'listening' | 'thinking' | 'speaking' | 'playback' | 'error';

export function FamilyVoice({ onClose }: { onClose: () => void }) {
  const [phase, setPhase] = useState<Phase>('ready');
  const [problem, setProblem] = useState('');
  const recognition = useRef<Recognition | null>(null);
  const active = useRef(true);
  const request = useRef<AbortController | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => { active.current = true; return () => { active.current = false; recognition.current?.abort(); request.current?.abort(); audio.current?.pause(); audio.current = null; window.speechSynthesis?.cancel(); }; }, []);
  const listen = () => {
    const w = window as RecognitionWindow;
    const Engine = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Engine) { setProblem('Voice input is unavailable in this browser. Try Chrome on the display using localhost or a secure connection.'); setPhase('error'); return; }
    const rec = new Engine(); recognition.current = rec; rec.lang = 'en-US'; rec.interimResults = false;
    let gotResult = false;
    rec.onresult = e => {
      gotResult = true;
      const text = e.results[0]?.[0]?.transcript?.trim();
      if (!text) { setProblem('I did not catch that. Please try again.'); setPhase('error'); return; }
      setPhase('thinking');
      const controller = new AbortController(); request.current = controller;
      void fetch('/api/panel/assistant/turn', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }), signal: controller.signal })
        .then(async response => { if (!response.ok) throw new Error('Assistant unavailable'); return response.json() as Promise<{ answer: string; audio?: string | null }>; })
        .then(({ answer, audio: encoded }) => {
          if (!active.current) return;
          if (encoded) {
            const player = new Audio(`data:audio/mpeg;base64,${encoded}`); audio.current = player;
            player.onended = () => { audio.current = null; if (active.current) setPhase('ready'); };
            player.onerror = () => { if (active.current) { setProblem('The speaker could not play the reply.'); setPhase('error'); } };
            setPhase('speaking');
            void player.play().catch(() => { if (active.current) setPhase('playback'); });
            return;
          }
          if (!window.speechSynthesis) throw new Error('Speaker unavailable');
          const spoken = new SpeechSynthesisUtterance(answer); spoken.onend = () => { if (active.current) setPhase('ready'); }; spoken.onerror = () => { if (active.current) { setProblem('The speaker could not play the reply.'); setPhase('error'); } };
          setPhase('speaking'); window.speechSynthesis.speak(spoken);
        }).catch(() => { if (active.current) { setProblem('The assistant could not answer. Please try again.'); setPhase('error'); } });
    };
    rec.onerror = () => { if (active.current) { setProblem('Microphone unavailable. Check browser permission and try again.'); setPhase('error'); } };
    rec.onend = () => { recognition.current = null; if (!gotResult && active.current) setPhase(previous => previous === 'listening' ? 'ready' : previous); };
    try { setProblem(''); setPhase('listening'); rec.start(); } catch { setProblem('Microphone unavailable. Check browser permission and try again.'); setPhase('error'); }
  };
  return <section className="family-voice" aria-label="Jeeves family voice assistant">
    <header><strong>Jeeves</strong><button onClick={onClose}>← Dashboard</button></header>
    <main><div className="family-voice-center"><div className="family-voice-orb" data-voice-phase={phase} aria-hidden="true"><span className="family-voice-orb-symbol">◉</span>{phase === 'listening' && <span className="family-voice-listening-dot" />}</div>
      <h2>{phase === 'listening' ? 'Listening…' : phase === 'thinking' ? 'Thinking…' : phase === 'speaking' ? 'Speaking…' : phase === 'playback' ? 'Your reply is ready' : phase === 'error' ? 'Let’s try that again' : 'What can I help with?'}</h2>
      <p role="status">{problem || (phase === 'listening' ? 'Go ahead, I’m here.' : phase === 'ready' ? 'Tap the microphone and talk naturally.' : '')}</p>
      {phase === 'listening' ? <button onClick={() => recognition.current?.stop()}>■ &nbsp; Stop listening</button> : phase === 'speaking' ? <button onClick={() => { audio.current?.pause(); audio.current = null; window.speechSynthesis.cancel(); setPhase('ready'); }}>■ &nbsp; Stop speaking</button> : phase === 'playback' ? <button onClick={() => { setPhase('speaking'); void audio.current?.play().catch(() => { setProblem('The speaker could not play the reply.'); setPhase('error'); }); }}>▶ &nbsp; Play reply</button> : <button disabled={phase === 'thinking'} onClick={listen}>🎙 &nbsp; {phase === 'error' ? 'Try again' : 'Tap to talk'}</button>}
    </div><aside><h3>Family conversation</h3><p>Ask a question and listen to the answer.</p><p>Jeeves can help with chores and supported household lights.</p></aside></main>
    <footer>{phase === 'listening' ? 'Microphone on' : 'Microphone off until you tap to talk.'}</footer>
  </section>;
}
