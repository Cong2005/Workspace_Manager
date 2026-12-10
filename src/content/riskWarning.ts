import type { RiskAnalysisResult } from '../risk/types';
let host: HTMLElement | null = null;
let shownUrl: string | null = null;
let dismissedUrl: string | null = null;
let tabId: number | null = null;
function removeWarning() { host?.remove(); host = null; shownUrl = null; }
function showWarning(result: RiskAnalysisResult, id: number) {
  if (location.href !== result.url || shownUrl === result.url || dismissedUrl === result.url || !['suspicious', 'high'].includes(result.riskLevel)) return;
  removeWarning(); tabId = id; shownUrl = result.url;
  host = document.createElement('div');
  host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;';
  const shadow = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = `:host{font-family:Arial,sans-serif;color:#172033}*{box-sizing:border-box}.backdrop{position:fixed;inset:0;background:rgba(10,20,35,.72);display:grid;place-items:center;padding:16px}.box{width:min(100%,520px);max-height:90vh;overflow:auto;background:white;border-radius:16px;padding:24px;box-shadow:0 20px 60px #0005}.tag{color:#a03415;font-weight:700;letter-spacing:.03em}h2{font-size:24px;margin:10px 0}p,li{font-size:15px;line-height:1.5;overflow-wrap:anywhere}.domain{padding:10px;background:#f2f4f8;border-radius:8px;font-weight:700}ul{padding-left:20px}.actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:22px}button{font:inherit;font-weight:700;border:0;border-radius:8px;padding:12px 16px;cursor:pointer}button:focus-visible{outline:3px solid #235ee8;outline-offset:3px}.close{background:#b3261e;color:white}.continue{background:#eef1f5;color:#172033}.error{color:#b3261e}`;
  const backdrop = document.createElement('div'); backdrop.className = 'backdrop';
  const dialog = document.createElement('section'); dialog.className = 'box'; dialog.setAttribute('role', 'alertdialog'); dialog.setAttribute('aria-modal', 'true'); dialog.setAttribute('aria-labelledby', 'risk-title');
  const tag = document.createElement('div'); tag.className = 'tag'; tag.textContent = 'WORKSPACE MANAGER · TAB RISK ANALYZER';
  const title = document.createElement('h2'); title.id = 'risk-title'; title.textContent = result.riskLevel === 'high' ? 'High risk signals detected' : 'Suspicious URL detected';
  const intro = document.createElement('p'); intro.textContent = 'This page may be deceptive. Check the actual domain before entering information.';
  const domain = document.createElement('p'); domain.className = 'domain'; domain.textContent = new URL(result.url).hostname;
  const list = document.createElement('ul'); for (const item of result.findings) { const li = document.createElement('li'); li.textContent = item.description; list.append(li); }
  const note = document.createElement('p'); note.textContent = 'This assessment is based on URL signals and can be wrong. The page may have already begun loading.';
  const actions = document.createElement('div'); actions.className = 'actions';
  const close = document.createElement('button'); close.type = 'button'; close.className = 'close'; close.textContent = 'Close tab';
  const proceed = document.createElement('button'); proceed.type = 'button'; proceed.className = 'continue'; proceed.textContent = 'Continue to site';
  const error = document.createElement('p'); error.className = 'error'; error.setAttribute('role', 'alert');
  async function act(action: 'closeTab' | 'continue') {
    if (tabId === null) return;
    close.disabled = proceed.disabled = true;
    try {
      const response = await chrome.runtime.sendMessage({ scope: 'risk', action, url: result.url, tabId });
      if (!response?.ok) throw new Error(response?.error ?? 'Action failed.');
      if (action === 'continue') { dismissedUrl = result.url; removeWarning(); }
    } catch (reason) { error.textContent = reason instanceof Error ? reason.message : 'Action failed.'; close.disabled = proceed.disabled = false; }
  }
  close.addEventListener('click', () => void act('closeTab')); proceed.addEventListener('click', () => void act('continue'));
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') event.preventDefault();
    if (event.key === 'Tab' && ((event.shiftKey && event.target === close) || (!event.shiftKey && event.target === proceed))) { event.preventDefault(); (event.shiftKey ? proceed : close).focus(); }
  });
  actions.append(close, proceed); dialog.append(tag, title, intro, domain, list, note, actions, error); backdrop.append(dialog); shadow.append(style, backdrop); document.documentElement.append(host); close.focus();
}
chrome.runtime.onMessage.addListener((message: unknown, sender) => {
  if (sender.id !== chrome.runtime.id || typeof message !== 'object' || !message || !('scope' in message)) return;
  if (message.scope === 'risk-clear') { removeWarning(); if (dismissedUrl !== location.href) dismissedUrl = null; return; }
  if (message.scope !== 'risk-warning') return;
  const warning = message as { result?: RiskAnalysisResult; tabId?: number };
  if (warning.result && typeof warning.tabId === 'number') showWarning(warning.result, warning.tabId);
});
void chrome.runtime.sendMessage({ scope: 'risk', action: 'contentReady', url: location.href }).catch(() => undefined);
