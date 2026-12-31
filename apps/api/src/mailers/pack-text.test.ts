import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { MailerPack } from '@madp/contracts';

/** Changes MADP makes to its copies of the packs (ops/mailers/legal-footer.mjs and mho-newsurvey.mjs). */
const DIR = fileURLToPath(new URL('../../mailers/', import.meta.url));
const { packs } = JSON.parse(readFileSync(join(DIR, 'catalogue.json'), 'utf8')) as { packs: MailerPack[] };
const read = (pack: string, id: string, ext: string) => readFileSync(join(DIR, pack, `${id}.${ext}`), 'utf8');

describe('mailer packs', () => {
  it.each(packs.map((p) => p.id))('%s: every mail to a member has the full legal name and address in every part', (id) => {
    for (const t of packs.find((p) => p.id === id)!.templates)
      for (const ext of ['liquid', 'html', 'txt']) {
        const s = read(id, t.id, ext);
        expect(s, `${t.id}.${ext}`).not.toContain('Mangolpur Kalan, New Delhi');
        if (t.internal) continue; // notes to the team carry no footer
        expect(s, `${t.id}.${ext}`).toContain('FREQUENT RESEARCH FIELDWORK SOLUTIONS PRIVATE LIMITED');
        expect(s, `${t.id}.${ext}`).toContain('70/1/2 Mangolpur Kalan, First Floor, West Enclave, Pitampura, Delhi 110085');
      }
  });

  it.each(['mho-patient', 'mho-caregiver', 'mho-hcp'])('%s: the new survey mail never prints the survey name', (id) => {
    const t = packs.find((p) => p.id === id)!.templates.find((x) => x.id === 'newsurvey')!;
    expect(t.fields).not.toContain('survey.name');
    const all = [...t.subjects, ...t.subjectsSample, ...['liquid', 'html', 'txt'].map((ext) => read(id, 'newsurvey', ext))].join('\n');
    expect(all).not.toMatch(/survey\.name|diabetes|dementia|heart-failure/i);
    expect(all).toContain('{{ survey.points }}');
  });
});
