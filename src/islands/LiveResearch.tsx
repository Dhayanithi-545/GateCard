import { useEffect, useRef, useState } from 'react';
import { fetchOpenAlex, fetchWikipedia, type LiveWork, type WikiSummary } from '../lib/live';

interface Props { concepts: string[]; wikipedia: string[] }

type Status = 'idle' | 'loading' | 'done' | 'offline' | 'error';

/**
 * "Real-world research & relatives": live results from OpenAlex and the
 * Wikipedia REST API. Loaded only when this panel scrolls into view (or on
 * request), cached for the session, and always labelled as live external data
 * that GateCard curators have not reviewed.
 */
export default function LiveResearch({ concepts, wikipedia }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<Status>('idle');
  const [works, setWorks] = useState<LiveWork[]>([]);
  const [wiki, setWiki] = useState<WikiSummary[]>([]);
  const [failed, setFailed] = useState<string[]>([]);

  async function load() {
    if (status === 'loading') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { setStatus('offline'); return; }
    setStatus('loading');
    const fails: string[] = [];
    const [w, s] = await Promise.all([
      fetchOpenAlex(concepts).catch(() => { fails.push('OpenAlex'); return [] as LiveWork[]; }),
      fetchWikipedia(wikipedia).catch(() => { fails.push('Wikipedia'); return [] as WikiSummary[]; }),
    ]);
    setWorks(w);
    setWiki(s);
    setFailed(fails);
    setStatus(fails.length === 2 ? 'error' : 'done');
  }

  useEffect(() => {
    const el = box.current;
    if (!el || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { io.disconnect(); load(); }
    }, { rootMargin: '0px' });
    io.observe(el);
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="live" ref={box}>
      <div className="live-head">
        <span className="live-badge">Live external results, not reviewed by GateCard</span>
        {(status === 'idle' || status === 'error' || status === 'offline') && (
          <button className="btn ghost small" type="button" onClick={load}>{status === 'idle' ? 'Load live results' : 'Try again'}</button>
        )}
      </div>
      {status === 'loading' && (<div aria-busy="true" aria-label="Loading live results"><div className="skeleton" /><div className="skeleton" style={{ marginTop: 8 }} /><div className="skeleton" style={{ marginTop: 8 }} /></div>)}
      {status === 'offline' && <p className="notice">You appear to be offline. The curated card above is complete without these results.</p>}
      {status === 'error' && <p className="notice">OpenAlex and Wikipedia did not answer. That is fine: the curated card does not depend on them.</p>}
      {status === 'done' && (
        <>
          {failed.length > 0 && <p className="notice">{failed.join(' and ')} did not answer this time.</p>}
          {wiki.length > 0 && (
            <div>
              <h3 style={{ fontSize: 'var(--fs-md)', fontFamily: 'var(--font-body)', fontWeight: 700 }}>From Wikipedia</h3>
              <ul className="live-list">
                {wiki.map((s) => (
                  <li key={s.url}>
                    <a href={s.url} rel="noopener noreferrer nofollow" target="_blank"><strong>{s.title}</strong></a>
                    <p style={{ margin: '0.25rem 0 0' }}>{s.extract}</p>
                    <span className="meta">Wikipedia, CC BY-SA 4.0. Summary shown as published.</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div>
            <h3 style={{ fontSize: 'var(--fs-md)', fontFamily: 'var(--font-body)', fontWeight: 700 }}>Recent research from OpenAlex</h3>
            {works.length === 0 ? <p className="small muted">No matching works came back.</p> : (
              <ul className="live-list">
                {works.map((w) => (
                  <li key={w.id}>
                    <a href={w.url} rel="noopener noreferrer nofollow" target="_blank">{w.title}</a>
                    <div className="meta">{[w.venue, w.year].filter(Boolean).join(', ')}{w.query ? `. Matched "${w.query}".` : ''}</div>
                  </li>
                ))}
              </ul>
            )}
            <p className="xsmall muted">Search results from <a href="https://openalex.org" rel="noopener noreferrer">OpenAlex</a> (CC0 metadata). A match is not an endorsement, and is not evidence for any gate.</p>
          </div>
        </>
      )}
    </div>
  );
}
