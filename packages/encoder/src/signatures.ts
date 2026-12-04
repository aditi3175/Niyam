import { toFunctionSelector, type Hex } from 'viem';

/**
 * Canonical signatures for selectors Niyam can register as targets. REGISTER_FUNCTION takes a signature string
 * and the account checks that it hashes to the selector, so a target whose 4-byte selector has no known
 * signature cannot be encoded: it is listed as "not encodable", never guessed.
 *
 * The map is keyed by the selector computed from each signature, so an entry can never claim a selector its
 * signature does not hash to.
 */
const SIGNATURES = [
  // Uniswap Universal Router
  'execute(bytes,bytes[],uint256)',
  'execute(bytes,bytes[])',
  // Uniswap V3 SwapRouter02 / SwapRouter
  'exactInputSingle((address,address,uint24,address,uint256,uint256,uint160))',
  'exactInput((bytes,address,uint256,uint256))',
  'exactOutputSingle((address,address,uint24,address,uint256,uint256,uint160))',
  'exactOutput((bytes,address,uint256,uint256))',
  'exactInputSingle((address,address,uint24,address,uint256,uint256,uint256,uint160))',
  'multicall(bytes[])',
  'multicall(uint256,bytes[])',
  'multicall(bytes32,bytes[])',
  'refundETH()',
  'unwrapWETH9(uint256,address)',
  // Uniswap V3 NonfungiblePositionManager and factory
  'mint((address,address,uint24,int24,int24,uint256,uint256,uint256,uint256,address,uint256))',
  'increaseLiquidity((uint256,uint256,uint256,uint256,uint256,uint256))',
  'decreaseLiquidity((uint256,uint128,uint256,uint256,uint256))',
  'collect((uint256,address,uint128,uint128))',
  'burn(uint256)',
  'createAndInitializePoolIfNecessary(address,address,uint24,uint160)',
  'createPool(address,address,uint24)',
  // Uniswap V2-style router and factory
  'swapExactETHForTokens(uint256,address[],address,uint256)',
  'swapETHForExactTokens(uint256,address[],address,uint256)',
  'swapExactTokensForETH(uint256,uint256,address[],address,uint256)',
  'swapExactTokensForTokens(uint256,uint256,address[],address,uint256)',
  'swapExactETHForTokensSupportingFeeOnTransferTokens(uint256,address[],address,uint256)',
  'swapExactTokensForETHSupportingFeeOnTransferTokens(uint256,uint256,address[],address,uint256)',
  'swapExactTokensForTokensSupportingFeeOnTransferTokens(uint256,uint256,address[],address,uint256)',
  'addLiquidity(address,address,uint256,uint256,uint256,uint256,address,uint256)',
  'addLiquidityETH(address,uint256,uint256,uint256,address,uint256)',
  'removeLiquidity(address,address,uint256,uint256,uint256,address,uint256)',
  'removeLiquidityETH(address,uint256,uint256,uint256,address,uint256)',
  'createPair(address,address)',
  // WETH
  'deposit()',
  'withdraw(uint256)',
] as const;

export const KNOWN_SIGNATURES: ReadonlyMap<string, string> = new Map(SIGNATURES.map((s) => [toFunctionSelector(s).toLowerCase(), s]));

export function signatureOf(selector: Hex | string): string | undefined {
  return KNOWN_SIGNATURES.get(selector.toLowerCase());
}

/** The function's name, for plain-language display. */
export const nameOf = (signature: string) => signature.slice(0, signature.indexOf('('));

