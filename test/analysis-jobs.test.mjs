import assert from 'node:assert/strict';
import test from 'node:test';
import { createAnalysisJobs } from '../src/analysis-jobs.mjs';

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

test('demarre sans bloquer puis expose le rapport memorise', async () => {
  const work = deferred();
  let stored = null;
  const database = {
    getEventAnalysis: () => stored,
    setEventAnalysis: (eventId, model, analysis, usage) => {
      stored = { eventId, model, analysis, input_tokens: usage.input_tokens, output_tokens: 2, total_tokens: 3, created_at: 4 };
    }
  };
  const jobs = createAnalysisJobs({
    analyst: { configured: true, model: 'test-model', analyze: () => work.promise },
    load: () => stored,
    save: (id, model, analysis, usage) => database.setEventAnalysis(id, model, analysis, usage),
    investigate: (id) => ({ event: { id, ip: '192.0.2.1' } }), locate: () => null
  });
  assert.equal(jobs.start(7).state, 'pending');
  assert.equal(jobs.status(7).state, 'pending');
  work.resolve({ analysis: { verdict: 'ok' }, usage: { input_tokens: 1 } });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(jobs.status(7).state, 'complete');
  assert.equal(jobs.status(7).row.analysis.verdict, 'ok');
});

test('sert le cache sans relancer OpenAI', () => {
  let calls = 0;
  const cached = { model: 'test', analysis: {}, input_tokens: 1, output_tokens: 1, total_tokens: 2, created_at: 3 };
  const jobs = createAnalysisJobs({
    analyst: { configured: true, model: 'test', analyze: () => { calls += 1; } },
    load: () => cached, save: () => {},
    investigate: () => ({ event: { ip: '192.0.2.1' } }), locate: () => null
  });
  assert.equal(jobs.start(9).state, 'complete');
  assert.equal(calls, 0);
});

test('conserve un echec borne sans bloquer la requete HTTP', async () => {
  let errorSeen = false;
  const jobs = createAnalysisJobs({
    analyst: { configured: true, model: 'test', analyze: async () => { throw new Error('timeout-secret-detail'); } },
    load: () => null, save: () => {},
    investigate: () => ({ event: { ip: '192.0.2.1' } }), locate: () => null,
    onError: () => { errorSeen = true; }
  });
  assert.equal(jobs.start(11).state, 'pending');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(jobs.status(11).state, 'failed');
  assert.equal(jobs.status(11).error, 'Analyse temporairement indisponible');
  assert.equal(errorSeen, true);
});

test('une cible perimee est relancee et partage la limite globale', async () => {
  const work = deferred();
  const jobs = createAnalysisJobs({
    analyst: { configured: true, model: 'test', analyze: () => work.promise },
    load: (target) => target.kind === 'ip' ? { row: { analysis: {} }, stale: true } : null,
    save: () => {}, investigate: (target) => ({ ip: target.ip }), locate: () => null,
    keyOf: (target) => `${target.kind}:${target.ip || target.id}`
  });
  assert.equal(jobs.start({ kind: 'ip', ip: '192.0.2.8' }).state, 'pending');
  assert.throws(() => jobs.start({ kind: 'event', id: 4 }), /analysis-busy/);
  work.resolve({ analysis: {}, usage: {} });
  await new Promise((resolve) => setImmediate(resolve));
});
