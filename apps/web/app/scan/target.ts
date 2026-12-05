import { notFound } from 'next/navigation';
import { NETWORKS, type NetworkKey } from '@niyam/config';
import { ADDRESS_RE } from '../scan-data';

/** The network and address from a /scan URL, or a 404: an own key of NETWORKS and a 40-hex address only. */
export async function scanTarget(params: Promise<{ network: string; address: string }>) {
  const { network, address } = await params;
  if (!Object.hasOwn(NETWORKS, network) || !ADDRESS_RE.test(address)) notFound();
  const n = NETWORKS[network as NetworkKey];
  return { net: { key: n.key, name: n.name, explorer: n.explorer }, address };
}
