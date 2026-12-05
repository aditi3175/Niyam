/**
 * Old links → their new pages. Before /scan existed the scan lived on the home page (?address=, ?example=) and
 * the mint flow on /provision; those links are in the README, the docs and people's browsers.
 */
import { NETWORKS } from '@niyam/config';
import { ADDRESS_RE, EXAMPLES, scanPath, setupPath } from './scan-data';

export function legacyRedirect(pathname: string, search: URLSearchParams): string | null {
  if (pathname !== '/' && pathname !== '/provision') return null;
  const setup = pathname === '/provision';
  const ex = EXAMPLES.find((x) => x.id === search.get('example'));
  if (ex) return (setup ? setupPath : scanPath)('base', ex.rulebook.subject);
  const address = search.get('address') ?? '';
  const network = search.get('network') ?? 'base';
  if (ADDRESS_RE.test(address) && Object.hasOwn(NETWORKS, network)) return (setup ? setupPath : scanPath)(network, address);
  return setup ? '/' : null;
}
