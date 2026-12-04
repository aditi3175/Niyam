/**
 * Server-only: read ONE named variable from the environment or the repo-root `.env`, without loading the rest
 * of that file. The root `.env` also holds the on-chain proof's private keys; the web server must never load
 * them into its process environment. Never import this from client code.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

function findRootEnv(start = process.cwd()): string | undefined {
  let dir = resolve(/*turbopackIgnore: true*/ start);
  for (;;) {
    if (existsSync(/*turbopackIgnore: true*/ join(dir, 'pnpm-workspace.yaml'))) {
      const env = join(/*turbopackIgnore: true*/ dir, '.env');
      return existsSync(/*turbopackIgnore: true*/ env) ? env : undefined;
    }
    const up = dirname(dir);
    if (up === dir) return undefined;
    dir = up;
  }
}

export function readEnvKey(name: string): string | undefined {
  const fromEnv = process.env[name];
  if (fromEnv) return fromEnv;
  const file = findRootEnv();
  if (!file) return undefined;
  for (const line of readFileSync(/*turbopackIgnore: true*/ file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && m[1] === name) return m[2]!.replace(/^(['"])(.*)\1$/, '$2') || undefined;
  }
  return undefined;
}
