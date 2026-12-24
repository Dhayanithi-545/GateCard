import { Fragment, useEffect, useState } from 'react';
import { AI_DISCLAIMER, AI_LABEL, aiAvailable, callAi, type AiMeta } from '../lib/ai';
import { parseEli, parseQuiz, parseRelatives, type Eli, type QuizQ, type RelativeSuggestion } from '../lib/aiParse';

interface Props { title: string; problem: string; principle: string; gatesSummary: string }

function Label({ meta }: { meta: AiMeta | null }) {
  return <p className="xsmall" style={{ margin: 0 }}><span className="chip hyp">{meta?.label ? `${meta.label}, not verified` : AI_LABEL}</span> <span className="muted">{meta?.disclaimer ?? AI_DISCLAIMER}</span></p>;
}

/** "Explain like I'm 10", a 3-question quiz and suggested relatives. Optional, labelled, hidden when the gateway is down. */
export default function AiCardTools({ title, problem, principle, gatesSummary }: Props) {
  const [ok, setOk] = useState(false);
  const [eli, setEli] = useState<{ v: Eli; meta: AiMeta } | null>(null);
  const [quiz, setQuiz] = useState<{ v: QuizQ[]; meta: AiMeta } | null>(null);
  const [rel, setRel] = useState<{ v: RelativeSuggestion[]; meta: AiMeta } | null>(null);
  const [picked, setPicked] = useState<Record<number, number>>({});
  const [busy, setBusy] = useState<'' | 'eli' | 'quiz' | 'rel'>('');
  const [err, setErr] = useState('');
  useEffect(() => { aiAvailable().then(setOk); }, []);
  if (!ok) return null;

  const text = `${problem}\n\n${principle}\n\nGates: ${gatesSummary}`;
  const run = async (task: 'eli' | 'quiz' | 'rel') => {
    setBusy(task); setErr('');
    try {
      if (task === 'eli') { const r = await callAi('explain-like-10', { title: title.slice(0, 160), text: text.slice(0, 4000) }); setEli({ v: parseEli(r.result), meta: r.meta }); }
      if (task === 'quiz') { const r = await callAi('quiz', { title: title.slice(0, 160), text: text.slice(0, 6000), count: 3 }); setQuiz({ v: parseQuiz(r.result).slice(0, 3), meta: r.meta }); setPicked({}); }
      if (task === 'rel') { const r = await callAi('suggest-relatives', { title: title.slice(0, 160), summary: `${problem}\n\n${principle}`.slice(0, 3000) }); setRel({ v: parseRelatives(r.result), meta: r.meta }); }
    } catch (e) {
      setErr((e as Error).message);
      if ((e as { unavailable?: boolean }).unavailable) setOk(false);
    } finally { setBusy(''); }
  };
  const score = quiz ? quiz.v.filter((q, i) => picked[i] === q.answer).length : 0;

  return (
    <section className="panel ai-tools" aria-labelledby="ai-tools-h">
      <div className="sandbox-head">
        <h3 id="ai-tools-h" style={{ margin: 0 }}>Learn it differently</h3>
        <span className="chip hyp">{AI_LABEL}</span>
      </div>
      <div className="btn-row">
        <button type="button" className={`btn small${busy === 'eli' ? ' is-busy' : ''}`} onClick={() => (eli ? setEli(null) : run('eli'))} disabled={!!busy} aria-pressed={!!eli}>{busy === 'eli' ? 'Writing...' : "Explain like I'm 10"}</button>
        <button type="button" className={`btn ghost small${busy === 'quiz' ? ' is-busy' : ''}`} onClick={() => run('quiz')} disabled={!!busy}>{busy === 'quiz' ? 'Making questions...' : 'Quiz me (3 questions)'}</button>
        <button type="button" className={`btn ghost small${busy === 'rel' ? ' is-busy' : ''}`} onClick={() => run('rel')} disabled={!!busy}>{busy === 'rel' ? 'Looking...' : 'Suggest relatives'}</button>
      </div>
      {err && <p className="notice danger" role="alert">{err}</p>}
      {eli && (
        <div className="stack" data-ai-output>
          <Label meta={eli.meta} />
          <p className="eli" style={{ whiteSpace: 'pre-wrap' }}>{eli.v.explanation}</p>
          {eli.v.analogy && <p className="small"><strong>Think of it like this:</strong> {eli.v.analogy}</p>}
          {eli.v.keyWords.length > 0 && <dl className="def-list">{eli.v.keyWords.map((k) => <Fragment key={k.word}><dt>{k.word}</dt><dd>{k.meaning}</dd></Fragment>)}</dl>}
        </div>
      )}
      {quiz && (quiz.v.length === 0 ? <p className="small muted">The quiz did not come back in a usable form.</p> : (
        <div className="stack" data-ai-output>
          <Label meta={quiz.meta} />
          <ol className="quiz">
            {quiz.v.map((q, i) => (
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
          </ol>
          {Object.keys(picked).length === quiz.v.length && <p className="small" aria-live="polite"><strong>{score} of {quiz.v.length}.</strong> If an answer seems off, the evidence ledger is the reviewed source.</p>}
        </div>
      ))}
      {rel && (
        <div className="stack" data-ai-output>
          <Label meta={rel.meta} />
          {rel.v.length === 0 ? <p className="small muted">No suggestions came back.</p> : (
            <ul className="live-list">
              {rel.v.map((r) => (
                <li key={r.name}>
                  <strong>{r.name}</strong> {r.kind && <span className="tag">{r.kind}</span>}
                  <div className="meta">{r.why}</div>
                  {r.searchTerms.length > 0 && <div className="meta">Search for: {r.searchTerms.join(', ')}</div>}
                  {r.url && <div className="meta">Unverified link: <a href={r.url} rel="noopener noreferrer nofollow ugc" target="_blank">{r.url}</a></div>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
