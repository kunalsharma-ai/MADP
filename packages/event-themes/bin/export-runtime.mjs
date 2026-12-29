#!/usr/bin/env node
// Copies the browser part of the special-event engine into a panel's site, as plain JavaScript modules without any
// dependency. The panels do not build MADP packages, so each keeps a copy; run this again after a change to src/runtime.
//   pnpm --filter @madp/event-themes build
//   node packages/event-themes/bin/export-runtime.mjs <folder in the panel's site> [another folder ...]
//   node packages/event-themes/bin/export-runtime.mjs --check <folder ...>     says whether a copy is out of date
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const check = args[0] === '--check';
const targets = check ? args.slice(1) : args;
if (!targets.length) {
  console.error('Name at least one target folder');
  process.exit(2);
}
const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const names = [
  'day.js',
  'pick.js',
  'device.js',
  'worlds.js',
  ...readdirSync(join(dist, 'runtime'))
    .filter((f) => f.endsWith('.js'))
    .map((f) => `runtime/${f}`),
];
const files = names.map((name) => [
  name,
  readFileSync(join(dist, name), 'utf8').replace(/\n\/\/# sourceMappingURL=.*\s*$/, '\n'),
]);
files.push([
  'useEventThemes.js',
  readFileSync(new URL('../site/useEventThemes.js', import.meta.url), 'utf8'),
]);
const version = createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0, 12);
const head = `/* Special-event engine ${version}, copied from MADP (packages/event-themes). Do not edit here: change it in MADP and run bin/export-runtime.mjs. */\n`;

let stale = 0;
for (const target of targets) {
  const current = existsSync(join(target, 'VERSION'))
    ? readFileSync(join(target, 'VERSION'), 'utf8').trim()
    : 'none';
  if (check) {
    console.log(`${target}: ${current === version ? 'up to date' : `has ${current}, MADP has ${version}`}`);
    if (current !== version) stale++;
    continue;
  }
  // Only the engine's own files are replaced, so nothing else in the folder is touched.
  rmSync(join(target, 'runtime'), { recursive: true, force: true });
  mkdirSync(join(target, 'runtime'), { recursive: true });
  for (const [name, text] of files) writeFileSync(join(target, name), head + text);
  writeFileSync(join(target, 'VERSION'), `${version}\n`);
  console.log(`${target}: ${files.length} files, version ${version}`);
}
process.exit(stale ? 1 : 0);
