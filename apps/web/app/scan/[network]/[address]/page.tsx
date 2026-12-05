import type { Metadata } from 'next';
import { ScanView } from '../../../scan-view';
import { exampleFor } from '../../../scan-data';
import { scanTarget } from '../../target';
import { short } from '../../../format';

type P = { params: Promise<{ network: string; address: string }>; searchParams: Promise<{ live?: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { net, address } = await scanTarget(params);
  const ex = exampleFor(net.key, address);
  return { title: `${short(address)} on ${net.name}${ex ? ' (example)' : ''}`, description: `What Niyam found in the history of ${address} on ${net.name}.` };
}

export default async function ScanPage({ params, searchParams }: P) {
  const { net, address } = await scanTarget(params);
  const { live } = await searchParams;
  return <ScanView key={`${net.key}:${address}:${live ? 1 : 0}`} net={net} address={address} live={!!live} />;
}
