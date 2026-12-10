import { HIGH_THRESHOLD, WARNING_THRESHOLD, RISK_WEIGHTS, THREAT_CACHE_TTL_MS } from './config.ts';
import { parseRiskUrl } from './parser.ts';
import { detectRiskSignals } from './rules.ts';
import type { RiskAnalysisResult, RiskSettings, ThreatIntelligenceProvider, ThreatVerdict } from './types.ts';

export function scoreRisk(score: number, confirmed: boolean): RiskAnalysisResult['riskLevel'] {
  if (confirmed || score >= HIGH_THRESHOLD) return 'high';
  if (score >= WARNING_THRESHOLD) return 'suspicious';
  return 'low';
}
export function analyzeUrl(url: string, settings: RiskSettings, now = Date.now()): RiskAnalysisResult {
  const parsed = parseRiskUrl(url);
  if (!parsed) return { url, riskLevel: 'unchecked', score: 0, findings: [], checkedAt: now, source: 'heuristic', status: 'unsupported' };
  const weighted = detectRiskSignals(parsed, settings.protectedDomains);
  const score = Math.min(100, weighted.reduce((sum, item) => sum + item.weight, 0));
  return { url, score, riskLevel: scoreRisk(score, false), findings: weighted.map((item) => ({ code: item.code, severity: item.severity, description: item.description, evidence: item.evidence })), checkedAt: now, source: 'heuristic', status: 'checked' };
}
export function createRiskAnalyzer(provider?: ThreatIntelligenceProvider) {
  const cache = new Map<string, { verdict: ThreatVerdict; expires: number }>();
  return async (url: string, settings: RiskSettings): Promise<RiskAnalysisResult> => {
    const result = analyzeUrl(url, settings);
    if (result.status !== 'checked') return result;
    if (!settings.threatIntelligenceEnabled) return { ...result, threatStatus: 'disabled' };
    if (!provider) return { ...result, threatStatus: 'unavailable' };
    try {
      const cached = cache.get(url);
      const verdict = cached && cached.expires > Date.now() ? cached.verdict : await provider.check(url);
      if (!cached || cached.expires <= Date.now()) cache.set(url, { verdict, expires: Date.now() + THREAT_CACHE_TTL_MS });
      if (verdict === 'match') return { ...result, source: 'combined', riskLevel: 'high', score: RISK_WEIGHTS.threatMatch,
        threatStatus: 'match', findings: [{ code: 'threat-match', severity: 'high', description: `${provider.name} reports this URL as dangerous.` }, ...result.findings] };
      return { ...result, threatStatus: verdict === 'no-match' ? 'no-match' : 'unavailable' };
    } catch { return { ...result, threatStatus: 'error' }; }
  };
}
