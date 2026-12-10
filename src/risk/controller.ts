import { createRiskAnalyzer } from './analyzer.ts';
import { isOfficialHost, parseRiskUrl } from './parser.ts';
import { clearRiskResults, getRiskResults, getRiskSettings, IGNORE_PREFIX, RESULT_PREFIX, setRiskSettings } from './storage.ts';
import type { RiskAnalysisResult, RiskCommand, RiskResponse } from './types.ts';

export function createRiskController(analyze = createRiskAnalyzer()) {
  const pending = new Map<number, string>();
  async function scanTab(tabId: number, force = false): Promise<void> {
    let tab: chrome.tabs.Tab;
    try { tab = await chrome.tabs.get(tabId); } catch { return; }
    const url = tab.url;
    if (!url || !parseRiskUrl(url)) {
      await chrome.storage.session.remove(RESULT_PREFIX + tabId);
      if (force) await chrome.storage.session.set({ [RESULT_PREFIX + tabId]: await analyze(url ?? '', await getRiskSettings()) });
      return;
    }
    const settings = await getRiskSettings();
    if (!force && !settings.enabled) return;
    if (settings.exceptions.some((domain) => isOfficialHost(new URL(url).hostname, domain))) return;
    if (pending.get(tabId) === url) return;
    pending.set(tabId, url);
    try {
      const result = await analyze(url, settings);
      const current = await chrome.tabs.get(tabId).catch(() => null);
      if (!current || current.url !== url) return;
      const latestSettings = await getRiskSettings();
      if (latestSettings.exceptions.some((domain) => isOfficialHost(new URL(url).hostname, domain))) return;
      if (!force && !latestSettings.enabled) return;
      await chrome.storage.session.set({ [RESULT_PREFIX + tabId]: result });
      const ignored = (await chrome.storage.session.get(IGNORE_PREFIX + tabId))[IGNORE_PREFIX + tabId];
      if (!latestSettings.enabled || result.riskLevel === 'low' || result.riskLevel === 'unchecked' || ignored === url) return;
      // A content script may not yet be ready. Its contentReady message retries delivery.
      await chrome.tabs.sendMessage(tabId, { scope: 'risk-warning', tabId, result }).catch(() => undefined);
    } finally { if (pending.get(tabId) === url) pending.delete(tabId); }
  }
  async function onRemoved(tabId: number): Promise<void> {
    pending.delete(tabId);
    await chrome.storage.session.remove([RESULT_PREFIX + tabId, IGNORE_PREFIX + tabId]);
  }
  async function handle(message: RiskCommand, sender: chrome.runtime.MessageSender): Promise<RiskResponse> {
    try {
      if (message.action === 'getState') {
        if (sender.tab) throw new Error('State is only available to extension pages.');
        return { ok: true, settings: await getRiskSettings(), results: await getRiskResults(), tabs: await chrome.tabs.query({}) };
      }
      if (message.action === 'setSettings') {
        if (sender.tab || !message.settings) throw new Error('Settings can only be changed from the extension.');
        const settings = await setRiskSettings(message.settings);
        if (!settings.enabled) await clearRiskResults();
        if (settings.enabled && message.settings.enabled === true) {
          const tabs = await chrome.tabs.query({});
          await Promise.all(tabs.filter((tab) => tab.id !== undefined).map((tab) => scanTab(tab.id!)));
        }
        return { ok: true, settings, results: await getRiskResults() };
      }
      if (message.action === 'scanAll') {
        if (sender.tab) throw new Error('Scan can only be started from the extension.');
        const tabs = await chrome.tabs.query({});
        await Promise.all(tabs.filter((tab) => tab.id !== undefined).map((tab) => scanTab(tab.id!, true)));
        return { ok: true, results: await getRiskResults(), tabs };
      }
      if (message.action === 'clearResults') {
        if (sender.tab) throw new Error('Results can only be cleared from the extension.');
        await clearRiskResults(); return { ok: true, results: {} };
      }
      if (message.action === 'contentReady' || message.action === 'continue' || message.action === 'closeTab') {
        const id = sender.tab?.id;
        if (id === undefined || sender.frameId !== 0 || !message.url || sender.tab?.url !== message.url || (message.action !== 'contentReady' && message.tabId !== id))
          throw new Error('Tab identity or URL changed.');
        const current = await chrome.tabs.get(id);
        if (current.url !== message.url) throw new Error('Tab navigated away.');
        if (message.action === 'contentReady') {
          const result = (await chrome.storage.session.get(RESULT_PREFIX + id))[RESULT_PREFIX + id] as RiskAnalysisResult | undefined;
          const ignored = (await chrome.storage.session.get(IGNORE_PREFIX + id))[IGNORE_PREFIX + id];
          if ((await getRiskSettings()).enabled && result?.url === message.url && result.riskLevel !== 'low' && ignored !== message.url)
            await chrome.tabs.sendMessage(id, { scope: 'risk-warning', tabId: id, result }).catch(() => undefined);
          else await scanTab(id);
          return { ok: true };
        }
        const result = (await chrome.storage.session.get(RESULT_PREFIX + id))[RESULT_PREFIX + id] as RiskAnalysisResult | undefined;
        if (result?.url !== message.url || !['suspicious', 'high'].includes(result.riskLevel)) throw new Error('No matching warning.');
        if (message.action === 'continue') {
          await chrome.storage.session.set({ [IGNORE_PREFIX + id]: message.url });
          return { ok: true };
        }
        await chrome.tabs.remove(id); return { ok: true };
      }
      throw new Error('Unknown risk operation.');
    } catch (error) { return { ok: false, error: error instanceof Error ? error.message : 'Risk operation failed.' }; }
  }
  return { scanTab, onRemoved, handle };
}
