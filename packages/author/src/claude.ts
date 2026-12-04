/**
 * The only two things the model does (ARCHITECTURE §9: "evidence counts are computed, not generated"):
 *   1. a one-sentence `rationale` per rule, and
 *   2. a label for each of the most active counterparties: exchange, dex-router, bridge, individual, unknown.
 *
 * The model never produces a number: any sentence containing a digit is rejected and the template is kept.
 * Token names and symbols are never sent; they are attacker-controlled (spoof tokens) and could steer the
 * output. With no credentials the rulebook is returned unchanged (templates, no labels), so a scan still works.
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { allRules } from './author';
import { COUNTERPARTY_LABELS, type CounterpartyLabel, type Rulebook } from './types';

export const RATIONALE_MODEL = 'claude-sonnet-5-5';
const MAX_LABELLED = 40;

const Output = z.object({
  rationales: z.array(z.object({ id: z.string(), sentence: z.string() })),
  labels: z.array(z.object({ address: z.string(), label: z.enum(COUNTERPARTY_LABELS) })),
});

const SYSTEM = `You help a person review a proposed rulebook for their own crypto account. The rulebook was computed from their on-chain history; every count, date and amount is already shown to them beside your words.

Task 1: for each rule, write ONE plain-English sentence (at most 30 words) saying why the rule is or is not proposed, based only on the fields given. Write no digits and no numbers in any form, no addresses, no URLs, and no advice beyond the rule. If a rule has reasons, the sentence must reflect them.

Task 2: label each counterparty as exchange, dex-router, bridge, individual, or unknown. Use what you know about well-known contract addresses on this chain and the interaction pattern given. An EOA is never a dex-router or bridge. If you are not confident, answer unknown.`;

export interface EnrichOptions {
  /** Defaults to ANTHROPIC_API_KEY / an `ant auth login` profile via the SDK's own resolution. */
  client?: Anthropic;
  apiKey?: string;
  model?: string;
}

export function hasModelCredentials(opts: EnrichOptions = {}): boolean {
  return !!(opts.client || opts.apiKey || process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

export async function enrichWithModel(rb: Rulebook, opts: EnrichOptions = {}): Promise<Rulebook> {
  if (!hasModelCredentials(opts)) return { ...rb, model: { used: false, note: 'No ANTHROPIC_API_KEY: rationales are templates and counterparties are unlabelled.' } };
  const client = opts.client ?? new Anthropic(opts.apiKey ? { apiKey: opts.apiKey } : {});
  const model = opts.model ?? RATIONALE_MODEL;

  const rules = allRules(rb);
  const cps = rb.counterparties.slice(0, MAX_LABELLED);
  const input = {
    chain: rb.network,
    rules: rules.map((r) => ({
      id: r.id, kind: r.kind, subjectKind: r.subjectKind, selector: r.selector, confidence: r.confidence, proposedByDefault: r.included,
      occurrences: r.evidence.occurrences, lastSeen: r.evidence.lastSeen ? new Date(r.evidence.lastSeen * 1000).toISOString().slice(0, 10) : undefined,
      reasons: r.reasons,
    })),
    counterparties: cps.map((c) => ({ address: c.address, kind: c.kind, interactions: c.interactions, roles: c.roles })),
  };

  let parsed: z.infer<typeof Output> | null = null;
  try {
    const res = await client.beta.messages.parse({
      model,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: betaZodOutputFormat(Output) },
      system: SYSTEM,
      messages: [{ role: 'user', content: `Rulebook data (JSON):\n${JSON.stringify(input)}` }],
    });
    if (res.stop_reason === 'refusal') return { ...rb, model: { used: false, model, note: 'The model declined; template rationales kept.' } };
    parsed = res.parsed_output ?? null;
  } catch (e) {
    return { ...rb, model: { used: false, model, note: `Model call failed (${e instanceof Error ? e.message.split('\n')[0] : String(e)}); template rationales kept.` } };
  }
  if (!parsed) return { ...rb, model: { used: false, model, note: 'Model output did not parse; template rationales kept.' } };

  const byId = new Map(parsed.rationales.map((r) => [r.id, r.sentence.trim()]));
  let accepted = 0, rejected = 0;
  const fix = <T extends { id: string; rationale: string; rationaleSource: 'template' | 'model' }>(r: T): T => {
    const s = byId.get(r.id);
    if (s && isAcceptableSentence(s)) { accepted++; return { ...r, rationale: s, rationaleSource: 'model' }; }
    if (s) rejected++;
    return r;
  };
  const sent = new Set(cps.map((c) => c.address.toLowerCase()));
  const labels = new Map<string, CounterpartyLabel>();
  for (const l of parsed.labels) {
    const a = l.address.toLowerCase();
    if (!sent.has(a)) continue; // never accept an address the model was not given
    const kind = cps.find((c) => c.address.toLowerCase() === a)?.kind;
    labels.set(a, kind === 'eoa' && (l.label === 'dex-router' || l.label === 'bridge') ? 'unknown' : l.label);
  }
  return {
    ...rb,
    payees: rb.payees.map(fix), targets: rb.targets.map(fix), advisory: rb.advisory.map(fix), revokes: rb.revokes.map(fix),
    counterparties: rb.counterparties.map((c) => ({ ...c, label: labels.get(c.address.toLowerCase()) })),
    model: { used: true, model, note: `${accepted} rationale(s) written by the model${rejected ? `, ${rejected} rejected (contained a digit or link) and replaced by templates` : ''}; ${labels.size} counterparties labelled.` },
  };
}

/** One sentence, no digits, no links, no addresses, bounded length. */
export function isAcceptableSentence(s: string): boolean {
  return s.length > 0 && s.length <= 240 && !/\d/.test(s) && !/https?:|www\.|0x/i.test(s) && !/[\r\n]/.test(s);
}
