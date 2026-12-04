import { keccak256, toBytes, toFunctionSelector, type Hex } from 'viem';
import {
  TxAction,
  GuardConfigActionType,
  RoleConfigActionType,
  GUARD_CONTROLLER_FUNCTION_SELECTORS as GC,
  GUARD_CONTROLLER_OPERATION_TYPES as GC_OPS,
  RUNTIME_RBAC_FUNCTION_SELECTORS as RBAC,
  RUNTIME_RBAC_OPERATION_TYPES as RBAC_OPS,
  SECURITY_FUNCTION_SELECTORS as SO,
} from '@bloxchain/sdk';

export { TxAction, GuardConfigActionType, RoleConfigActionType, GC, GC_OPS, RBAC, RBAC_OPS, SO };

/**
 * Niyam's payee pseudo-selector (docs/ENFORCEMENT_FINDINGS.md, option a′). Native ETH is paid through it, with
 * each approved payee EOA whitelisted as a target, so a look-alike reverts TargetNotWhitelisted(lookalike, niyamPay).
 */
export const NIYAM_PAY_SIGNATURE = 'niyamPay()' as const;
export const NIYAM_PAY_SELECTOR = toFunctionSelector(NIYAM_PAY_SIGNATURE);
export const NIYAM_PAY_OPERATION = 'NIYAM_PAY' as const;

/**
 * Role hashes, computed here as in scripts/onchain-proof.ts. @bloxchain/sdk 2.0.2's exported `ROLES` is
 * double-encoded (hex of a hex string) and matches no role on-chain; see FEEDBACK.md.
 */
export const ROLES = {
  OWNER: keccak256(toBytes('OWNER_ROLE')),
  BROADCASTER: keccak256(toBytes('BROADCASTER_ROLE')),
  RECOVERY: keccak256(toBytes('RECOVERY_ROLE')),
} as const;
export type RoleName = keyof typeof ROLES;

export type Profile = 'vault' | 'spend';
const bit = (...xs: number[]) => xs.reduce((m, x) => m | (1 << x), 0);

/**
 * The only grants Niyam encodes, per account. Read from the 2.0.0 source, not assumed:
 *
 * Spend (signed path, no wait): requestAndApproveExecution checks the signer for SIGN_META_REQUEST_AND_APPROVE and
 * the submitter for EXECUTE_META_REQUEST_AND_APPROVE, on both the handler and niyamPay. The default definitions
 * already give OWNER and BROADCASTER those bits on the handler; Niyam adds them on niyamPay (proven on-chain, 2b).
 *
 * Vault (time-delay path): EngineBlox.txRequest / txDelayedApproval / txCancellation (:347, :477, :498) each call
 * _validateExecutionAndHandlerPermissions(msg.sender, niyamPay, handler, EXECUTE_TIME_DELAY_{REQUEST,APPROVE,CANCEL}).
 * GuardControllerDefinitions.sol:376-405 already gives OWNER exactly those bits on executeWithTimeLock,
 * approveTimeLockExecution and cancelTimeLockExecution (non-strict handler schemas, :160-193). So the Vault needs one
 * grant: OWNER, all three, on niyamPay. The approver after releaseTime is OWNER: no other role holds the approve
 * handler. No broadcaster grant: a Vault payment is never on the signed path.
 *
 * Guardian recovery needs nothing: transferOwnershipRequest checks msg.sender == recovery, and
 * SecureOwnableDefinitions.sol:740-760 gives RECOVERY_ROLE request, approve and cancel by default.
 */
