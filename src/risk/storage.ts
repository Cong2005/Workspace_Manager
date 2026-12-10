import { DEFAULT_PROTECTED_DOMAINS } from './config.ts';
import { parseRiskUrl } from './parser.ts';
import type { RiskAnalysisResult, RiskSettings } from './types.ts';
export const SETTINGS_KEY = 'risk:settings:v1';
export const RESULT_PREFIX = 'risk:result:v1:';
export const IGNORE_PREFIX = 'risk:ignore:v1:';
export const DEFAULT_SETTINGS: RiskSettings = { enabled: false, threatIntelligenceEnabled: false,
  protectedDomains: DEFAULT_PROTECTED_DOMAINS, exceptions: [] };
export async function getRiskSettings(): Promise<RiskSettings> {
  const stored = (await chrome.storage.local.get(SETTINGS_KEY))[SETTINGS_KEY];
  return stored && typeof stored === 'object' ? { ...DEFAULT_SETTINGS, ...stored } : { ...DEFAULT_SETTINGS };
}
function validDomains(values: unknown): values is string[] {
  return Array.isArray(values) && values.length <= 100 && values.every((value) => typeof value === 'string' &&
    value.length <= 253 && parseRiskUrl(`https://${value}/`)?.hostname === value.toLowerCase() && value.includes('.'));
}
export async function setRiskSettings(patch: Partial<RiskSettings>): Promise<RiskSettings> {
  if (patch.protectedDomains !== undefined && !validDomains(patch.protectedDomains)) throw new Error('Invalid protected domains.');
  if (patch.exceptions !== undefined && !validDomains(patch.exceptions)) throw new Error('Invalid exception domains.');
  if (patch.enabled !== undefined && typeof patch.enabled !== 'boolean') throw new Error('Invalid protection setting.');
  if (patch.threatIntelligenceEnabled !== undefined && typeof patch.threatIntelligenceEnabled !== 'boolean') throw new Error('Invalid threat intelligence setting.');
  const next = { ...await getRiskSettings(), ...patch };
  await chrome.storage.local.set({ [SETTINGS_KEY]: next });
  return next;
}
export async function getRiskResults(): Promise<Record<number, RiskAnalysisResult>> {
  const all = await chrome.storage.session.get(null);
  return Object.fromEntries(Object.entries(all).filter(([key]) => key.startsWith(RESULT_PREFIX))
    .map(([key, value]) => [Number(key.slice(RESULT_PREFIX.length)), value as RiskAnalysisResult]));
}
export async function clearRiskResults(): Promise<void> {
  const all = await chrome.storage.session.get(null);
  const keys = Object.keys(all).filter((key) => key.startsWith(RESULT_PREFIX) || key.startsWith(IGNORE_PREFIX));
  if (keys.length) await chrome.storage.session.remove(keys);
}
