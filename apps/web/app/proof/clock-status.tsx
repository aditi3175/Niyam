'use client';

import { useEffect, useState } from 'react';
import { createPublicClient, http, type Address } from 'viem';
import { baseSepolia } from 'viem/chains';
import { NETWORKS, rpcUrl } from '@niyam/config';
import { recordOf } from '@niyam/chain';
import { TX_STATUS_NAMES } from '@bloxchain/sdk';
import { PROOF } from '../proof-data';

/** Live status of a Vault record, read-only. Reads as OWNER, or as GUARDIAN once the guardian owns the Vault. */
export function ClockStatus({ txId, vault, recorded }: { txId: string; vault: string; recorded?: string }) {
  const [status, setStatus] = useState<string>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const pub = createPublicClient({ chain: baseSepolia, transport: http(rpcUrl(NETWORKS['base-sepolia'])) });
    const readers = [PROOF.roles.OWNER, PROOF.roles.GUARDIAN].filter(Boolean) as Address[];
    (async () => {
      for (const as of readers) {
        try {
          const r = await recordOf(pub as any, baseSepolia, vault as Address, BigInt(txId), as);
          setStatus(String((TX_STATUS_NAMES as readonly string[])[r.status] ?? r.status));
          return;
        } catch { /* try the next role */ }
      }
      setFailed(true);
    })();
  }, [txId, vault]);
  if (status) return <span className={`pill ${status === 'PENDING' ? 'pending' : 'ok'}`}>{status}</span>;
  if (failed) return <span className="muted">{recorded ? `${recorded} (recorded)` : 'PENDING at request (live read unavailable)'}</span>;
  return <span className="muted">{recorded ? `${recorded} (recorded) · checking…` : 'PENDING at request · checking live…'}</span>;
}

/** How far through its one-day lock a clock is, ticking live. Server render: an empty bar. */
export function ReleaseBar({ release, lock = 86_400 }: { release: number; lock?: number }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now() / 1000);
    const id = setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => clearInterval(id);
  }, []);
  const left = now === null ? null : Math.max(0, release - now);
  const pct = left === null ? 0 : Math.min(100, 100 * (1 - left / lock));
  const h = left === null ? '' : left === 0 ? 'lock elapsed' : `${Math.floor(left / 3600)}h ${String(Math.floor((left % 3600) / 60)).padStart(2, '0')}m ${String(Math.floor(left % 60)).padStart(2, '0')}s left`;
  return (
    <div className="release" aria-hidden="true">
      <div className="bar"><span style={{ width: `${pct}%` }} /></div>
      <span className="left">{h}</span>
    </div>
  );
}

/**
 * Both clocks on one 24-hour axis: each lock runs from request to release; the line marks now. Server render: the
 * tracks without the marker.
 */
export function ClockTimeline({ clocks, lock = 86_400 }: { clocks: { clock: number; what: string; releaseTime: number }[]; lock?: number }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now() / 1000);
    const id = setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => clearInterval(id);
  }, []);
  const start = Math.min(...clocks.map((c) => c.releaseTime - lock));
  const end = Math.max(...clocks.map((c) => c.releaseTime));
  const pct = (t: number) => Math.max(0, Math.min(100, (100 * (t - start)) / (end - start)));
  const left = now === null ? null : Math.max(0, end - now);
  return (
    <div className="timeline" aria-hidden="true"><div className="tl-area">
      <div className="tl-axis">{[0, 6, 12, 18, 24].map((h) => <span key={h} style={{ left: `${(h / 24) * 100}%` }}>{h === 0 ? 'requested' : h === 24 ? 'release' : `+${h}h`}</span>)}</div>
      {clocks.map((c) => (
        <div key={c.clock} className="tl-row">
          <span className="tl-label">clock {c.clock}</span>
          <div className="tl-track">
            <span className="tl-fill" style={{ left: `${pct(c.releaseTime - lock)}%`, width: now === null ? '0%' : `${Math.max(0, pct(Math.min(now, c.releaseTime)) - pct(c.releaseTime - lock))}%` }} />
            <span className="tl-lock" style={{ left: `${pct(c.releaseTime)}%` }}>⚿</span>
          </div>
        </div>
      ))}
      {now !== null ? (
        <div className={`tl-now${pct(now) > 85 ? ' at-end' : ''}`} style={{ left: `${pct(now)}%` }}>
          <span>now · {left === 0 ? 'released' : `${Math.floor(left! / 3600)}h ${String(Math.floor((left! % 3600) / 60)).padStart(2, '0')}m left`}</span>
        </div>
      ) : null}
    </div></div>
  );
}
