'use client';

/**
 * Provisioning in the browser (ARCHITECTURE §4.4, §7.2): connect the owner's wallet → (the review above) → mint Vault
 * → mint Spend → the owner signs each account's batches in one sitting → each account's broadcaster submits its
 * package (`pnpm submit-signed`, the Vault's from a second device) → read back.
 *
 * The page holds no key. The owner's wallet sends the two mints and signs typed data; nothing else leaves the
 * browser except the signed packages the owner downloads. Same code as scripts/provision.ts (@niyam/chain).
 */
import { useEffect, useMemo, useState } from 'react';
import { createPublicClient, createWalletClient, custom, http, getAddress, isAddress, type Address, type Chain, type WalletClient } from 'viem';
import { base, baseSepolia } from 'viem/chains';
import { NETWORKS, rpcUrl, VAULT_MIN_TIMELOCK_SEC, type NetworkKey } from '@niyam/config';
import { mintAccount, signPackage, packageToJson, auditPermissions, readRoles, walletSigner, NIYAM_PAY_SELECTOR, MINT_GAS_LIMIT, type Ctx } from '@niyam/chain';
import type { Encoded } from '@niyam/encoder';
import type { ReviewChoice } from './review-screen';
import { short, kept } from './format';
import { ProvStep, type StepState } from './prov-step';

/** Signatures in a package stay valid this long: the broadcaster must submit within it. */
const PACKAGE_TTL_SEC = 3_600n;
type Eip1193 = { request(a: { method: string; params?: unknown[] }): Promise<unknown> };
const eth = (): Eip1193 | undefined => (globalThis as { ethereum?: Eip1193 }).ethereum;

type Acct = 'vault' | 'spend';
interface State { address?: Address; mintHash?: string; signed?: boolean; audit?: { ok: boolean; notes: string[]; verdict: ReadBackVerdict } }

type Saved = { owner?: Address; off?: boolean; roles: { vaultBroadcaster: string; spendBroadcaster: string; guardian: string }; acct: Record<Acct, State> };

