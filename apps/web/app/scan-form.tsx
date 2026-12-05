'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ADDRESS_RE, EXAMPLES, EXAMPLES_HINT, exampleFor, scanPath, type Net, type ScanError } from './scan-data';
import { short } from './format';

export function ScanErrorBox({ error, onRetry }: { error: ScanError; onRetry?: () => void }) {
  return (
    <div id="scan-error" role="alert" className="error-box scan-error">
      <p><strong>{error.coverageError ? 'Coverage error — no partial rulebook is shown.' : 'Scan failed.'}</strong> {error.error}</p>
      {error.gaps?.length ? <ul>{error.gaps.map((g, i) => <li key={i}>{g.source}: blocks {g.fromBlock.toLocaleString('en-US')}–{g.toBlock.toLocaleString('en-US')} — {g.reason}</li>)}</ul> : null}
      {error.hint ? <p>{EXAMPLES_HINT}</p> : null}
      {onRetry && error.hint ? <button type="button" className="primary" onClick={onRetry}>Try again</button> : null}
    </div>
  );
}

/** The address box and the example chips. Both go to the scan's own page; nothing is scanned here. */
export function ScanBox({ networks, autoFocusId }: { networks: Net[]; autoFocusId?: string }) {
  const router = useRouter();
  const [address, setAddress] = useState('');
  const [network, setNetwork] = useState(networks[0]?.key ?? 'base');
  const [error, setError] = useState('');

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const a = address.trim();
    if (!ADDRESS_RE.test(a)) { setError('Enter a 0x-prefixed, 40-hex-character address.'); return; }
    // Typing an address asks for a live result, even when it is one of the examples.
    router.push(scanPath(network, a, !!exampleFor(network, a)));
  }

  return (
    <div className="scan-box">
      <form onSubmit={onSubmit} className="scan">
        <label htmlFor={autoFocusId ?? 'address'} className="sr-only">Address</label>
        <input id={autoFocusId ?? 'address'} name="address" placeholder="Paste a Base address (0x…)" value={address} onChange={(e) => { setAddress(e.target.value); setError(''); }}
          autoComplete="off" spellCheck={false} aria-invalid={error ? true : undefined} aria-describedby={error ? 'scan-error' : undefined} />
        <label htmlFor="network" className="sr-only">Network</label>
        <select id="network" value={network} onChange={(e) => setNetwork(e.target.value)}>
          {networks.map((n) => <option key={n.key} value={n.key}>{n.name}</option>)}
        </select>
        <button type="submit">Scan</button>
      </form>
      {error ? <p id="scan-error" role="alert" className="field-error">{error}</p> : null}
      <ExampleChips />
    </div>
  );
}

/** The three pre-scanned examples, each a link to its own result page. */
export function ExampleChips({ current, label = 'Or open an example:' }: { current?: string; label?: string }) {
  return (
    <div className="examples" aria-label="Pre-scanned examples">
      <p className="small">{label}</p>
      <div className="chips">
        {EXAMPLES.map((x) => (
          <Link key={x.id} href={scanPath('base', x.rulebook.subject)} className="example" data-example={x.id} data-tip={x.blurb} title={x.blurb}
            aria-current={current?.toLowerCase() === x.rulebook.subject.toLowerCase() ? 'page' : undefined}>
            <strong>{x.label}</strong> <code>{short(x.rulebook.subject)}</code>
          </Link>
        ))}
      </div>
    </div>
  );
}

/** The closing call to action: back up to the address box, ready to paste. */
export function FocusScan() {
  return (
    <button type="button" className="btn primary" onClick={() => {
      const i = document.getElementById('address') as HTMLInputElement | null;
      const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
      i?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' });
      i?.focus({ preventScroll: true });
    }}>Scan an address</button>
  );
}
