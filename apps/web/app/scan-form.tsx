'use client';

import { useState, type FormEvent } from 'react';

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;

type Net = { key: string; name: string };

const SECTIONS = [
  ['Payees', 'addresses paid two or more times, with counts and last-seen'],
  ['Targets', 'contracts actually called, per function selector'],
  ['Risks', 'stale and unlimited approvals, dormant spenders'],
  ['Hazards', 'look-alike address pairs already present in the history'],
  ['Shape', 'suggested Vault / Spend split and Vault time lock (≥ 1 day)'],
] as const;

export function ScanForm({ networks }: { networks: Net[] }) {
  const [address, setAddress] = useState('');
  const [network, setNetwork] = useState(networks[0]?.key ?? 'base');
  const [submitted, setSubmitted] = useState<{ address: string; network: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const a = address.trim();
    if (!ADDRESS_RE.test(a)) {
      setError('Enter a 0x-prefixed, 40-hex-character address.');
      setSubmitted(null);
      return;
    }
    setError(null);
    setSubmitted({ address: a, network });
  }

  const netName = networks.find((n) => n.key === submitted?.network)?.name;

  return (
    <section>
      <form onSubmit={onSubmit} className="scan">
        <label htmlFor="address" className="sr-only">Address</label>
        <input
          id="address"
          name="address"
          placeholder="0x… any address, including your own"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'address-error' : undefined}
        />
        <label htmlFor="network" className="sr-only">Network</label>
        <select id="network" value={network} onChange={(e) => setNetwork(e.target.value)}>
          {networks.map((n) => (
            <option key={n.key} value={n.key}>{n.name}</option>
          ))}
        </select>
        <button type="submit">Read the rulebook</button>
      </form>
      {error && <p id="address-error" role="alert" className="error">{error}</p>}

      {submitted && (
        <div className="result" aria-live="polite">
          <p className="placeholder-tag">Placeholder — the reader and author land on Day 1</p>
          <h2>
            Rulebook for <code>{submitted.address}</code> on {netName}
          </h2>
          <ul>
            {SECTIONS.map(([title, desc]) => (
              <li key={title}>
                <strong>{title}</strong> <span className="muted">— {desc}</span>
                <div className="pending">not yet computed</div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
