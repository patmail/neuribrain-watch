import fs from 'node:fs';
import { normalizeEvent } from './classify.mjs';

export function parseJsonLines(text) {
  const events = [];
  let rejected = 0;
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try { events.push(normalizeEvent(JSON.parse(line))); }
    catch { rejected += 1; }
  }
  return { events, rejected };
}

export function createCollector({ database, logPath, intervalMs = 1500, ignoredHosts = [], ignoredIps = [], ignoredUserAgents = [] }) {
  let offset = Number(database.getMeta('collector_offset')) || 0;
  let inode = database.getMeta('collector_inode') || '';
  let partial = '';
  let timer;
  let running = false;
  const ignored = new Set(ignoredHosts.map((host) => String(host).toLowerCase()));
  const ignoredAddresses = new Set(ignoredIps.map(String));
  const ignoredAgents = new Set(ignoredUserAgents.map(String));
  const state = { status: 'waiting', lastCollectedAt: null, accepted: 0, rejected: 0, ignored: 0, error: '' };

  async function collect() {
    if (running) return;
    running = true;
    try {
      const stat = await fs.promises.stat(logPath);
      const currentInode = String(stat.ino || '');
      if ((inode && currentInode && inode !== currentInode) || stat.size < offset) { offset = 0; partial = ''; }
      if (stat.size === offset) { state.status = 'synced'; return; }
      const length = stat.size - offset;
      const handle = await fs.promises.open(logPath, 'r');
      const buffer = Buffer.alloc(length);
      await handle.read(buffer, 0, length, offset);
      await handle.close();
      offset = stat.size;
      const content = partial + buffer.toString('utf8');
      const finalNewline = content.endsWith('\n');
      const lines = content.split('\n');
      partial = finalNewline ? '' : lines.pop() || '';
      const parsed = parseJsonLines(lines.join('\n'));
      const accepted = parsed.events.filter((event) => !ignored.has(event.host.toLowerCase())
        && !ignoredAddresses.has(event.ip) && !ignoredAgents.has(event.userAgent));
      if (accepted.length) database.insertMany(accepted);
      database.setMeta('collector_offset', offset);
      database.setMeta('collector_inode', currentInode);
      inode = currentInode;
      state.status = 'synced';
      state.lastCollectedAt = Date.now();
      state.accepted += accepted.length;
      state.ignored += parsed.events.length - accepted.length;
      state.rejected += parsed.rejected;
      state.error = '';
    } catch (error) {
      if (error.code === 'ENOENT') {
        state.status = 'waiting';
        state.error = 'Journal en attente';
      } else {
        state.status = 'error';
        state.error = 'Lecture du journal impossible';
      }
    } finally { running = false; }
  }

  return {
    state,
    start() { collect(); timer = setInterval(collect, intervalMs); timer.unref(); },
    stop() { clearInterval(timer); },
    collect
  };
}
