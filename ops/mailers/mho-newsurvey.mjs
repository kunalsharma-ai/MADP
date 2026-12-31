#!/usr/bin/env node
// MyHealthOpinions' "New survey available" mailer without the survey's name (Kunal, 31 Dec 2026). A study's name can
// say what condition a member has or cares for ("Living with type 2 diabetes"), and a subject line shows on a locked
// phone. The mail now says only that a survey is open, with its reward and length; the name is on the survey page
// after the member logs in. T2O and MFR keep theirs.
//
//   node ops/mailers/mho-newsurvey.mjs      fixes the three MHO packs in apps/api/mailers (safe to run again)
//
// import-mailers.mjs runs it after a pack re-import. It changes MADP's library copies only, not the panel.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const NAME = '{{ survey.name }}';
const TOPIC = 'Shown when you open the survey';
const PACKS = [
  { pack: 'mho-patient', word: 'survey', title: 'A new survey is open for you', third: 'A new MyHealthOpinions survey is open' },
  { pack: 'mho-caregiver', word: 'survey', title: 'A new survey is open for you', third: 'A new MyHealthOpinions survey is open' },
  { pack: 'mho-hcp', word: 'study', title: 'A new study is open for you', third: 'A new MyHealthOpinions study is open' },
];

/** Takes `name` (the field, or the sample's survey name) out of one part of the mail. */
function withoutName(s, name, spec) {
  return s
    .split(`-minute ${spec.word} for you: ${name}`)
    .join(`-minute ${spec.word} for you`)
    .replace(/3\. New [a-z ]+: \{\{ survey\.name \}\}/, `3. ${spec.third}`)
    .split(`${name} — the brief is below in full.`)
    .join('The brief is below in full.')
    .replace(/^( {2}Topic +).*$/m, (line, label) => (line.includes(name) ? `${label}${TOPIC}` : line))
    .split(`>${name}</h1>`)
    .join(`>${spec.title}</h1>`)
    .split(`>${name}</span>`)
    .join(`>${TOPIC}</span>`)
    .replace(new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\r?\n)`), spec.title);
}

export function writeMhoNewSurvey(mailersDir) {
  const path = join(mailersDir, 'catalogue.json');
  const catalogue = JSON.parse(readFileSync(path, 'utf8'));
  for (const spec of PACKS) {
    const entry = catalogue.packs.find((p) => p.id === spec.pack)?.templates.find((t) => t.id === 'newsurvey');
    if (!entry) throw new Error(`${spec.pack}/newsurvey is not in the catalogue`);
    // The designers' sample render has the sample survey's name in place of the field.
    const sample = entry.subjectsSample[0].split(' for you: ')[1];
    for (const [ext, name] of [['liquid', NAME], ['txt', NAME], ['html', sample]]) {
      if (!name) continue; // already done
      const file = join(mailersDir, spec.pack, `newsurvey.${ext}`);
      const s = withoutName(readFileSync(file, 'utf8'), name, spec);
      if (s.includes(name)) throw new Error(`${spec.pack}/newsurvey.${ext}: the survey name is still there`);
      writeFileSync(file, s);
    }
    entry.subjects = [`A {{ survey.time }}-minute ${spec.word} for you`, entry.subjects[1], spec.third];
    entry.subjectsSample = [entry.subjectsSample[0].split(':')[0], entry.subjectsSample[1], spec.third];
    entry.fields = entry.fields.filter((f) => f !== 'survey.name');
    console.log(`${spec.pack}: newsurvey names no survey`);
  }
  writeFileSync(path, `${JSON.stringify(catalogue, null, 1)}\n`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1])
  writeMhoNewSurvey(join(dirname(fileURLToPath(import.meta.url)), '../../apps/api/mailers'));
