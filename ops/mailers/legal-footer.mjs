#!/usr/bin/env node
// The full legal footer in every mailer of the library (Kunal, 31 Dec 2026). The designers' packs carry a short one
// ("Frequent Research Fieldwork Solutions Pvt. Ltd. · Mangolpur Kalan, New Delhi 110085, India"); MADP's own mails
// have the registered name and the whole address. This puts the same one in the packs' HTML, Liquid and text parts.
//
//   node ops/mailers/legal-footer.mjs      fixes the files in apps/api/mailers (safe to run again)
//
// import-mailers.mjs runs it after a pack re-import, before the newsletters are made. It changes MADP's copies only.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The legal footer Kunal gave for every panel (project notes, 24 Nov 2026). */
export const LEGAL_FOOTER =
  'FREQUENT RESEARCH FIELDWORK SOLUTIONS PRIVATE LIMITED · 70/1/2 Mangolpur Kalan, First Floor, West Enclave, Pitampura, Delhi 110085, India';

const SHORT = /Frequent Research Fieldwork Solutions Pvt\. Ltd\.( · |\r?\n)Mangolpur Kalan, New Delhi 110085, India/g;

/** The same text with the full footer; the text part keeps the name and the address on two lines. */
export const fullLegalFooter = (s) => s.replace(SHORT, (_, sep) => LEGAL_FOOTER.replace(' · ', sep));

export function writeLegalFooters(mailersDir) {
  let changed = 0;
  for (const pack of readdirSync(mailersDir)) {
    if (!statSync(join(mailersDir, pack)).isDirectory()) continue;
    for (const file of readdirSync(join(mailersDir, pack))) {
      const path = join(mailersDir, pack, file);
      const before = readFileSync(path, 'utf8');
      const after = fullLegalFooter(before);
      if (after.includes('Mangolpur Kalan, New Delhi')) throw new Error(`${pack}/${file}: a short legal footer is left`);
      if (after === before) continue;
      writeFileSync(path, after);
      changed++;
    }
  }
  console.log(`legal footer: ${changed} files changed`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1])
  writeLegalFooters(join(dirname(fileURLToPath(import.meta.url)), '../../apps/api/mailers'));