/** `remember`: keep the progress (keys named, accounts minted, packages signed) across a reload in this tab, under this key. */
/** `layout`: 'stepper' renders steps ② Mint and ③ Approve & read back of the /provision stepper (same controls, same order). */
/** `states`: those two steps' status, decided by the page; `onProgress` reports what has actually happened here. */
export function ProvisionFlow({ choice, network, remember, layout = 'list', states, onProgress }: {
  choice: ReviewChoice; network: string; remember?: string; layout?: 'list' | 'stepper';
  states?: [mint: StepState, approve: StepState]; onProgress?: (p: { minted: boolean; approved: boolean }) => void;
}) {
  // Rendered in the browser only (after the review reports its choice), so reading this tab's storage here is safe.
  const [saved] = useState(() => (remember ? kept.get<Saved>(`prov:${network}:${remember}`) : undefined));
  const net = NETWORKS[network as NetworkKey];
  const chain: Chain = network === 'base' ? base : baseSepolia;
  const pub = useMemo(() => createPublicClient({ chain, transport: http(rpcUrl(net)) }), [network]); // eslint-disable-line react-hooks/exhaustive-deps
  const [owner, setOwner] = useState<Address>();
  const [wallet, setWallet] = useState<WalletClient>();
  const [roles, setRoles] = useState(saved?.roles ?? { vaultBroadcaster: '', spendBroadcaster: '', guardian: '' });
  const [acct, setAcct] = useState<Record<Acct, State>>(saved?.acct ?? { vault: {}, spend: {} });
  // whose accounts the saved progress is: a different wallet connecting starts the mint steps over
  const [acctOwner, setAcctOwner] = useState<Address | undefined>(saved?.owner);
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  // the owner chose Disconnect: don't reconnect silently after a reload
  const [off, setOff] = useState(!!saved?.off);

  useEffect(() => { if (remember) kept.set(`prov:${network}:${remember}`, { owner: owner ?? acctOwner, off, roles, acct } satisfies Saved); }, [remember, network, owner, acctOwner, off, roles, acct]);

  // After a reload: if the wallet still has this site connected (no prompt), on the right network, as the same owner, carry on.
  useEffect(() => {
    const p = eth();
    if (!p || !saved?.owner || saved.off) return;
    void (async () => {
      try {
        const [a] = (await p.request({ method: 'eth_accounts' })) as string[];
        const id = Number(await p.request({ method: 'eth_chainId' }));
        if (a && id === net.chainId && getAddress(a) === saved.owner) {
          setOwner(saved.owner);
          setWallet(createWalletClient({ chain, transport: custom(p), account: saved.owner }));
        }
      } catch { /* not connected: the Connect button stays */ }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const problems = rolesProblems(owner, roles);
  const enc: Record<Acct, Encoded | undefined> = { vault: choice.vault, spend: choice.spend };

  async function run(label: string, f: () => Promise<void>) {
    setBusy(label); setError(undefined);
    try { await f(); } catch (e) { setError(`${label}: ${plainError(e)}`); } finally { setBusy(undefined); }
  }

  const connect = () => run('Connect', async () => {
    const p = eth();
    if (!p) throw new Error('No browser wallet found.');
    const [a] = (await p.request({ method: 'eth_requestAccounts' })) as string[];
    await ensureChain(p, net);
    const who = getAddress(a!);
    if (acctOwner && acctOwner !== who) setAcct({ vault: {}, spend: {} });
    setAcctOwner(who);
    setOff(false);
    setOwner(who);
    setWallet(createWalletClient({ chain, transport: custom(p), account: who }));
  });

  /** Forget the wallet here, and ask it to drop this site's access where it supports that (EIP-2255). */
  const disconnect = async () => {
    setError(undefined);
    try { await eth()?.request({ method: 'wallet_revokePermissions', params: [{ eth_accounts: {} }] }); } catch { /* not supported: forgetting it here is enough */ }
    setOwner(undefined); setWallet(undefined); setOff(true);
  };
  const ownerLine = owner ? (
    <p className="owner-line">Owner: <code title={owner}>{short(owner)}</code>{' '}
      <button type="button" className="linkish" onClick={() => void disconnect()} disabled={!!busy}>Disconnect</button></p>
  ) : null;

  const mint = (k: Acct) => run(`Mint ${k === 'vault' ? 'Vault' : 'Spend'}`, async () => {
    const broadcaster = getAddress(k === 'vault' ? roles.vaultBroadcaster : roles.spendBroadcaster);
    // explicit gas (MINT_GAS_LIMIT, the EIP-7825 cap), pre-checked on the public RPC with that same gas before the wallet is asked
    const m = await mintAccount(pub as any, wallet!, net, chain, { owner: owner!, broadcaster, recovery: getAddress(roles.guardian), timeLockPeriodSec: BigInt(VAULT_MIN_TIMELOCK_SEC) }, { precheck: true });
    if (m.receipt.status !== 'success' || !m.account) {
      // a wallet may replace the page's gas limit with its own (seen live: 150,000); the mint then runs out of gas
      const sent = await pub.getTransaction({ hash: m.receipt.transactionHash }).catch(() => undefined);
      throw new Error(mintFailedMessage(sent?.gas, m.receipt.transactionHash));
    }
    const r = await readRoles(pub as any, chain, m.account, owner!);
    const recovery = getAddress(roles.guardian);
    if (r.owner.toLowerCase() !== owner!.toLowerCase() || r.broadcasters.length !== 1 || r.broadcasters[0]!.toLowerCase() !== broadcaster.toLowerCase()
      || r.recovery.toLowerCase() !== recovery.toLowerCase() || r.timeLockPeriodSec !== BigInt(VAULT_MIN_TIMELOCK_SEC)) throw new Error('the minted account does not have the roles asked for.');
    setAcct((s) => ({ ...s, [k]: { address: m.account!, mintHash: m.hash } }));
  });

  const sign = (k: Acct) => run(`Sign ${k === 'vault' ? 'Vault' : 'Spend'} batches`, async () => {
    const account = acct[k].address!;
    const ctx: Ctx = { pub: pub as any, chain, net, account, owner: owner! };
    const broadcaster = getAddress(k === 'vault' ? roles.vaultBroadcaster : roles.spendBroadcaster);
    const pkg = await signPackage(ctx, enc[k]!, walletSigner(wallet!, owner!), broadcaster, PACKAGE_TTL_SEC);
    const url = URL.createObjectURL(new Blob([packageToJson(pkg)], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `niyam-${k}-signed-${account.slice(2, 8)}.json` });
    a.click(); setTimeout(() => URL.revokeObjectURL(url), 10_000); // revoking at once can cancel the download
    setAcct((s) => ({ ...s, [k]: { ...s[k], signed: true } }));
  });

  const readBack = (k: Acct) => run(`Read back ${k === 'vault' ? 'Vault' : 'Spend'}`, async () => {
    const e = enc[k]!;
    const payees = e.approved.filter((id) => id.startsWith('payee:')).map((id) => getAddress(id.slice('payee:'.length)));
    const audit = await auditPermissions(pub as any, chain, acct[k].address!, owner!, { whitelist: { [NIYAM_PAY_SELECTOR]: payees } });
    setAcct((s) => ({ ...s, [k]: { ...s[k], audit: { ok: audit.ok, notes: audit.notes, verdict: readBackVerdict(audit) } } }));
  });

  // The <ol> numbers the steps; the heading carries the title only.
  const ready = choice.offerable && !!enc.vault?.batches.length && !!enc.spend?.batches.length;
  // progress: which steps are finished, and the first unfinished one is the current step
  const done = [!!owner, !!owner && !problems.length && !!roles.guardian, !!acct.vault.address, !!acct.spend.address, !!acct.vault.signed && !!acct.spend.signed, !!acct.vault.audit?.ok && !!acct.spend.audit?.ok];
  const current = done.findIndex((d) => !d) + 1;
  const minted = !!acct.vault.address && !!acct.spend.address;
  const approved = !!acct.vault.audit?.ok && !!acct.spend.audit?.ok;
  useEffect(() => { onProgress?.({ minted, approved }); }, [minted, approved]); // eslint-disable-line react-hooks/exhaustive-deps
  const name = (k: Acct) => (k === 'vault' ? 'Vault' : 'Spend');
  /** Why a button is disabled, in one line (nothing when it is enabled or busy). */
  const why = (reason: string | false | undefined) => (reason && !busy ? <p className="why">{reason}</p> : null);
  const step = (n: number, title: string, body: React.ReactNode) => (
    <li key={n} data-step={n} className={done[n - 1] ? 'done' : n === current ? 'current' : 'later'}>
      <span className="dot" aria-hidden>{done[n - 1] ? '✓' : n}</span><h4>{title}</h4>{body}
    </li>
  );

  const rolesForm = (
    <div className="roles-form">
      {(['vaultBroadcaster', 'spendBroadcaster', 'guardian'] as const).map((f) => (
        <label key={f}>{{ vaultBroadcaster: 'Vault broadcaster (a person, on a second device)', spendBroadcaster: 'Spend broadcaster (your own key, on your own machine)', guardian: 'Guardian (recovery)' }[f]}
          <input type="text" value={roles[f]} onChange={(e) => setRoles((r) => ({ ...r, [f]: e.target.value.trim() }))} placeholder="0x…" spellCheck={false} autoComplete="off" disabled={!!acct.vault.address} />
        </label>
      ))}
      {owner && problems.some((p) => p !== KEYS_MISSING) ? <ul className="warn small">{problems.filter((p) => p !== KEYS_MISSING).map((p) => <li key={p}>{p}</li>)}</ul> : null}
    </div>
  );
  const mintBody = (k: Acct) => (acct[k].address
    ? <p>{k === 'vault' ? 'Vault' : 'Spend'}: <a href={`${net.explorer}/address/${acct[k].address}`} target="_blank" rel="noreferrer"><code title={acct[k].address}>{short(acct[k].address!)}</code></a> (one-day time lock; recovery = guardian)</p>
    : <>
      <button type="button" className="primary" onClick={() => mint(k)} disabled={!!busy || !owner || problems.length > 0 || (k === 'spend' && !acct.vault.address)}>Mint {k === 'vault' ? 'Vault' : 'Spend'} from my wallet</button>
      {why(!owner ? 'Connect the owner wallet first.' : problems.length ? 'Name three different keys first (above).' : k === 'spend' && !acct.vault.address && 'Mint the Vault first.')}
    </>);
  const mintStep = (k: Acct, n: number) => step(n, `Mint ${name(k)}`, mintBody(k));
  const approveBody = (
    <div>
            {(['vault', 'spend'] as const).map((k) => (
              <div key={k} className="prov-sign">
                <button type="button" className="primary" onClick={() => sign(k)} disabled={!!busy || !owner || !acct[k].address || acct[k].signed}>
                  {acct[k].signed ? `${k === 'vault' ? 'Vault' : 'Spend'} package downloaded` : `Sign ${enc[k]?.batches.length ?? 0} ${k === 'vault' ? 'Vault' : 'Spend'} batch(es)`}
                </button>
                {why(!acct[k].signed && (!acct[k].address ? `Mint the ${name(k)} first.` : !owner && 'Connect the owner wallet first.'))}
                {acct[k].signed ? <p className="muted small">The {k === 'vault' ? 'Vault' : 'Spend'} broadcaster submits it within one hour, in order: <code>pnpm submit-signed -- --file niyam-{k}-signed-….json</code></p> : null}
              </div>
            ))}
    </div>
  );
  const readBackBody = (
          <div>
            {(['vault', 'spend'] as const).map((k) => (
              <div key={k}>
                <button type="button" onClick={() => readBack(k)} disabled={!!busy || !owner || !acct[k].signed}>Read back {k === 'vault' ? 'Vault' : 'Spend'}</button>
                {why(!acct[k].signed ? `Sign the ${name(k)} batches first.` : !owner && 'Connect the owner wallet first.')}
                {acct[k].audit ? (acct[k].audit!.verdict === 'protected'
                  ? <p className="ok">Protected: the rulebook matches what you signed and no role holds native transfer, transfer, transferFrom or approve.</p>
                  : acct[k].audit!.verdict === 'not-submitted'
                    ? <p className="muted" role="status"><strong>Signed, not submitted yet:</strong> {NOT_SUBMITTED}</p>
                    : <div className="error-box" role="alert"><p><strong>Not protected yet.</strong> {acct[k].audit!.notes.join(' · ')}</p></div>) : null}
              </div>
            ))}
          </div>
  );

  const intro = (
    <p className="muted small">
      Mints on {net.name} ({net.chainId}), whatever network the history came from. Your wallet becomes the owner of both accounts and signs every batch in the review.
      Niyam holds no key. Each account&apos;s broadcaster submits what you signed; for the Vault, use a second device or a second person.
    </p>
  );
  const status = (mine: (label: string) => boolean) => (
    <>
      {busy && mine(busy) ? <p className="muted" aria-live="polite">{busy}… confirm in your wallet.</p> : null}
      {error && mine(error) ? <div className="error-box" role="alert"><p>{error}</p></div> : null}
    </>
  );
  const isMint = (l: string) => /^(Connect|Mint)/.test(l);

  if (layout === 'stepper') {
    // plain sub-headings: the page's three steps are the only numbers
    const sub = (title: string, isDone: boolean, body: React.ReactNode) => (
      <div key={title} className={`psub${isDone ? ' is-done' : ''}`}><h3>{isDone ? <span className="psub-ok" aria-label="done">✓ </span> : null}{title}</h3>{body}</div>
    );
    const [mintState, approveState] = states ?? ['later', 'later'];
    return (
      <>
        <ProvStep n={2} title="Mint" state={mintState}
          line={minted ? <>Vault <code>{short(acct.vault.address!)}</code> · Spend <code>{short(acct.spend.address!)}</code></>
            : owner ? <>Wallet connected: <code>{short(owner)}</code> · name the other keys, mint both accounts</> : 'Connect your wallet, name the other keys, mint both accounts'}>
          {intro}
          {!ready ? <p className="warn">Nothing to provision yet: the review must offer batches for both accounts.</p> : null}
          {sub('Connect the owner wallet', done[0]!, owner
            ? ownerLine
            : <><button type="button" className="primary" onClick={connect} disabled={!!busy || !ready}>Connect wallet</button>{why(!ready && 'The review must offer batches for both accounts first.')}</>)}
          {sub('Name the other keys', done[1]!, rolesForm)}
          {(['vault', 'spend'] as const).map((k) => sub(`Mint ${name(k)}`, !!acct[k].address, mintBody(k)))}
          {status(isMint)}
        </ProvStep>
        <ProvStep n={3} title="Approve & read back" state={approveState}
          line={approved ? 'Both accounts read back: protected' : 'The owner signs both batches, then you read them back'}>
          {sub('Approve both batches', done[4]!, approveBody)}
          {sub('Read back', done[5]!, readBackBody)}
          {status((l) => !isMint(l))}
        </ProvStep>
      </>
    );
  }

  return (
    <section className="review" aria-labelledby="prov-h">
      <h2 id="prov-h">Provision: mint and protect your two accounts</h2>
      <p className="muted small">
        Mints on {net.name} ({net.chainId}), whatever network the history came from. Your wallet becomes the owner of both accounts and signs every batch in the review.
        Niyam holds no key. Each account&apos;s broadcaster submits what you signed; for the Vault, use a second device or a second person.
      </p>
      {!ready ? <p className="warn">Nothing to provision yet: the review must offer batches for both accounts.</p> : null}
      <ol className="prov-steps">
        {step(1, 'Connect the owner wallet', owner
          ? ownerLine
          : <button type="button" className="primary" onClick={connect} disabled={!!busy || !ready}>Connect wallet</button>)}
        {step(2, 'Name the other keys', rolesForm)}
        {(['vault', 'spend'] as const).map((k, i) => mintStep(k, 3 + i))}
        {step(5, 'Approve both batches', approveBody)}
        {step(6, 'Read back', readBackBody)}
      </ol>
      {busy ? <p className="muted" aria-live="polite">{busy}… confirm in your wallet.</p> : null}
      {error ? <div className="error-box" role="alert"><p>{error}</p></div> : null}
    </section>
  );
}

/** The wallet's own sending failed (a relay or Smart Transactions error): nothing reached the chain. */
/** Why a mint that reached the chain failed, in plain words: most often the wallet lowered the gas limit. */
export function mintFailedMessage(gasSent: bigint | undefined, hash: string): string {
  const need = MINT_GAS_LIMIT.toLocaleString('en-US');
  if (gasSent !== undefined && gasSent < MINT_GAS_LIMIT)
    return `the mint reverted because your wallet sent it with a gas limit of ${gasSent.toLocaleString('en-US')}; it needs ${need}. In the wallet's confirm screen, set the gas limit to ${need} and try again. Only the fee for the failed transaction was spent (tx ${hash}).`;
  return `the mint transaction reverted (tx ${hash}).`;
}

export type ReadBackVerdict = 'protected' | 'not-submitted' | 'not-protected';
export const NOT_SUBMITTED = 'a broadcaster runs pnpm submit-signed with the downloaded file to apply your rules; then read back again. Until then the account has only its default permissions.';
/**
 * A read-back before the broadcaster submits finds no role holding niyamPay and nothing forbidden: the signed batches
 * are simply not on-chain yet, which is not a failure.
 */
export function readBackVerdict(a: { ok: boolean; held: Record<string, string[]>; niyamPayBitmap: Record<string, number | null> }): ReadBackVerdict {
  if (a.ok) return 'protected';
  const nothingApplied = Object.values(a.niyamPayBitmap).every((b) => b === null) && Object.values(a.held).every((h) => h.length === 0);
  return nothingApplied ? 'not-submitted' : 'not-protected';
}

export const RELAY_MESSAGE = `Your wallet could not send the transaction (its relay timed out). Nothing was sent. MetaMask's relay can't send this mint. Rabby sends it directly; set the gas limit to ${MINT_GAS_LIMIT.toLocaleString('en-US')} in its confirm screen.`;
const WALLET_RELAY = /relay error|FAILED_TIMEOUT|smart transaction/i;

/** Every message an error carries: its own, viem's short message and details, and those of each cause. */
function errorText(e: unknown): string {
  // the Bloxchain SDK rethrows a plain object holding the wallet's error as `originalError`; viem nests it as `cause`
  const out: string[] = [];
  const seen = new Set<unknown>();
  const walk = (x: any, depth: number) => {
    if (!x || depth > 8 || seen.has(x)) return;
    if (typeof x !== 'object') { out.push(String(x)); return; }
    seen.add(x);
    out.push(String(x.message ?? ''), String(x.shortMessage ?? ''), String(x.details ?? ''), String(x.reason ?? ''), String(x.data?.message ?? ''));
    walk(x.cause, depth + 1); walk(x.originalError, depth + 1);
  };
  walk(e, 0);
  return out.join('\n');
}

/**
 * The first line of an error, in plain words. A revert with no reason (viem: "reverted with the following reason:"
 * followed by nothing, or "reverted." alone) says so plainly instead of showing an empty reason.
 */
export function plainError(e: unknown): string {
  // A wallet that could not send is not a revert, even when the SDK wraps its error as "reverted with the following
  // reason: …" (live run 2026-12-06: MetaMask Smart Transactions, "Transaction relay error - FAILED_TIMEOUT").
  if (WALLET_RELAY.test(errorText(e))) return RELAY_MESSAGE;
  const msg = String((e as Error)?.message ?? e);
  const first = msg.split('\n')[0]!.trim();
  const withReason = /reverted with the following reason:/.test(msg);
  const reason = msg.match(/reverted with the following reason:[ \t]*\n?([^\n]*)/)?.[1]?.trim();
  if (withReason ? !reason : /reverted\.?$/.test(first)) {
    return `the wallet reports the transaction would fail, without a reason. Nothing was sent. Check that the wallet is on Base Sepolia and that the gas limit is ${MINT_GAS_LIMIT.toLocaleString('en-US')}, then try again.`;
  }
  return withReason ? `${first} ${reason}` : first;
}

/**
 * Put the wallet on `net`: switch, and if the wallet does not know the network (EIP-3326 error 4902), add it
 * (EIP-3085) with the public RPC and explorer from @niyam/config. Then check: nothing is sent on another chain.
 */
export async function ensureChain(p: Eip1193, net: { chainId: number; name: string; rpcUrl: string; explorer: string }) {
  const hex = `0x${net.chainId.toString(16)}`;
  if (Number(await p.request({ method: 'eth_chainId' })) === net.chainId) return;
  try {
    await p.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hex }] });
  } catch (e) {
    const code = (e as { code?: number; data?: { originalError?: { code?: number } } })?.code ?? (e as any)?.data?.originalError?.code;
    if (code !== 4902) throw e;
    await p.request({ method: 'wallet_addEthereumChain', params: [{ chainId: hex, chainName: net.name, nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: [net.rpcUrl], blockExplorerUrls: [net.explorer] }] });
  }
  const now = Number(await p.request({ method: 'eth_chainId' }));
  if (now !== net.chainId) throw new Error(`the wallet is on chain ${now}, not ${net.name} (${net.chainId}).`);
}

