import { toFunctionSelector } from 'viem';

/**
 * Niyam's payee pseudo-selector (docs/ENFORCEMENT_FINDINGS.md, option a′).
 * Native ETH is paid through this registered selector, with each approved payee EOA
 * whitelisted as a target under it, so a look-alike reverts
 * `TargetNotWhitelisted(lookalike, niyamPay)`. NATIVE_TRANSFER_SELECTOR is never granted:
 * its destinations are open by design in 2.0.0.
 */
export const NIYAM_PAY_SIGNATURE = 'niyamPay()' as const;
export const NIYAM_PAY_SELECTOR = toFunctionSelector(NIYAM_PAY_SIGNATURE);

/** Selectors no role may ever hold on a Niyam account (ENFORCEMENT_FINDINGS Q1 corollary, Q2 step 5). */
export const FORBIDDEN_SELECTORS = {
  NATIVE_TRANSFER: '0xd8cb519d',
  ERC20_TRANSFER: '0xa9059cbb',
  ERC20_APPROVE: '0x095ea7b3',
} as const;

/** Day 2 (ARCHITECTURE §12): rulebook → guard config batch + role batch, with a round-trip test. */
export function encodeRulebook(): never {
  throw new Error('encoder: not implemented yet (Day 2)');
}
