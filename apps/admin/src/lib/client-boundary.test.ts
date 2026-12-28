import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

/**
 * A server file may render a component from a 'use client' file, but calling one of its plain functions throws only
 * when the page is opened (28 Dec 2026: opening any team chat failed on assigneeLabel()). Typecheck and build don't
 * see it, so this looks for camelCase value imports from client files. Keep such helpers in a file of their own.
 */
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');

it('server files import no plain functions from client files', () => {
  const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
    .map((f) => join(SRC, f));
  const text = new Map(files.map((f) => [f, readFileSync(f, 'utf8')]));
  const isClient = (f: string) => /^\s*['"]use client['"]/.test(text.get(f) ?? '');
  const resolve = (from: string, spec: string) => {
    const base = spec.startsWith('@/')
      ? join(SRC, spec.slice(2))
      : spec.startsWith('.')
        ? join(dirname(from), spec)
        : null;
    return (
      base && [`${base}.tsx`, `${base}.ts`, join(base, 'index.tsx'), join(base, 'index.ts')].find(existsSync)
    );
  };
  const wrong: string[] = [];
  for (const [file, source] of text) {
    if (isClient(file)) continue;
    for (const m of source.matchAll(/import\s+(?!type\b)([^;]*?)\s+from\s+'([^']+)'/g)) {
      const target = resolve(file, m[2]!);
      if (!target || !isClient(target)) continue;
      const names = m[1]!
        .replace(/[{}]/g, ',')
        .split(',')
        .map((n) => n.trim());
      for (const n of names)
        if (/^[a-z]/.test(n) && !n.startsWith('type ')) wrong.push(`${relative(SRC, file)}: ${n}`);
    }
  }
  expect(wrong).toEqual([]);
});
