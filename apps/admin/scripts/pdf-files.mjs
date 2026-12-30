/** Puts what pdf.js needs to read PDFs in Asian scripts (character maps, fonts, decoders) under public/pdfjs. */
import { cpSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const from = path.dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
const to = path.resolve(import.meta.dirname, '../public/pdfjs');
rmSync(to, { recursive: true, force: true });
for (const d of ['cmaps', 'standard_fonts', 'wasm', 'iccs'])
  cpSync(path.join(from, d), path.join(to, d), { recursive: true });
