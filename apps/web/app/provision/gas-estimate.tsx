'use client';

import { useEffect, useState } from 'react';
import { createPublicClient, formatEther, http } from 'viem';
import { baseSepolia } from 'viem/chains';
import { NETWORKS, rpcUrl } from '@niyam/config';
import { PROOF } from '../proof-data';

const fmtGas = (g: number) => `${(g / 1e6).toFixed(1)}M gas`;
/** At most 4 significant digits, never in scientific notation. */
const fmtEth = (wei: bigint) => { const n = Number(formatEther(wei)); return n === 0 ? '0' : n.toPrecision(2).replace(/\.?0+$/, ''); };

/**
 * Gas for minting both accounts (what your wallet pays) and for the rule batches (what the broadcasters pay), as
 * measured in the recorded provisioning run, priced at the current Base Sepolia gas price (eth_gasPrice, read-only).
 * An estimate: batch gas grows with the number of payees.
 */
export function GasEstimate() {
  const { mints, batches, payees } = PROOF.provisionGas;
  const mintGas = mints.reduce((a, m) => a + m.gas, 0);
  const batchGas = batches.reduce((a, b) => a + b.gas, 0);
  const [price, setPrice] = useState<bigint | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const net = NETWORKS['base-sepolia'];
    const pub = createPublicClient({ chain: baseSepolia, transport: http(rpcUrl(net)) });
    let live = true;
    pub.getGasPrice().then((p) => { if (live) setPrice(p); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, []);
  const cost = (gas: number) => (price === null ? (failed ? 'price unavailable' : 'reading gas price…') : `≈ ${fmtEth(price * BigInt(gas))} ETH`);
  return (
    <div className="gas-est" data-gas-estimate="">
      <h3>Gas, estimated</h3>
      <dl>
        <dt>Mint both accounts <span>your wallet</span></dt><dd>{fmtGas(mintGas)} · <b>{cost(mintGas)}</b></dd>
        <dt>Rule batches <span>the broadcasters</span></dt><dd>{fmtGas(batchGas)} · <b>{cost(batchGas)}</b></dd>
      </dl>
      <p className="muted small">
        Gas measured in the recorded run ({payees.vault} Vault payee{payees.vault === 1 ? "" : "s"}, {payees.spend} Spend payee{payees.spend === 1 ? "" : "s"}; more payees, more batch gas)
        {price !== null ? <>, priced at the current Base Sepolia gas price ({(Number(price) / 1e9).toPrecision(3)} gwei)</> : null}. Test ETH only.
      </p>
    </div>
  );
}
