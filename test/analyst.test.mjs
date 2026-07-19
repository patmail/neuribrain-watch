import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnalyst } from '../src/analyst.mjs';

test('l analyste envoie un dossier borne avec stockage desactive', async () => {
  let request;
  const fetchImpl = async (url, options) => {
    request = { url, options, body: JSON.parse(options.body) };
    return {
      ok: true,
      async json() {
        return {
          output: [{ content: [{ type: 'output_text', text: JSON.stringify({
            verdict: 'Automatisation probable', confidence: 'moyenne', severity: 'faible',
            summary: 'Passage régulier sans impact.', facts: ['Quatre requêtes'],
            contradictions: ['Navigateur déclaré'], hypotheses: ['Robot'], network_context: 'Hébergement',
            impact: 'Réponses 404', recommendation: 'Surveiller', limitations: ['User-Agent usurpable']
          }), annotations: [{ type: 'url_citation', title: 'RIPE', url: 'https://www.ripe.net/' }] }] }],
          usage: { input_tokens: 200, output_tokens: 80, total_tokens: 280 }
        };
      }
    };
  };
  const analyst = createAnalyst({ apiKey: `sk-${'x'.repeat(40)}`, model: 'test-model', fetchImpl });
  const result = await analyst.analyze({ event: { ip: '2001:db8::1', path: '/test' }, recurrence: {} });

  assert.equal(request.url, 'https://api.openai.com/v1/responses');
  assert.equal(request.body.store, false);
  assert.deepEqual(request.body.tools, [{ type: 'web_search' }]);
  assert.equal(request.body.model, 'test-model');
  assert.equal(result.analysis.verdict, 'Automatisation probable');
  assert.equal(result.analysis.sources[0].url, 'https://www.ripe.net/');
  assert.equal(result.usage.total_tokens, 280);
});

test('l analyste refuse de fonctionner sans cle', async () => {
  const analyst = createAnalyst();
  assert.equal(analyst.configured, false);
  await assert.rejects(() => analyst.analyze({}), /analyst-not-configured/);
});