/** Not shown as a warning (an empty field is not a mistake yet); it keeps Mint disabled until all three keys are named. */
export const KEYS_MISSING = 'Name all three keys.';

/** The key separation scripts/provision.ts asserts, checked before the first mint: four different keys, all six pairs. */
export function rolesProblems(owner: string | undefined, r: { vaultBroadcaster: string; spendBroadcaster: string; guardian: string }): string[] {
  const out: string[] = [];
  const named: [string, string][] = [['Vault broadcaster', r.vaultBroadcaster], ['Spend broadcaster', r.spendBroadcaster], ['Guardian', r.guardian]];
  // an empty field is not yet an error: the line under Mint already says to name the keys
  for (const [n, v] of named) if (v && !isAddress(v, { strict: false })) out.push(`${n} is not an address.`);
  if (named.some(([, v]) => !v)) return out.length ? out : [KEYS_MISSING];
  if (out.length) return out;
  const lc = (s: string) => s.toLowerCase();
  if (owner && lc(r.vaultBroadcaster) === lc(owner)) out.push('The Vault broadcaster must be a different key from the owner.');
  if (owner && lc(r.spendBroadcaster) === lc(owner)) out.push('The Spend broadcaster must be a different key from the owner.');
  if (lc(r.vaultBroadcaster) === lc(r.spendBroadcaster)) out.push('The Vault and Spend broadcasters must be different keys.');
  if (owner && lc(r.guardian) === lc(owner)) out.push('The guardian must be a different key from the owner.');
  if (lc(r.guardian) === lc(r.vaultBroadcaster)) out.push('The guardian must be a different key from the Vault broadcaster.');
  if (lc(r.guardian) === lc(r.spendBroadcaster)) out.push('The guardian must be a different key from the Spend broadcaster.');
  for (const [n, v] of named) if (/^0x0{40}$/i.test(v)) out.push(`${n} cannot be the zero address.`);
  return out;
}
