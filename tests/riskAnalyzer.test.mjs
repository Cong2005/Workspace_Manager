import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeUrl, createRiskAnalyzer } from '../src/risk/analyzer.ts';
const settings = { enabled: true, threatIntelligenceEnabled: false,
  protectedDomains: ['github.com', 'google.com', 'microsoft.com', 'example.co.uk'], exceptions: [] };
test('official hosts and public suffixes are recognized', () => {
  for (const url of ['https://github.com/', 'https://docs.github.com/', 'https://example.co.uk/', 'https://docs.example.co.uk/'])
    assert.equal(analyzeUrl(url, settings).riskLevel, 'low', url);
});
test('impersonation and typosquatting produce explained warnings', () => {
  const imitation = analyzeUrl('https://github.com.example.test/login', settings);
  assert.equal(imitation.riskLevel, 'suspicious');
  assert.equal(imitation.findings[0].code, 'impersonation');
  const typo = analyzeUrl('https://githuub.com/', settings);
  assert.equal(typo.riskLevel, 'suspicious');
  assert.equal(typo.findings[0].code, 'typosquatting');
  assert.equal(analyzeUrl('https://examp1e.co.uk/', settings).riskLevel, 'suspicious');
});
test('homograph warning is targeted; unrelated IDN remains low', () => {
  const fake = analyzeUrl('https://gіthub.com/', settings);
  assert.equal(fake.riskLevel, 'high');
  assert.equal(fake.findings[0].code, 'homograph');
  assert.equal(analyzeUrl('https://bücher.de/', settings).riskLevel, 'low');
});
test('weak signals cannot trigger an overlay alone', () => {
  const result = analyzeUrl('http://192.0.2.1/login', settings);
  assert.equal(result.riskLevel, 'low');
  assert.equal(result.findings.length, 2);
});
test('unsupported URLs remain unchecked', () => {
  for (const url of ['chrome://settings', 'not a URL', 'file:///tmp/a'])
    assert.equal(analyzeUrl(url, settings).riskLevel, 'unchecked');
});
test('provider errors and unavailable checks are not reported safe', async () => {
  const enabled = { ...settings, threatIntelligenceEnabled: true };
  assert.equal((await createRiskAnalyzer()('https://example.test/', enabled)).threatStatus, 'unavailable');
  const broken = createRiskAnalyzer({ name: 'Test', check: async () => { throw new Error('quota'); } });
  assert.equal((await broken('https://example.test/', enabled)).threatStatus, 'error');
  const matched = createRiskAnalyzer({ name: 'Test', check: async () => 'match' });
  assert.equal((await matched('https://example.test/', enabled)).riskLevel, 'high');
});