export const PROFILES: Record<Profile, { supported: number[]; grants: Partial<Record<'OWNER' | 'BROADCASTER', number>>; targets: boolean }> = {
  spend: {
    supported: [TxAction.SIGN_META_REQUEST_AND_APPROVE, TxAction.EXECUTE_META_REQUEST_AND_APPROVE],
    grants: { OWNER: bit(TxAction.SIGN_META_REQUEST_AND_APPROVE), BROADCASTER: bit(TxAction.EXECUTE_META_REQUEST_AND_APPROVE) },
    targets: true,
  },
  vault: {
    supported: [TxAction.EXECUTE_TIME_DELAY_REQUEST, TxAction.EXECUTE_TIME_DELAY_APPROVE, TxAction.EXECUTE_TIME_DELAY_CANCEL],
    grants: { OWNER: bit(TxAction.EXECUTE_TIME_DELAY_REQUEST, TxAction.EXECUTE_TIME_DELAY_APPROVE, TxAction.EXECUTE_TIME_DELAY_CANCEL) },
    targets: false,
  },
};
export const TX_ACTION_NAMES: Record<number, string> = Object.fromEntries(
  Object.entries(TxAction).map(([k, v]) => [v as number, k]),
);

/**
 * Selectors no role may ever hold on a Niyam account (§5.3, §8 invariant 9). The guard does not read an ERC-20
 * recipient or spender, so granting any of these would open a path around the whitelist.
 */
export const FORBIDDEN_SELECTORS: Record<string, string> = {
  [GC.NATIVE_TRANSFER_SELECTOR.toLowerCase()]: 'native ETH transfer (NATIVE_TRANSFER_SELECTOR)',
  [toFunctionSelector('transfer(address,uint256)')]: 'token transfer(address,uint256)',
  [toFunctionSelector('transferFrom(address,address,uint256)')]: 'token transferFrom(address,address,uint256)',
  [toFunctionSelector('approve(address,uint256)')]: 'token approve(address,uint256)',
  [toFunctionSelector('increaseAllowance(address,uint256)')]: 'token increaseAllowance(address,uint256)',
  [toFunctionSelector('permit(address,address,uint256,uint256,uint8,bytes32,bytes32)')]: 'token permit(...)',
  [toFunctionSelector('setApprovalForAll(address,bool)')]: 'setApprovalForAll(address,bool)',
  [toFunctionSelector('approve(address,address,uint160,uint48)')]: 'Permit2 approve(address,address,uint160,uint48)',
};

/**
 * The account's own system selectors. A grant on one of these would hand a role a piece of the account's
 * governance (config batches, recovery, ownership, time lock): what §8 invariant 8 calls a gate. Never encoded.
 */
export const SYSTEM_SELECTORS: Record<string, string> = Object.fromEntries(
  [...Object.entries(GC), ...Object.entries(RBAC), ...Object.entries(SO)]
    .filter(([name]) => name !== 'NATIVE_TRANSFER_SELECTOR')
    .map(([name, sel]) => [String(sel).toLowerCase(), name]),
);

/**
 * Gas. Payments forward GAS_INNER_CALL to the payee; config batches get their own, larger inner limit
 * (scripts/onchain-proof.ts GAS.innerConfig = 1.5M, enough for 2a: REGISTER + one whitelist).
 * Per-action costs are measured from the proof run on Base Sepolia (docs/onchain, 2026-12-04):
 * 2a REGISTER+WHITELIST 1,257,231 gas; 3f-1 one WHITELIST 613,487; 2b two grants 1,216,205.
 */
export const GAS = {
  innerCall: 60_000n,
  innerConfigFloor: 1_500_000n,
  /** Inner gas is sized as 1.5 × the estimate below, never under the floor. */
  margin: 3n, // numerator over 2
  perAction: { register: 650_000n, whitelist: 120_000n, grant: 360_000n } as Record<string, bigint>,
  /** Inner overhead per batch. The measured figures above are outer gas, which also pays signature checks and
   *  record creation, so 200k + REGISTER + WHITELIST ≈ 0.97M, × 1.5 ≈ 1.46M: inside the 1.5M that 2a used. */
  base: 200_000n,
  /** Outer transaction gas = inner + this (signature checks, record creation). */
  outerOverhead: 800_000n,
  /** A batch whose estimate exceeds this is split. */
  maxEstimate: 9_000_000n,
};

export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
export const lc = (s: string) => s.toLowerCase();
export type { Hex };
