export type RiskLevel = 'low' | 'suspicious' | 'high' | 'unchecked';
export type RiskFinding = { code: string; severity: 'low' | 'medium' | 'high'; description: string; evidence?: string };
export type RiskAnalysisResult = { url: string; riskLevel: RiskLevel; score: number; findings: RiskFinding[]; checkedAt: number; source: 'heuristic' | 'threat-intelligence' | 'combined'; status: 'checked' | 'unavailable' | 'unsupported' | 'error'; threatStatus?: 'disabled' | 'unavailable' | 'no-match' | 'match' | 'error' };
export type RiskSettings = { enabled: boolean; threatIntelligenceEnabled: boolean; protectedDomains: string[]; exceptions: string[] };
export type RiskCommand = { scope: 'risk'; action: 'getState' | 'setSettings' | 'scanAll' | 'clearResults' | 'closeTab' | 'continue' | 'contentReady'; settings?: Partial<RiskSettings>; tabId?: number; url?: string };
export type RiskResponse = { ok: true; settings?: RiskSettings; results?: Record<number, RiskAnalysisResult>; tabs?: chrome.tabs.Tab[] } | { ok: false; error: string };
export type ThreatVerdict = 'match' | 'no-match' | 'unavailable';
export interface ThreatIntelligenceProvider { readonly name: string; check(url: string): Promise<ThreatVerdict> }
