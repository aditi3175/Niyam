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
