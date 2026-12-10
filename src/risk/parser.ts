import { getDomain, getPublicSuffix } from 'tldts';
export type ParsedRiskUrl = { url: URL; hostname: string; domain: string | null; suffix: string | null; label: string | null; isIp: boolean };
export function parseRiskUrl(input: string): ParsedRiskUrl | null {
  try {
    const url = new URL(input);
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname) return null;
    const hostname = url.hostname.toLowerCase().replace(/\.$/, '');
    const isIp = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname) || hostname.startsWith('[');
    const domain = getDomain(hostname, { allowPrivateDomains: true });
    const suffix = getPublicSuffix(hostname, { allowPrivateDomains: true });
    const label = domain && suffix ? domain.slice(0, -(suffix.length + 1)) : null;
    return { url, hostname, domain, suffix, label, isIp };
  } catch { return null; }
}
export function isOfficialHost(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}
