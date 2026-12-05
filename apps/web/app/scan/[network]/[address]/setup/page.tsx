import type { Metadata } from 'next';
import { SetupView } from '../../../../setup-view';
import { scanTarget } from '../../../target';
import { short } from '../../../../format';

type P = { params: Promise<{ network: string; address: string }>; searchParams: Promise<{ live?: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { address } = await scanTarget(params);
  return { title: `Set up rules from ${short(address)}`, description: 'Review what gets signed, then mint a Vault and a Spend account from your own wallet on Base Sepolia.' };
}

export default async function SetupPage({ params, searchParams }: P) {
  const { net, address } = await scanTarget(params);
  const { live } = await searchParams;
  return <SetupView net={net} address={address} live={!!live} />;
}
