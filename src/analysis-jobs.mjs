export function createAnalysisJobs({ analyst, load, save, investigate, locate, keyOf = String, clock = Date.now,
  cooldownMs = 10_000, failureTtlMs = 300_000, onError = () => {} }) {
  const jobs = new Map();
  let activeKey = null;
  let lastStartedAt = 0;

  function status(target) {
    const key = keyOf(target);
    const job = jobs.get(key);
    if (job?.state === 'pending') return { state: 'pending', started_at: job.startedAt };
    if (job?.state === 'failed') {
      if (clock() - job.finishedAt <= failureTtlMs) {
        return { state: 'failed', finished_at: job.finishedAt, error: 'Analyse temporairement indisponible' };
      }
      jobs.delete(key);
    }
    const loaded = load(target);
    if (!loaded) return { state: 'idle' };
    const cached = loaded.row ? loaded : { row: loaded, stale: false };
    return { state: 'complete', cached: true, stale: Boolean(cached.stale), row: cached.row };
  }

  function start(target, { refresh = false } = {}) {
    const key = keyOf(target);
    const current = status(target);
    if (current.state === 'pending') return current;
    if (current.state === 'complete' && !current.stale && !refresh) return current;
    if (!analyst.configured) throw Object.assign(new Error('analyst-not-configured'), { status: 503 });
    const investigation = investigate(target);
    if (!investigation) throw Object.assign(new Error('event-not-found'), { status: 404 });
    const now = clock();
    if (activeKey !== null || now - lastStartedAt < cooldownMs) {
      throw Object.assign(new Error('analysis-busy'), { status: 429 });
    }

    const job = { state: 'pending', startedAt: now };
    jobs.set(key, job);
    activeKey = key;
    lastStartedAt = now;
    Promise.resolve()
      .then(() => analyst.analyze(investigation, locate(investigation.event?.ip || investigation.ip)))
      .then((result) => {
        save(target, analyst.model, result.analysis, result.usage, investigation);
        jobs.delete(key);
      })
      .catch((error) => {
        jobs.set(key, { state: 'failed', finishedAt: clock() });
        onError(error);
      })
      .finally(() => { activeKey = null; });
    return { state: 'pending', started_at: now };
  }

  return Object.freeze({ start, status });
}
