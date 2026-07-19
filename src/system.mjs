import os from 'node:os';
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const SERVICES = ['nginx', 'cloudflared', 'truemoment', 'neuribrain-duplicate', 'neuribrain-energy', 'neuribrain-loto', 'neuribrain-wardom', 'neuribrain-observatory'];

export function parseLinuxMemInfo(content) {
  const values = {};
  for (const match of content.matchAll(/^(\w+):\s+(\d+)\s+kB$/gm)) values[match[1]] = Number(match[2]) * 1024;
  if (!values.MemTotal) return null;
  const available = values.MemAvailable ?? values.MemFree ?? 0;
  return {
    total: values.MemTotal,
    free: values.MemFree ?? available,
    available,
    cache: Math.max(0, (values.Cached ?? 0) + (values.SReclaimable ?? 0) - (values.Shmem ?? 0))
  };
}

function memoryStatus() {
  try {
    const linux = parseLinuxMemInfo(fs.readFileSync('/proc/meminfo', 'utf8'));
    if (linux) return linux;
  } catch {}
  const free = os.freemem();
  return { total: os.totalmem(), free, available: free, cache: null };
}

export async function getSystemStatus(databasePath) {
  let disk = null;
  try {
    const stats = fs.statfsSync(databasePath);
    disk = { total: stats.blocks * stats.bsize, free: stats.bavail * stats.bsize };
  } catch {}
  const services = await Promise.all(SERVICES.map(async (name) => {
    try {
      const { stdout } = await execFileAsync('systemctl', ['is-active', name], { timeout: 1500 });
      return { name, status: stdout.trim() };
    } catch (error) {
      return { name, status: String(error.stdout || 'unknown').trim() || 'unknown' };
    }
  }));
  return {
    sampledAt: Date.now(), uptime: os.uptime(), load: os.loadavg(),
    memory: memoryStatus(), disk, services
  };
}
