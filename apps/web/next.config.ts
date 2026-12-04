import type { NextConfig } from 'next';

const config: NextConfig = {
  // Workspace packages ship TypeScript source.
  transpilePackages: ['@niyam/config', '@niyam/reader', '@niyam/author', '@niyam/encoder'],
};

export default config;
