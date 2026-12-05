/**
 * reader — pulls a subject address's full history (ARCHITECTURE §4.1, §4.3). Holds no key.
 *
 * Source: Alchemy (ALCHEMY_API_KEY). The Etherscan v2 free tier does not cover Base (checked 2026-12-04:
 * "Free API access is not supported for this chain").
 *
 * - Transfers: alchemy_getAssetTransfers, categories external + erc20, both directions, zero-value INCLUDED
 *   (address poisoning arrives as zero-value and dust transfers). Alchemy offers no `internal` category on
 *   Base, so inbound ETH from contract internals is not included; that is reported as a coverage note.
 * - Calls: every transaction the subject sent to a contract, with its 4-byte selector and receipt status.
 * - Approvals: eth_getLogs on the ERC-20 Approval topic filtered by owner, in block-range chunks that split
 *   on provider limits; each (token, spender) is confirmed with a live allowance() at the tip block. A chunk
 *   that still fails is recorded as a coverage gap, never skipped.
 * - Counterparty kinds: eth_getCode at the tip block (EOA, contract, or EIP-7702-delegated EOA).
 * - Completeness: for an EOA subject, the number of distinct transactions it sent must equal its nonce.
 */
import { getAddress, type Address, type Hex } from 'viem';
import { NETWORKS, type NetworkKey } from '@niyam/config';
import { Rpc, RpcError, type FetchLike } from './rpc';
import { CoverageError, type AccountKind, type Approval, type Call, type Coverage, type CoverageGap, type History, type Transfer } from './types';

export * from './types';
export { Rpc, RpcError, type FetchLike } from './rpc';

export const ALCHEMY_HOSTS: Record<NetworkKey, string> = {
  base: 'https://base-mainnet.g.alchemy.com/v2/',
  'base-sepolia': 'https://base-sepolia.g.alchemy.com/v2/',
};

export const INTERNAL_NOT_COVERED = 'Inbound ETH from contract internals not included (provider limit: Alchemy offers no internal-transfer category on Base).';
export const PERMIT_NOT_COVERED = 'Permit2 sub-allowances and NFT operator approvals (setApprovalForAll) are not read.';

const APPROVAL_TOPIC = '0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925' as const;
const ALLOWANCE_SELECTOR = '0xdd62ed3e';
/** Allowances at or above this are treated as unlimited (2^96−1 is the smallest common "max" sentinel). */
export const UNLIMITED_THRESHOLD = 2n ** 96n - 1n;

export interface ReadOptions {
  apiKey: string;
  /** Inject for tests. */
  fetch?: FetchLike;
  /** Refuse histories larger than this rather than return a partial one. */
  maxTransfers?: number;
  /** Smallest getLogs span before a failing chunk is recorded as a gap. */
  minLogSpan?: number;
  /** Hard cap on extra calls spent locating transactions the transfer index omitted. */
  maxRecoveryCalls?: number;
  /** Hard cap on getLogs calls per scan; ranges beyond it are recorded as gaps. */
  maxLogCalls?: number;
  /** Called as each phase starts, so a caller can show real progress. Changes nothing in the result. */
  onProgress?: (phase: ScanPhase) => void;
  /**
   * Refuse, before the slow phases, a history whose estimated JSON-RPC calls exceed this (a CoverageError with
   * `tooLarge`), rather than run out of time halfway. Default: no limit.
   */
  maxEstimatedCalls?: number;
  /** Override the RPC URL (tests). */
  url?: string;
  /** Read history only up to this block (fixture recording, cache freshness). Default: latest. */
  toBlock?: number;
  rpc?: Partial<ConstructorParameters<typeof Rpc>[0]>;
}

/** The phases of one scan, in order. */
export const SCAN_PHASES = ['transfers', 'missing', 'counterparties', 'calls', 'approvals'] as const;
export type ScanPhase = (typeof SCAN_PHASES)[number];

