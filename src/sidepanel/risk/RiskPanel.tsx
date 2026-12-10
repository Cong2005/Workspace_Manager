import { useEffect, useState } from 'react';
import type { RiskAnalysisResult, RiskCommand, RiskResponse, RiskSettings } from '../../risk/types';
import { getTabLocation } from '../tabs/tabsService';

async function command(action: RiskCommand['action'], settings?: Partial<RiskSettings>): Promise<RiskResponse & { ok: true }> {
  const response: RiskResponse = await chrome.runtime.sendMessage({ scope: 'risk', action, settings });
  if (!response?.ok) throw new Error(response?.error ?? 'Risk analyzer is unavailable.');
  return response;
}
export function RiskPanel() {
  const [settings, setSettings] = useState<RiskSettings | null>(null);
  const [results, setResults] = useState<Record<number, RiskAnalysisResult>>({});
  const [tabs, setTabs] = useState<chrome.tabs.Tab[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [domain, setDomain] = useState('');
  const [exception, setException] = useState('');
  useEffect(() => {
    void command('getState').then((response) => {
      setSettings(response.settings ?? null); setResults(response.results ?? {});
      setTabs(response.tabs ?? []); setError('');
    }).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'Could not load risk data.'));
  }, []);
  async function update(patch: Partial<RiskSettings>) {
    setBusy(true);
    try { const response = await command('setSettings', patch); setSettings(response.settings ?? null); if (response.results) setResults(response.results); setError(''); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save settings.'); }
    finally { setBusy(false); }
  }
  async function run(action: 'scanAll' | 'clearResults') {
    setBusy(true);
    try { const response = await command(action); setResults(response.results ?? {}); if (response.tabs) setTabs(response.tabs); setError(''); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Action failed.'); }
    finally { setBusy(false); }
  }
  if (!settings) return <section className="mt-8"><h2 className="font-semibold">Tab Risk Analyzer</h2><p>{error || 'Loading...'}</p></section>;
  return <section className="mt-8 space-y-5" aria-labelledby="risk-heading">
    <h2 id="risk-heading" className="text-lg font-semibold">Tab Risk Analyzer</h2>
    <p className="text-sm text-gray-600">Local URL checks can identify warning signs, but cannot guarantee a site is safe. Warnings appear after a page starts loading.</p>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={settings.enabled} disabled={busy} onChange={(event) => void update({ enabled: event.target.checked })} /> Real-time protection</label>
    <div className="rounded-lg border bg-white p-3 text-sm">
      <p className="font-semibold">Threat intelligence</p>
      <p className="mt-1 text-gray-600">Unavailable in this build. No browsing URLs are sent to third parties. A backend and explicit opt-in are required before enabling a provider.</p>
      <label className="mt-2 flex items-center gap-2 text-gray-500"><input type="checkbox" checked={settings.threatIntelligenceEnabled} disabled /> Enable remote checks (unavailable)</label>
    </div>
    <div className="flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={() => void run('scanAll')} className="rounded bg-blue-700 px-3 py-2 text-sm font-semibold text-white">Scan All Tabs</button><button type="button" disabled={busy} onClick={() => void run('clearResults')} className="rounded border px-3 py-2 text-sm">Clear results</button></div>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    <div><h3 className="mb-2 font-semibold">Open tabs</h3><ul className="space-y-2">{tabs.filter((tab) => tab.id !== undefined).map((tab) => {
      const result = results[tab.id!]; return <li key={tab.id} className="rounded-lg border bg-white p-3 text-sm"><strong className="block truncate">{tab.title || getTabLocation(tab.url)}</strong><span className="block truncate text-gray-500">{getTabLocation(tab.url)}</span><span className="font-medium">{result ? result.riskLevel === 'unchecked' ? 'Not checked' : result.riskLevel : 'Not scanned'}</span>{result?.threatStatus === 'error' || result?.threatStatus === 'unavailable' ? <p>Remote check unavailable.</p> : null}{result?.findings.map((item) => <p key={item.code} className="mt-1 text-gray-700">• {item.description}</p>)}</li>;
    })}</ul></div>
    <div className="space-y-2"><h3 className="font-semibold">Protected domains</h3><form onSubmit={(event) => { event.preventDefault(); const value = domain.trim().toLowerCase(); if (value) void update({ protectedDomains: [...settings.protectedDomains, value] }); setDomain(''); }} className="flex gap-2"><input aria-label="Protected domain" value={domain} onChange={(event) => setDomain(event.target.value)} placeholder="example.com" className="min-w-0 flex-1 rounded border p-2 text-sm" /><button disabled={busy} className="rounded border px-3">Add</button></form><ul className="space-y-1">{settings.protectedDomains.map((value) => <li key={value} className="flex justify-between text-sm"><span>{value}</span><button type="button" disabled={busy} onClick={() => void update({ protectedDomains: settings.protectedDomains.filter((item) => item !== value) })} className="text-red-700 underline">Remove</button></li>)}</ul></div>
    <div className="space-y-2"><h3 className="font-semibold">Trusted exceptions</h3><p className="text-xs text-gray-600">Domains you add here will not trigger warnings.</p><form onSubmit={(event) => { event.preventDefault(); const value = exception.trim().toLowerCase(); if (value) void update({ exceptions: [...settings.exceptions, value] }); setException(''); }} className="flex gap-2"><input aria-label="Trusted domain" value={exception} onChange={(event) => setException(event.target.value)} placeholder="example.com" className="min-w-0 flex-1 rounded border p-2 text-sm" /><button disabled={busy} className="rounded border px-3">Add</button></form><ul className="space-y-1">{settings.exceptions.map((value) => <li key={value} className="flex justify-between text-sm"><span>{value}</span><button type="button" disabled={busy} onClick={() => void update({ exceptions: settings.exceptions.filter((item) => item !== value) })} className="text-red-700 underline">Remove</button></li>)}</ul></div>
  </section>;
}
