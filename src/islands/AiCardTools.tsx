import { useEffect, useState } from 'react';
import { AI_LABEL, aiAvailable, aiText, callAi } from '../lib/ai';
import { cleanText } from '../lib/sanitize';

interface Props { title: string; problem: string; principle: string; gatesSummary: string }

interface Q { q: string; options: string[]; answer: number; why: string }

export function parseQuiz(data: unknown): Q[] {
  const root = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  const list = Array.isArray(root.questions) ? root.questions : Array.isArray(data) ? (data as unknown[]) : [];
  return list.slice(0, 3).flatMap((raw) => {
    const o = raw as Record<string, unknown>;
    const q = typeof o?.q === 'string' ? o.q : typeof o?.question === 'string' ? o.question : '';
    const options = Array.isArray(o?.options) ? o.options.filter((x): x is string => typeof x === 'string').slice(0, 5).map((x) => cleanText(x, 200)) : [];
    const answer = typeof o?.answer === 'number' ? o.answer : typeof o?.correct === 'number' ? o.correct : -1;
    if (!q || options.length < 2 || answer < 0 || answer >= options.length) return [];
    return [{ q: cleanText(q, 300), options, answer, why: cleanText(typeof o.why === 'string' ? o.why : typeof o.explanation === 'string' ? o.explanation : '', 400) }];
  });
}

/** "Explain like I'm 10" and a three-question quiz. Optional, labelled, never presented as verified. */
export default function AiCardTools({ title, problem, principle, gatesSummary }: Props) {
  const [ok, setOk] = useState(false);
  const [eli, setEli] = useState('');
  const [quiz, setQuiz] = useState<Q[] | null>(null);
  const [picked, setPicked] = useState<Record<number, number>>({});
  const [busy, setBusy] = useState<'' | 'eli' | 'quiz'>('');
  const [err, setErr] = useState('');
  useEffect(() => { aiAvailable().then(setOk); }, []);
  if (!ok) return null;

  const input = { title, problem: problem.slice(0, 2500), principle: principle.slice(0, 2500), gates: gatesSummary.slice(0, 1500) };
  const run = async (task: 'eli' | 'quiz') => {
    setBusy(task); setErr('');
    try {
      if (task === 'eli') setEli(cleanText(aiText(await callAi('explain-like-10', input)), 2500));
      else setQuiz(parseQuiz(await callAi('quiz', input)));
    } catch (e) { setErr((e as Error).message); } finally { setBusy(''); }
  };
  const score = quiz ? quiz.filter((q, i) => picked[i] === q.answer).length : 0;

  return (
    <section className="panel ai-tools" aria-labelledby="ai-tools-h">
      <div className="sandbox-head">
        <h3 id="ai-tools-h" style={{ margin: 0 }}>Learn it differently</h3>
        <span className="chip hyp">{AI_LABEL}</span>
      </div>
      <div className="btn-row">
        <button type="button" className={`btn small${busy === 'eli' ? ' is-busy' : ''}`} onClick={() => run('eli')} disabled={!!busy} aria-pressed={!!eli}>{busy === 'eli' ? 'Writing...' : "Explain like I'm 10"}</button>
        <button type="button" className={`btn ghost small${busy === 'quiz' ? ' is-busy' : ''}`} onClick={() => run('quiz')} disabled={!!busy}>{busy === 'quiz' ? 'Making questions...' : 'Quiz me (3 questions)'}</button>
      </div>
      {err && <p className="notice danger">{err}</p>}
      {eli && <div data-ai-output><p className="eli" style={{ whiteSpace: 'pre-wrap' }}>{eli}</p><p className="xsmall muted">Written by an AI model from this card's text. The card itself is the reviewed source.</p></div>}
      {quiz && (quiz.length === 0 ? <p className="small muted">The quiz did not come back in a usable form.</p> : (
        <ol className="quiz" data-ai-output>
          {quiz.map((q, i) => (
            <li key={i}>
              <p><strong>{q.q}</strong></p>
              <div className="quiz-options" role="group" aria-label={`Question ${i + 1}`}>
                {q.options.map((o, j) => {
                  const chosen = picked[i] === j;
                  const state = picked[i] === undefined ? '' : j === q.answer ? 'right' : chosen ? 'wrong' : '';
                  return <button key={j} type="button" className={`quiz-option ${state}`} aria-pressed={chosen} disabled={picked[i] !== undefined} onClick={() => setPicked((p) => ({ ...p, [i]: j }))}>{o}</button>;
                })}
              </div>
              {picked[i] !== undefined && q.why && <p className="small muted">{q.why}</p>}
            </li>
          ))}
          {Object.keys(picked).length === quiz.length && <p className="small"><strong>{score} of {quiz.length}.</strong> Questions are AI-generated; check the evidence ledger if an answer seems off.</p>}
        </ol>
      ))}
    </section>
  );
}