const hex = (n: number | bigint) => `0x${n.toString(16)}`;
const num = (h: string) => Number(BigInt(h));
const pad32 = (a: string) => `0x${a.toLowerCase().replace(/^0x/, '').padStart(64, '0')}` as Hex;
const same = (a?: string | null, b?: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

/** The provider URL for a known network only: an own key of ALCHEMY_HOSTS, never an inherited name like `toString`. */
function alchemyUrl(network: string, apiKey: string | undefined): string {
  if (!Object.hasOwn(ALCHEMY_HOSTS, network)) throw new Error(`unknown network ${String(network).slice(0, 40)}`);
  return ALCHEMY_HOSTS[network as NetworkKey] + apiKey;
}

export async function readHistory(subjectIn: string, network: NetworkKey, opts: ReadOptions): Promise<History> {
  if (!Object.hasOwn(NETWORKS, network)) throw new Error(`unknown network ${String(network).slice(0, 40)}`);
  const net = NETWORKS[network];
  if (!opts.apiKey && !opts.url) throw new CoverageError('ALCHEMY_API_KEY is not set: the reader has no history source.');
  const subject = getAddress(subjectIn);
  const rpc = new Rpc({ url: opts.url ?? alchemyUrl(network, opts.apiKey), fetch: opts.fetch, ...opts.rpc });
  const maxTransfers = opts.maxTransfers ?? 25_000;
  const gaps: CoverageGap[] = [];
  const notes: string[] = [INTERNAL_NOT_COVERED, PERMIT_NOT_COVERED];

  // Start-up: chain and tip in one request, then the subject's state at the tip in one more.
  const strict = <T,>(v: T | RpcError): T => { if (v instanceof RpcError) throw v; return v; };
  const head = await rpc.batch<string>([{ method: 'eth_chainId', params: [] }, ...(opts.toBlock === undefined ? [{ method: 'eth_blockNumber', params: [] }] : [])]);
  const chainId = num(strict(head[0]!));
  if (chainId !== net.chainId) throw new CoverageError(`RPC returned chain ${chainId}, expected ${net.chainId}`);
  const tip = opts.toBlock ?? num(strict(head[1]!));
  const tipHex = hex(tip);
  const [balance, nonceHex, subjectCode] = (await rpc.batch<string>([
    { method: 'eth_getBalance', params: [subject, tipHex] },
    { method: 'eth_getTransactionCount', params: [subject, tipHex] },
    { method: 'eth_getCode', params: [subject, tipHex] },
  ])).map(strict) as [string, string, Hex];
  const subjectKind = kindOf(subjectCode);
  const nonce = num(nonceHex);

  // ── transfers: both directions at once, each paged in order; folded outbound first, as before ─────
  opts.onProgress?.('transfers');
  const raw = new Map<string, any>();
  let seen = 0;
  const pages = async (dir: 'fromAddress' | 'toAddress') => {
    const got: any[] = [];
    let pageKey: string | undefined;
    do {
      let r: any;
      try {
        r = await rpc.call('alchemy_getAssetTransfers', [{
          fromBlock: '0x0', toBlock: tipHex, [dir]: subject, category: ['external', 'erc20'],
          excludeZeroValue: false, withMetadata: true, maxCount: '0x3e8', order: 'asc', ...(pageKey ? { pageKey } : {}),
        }]);
      } catch (e) {
        throw new CoverageError(`Transfers (${dir === 'fromAddress' ? 'outbound' : 'inbound'}) could not be read: ${(e as Error).message}. Refusing a partial history.`,
          [{ source: 'transfers', fromBlock: 0, toBlock: tip, reason: (e as Error).message }]);
      }
      got.push(...(r.transfers ?? []));
      seen += (r.transfers ?? []).length;
      if (seen > maxTransfers * 2) throw tooMany();
      pageKey = r.pageKey;
    } while (pageKey);
    return got;
  };
  const tooMany = () => new CoverageError(`History has more than ${maxTransfers.toLocaleString('en-US')} transfers. A scan would be partial, so it was refused.`,
    [{ source: 'transfers', fromBlock: 0, toBlock: tip, reason: 'too large for one scan' }]);
  const [outPages, inPages] = await Promise.all([pages('fromAddress'), pages('toAddress')]);
  for (const t of [...outPages, ...inPages]) {
    raw.set(t.uniqueId ?? `${t.hash}:${t.category}:${t.from}:${t.to}:${t.rawContract?.address}`, t);
    if (raw.size > maxTransfers) throw tooMany();
  }

  const outboundHashes = new Set<string>();
  let creations = 0;
  const transfers: Transfer[] = [];
  for (const t of raw.values()) {
    if (same(t.from, subject) && t.category === 'external') outboundHashes.add(t.hash.toLowerCase());
    if (!t.to) { creations++; continue; }
    const from = getAddress(t.from), to = getAddress(t.to);
    const direction: Transfer['direction'] = same(from, subject) && same(to, subject) ? 'self' : same(from, subject) ? 'out' : 'in';
    const base = { direction, hash: t.hash as Hex, blockNumber: num(t.blockNum), timestamp: Math.floor(Date.parse(t.metadata?.blockTimestamp) / 1000) || 0, from, to };
    if (t.category === 'external') {
      transfers.push({ kind: 'native', ...base, value: BigInt(t.rawContract?.value ?? '0x0').toString(), initiatedBySubject: same(from, subject) });
    } else if (t.category === 'erc20' && t.rawContract?.address) {
      transfers.push({
        kind: 'erc20', ...base, value: BigInt(t.rawContract.value ?? '0x0').toString(), token: getAddress(t.rawContract.address),
        tokenSymbol: typeof t.asset === 'string' ? t.asset.slice(0, 32) : undefined,
        tokenDecimals: t.rawContract.decimal != null ? num(t.rawContract.decimal) : undefined,
        initiatedBySubject: false, // set below from the subject's own transaction hashes
      });
    }
  }
  if (creations) notes.push(`${creations} contract-creation transaction(s) excluded from transfers.`);

  // ── size: an upper estimate of the calls still to come, so a scan that cannot finish says so now ──
  const est = estimateCalls({ outbound: outboundHashes.size, nonce, contract: subjectKind === 'contract', counterparties: new Set(transfers.flatMap((t) => [t.from, t.to, t.token ?? t.to].map((a) => a.toLowerCase()))).size, tip,
    pulls: transfers.filter((t) => t.kind === 'erc20' && t.direction === 'out').length });
  if (opts.maxEstimatedCalls !== undefined && est > opts.maxEstimatedCalls) {
    const e = new CoverageError(`This history is too large to scan here: about ${est.toLocaleString('en-US')} provider calls (${nonce.toLocaleString('en-US')} transactions sent, ${transfers.length.toLocaleString('en-US')} transfers).`,
      [{ source: 'transfers', fromBlock: 0, toBlock: tip, reason: 'too large for one scan' }]);
    e.tooLarge = { estimatedCalls: est };
    throw e;
  }

  // ── completeness: an EOA's nonce is the number of transactions it sent ─────────────────────────
  // The Transfers API omits reverted transactions. Find every omitted one (bisecting the nonce over blocks),
  // fetch it, and fold it in. Only what still cannot be explained becomes a gap.
  const recovered: { tx: any; timestamp: number }[] = [];
  opts.onProgress?.('missing');
  if (subjectKind !== 'contract' && outboundHashes.size !== nonce) {
    const outBlocks = [...raw.values()].filter((t) => same(t.from, subject) && t.category === 'external')
      .reduce((m, t) => m.set(t.hash.toLowerCase(), num(t.blockNum)), new Map<string, number>());
    const r = await recoverMissing(rpc, subject, outboundHashes, [...outBlocks.values()].sort((a, b) => a - b), tip, opts.maxRecoveryCalls ?? 1_500);
    for (const x of r.found) { outboundHashes.add(x.tx.hash.toLowerCase()); recovered.push(x); }
    if (r.authorizations) notes.push(`${r.authorizations} nonce increment(s) with no transaction from the subject (EIP-7702 authorizations).`);
    if (r.unresolved > 0) gaps.push({ source: 'nonce', fromBlock: 0, toBlock: tip, reason: `The subject has sent ${nonce} transactions (nonce); ${nonce - r.unresolved} were accounted for and ${r.unresolved} could not be located.` });
    if (recovered.length) notes.push(`${recovered.length} transaction(s) the provider's transfer index omits (reverted ones) were located through the nonce and included.`);
  }
  if (subjectKind === 'contract') notes.push('The subject is a contract: its outbound activity happens in internal calls, which this provider does not cover on Base.');

  // Recovered transactions that succeeded and carried value are native transfers the index missed.
  const recoveredReceipts = await rpc.batch<any>(recovered.map((x) => ({ method: 'eth_getTransactionReceipt', params: [x.tx.hash] })));
  recovered.forEach((x, i) => {
    const rc = recoveredReceipts[i];
    if (rc instanceof RpcError || !rc) { gaps.push({ source: 'calls', fromBlock: num(x.tx.blockNumber), toBlock: num(x.tx.blockNumber), reason: `receipt for ${x.tx.hash} could not be fetched` }); return; }
    if (rc.status === '0x1' && x.tx.to && BigInt(x.tx.value ?? '0x0') > 0n) {
      transfers.push({ kind: 'native', direction: same(x.tx.to, subject) ? 'self' : 'out', hash: x.tx.hash, blockNumber: num(x.tx.blockNumber), timestamp: x.timestamp,
        from: subject, to: getAddress(x.tx.to), value: BigInt(x.tx.value).toString(), initiatedBySubject: true });
    }
  });
  transfers.sort((a, b) => a.blockNumber - b.blockNumber || a.hash.localeCompare(b.hash));
  for (const t of transfers) if (t.kind === 'erc20') t.initiatedBySubject = outboundHashes.has(t.hash.toLowerCase());

  opts.onProgress?.('counterparties');
  // ── counterparty kinds ─────────────────────────────────────────────────────────────────────────
  const counterparties: Record<Address, AccountKind> = {};
  const addrs = new Set<Address>();
  for (const t of transfers) for (const a of [t.from, t.to, t.token]) if (a && !same(a, subject)) addrs.add(a);
  for (const x of recovered) if (x.tx.to && !same(x.tx.to, subject)) addrs.add(getAddress(x.tx.to));
  await classify([...addrs]);

  opts.onProgress?.('calls');
  // ── calls: transactions the subject sent to contracts ────────────────────────────────────────
  const outList = [...outboundHashes];
  const known = new Map(recovered.map((x) => [x.tx.hash.toLowerCase(), x.tx]));
  // A native send to a plain EOA carries no calldata worth reading: fetch only transactions to code.
  const toOf = new Map<string, string | null>();
  for (const t of raw.values()) if (same(t.from, subject) && t.category === 'external') toOf.set(t.hash.toLowerCase(), t.to ?? null);
  const toFetch = outList.filter((h) => !known.has(h) && (() => { const to = toOf.get(h); return !to || counterparties[getAddress(to)] !== 'eoa'; })());
  const fetched = await rpc.batch<any>(toFetch.map((h) => ({ method: 'eth_getTransactionByHash', params: [h] })));
  toFetch.forEach((h, i) => { const t = fetched[i]; if (t && !(t instanceof RpcError)) known.set(h, t); });
  const missingTx = toFetch.filter((h) => !known.has(h)).length;
  if (missingTx) gaps.push({ source: 'calls', fromBlock: 0, toBlock: tip, reason: `${missingTx} of the subject's transactions could not be fetched.` });
  const contractTxs = outList.map((h) => ({ h, tx: known.get(h) })).filter(({ tx }) => tx && tx.to && counterparties[getAddress(tx.to)] !== 'eoa' && !same(tx.to, subject));
  const receipts = await rpc.batch<any>(contractTxs.map(({ h }) => ({ method: 'eth_getTransactionReceipt', params: [h] })));
  const tsByHash = new Map<string, number>([...transfers.map((t) => [t.hash.toLowerCase(), t.timestamp] as const), ...recovered.map((x) => [x.tx.hash.toLowerCase(), x.timestamp] as const)]);
  const calls: Call[] = [];
  const subjectReceipts: any[] = [];
  contractTxs.forEach(({ tx, h }, i) => {
    const rc = receipts[i];
    if (rc instanceof RpcError || !rc) { gaps.push({ source: 'calls', fromBlock: num(tx.blockNumber), toBlock: num(tx.blockNumber), reason: `receipt for ${h} could not be fetched` }); return; }
    subjectReceipts.push(rc);
    const input: string = tx.input ?? '0x';
    calls.push({
      hash: h as Hex, blockNumber: num(tx.blockNumber), timestamp: tsByHash.get(h) ?? 0, to: getAddress(tx.to),
      selector: (input.length >= 10 ? input.slice(0, 10).toLowerCase() : '0x') as Hex, value: BigInt(tx.value ?? '0x0').toString(), success: rc.status === '0x1',
    });
  });
  calls.sort((a, b) => a.blockNumber - b.blockNumber);

  opts.onProgress?.('approvals');
  // ── approvals: candidate (token, spender) pairs, each confirmed with a live allowance() ─────────
  const ownerTopic = pad32(subject).toLowerCase();
  const isApproval = (l: any) => l.topics?.length === 3 && l.topics[0] === APPROVAL_TOPIC && l.topics[1].toLowerCase() === ownerTopic; // 4 topics = ERC-721
  let approvalLogsFound: any[] = [];
  let approvalSource: 'logs' | 'receipts';
  const probe = await rpc.call<any[]>('eth_getLogs', [{ fromBlock: '0x0', toBlock: tipHex, topics: [APPROVAL_TOPIC, ownerTopic] }]).then((r) => ({ ok: true as const, r }), (e: Error) => ({ ok: false as const, e }));
  const rangeLimit = !probe.ok ? Number(/up to a (\d+) block range/i.exec(probe.e.message)?.[1] ?? NaN) : NaN;
  if (probe.ok) {
    approvalSource = 'logs';
    approvalLogsFound = probe.r;
  } else if (Number.isFinite(rangeLimit) && rangeLimit < (opts.minLogSpan ?? 10_000)) {
    // Free tier: a full-range log scan would take ~tip/rangeLimit requests. Use the receipts instead.
    approvalSource = 'receipts';
    const pulls = [...new Set(transfers.filter((t) => t.kind === 'erc20' && t.direction === 'out' && !t.initiatedBySubject && BigInt(t.value) > 0n).map((t) => t.hash.toLowerCase()))];
    const pullReceipts = await rpc.batch<any>(pulls.map((h) => ({ method: 'eth_getTransactionReceipt', params: [h] })));
    const failedPulls = pullReceipts.filter((r) => r instanceof RpcError || !r).length;
    if (failedPulls) gaps.push({ source: 'approvals', fromBlock: 0, toBlock: tip, reason: `${failedPulls} token-pull receipt(s) could not be fetched` });
    for (const rc of [...subjectReceipts, ...pullReceipts]) if (rc && !(rc instanceof RpcError)) approvalLogsFound.push(...(rc.logs ?? []).filter(isApproval));
    notes.push(`Approvals found from the subject's own transactions and from token pulls (the provider limits log scans to ${rangeLimit} blocks per request). An allowance granted only by an off-chain permit signature and never used is not found.`);
  } else {
    approvalSource = 'logs';
    const r = await approvalLogs(rpc, subject, tip, opts.minLogSpan ?? 10_000, opts.maxLogCalls ?? 400);
    approvalLogsFound = r.logs;
    gaps.push(...mergeGaps(r.gaps));
  }
  const latest = new Map<string, any>();
  for (const l of approvalLogsFound.filter(isApproval)) {
    const key = `${l.address.toLowerCase()}:${l.topics[2].slice(26).toLowerCase()}`;
    const prev = latest.get(key);
    if (!prev || num(l.blockNumber) >= num(prev.blockNumber)) latest.set(key, l);
  }
  const newAddrs = [...latest.values()].flatMap((l) => [getAddress(l.address), getAddress(`0x${l.topics[2].slice(26)}`)]).filter((a) => !counterparties[a]);
  await classify([...new Set(newAddrs)]);

  const pairs = [...latest.values()];
  const allowances = await rpc.batch<Hex>(pairs.map((l) => ({
    method: 'eth_call', params: [{ to: l.address, data: ALLOWANCE_SELECTOR + ownerTopic.slice(2) + l.topics[2].slice(2) }, tipHex],
  })));
  const blocks = [...new Set(pairs.map((l) => l.blockNumber))];
  const blockTimes = await rpc.batch<any>(blocks.map((b) => ({ method: 'eth_getBlockByNumber', params: [b, false] })));
  const timeOf = new Map(blocks.map((b, i) => { const r = blockTimes[i]; return [b, r && !(r instanceof RpcError) ? num(r.timestamp) : 0]; }));
  const symbols = new Map(transfers.filter((t) => t.token && t.tokenSymbol).map((t) => [t.token!.toLowerCase(), t.tokenSymbol!]));
  const approvals: Approval[] = [];
  pairs.forEach((l, i) => {
    const r = allowances[i];
    if (r instanceof RpcError || !r || r === '0x') { notes.push(`allowance() could not be read for token ${getAddress(l.address)}; not listed.`); return; }
    const value = BigInt(r.slice(0, 66));
    if (value === 0n) return;
    approvals.push({
      token: getAddress(l.address), tokenSymbol: symbols.get(l.address.toLowerCase()), spender: getAddress(`0x${l.topics[2].slice(26)}`),
      allowance: value.toString(), unlimited: value >= UNLIMITED_THRESHOLD,
      lastApprovalBlock: num(l.blockNumber), lastApprovalTime: timeOf.get(l.blockNumber) ?? 0, lastApprovalTx: l.transactionHash,
    });
  });

  async function classify(list: Address[]) {
    const kinds = await rpc.batch<Hex>(list.map((a) => ({ method: 'eth_getCode', params: [a, tipHex] })));
    list.forEach((a, i) => {
      const k = kinds[i];
      if (k instanceof RpcError) { counterparties[a] = 'contract'; notes.push(`Code lookup failed for ${a}; treated as a contract (never a payee).`); }
      else counterparties[a] = kindOf(k as Hex);
    });
  }

  for (const c of calls) if (!counterparties[c.to]) counterparties[c.to] = 'contract';
  const coverage: Coverage = { fromBlock: 0, toBlock: tip, complete: gaps.length === 0, gaps, notes: [...new Set(notes)], approvalSource };
  return {
    subject, subjectKind, network, chainId, provider: 'alchemy', fetchedAt: new Date().toISOString(), tipBlock: tip,
    balanceWei: BigInt(balance).toString(), nonce, transfers, calls, approvals, counterparties, coverage,
  };
}

/**
 * An upper estimate of the JSON-RPC calls a scan makes after its transfers are read: a transaction and a
 * receipt per outbound transaction, a code lookup per counterparty, a receipt per token pull, and for each
 * omitted transaction a binary search over the returned blocks plus a bisection between two of them.
 */
export function estimateCalls(x: { outbound: number; nonce: number; contract: boolean; counterparties: number; pulls: number; tip: number }): number {
  const missing = x.contract ? 0 : Math.max(0, x.nonce - x.outbound);
  const perMissing = Math.ceil(Math.log2(x.outbound + 2)) + Math.ceil(Math.log2(Math.max(2, x.tip / Math.max(1, x.outbound))));
  return 2 * x.outbound + x.counterparties + x.pulls + missing * perMissing + 10;
}

/**
 * Approval logs for `owner` over [0, tip], in chunks. A chunk the provider rejects is split in half until
 * `minSpan`; a chunk that still fails, or any range left when the call budget runs out, becomes a gap.
 */
export async function approvalLogs(rpc: Rpc, owner: Address, tip: number, minSpan: number, maxCalls: number) {
  const logs: any[] = [];
  const gaps: CoverageGap[] = [];
  const stack: [number, number][] = [[0, tip]];
  let calls = 0;
  while (stack.length) {
    const [from, to] = stack.pop()!;
    if (calls >= maxCalls) { gaps.push({ source: 'approvals', fromBlock: from, toBlock: to, reason: `getLogs call budget (${maxCalls}) exhausted` }); continue; }
    calls++;
    try {
      const r = await rpc.call<any[]>('eth_getLogs', [{ fromBlock: hex(from), toBlock: hex(to), topics: [APPROVAL_TOPIC, pad32(owner)] }]);
      logs.push(...r);
    } catch (e) {
      const span = to - from + 1;
      if (span > minSpan) {
        const mid = from + Math.floor(span / 2) - 1;
        stack.push([mid + 1, to], [from, mid]); // lower half processed first
      } else {
        gaps.push({ source: 'approvals', fromBlock: from, toBlock: to, reason: (e as Error).message });
      }
    }
  }
  gaps.sort((a, b) => a.fromBlock - b.fromBlock);
  return { logs, gaps, calls };
}

/** Adjacent or overlapping gaps from the same source and reason, merged for reporting. */
export function mergeGaps(gs: CoverageGap[]): CoverageGap[] {
  const out: CoverageGap[] = [];
  for (const g of [...gs].sort((a, b) => a.fromBlock - b.fromBlock)) {
    const last = out.at(-1);
    if (last && last.source === g.source && last.reason === g.reason && g.fromBlock <= last.toBlock + 1) last.toBlock = Math.max(last.toBlock, g.toBlock);
    else out.push({ ...g });
  }
  return out;
}

/**
 * Locate transactions the subject sent that the transfer index did not return. deficit(b) = nonce after
 * block b − returned transactions up to b; it only grows, and it grows exactly in blocks holding an omitted
 * transaction.
 *
 * Search: read the tip first, then binary-search the returned blocks (checkpoints) for the intervals where the
 * deficit grows, then bisect each interval down to its blocks. Independent halves run concurrently. A history
 * with a handful of omitted transactions costs O(k·log n) reads instead of one per returned block. If the
 * reads ever contradict "only grows" (a provider inconsistency), that stretch falls back to reading every
 * checkpoint in it, which is the original method, so the result never depends on the shortcut.
 */
export async function recoverMissing(rpc: Rpc, subject: Address, returned: Set<string>, outBlocks: number[], tip: number, maxCalls: number) {
  let calls = 0;
  const nonceAt = new Map<number, number>();
  const cum = (b: number) => { let lo = 0, hi = outBlocks.length; while (lo < hi) { const m = (lo + hi) >> 1; if (outBlocks[m]! <= b) lo = m + 1; else hi = m; } return lo; };
  const load = async (bs: number[]) => {
    const need = [...new Set(bs)].filter((b) => b >= 0 && !nonceAt.has(b));
    if (!need.length) return;
    calls += Math.ceil(need.length / rpc.batchSize);
    const r = await rpc.batch<string>(need.map((b) => ({ method: 'eth_getTransactionCount', params: [subject, hex(b)] })));
    need.forEach((b, i) => { const v = r[i]; if (!(v instanceof RpcError) && v) nonceAt.set(b, num(v)); });
  };
  const deficit = (b: number) => (b < 0 ? 0 : (nonceAt.get(b) ?? NaN) - cum(b));
  const cps = [...new Set([...outBlocks, tip])].sort((a, b) => a - b);
  const at = (i: number) => (i < 0 ? -1 : cps[i]!);
  const blocks: { block: number; k: number }[] = [];
  let unresolved = 0;

  const bisect = async (lo: number, hi: number, dl: number, dh: number): Promise<void> => {
    if (!(dh > dl)) return;
    if (lo === hi) { blocks.push({ block: lo, k: dh - dl }); return; }
    if (calls >= maxCalls) { unresolved += dh - dl; return; }
    const mid = Math.floor((lo + hi) / 2);
    calls++;
    await load([mid]);
    const dm = deficit(mid);
    if (!Number.isFinite(dm)) { unresolved += dh - dl; return; }
    await Promise.all([bisect(lo, mid, dl, dm), bisect(mid + 1, hi, dm, dh)]);
  };
  /** The original method, for checkpoints i..j: read every one, bisect each interval where the deficit grows. */
  const linear = async (i: number, j: number) => {
    const idx = Array.from({ length: j - i }, (_, k) => i + 1 + k);
    await load(idx.map(at));
    const intervals: [number, number, number, number][] = [];
    let prev = at(i);
    for (const k of idx) { const c = at(k); if (deficit(c) > deficit(prev)) intervals.push([prev + 1, c, deficit(prev), deficit(c)]); prev = c; }
    await Promise.all(intervals.map(([lo, hi, dl, dh]) => {
      if (!Number.isFinite(dl) || !Number.isFinite(dh)) { unresolved += Math.max(0, (Number.isFinite(dh) ? dh : 0) - (Number.isFinite(dl) ? dl : 0)); return null; }
      return bisect(lo, hi, dl, dh);
    }));
  };
  /** Checkpoints i < j with deficit(i) = di < deficit(j) = dj: find where between them it grows. */
  const seg = async (i: number, j: number, di: number, dj: number): Promise<void> => {
    if (j === i + 1) return bisect(at(i) + 1, at(j), di, dj);
    const m = (i + j) >> 1;
    await load([at(m)]);
    const dm = deficit(at(m));
    if (!Number.isFinite(dm) || dm < di || dm > dj) return linear(i, j);
    await Promise.all([dm > di ? seg(i, m, di, dm) : null, dj > dm ? seg(m, j, dm, dj) : null]);
  };

  await load([tip]);
  const dTip = deficit(tip);
  if (!Number.isFinite(dTip) || dTip < 0) await linear(-1, cps.length - 1);
  else if (dTip > 0) await seg(-1, cps.length - 1, 0, dTip);

  blocks.sort((a, b) => a.block - b.block);
  const found: { tx: any; timestamp: number }[] = [];
  let authorizations = 0;
  const full = await rpc.batch<any>(blocks.map((b) => ({ method: 'eth_getBlockByNumber', params: [hex(b.block), true] })));
  blocks.forEach((b, i) => {
    const blk = full[i];
    if (!blk || blk instanceof RpcError) { unresolved += b.k; return; }
    const mine = (blk.transactions ?? []).filter((t: any) => same(t.from, subject) && !returned.has(t.hash.toLowerCase()));
    for (const t of mine.slice(0, b.k)) found.push({ tx: t, timestamp: num(blk.timestamp) });
    const rest = b.k - Math.min(mine.length, b.k);
    if (rest > 0 && (blk.transactions ?? []).some((t: any) => t.type === '0x4')) authorizations += rest;
    else unresolved += rest;
  });
  return { found, unresolved, authorizations, calls };
}

export function kindOf(code: Hex | null | undefined): AccountKind {
  if (!code || code === '0x') return 'eoa';
  if (code.toLowerCase().startsWith('0xef0100') && code.length === 48) return 'delegated-eoa';
  return 'contract';
}

/**
 * A history's fingerprint, for caching: the subject's nonce and the block of its latest outbound and inbound
 * transfer. Any transaction the subject sends (approvals and reverted ones included) moves the nonce; any
 * transfer in either direction (tokens pulled by a spender included) moves a latest block. Same fingerprint,
 * same history. Four cheap calls in one round trip; no getLogs (free tiers cap its range).
 */
export async function historyFingerprint(subjectIn: string, network: NetworkKey, opts: ReadOptions): Promise<{ fingerprint: string; tip: number }> {
  if (!Object.hasOwn(NETWORKS, network)) throw new Error(`unknown network ${String(network).slice(0, 40)}`);
  const subject = getAddress(subjectIn);
  const rpc = new Rpc({ url: opts.url ?? alchemyUrl(network, opts.apiKey), fetch: opts.fetch, ...opts.rpc });
  const last = (dir: string) => ({ method: 'alchemy_getAssetTransfers', params: [{ fromBlock: '0x0', toBlock: 'latest', [dir]: subject, category: ['external', 'erc20'], excludeZeroValue: false, maxCount: '0x1', order: 'desc' }] });
  const r = await rpc.batch<any>([{ method: 'eth_blockNumber', params: [] }, { method: 'eth_getTransactionCount', params: [subject, 'latest'] }, last('fromAddress'), last('toAddress')]);
  for (const v of r) if (v instanceof RpcError || v == null) throw v instanceof RpcError ? v : new RpcError('empty response');
  const [tip, nonce, out, inb] = r as [string, string, any, any];
  const blk = (x: any) => (x.transfers?.[0]?.blockNum ? num(x.transfers[0].blockNum) : -1);
  return { fingerprint: `${num(nonce)}:${blk(out)}:${blk(inb)}`, tip: num(tip) };
}

