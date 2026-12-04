export {
  NIYAM_PAY_SIGNATURE, NIYAM_PAY_SELECTOR, NIYAM_PAY_OPERATION, ROLES, PROFILES, FORBIDDEN_SELECTORS, SYSTEM_SELECTORS,
  TX_ACTION_NAMES, GAS, short, type Profile,
} from './constants';
export { KNOWN_SIGNATURES, signatureOf, nameOf } from './signatures';
export { encodeRulebook, operationNameOf, encodeActions, EncodeRefused, type EncodeOptions, type Encoded, type EncodedBatch, type AccountState, type NotEncodable } from './encode';
export { reviewBatches, type Review, type ReviewBatch, type ReviewItem } from './review';

/** The line the review screen must show, verbatim, whenever it offers batches. */
export const NOT_GRANTED_LINE =
  'Not granted to any role: native ETH transfer, token transfer/transferFrom/approve. This is what makes the whitelist unbypassable.';

/** Shown beside every ticked contract target, and over a batch that contains one: what the whitelist does not check about a call it allows. */
export const TARGET_CAVEAT =
  'A call to an allowed contract can carry ETH from the account. The whitelist checks the contract and the function, not what the contract does next: a router can send swap output to any recipient named inside the call.';
