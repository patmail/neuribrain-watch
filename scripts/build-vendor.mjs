import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const root = path.resolve(import.meta.dirname, '..');
const vendor = path.join(root, 'public', 'vendor');
fs.mkdirSync(vendor, { recursive: true });

await build({
  entryPoints: [path.join(root, 'scripts', 'icons-entry.js')],
  bundle: true,
  format: 'iife',
  globalName: 'lucide',
  minify: true,
  outfile: path.join(vendor, 'lucide.js')
});
await build({
  entryPoints: [path.join(root, 'scripts', 'map-entry.js')],
  bundle: true,
  format: 'iife',
  minify: true,
  outfile: path.join(vendor, 'map.js')
});
fs.copyFileSync(path.join(root, 'node_modules', 'leaflet', 'dist', 'leaflet.css'), path.join(vendor, 'leaflet.css'));
