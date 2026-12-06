/**
 * Data for the web app's /proof page and the home page's "Proven on-chain" strip: apps/web/app/proof-data.json.
 *
 *   pnpm proof-data           rewrite the file from the committed evidence
 *   pnpm proof-data --check   exit 1 if the committed file differs from what the evidence produces now
 *
 * Nothing here is typed by hand. Sources:
 *  - the on-chain proof run that docs/ENFORCEMENT_FINDINGS.md §7 cites (docs/onchain/proof-84532-*.json);
 *  - the newest Base Sepolia provisioning run that started both clocks (the same rule as scripts/demo.ts);
 *  - every cancel run (docs/onchain/cancel-84532-*.json, `pnpm demo cancel --record`);
 *  - every clock approval (docs/onchain/clock-84532-*.json, `pnpm demo beat3b|beat3c --record`);
 *  - the newest complete agent proof (docs/onchain/agent-proof-84532-*.json, `pnpm agent-proof -- --record`) and its
 *    approval, once recorded (docs/onchain/agent-approve-84532-*.json, `pnpm agent-proof approve -- --record`);
 *  - the "Who holds what" table in README.md, copied cell for cell;
 *  - every browser-wallet provisioning run (docs/onchain/browser-provision-84532-*.json, ENFORCEMENT_FINDINGS §9), oldest first;
 *  - the newest poisoning survey (docs/survey/poisoning-*.json, not the .full file): subjects and those with a look-alike pair.
 * Full addresses stay in the data; the page truncates them when it renders.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const OUT = 'apps/web/app/proof-data.json';
const DIR = 'docs/onchain';
const read = (f: string) => JSON.parse(readFileSync(`${DIR}/${f}`, 'utf8'));
const files = readdirSync(DIR).sort();

// ── sources ───────────────────────────────────────────────────────────────────────────────────────
const findings = readFileSync('docs/ENFORCEMENT_FINDINGS.md', 'utf8');
const proofFile = findings.match(/onchain\/(proof-84532-[^)\s`]+\.json)/)?.[1];
if (!proofFile) throw new Error('ENFORCEMENT_FINDINGS.md does not cite a proof-84532 evidence file.');
const proof = read(proofFile);
const provFile = files.filter((f) => f.startsWith('provision-84532-')).reverse().find((f) => { const j = read(f); return j.clocks?.vaultPayment && j.clocks?.guardianRecovery; });
if (!provFile) throw new Error('No Base Sepolia provisioning evidence with both clocks.');
const prov = read(provFile);
const cancelFiles = files.filter((f) => f.startsWith('cancel-84532-'));
const clockFiles = files.filter((f) => f.startsWith('clock-84532-'));
const agentFile = files.filter((f) => f.startsWith('agent-proof-84532-')).reverse().find((f) => { const j = read(f); return !j.stoppedReason && j.a1 && j.steps.every((x: any) => x.verdict === 'PASS'); });
if (!agentFile) throw new Error('No complete agent-proof evidence (docs/onchain/agent-proof-84532-*.json).');
const agentRun = read(agentFile);
// oldest first by the first step's time (file names on one day do not sort by time)
const browserRuns = files.filter((f) => f.startsWith('browser-provision-84532-')).map((file) => ({ file, ...read(file) }))
  .sort((a, b) => String(a.steps[0].at).localeCompare(String(b.steps[0].at)));
// the wallet that signed: the evidence's own field, else its owner description ("browser wallet (MetaMask); …")
const walletOf = (r: any): string => r.wallet ?? /\(([^)]+)\)/.exec(r.roles.owner.kind)?.[1] ?? 'browser wallet';
// the first run's accounts prefill /provision's wallet-free read-back
const browser = browserRuns[0];
const browserFile = browser?.file;
const surveyFile = readdirSync('docs/survey').filter((f) => /^poisoning-[\d-]+\.json$/.test(f)).sort().reverse()[0];
if (!surveyFile) throw new Error('No docs/survey/poisoning-*.json.');
const survey = JSON.parse(readFileSync(`docs/survey/${surveyFile}`, 'utf8')).summary;
const agentApproveFile = files.filter((f) => f.startsWith('agent-approve-84532-')).reverse().find((f) => read(f).a8?.txId === agentRun.a1.txId);

type Step = { id: string; title: string; sender: string; expected: string; actual: string; verdict: string; link?: string; notes?: string[] };
const steps: Step[] = proof.steps;
const step = (id: string) => { const s = steps.find((x) => x.id === id); if (!s) throw new Error(`proof step ${id} missing`); return s; };

type Row = { id: string; what: string; who: string; expected: string; actual: string; ok: boolean; link?: string; source: string };
const fromStep = (s: Step): Row => ({ id: s.id, what: s.title.replace(/^BYPASS: /, ''), who: s.sender, expected: s.expected, actual: s.actual, ok: s.verdict === 'PASS', link: s.link, source: proofFile });

// ── groups ────────────────────────────────────────────────────────────────────────────────────────
const pay = prov.steps.find((s: any) => s.id === '4-pay');
const allowed: Row[] = [
  { id: 'spend-pay', what: `Spend account: ${pay.title.replace(/^Spend: allowed /, '')}`, who: 'OWNER signs, Spend broadcaster submits', expected: 'success; record COMPLETED', actual: `${pay.detail} (${prov.payment.status})`, ok: pay.verdict === 'PASS', link: pay.link, source: provFile },
  fromStep(step('3a')),
];
const bypass = steps.filter((s) => s.id === '3c' || /^3d-\d+$/.test(s.id)).map(fromStep);
const rules = ['3g', '3h-1', '3h-2', '3h-3', '3i-1', '3i-2', '3g-i', '3-two-key'].map((id) => fromStep(step(id)));
const guardian = ['3e-1', '3e-2'].map((id) => fromStep(step(id)));
const cancel: Row[] = cancelFiles.flatMap((f) => {
  const c = read(f);
  return [
    { id: `cancel-${c.txId}-request`, what: `Vault: new time-locked niyamPay request → ${c.payee}, ${Number(c.valueWei) / 1e18} ETH`, who: c.by, expected: 'record PENDING, releaseTime one day later', actual: `txId ${c.txId} ${c.request.status}, release ${new Date(Number(c.request.releaseTime) * 1000).toISOString().replace('.000Z', 'Z')}`, ok: c.request.status === 'PENDING', link: c.request.link, source: f },
    { id: `cancel-${c.txId}`, what: `Cancel txId ${c.txId} before release`, who: c.by, expected: 'record CANCELLED, nothing moves; clocks unchanged', actual: `txId ${c.txId} ${c.cancel.status}; clocks ${Object.entries(c.clocksUnchanged).map(([k, v]) => `${k} ${v}`).join(', ')}`, ok: c.cancel.status === 'CANCELLED', link: c.cancel.link, source: f },
  ];
});
const setupIds = new Set([...allowed, ...bypass, ...rules, ...guardian].map((r) => r.id).concat('3b'));
const other = steps.filter((s) => !setupIds.has(s.id)).map(fromStep);

const approvals = clockFiles.map((f) => ({ ...read(f), source: f }));
const clocks = ([['1', 'vaultPayment', 'Vault payment: time-locked niyamPay to the listed payee'], ['2', 'guardianRecovery', 'Guardian recovery: ownership of the Vault to the guardian']] as const).map(([n, k, what]) => {
  const c = prov.clocks[k];
  const a = approvals.find((x) => String(x.txId) === String(c.txId));
  return { clock: Number(n), txId: c.txId, what, releaseTime: Number(c.releaseTime), requestLink: c.link, approveBy: c.approveBy, approval: a ? { status: a.status, link: a.link, by: a.by, at: a.at } : null, source: provFile };
});

const groups = [
  { id: 'allowed', title: 'Allowed', note: 'A listed payee, an owner signature: the payment goes through.', rows: allowed },
  { id: 'refused', title: 'Refused: the look-alike', note: 'Same owner, valid signature, one character off. The account reverts.', rows: [fromStep(step('3b'))] },
  { id: 'bypass', title: 'Bypass attempts: all refused', note: 'Every other route for ETH to leave the account.', rows: bypass },
  { id: 'rules', title: 'Who can change the rules', note: 'One key acting alone tries to add the look-alike to the rulebook.', rows: rules },
  { id: 'guardian', title: 'Guardian', note: 'The guardian can recover the account, never spend from it.', rows: guardian },
  { id: 'cancel', title: 'Cancelled before release', note: 'Review before settle: a time-locked Vault payment is cancelled before release.', rows: cancel },
  { id: 'other', title: 'Setup and other findings', note: 'Mint, funding, batches, read-backs, and the contract-payee finding (outer tx succeeds, record FAILED, nothing moves).', rows: other },
];

// ── a governed agent: requester-only role (ENFORCEMENT_FINDINGS §10) ─────────────────────────────────
const agentRow = (x: any): Row => ({ id: x.id, what: x.title, who: x.sender, expected: x.expected, actual: x.actual, ok: x.verdict === 'PASS', link: x.link, source: agentFile });
const agentApproval = agentApproveFile ? read(agentApproveFile).a8 : null;
const agent = {
  source: agentFile,
  account: agentRun.account,
  agent: agentRun.roles.AGENT,
  role: agentRun.roles.agentRole,
  setup: agentRun.steps.filter((x: any) => /^S\d/.test(x.id)).map(agentRow),
  rows: agentRun.steps.filter((x: any) => /^A\d/.test(x.id) && x.link).map(agentRow),
  clock: { txId: agentRun.a1.txId, releaseTime: Number(agentRun.a1.releaseTime), requestLink: agentRun.a1.link, approval: agentApproval ? { status: agentApproval.status, link: agentApproval.link, by: 'OWNER' } : null },
};

// ── who holds what: the README table, cell for cell ──────────────────────────────────────────────
const readme = readFileSync('README.md', 'utf8').replace(/\r\n/g, '\n');
const sec = readme.split('\n## Who holds what\n')[1]?.split('\n## ')[0];
if (!sec) throw new Error('README.md has no "## Who holds what" section.');
const tableLines = sec.split('\n').filter((l) => l.startsWith('|'));
const cells = (l: string) => l.slice(1, -1).split(' | ').map((c) => c.trim());
const whoHeader = cells(tableLines[0]!);
const whoRows = tableLines.slice(2).map(cells);
const whoNote = sec.split('\n\n').find((p) => p.startsWith('The **Vault broadcaster stays human.**'))?.replace(/\n/g, ' ') ?? '';

// ── home strip ────────────────────────────────────────────────────────────────────────────────────
const refused = step('3b');
const ruleTries = rules.filter((r) => r.link);
const hero = {
  allowed: { title: 'Allowed: niyamPay to a listed payee', result: `${pay.detail}`, link: pay.link },
  refused: { title: 'Refused: niyamPay to a one-character look-alike', result: refused.actual.replace(/^reverted: /, ''), sender: refused.sender, link: refused.link },
  rules: { title: 'No single key can change the rules', result: `${ruleTries.filter((r) => r.ok && /^reverted/.test(r.actual)).length} of ${ruleTries.length} one-key attempts reverted: owner alone, broadcaster alone, guardian`, link: '/proof#rules' },
};

// ── every recorded on-chain run, and the totals the home stats and the /proof headline show ──────────────────
// A refusal is a step that passed because the account reverted it: in the proof run, every group but the setup
// notes (the same rule as the /proof step chips); in the agent proof, its PASS steps that reverted.
const reverted = (actual: string) => /^reverted/.test(actual);
const runs = [
  { id: 'proof', name: 'the proof run', at: proof.startedAt as string, file: proofFile, steps: steps.length, failed: steps.filter((s) => s.verdict === 'FAIL').length,
    refused: groups.filter((g) => g.id !== 'other').flatMap((g) => g.rows).filter((r) => r.source === proofFile && r.ok && reverted(r.actual)).length },
  { id: 'agent', name: 'the run with your agent', at: agentRun.startedAt as string, file: agentFile, steps: agentRun.steps.length, failed: agentRun.steps.filter((s: Step) => s.verdict === 'FAIL').length,
    refused: agentRun.steps.filter((s: Step) => s.verdict === 'PASS' && reverted(s.actual)).length },
  ...browserRuns.map((b, i) => ({ id: `browser-${i + 1}`, name: `the browser-wallet run, ${walletOf(b)}`, at: b.steps[0].at as string, file: b.file, steps: b.steps.length,
    failed: b.steps.filter((s: Step) => s.verdict === 'FAIL').length, refused: b.steps.filter((s: Step) => s.verdict === 'PASS' && reverted(s.actual ?? '')).length })),
];
const totals = { runs: runs.length, steps: runs.reduce((n, r) => n + r.steps, 0), failed: runs.reduce((n, r) => n + r.failed, 0), refused: runs.reduce((n, r) => n + r.refused, 0) };

const data = {
  sources: [proofFile, provFile, ...cancelFiles, ...clockFiles, agentFile, ...(agentApproveFile ? [agentApproveFile] : []), 'README.md#who-holds-what', ...browserRuns.map((b) => b.file), `docs/survey/${surveyFile}`],
  runs,
  totals,
  run: { at: proof.startedAt, packages: proof.packages, network: proof.network, steps: steps.length, failed: steps.filter((s) => s.verdict === 'FAIL').length },
  proofAccount: { address: proof.addresses.account, link: proof.addresses.accountLink, roles: { OWNER: proof.addresses.OWNER, BROADCASTER: proof.addresses.BROADCASTER, GUARDIAN: proof.addresses.GUARDIAN }, payee: proof.addresses.payee, lookalike: proof.addresses.lookalike },
  accounts: {
    vault: { address: prov.vault.address, link: prov.vault.link, mintLink: prov.vault.mintLink, payees: prov.vault.payees.length },
    spend: { address: prov.spend.address, link: prov.spend.link, mintLink: prov.spend.mintLink, payees: prov.spend.payees.length },
  },
  roles: prov.roles,
  who: { header: whoHeader, rows: whoRows, note: whoNote },
  hero,
  groups,
  clocks,
  agent,
  // the accounts minted from a browser wallet (§9), prefilled in /provision's wallet-free read-back
  browserRun: browser ? { file: browserFile, at: browser.steps[0].at as string, owner: browser.roles.owner.address as string,
    vault: browser.accounts.vault, spend: browser.accounts.spend, payees: browser.readBack.expectedPayees as string[] } : null,
  survey: { file: `docs/survey/${surveyFile.replace(/\.json$/, '.md')}`, subjects: survey.subjects as number, withLookalikePair: survey.withHighPair as number },
};
const text = JSON.stringify(data, null, 1) + '\n';

if (process.argv.includes('--check')) {
  const same = readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') === text;
  console.log(same ? `${OUT} is current.` : `${OUT} is stale: run \`pnpm proof-data\`.`);
  process.exit(same ? 0 : 1);
}
writeFileSync(OUT, text);
console.log(`wrote ${OUT}: ${groups.map((g) => `${g.id} ${g.rows.length}`).join(', ')}, clocks ${clocks.length}, agent ${agent.rows.length}; from ${data.sources.join(', ')}`);
