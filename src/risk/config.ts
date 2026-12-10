export const DEFAULT_PROTECTED_DOMAINS = ['github.com', 'googđle.com', 'microsoft.com'];
export const RISK_WEIGHTS = { impersonation: 70, typo: 55, homograph: 80, insecureLogin: 15, ipHost: 10, unusualHost: 10, threatMatch: 100 } as const;
export const WARNING_THRESHOLD = 50;
export const HIGH_THRESHOLD = 75;
export const THREAT_CACHE_TTL_MS = 15 * 60 * 1000;
