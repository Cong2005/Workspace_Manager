import type { RiskFinding } from './types.ts';
import { RISK_WEIGHTS } from './config.ts';
import { isOfficialHost, parseRiskUrl, type ParsedRiskUrl } from './parser.ts';

export type WeightedFinding = RiskFinding & { weight: number };
const confusables: Record<string, string> = {
  'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'у': 'y', 'х': 'x', 'і': 'i', 'ј': 'j',
  'Α': 'a', 'Β': 'b', 'Ε': 'e', 'Ζ': 'z', 'Η': 'h', 'Ι': 'i', 'Κ': 'k', 'Μ': 'm', 'Ν': 'n',
  'Ο': 'o', 'Ρ': 'p', 'Τ': 't', 'Χ': 'x', 'α': 'a', 'ο': 'o', 'ρ': 'p', 'ν': 'v', 'τ': 't',
};
function skeleton(value: string): string {
  return [...value.normalize('NFKC').toLowerCase()].map((letter) => confusables[letter] ?? letter).join('');
}
function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0]; row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const old = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + Number(a[i - 1] !== b[j - 1]));
      previous = old;
    }
  }
  return row[b.length];
}
function isAdjacentSwap(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length - 1; i++)
    if (a[i] !== b[i]) return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  return false;
}
function finding(code: string, severity: RiskFinding['severity'], description: string, evidence: string, weight: number): WeightedFinding {
  return { code, severity, description, evidence, weight };
}
export function detectRiskSignals(parsed: ParsedRiskUrl, protectedDomains: string[]): WeightedFinding[] {
  const results: WeightedFinding[] = [];
  for (const brand of protectedDomains) {
    const official = parseRiskUrl(`https://${brand}/`);
    if (!official?.domain || !official.label || isOfficialHost(parsed.hostname, official.domain)) continue;
    const brandLabel = official.label;
    const currentLabel = parsed.label ?? '';
    // URL.hostname stays ASCII; decode individual labels using the platform URL display decoder below.
    const decoded = decodePunycodeDomain(parsed.domain ?? '');
    if (decoded !== parsed.domain && skeleton(decoded) === official.domain && decoded !== official.domain) {
      results.push(finding('homograph', 'high', `Domain uses characters resembling ${official.domain}.`, parsed.domain ?? '', RISK_WEIGHTS.homograph));
      break;
    }
    if (parsed.hostname.includes(`${official.domain}.`) || currentLabel.includes(brandLabel) && currentLabel !== brandLabel) {
      results.push(finding('impersonation', 'high', `Domain may impersonate ${official.domain}.`, parsed.domain ?? parsed.hostname, RISK_WEIGHTS.impersonation));
      break;
    }
    if (parsed.suffix === official.suffix && currentLabel.length >= 5 &&
      (distance(currentLabel, brandLabel) <= 1 || isAdjacentSwap(currentLabel, brandLabel))) {
      results.push(finding('typosquatting', 'medium', `Domain closely resembles ${official.domain}.`, parsed.domain ?? '', RISK_WEIGHTS.typo));
      break;
    }
  }
  if (parsed.url.protocol === 'http:' && /(?:login|signin|sign-in|account|password|auth)/i.test(parsed.url.pathname + parsed.url.search))
    results.push(finding('insecure-login', 'low', 'Login-related page uses unencrypted HTTP.', parsed.hostname, RISK_WEIGHTS.insecureLogin));
  if (parsed.isIp) results.push(finding('ip-host', 'low', 'URL uses an IP address instead of a domain.', parsed.hostname, RISK_WEIGHTS.ipHost));
  if (parsed.hostname.split('.').length > 6 || parsed.hostname.length > 100)
    results.push(finding('unusual-host', 'low', 'Hostname has an unusual structure.', parsed.hostname, RISK_WEIGHTS.unusualHost));
  return results;
}
function decodePunycodeDomain(domain: string): string {
  try { return domain.split('.').map((part) => part.startsWith('xn--') ? decodePunycode(part.slice(4)) : part).join('.'); }
  catch { return domain; }
}
function decodePunycode(input: string): string {
  // RFC 3492 decoder, limited to hostname labels. Invalid labels return the original domain.
  let n = 128, i = 0, bias = 72;
  const output = [...input.slice(0, input.lastIndexOf('-') + 1 || 0).replace(/-$/, '')].map((c) => c.codePointAt(0)!);
  let position = input.lastIndexOf('-') + 1;
  while (position < input.length) {
    const old = i; let w = 1;
    for (let k = 36; ; k += 36) {
      const char = input.charCodeAt(position++);
      const digit = char >= 48 && char <= 57 ? char - 22 : char >= 65 && char <= 90 ? char - 65 : char >= 97 && char <= 122 ? char - 97 : 36;
      if (digit >= 36 || position > input.length + 1) throw new Error('Invalid punycode');
      i += digit * w;
      const t = k <= bias ? 1 : k >= bias + 26 ? 26 : k - bias;
      if (digit < t) break;
      w *= 36 - t;
    }
    let delta = i - old;
    delta = old === 0 ? Math.floor(delta / 700) : Math.floor(delta / 2);
    delta += Math.floor(delta / (output.length + 1));
    let k = 0;
    while (delta > 455) { delta = Math.floor(delta / 35); k += 36; }
    bias = k + Math.floor(36 * delta / (delta + 38));
    n += Math.floor(i / (output.length + 1)); i %= output.length + 1;
    output.splice(i++, 0, n);
  }
  return String.fromCodePoint(...output);
}
