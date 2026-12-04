/** Display helpers shared by every page. Full addresses appear only on the review screen and in look-alike cards. */
export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
/** Every 40-hex address inside a piece of text, shortened. */
export const shorten = (text: string) => text.replace(/0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/g, short);
export const day = (s: number) => (s ? new Date(s * 1000).toISOString().slice(0, 10) : '—');
export const utc = (s: number) => new Date(s * 1000).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
export const ist = (s: number) => new Date(s * 1000 + 5.5 * 3_600_000).toISOString().replace('T', ' ').slice(0, 16) + ' IST';
/** Text from the packages without internal document references such as "(§8 invariant 3)" or "(ARCHITECTURE §9)". */
export const clean = (text: string) => text.replace(/\s*\((?:ARCHITECTURE\s*)?§[^)]*\)/g, '').replace(/\s*\(see README[^)]*\)/g, '');
