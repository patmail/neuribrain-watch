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
const mapBundle = path.join(vendor, 'map.js');
fs.writeFileSync(mapBundle, fs.readFileSync(mapBundle, 'utf8').replace(/[ \t]+$/gm, ''));
fs.copyFileSync(path.join(root, 'node_modules', 'maplibre-gl', 'dist', 'maplibre-gl.css'), path.join(vendor, 'maplibre-gl.css'));
fs.cpSync(path.join(root, 'node_modules', 'flag-icons', 'flags', '4x3'), path.join(vendor, 'flags'), {
  recursive: true,
  filter: (source) => fs.statSync(source).isDirectory() || source.endsWith('.svg')
});
fs.copyFileSync(path.join(root, 'node_modules', 'flag-icons', 'LICENSE'), path.join(vendor, 'flags', 'LICENSE'));
