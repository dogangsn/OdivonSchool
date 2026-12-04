import { environment } from '../../../environments/environment';

/**
 * Cloudflare Worker API adresi (cloudflare/src/index.ts). environment.apiUrl
 * göreli ise sitenin kendi kökenine bağlanır; httpsCallableFromURL tam adres ister.
 */
export function apiUrl(name: string): string {
  const base = environment.apiUrl.replace(/\/$/, '');
  const root = /^https?:\/\//.test(base) ? base : `${globalThis.location?.origin ?? ''}${base}`;
  return `${root}/${name}`;
}
