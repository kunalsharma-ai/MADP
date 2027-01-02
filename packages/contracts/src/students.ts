import { z } from 'zod';
import type { DataMode } from './audience.js';
import type { DeviceKind } from './devices.js';
import { PanelCode } from './panels.js';
import { STUDENT_QUESTIONS } from './student-questions.js';

/**
 * Students (Kunal, 2 Jan 2027): adult members whose employment status is Student. They stay adults everywhere; they only
 * get study and career questions inside the Education profile instead of work questions. The panels ask, MADP holds the
 * switch, the wording, and what joins a list after a member typed it under Other.
 */

/** The employment status questions of the panels. Where a member answered more than one, the first in this list decides. */
export const STUDENT_STATUS_QUESTIONS = ['employment-status', 'empstat-homeuser', 'empstat'] as const;
export const STUDENT_STATUS_VALUES = ['student', 'Student'] as const;
/** What a panel saves when a member chose Other; the text is in `<question>_specify`. */
export const STUDENT_OTHER = 'others';

const byName = new Map(STUDENT_QUESTIONS.map((q) => [q.name, q]));
/** The student question behind an answer's name, also for its typed text. */
export const studentQuestion = (name: string) => byName.get(name.replace(/_specify$/, ''));
export const isStudentQuestion = (name: string) => studentQuestion(name) !== undefined;
/** Everything a panel may hold for a student: the questions, and the typed text where Other is offered. */
export const STUDENT_ANSWER_NAMES: readonly string[] = STUDENT_QUESTIONS.flatMap((q) =>
  q.other ? [q.name, `${q.name}_specify`] : [q.name],
);

/**
 * Student questions Supply360 and the audience screens can filter on, as attributes. Their names and values are the
 * same on every panel, so they need no mapping.
 */
export const STUDENT_ATTRIBUTES = [
  ['level', 'Studying now', 'student-level'],
  ['field', 'Study field', 'student-field'],
  ['branch', 'Stream or branch', 'student-branch'],
  ['degree', 'Course or degree', 'student-degree'],
  ['school_stream', 'School stream', 'student-stream'],
  ['exam', 'Exam they prepare for', 'student-exam'],
  ['university', 'University or college', 'student-university'],
  ['school', 'School', 'student-school'],
  ['study_mode', 'How they study', 'student-study-mode'],
  ['study_year', 'Year of study', 'student-study-year'],
  ['finish_year', 'Finishes in', 'student-finish-year'],
  ['medium', 'Language of teaching', 'student-medium'],
  ['living', 'Lives while studying', 'student-living'],
  ['devices', 'Studies on', 'student-devices'],
  ['learning_apps', 'Learning platforms', 'student-learning-apps'],
  ['coaching', 'Tuition or coaching', 'student-coaching'],
  ['fees_paid_by', 'Studies paid by', 'student-fees-paid-by'],
  ['after_studies', 'Plan after studies', 'student-after-studies'],
  ['career_field', 'Career field', 'student-career-field'],
  ['career_industry', 'Career industry', 'student-career-industry'],
  ['career_department', 'Career department', 'student-career-department'],
  ['career_job', 'Job profile they want', 'student-career-job'],
  ['career_place', 'Where they want to work', 'student-career-place'],
  ['career_start', 'Wants to start working', 'student-career-start'],
  ['career_skills', 'Skills they build', 'student-career-skills'],
  ['higher_studies', 'Plans to study further', 'student-higher-studies'],
  ['higher_place', 'Wants to study in', 'student-higher-place'],
  ['internship', 'Internship', 'student-internship'],
].map(([key, label, question]) => ({ key: `student.${key}`, label: label!, question: question! }));
const attributes = new Map(STUDENT_ATTRIBUTES.map((a) => [a.key, a]));
export const studentAttribute = (key: string) => attributes.get(key);

// ---- the list -----------------------------------------------------------------------------------------------------

/** How far a student is with the study and career questions. */
export const STUDENT_STATES = ['done', 'started', 'none'] as const;
export type StudentState = (typeof STUDENT_STATES)[number];
export const STUDENT_STATE_LABELS: Record<StudentState, string> = {
  done: 'Study answers complete',
  started: 'Started',
  none: 'Not answered yet',
};

const text = z.string().trim().min(1).max(200);
export const StudentsQuery = z
  .object({
    panel: PanelCode.optional(),
    country: z.string().max(400).optional(),
    level: text.optional(),
    field: text.optional(),
    career: text.optional(),
    state: z.enum(STUDENT_STATES).optional(),
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    size: z.coerce.number().int().min(1).max(1000).default(1000),
  })
  .strict();
export type StudentsQuery = z.infer<typeof StudentsQuery>;

export interface StudentRow {
  membershipId: string;
  personId: string;
  panel: PanelCode;
  /** Null when the admin may not read personal data. */
  name: string | null;
  email: string | null;
  country: string | null;
  age: number | null;
  device: DeviceKind | null;
  os: string | null;
  level: string | null;
  /** The school, university or exam, whichever fits the level. */
  place: string | null;
  degree: string | null;
  field: string | null;
  branch: string | null;
  finishYear: string | null;
  careerField: string | null;
  careerIndustry: string | null;
  careerJob: string | null;
  state: StudentState;
  answered: number;
  answeredAt: string | null;
  sent: number;
  opened: number;
  completed: number;
  lastSentAt: string | null;
}
export interface StudentCount {
  value: string;
  n: number;
}
export interface StudentsView {
  dataMode: DataMode;
  namesShown: boolean;
  /** Everybody, before the filters. */
  students: number;
  states: Record<StudentState, number>;
  sent: number;
  completed: number;
  /** What can be filtered on, with how many students each holds (before the filters). */
  facets: {
    panels: StudentCount[];
    countries: StudentCount[];
    levels: StudentCount[];
    fields: StudentCount[];
    careers: StudentCount[];
  };
  /** After the filters. */
  total: number;
  page: number;
  size: number;
  items: StudentRow[];
}
export interface StudentsSummary {
  dataMode: DataMode;
  students: number;
  done: number;
  byPanel: { panel: PanelCode; students: number }[];
  byLevel: StudentCount[];
  /** By the week their status was last answered, oldest first, 12 weeks. */
  weekly: number[];
  last30Days: number;
}

// ---- the questions, run from MADP ---------------------------------------------------------------------------------

/** A panel's own copy of the student questions, as `GET /students` answers. */
export interface StudentPanelQuestion {
  name: string;
  page: string;
  emoji: string;
  label: string;
  defaultLabel: string;
  type: string;
  required: boolean;
  on: boolean;
  other: boolean;
  max: number;
  needs: string | null;
  perCountry: boolean;
  options: string[];
}
export interface StudentAdded {
  question: string;
  scope: string;
  label: string;
  at: string | null;
  by: string | null;
}
export interface StudentPanelSetup {
  enabled: boolean;
  students: number;
  changedAt: string | null;
  changedBy: string | null;
  questions: StudentPanelQuestion[];
  added: StudentAdded[];
  hiddenWork: number;
}
export type StudentPanelState =
  | ({ panel: PanelCode; state: 'ready' } & StudentPanelSetup)
  /** `not_connected`: no address or token. `update_needed`: the panel build has no student questions. */
  | { panel: PanelCode; state: 'not_connected' | 'update_needed' | 'error'; message: string };
export interface StudentSetupView {
  panels: StudentPanelState[];
  canFlip: boolean;
  canEdit: boolean;
}

const names = z.string().refine((n) => byName.has(n), 'No such student question');
const reason = z.string().trim().min(5, 'Say why in a few words').max(500);
const panels = z.array(PanelCode).min(1, 'Choose at least one panel').max(20);

export const StudentSwitch = z.object({ panels, enabled: z.boolean(), reason }).strict();
export type StudentSwitch = z.infer<typeof StudentSwitch>;

/** One question on or off, or its wording ("" goes back to the first wording), on these panels. */
export const StudentQuestionUpdate = z
  .object({
    panels,
    question: names,
    on: z.boolean().optional(),
    label: z
      .string()
      .trim()
      .max(200)
      .regex(/^[^<>]*$/, 'Please write it without < and >')
      .optional(),
    reason,
  })
  .strict()
  .refine((b) => b.on !== undefined || b.label !== undefined, 'Nothing to change');
export type StudentQuestionUpdate = z.infer<typeof StudentQuestionUpdate>;

/** One text members typed under Other, as a panel tells it. Never who wrote it. */
export interface StudentTyped {
  panel: PanelCode;
  question: string;
  label: string;
  /** The list it would join: a country, a level, a field, a branch ... or "" for a list everybody sees. */
  scope: string;
  text: string;
  members: number;
  countries: Record<string, number>;
}
export interface StudentTypedView {
  panels: { panel: PanelCode; ok: boolean; message: string | null; total: number }[];
  items: StudentTyped[];
  canDecide: boolean;
}

export const STUDENT_TYPED_ACTIONS = ['add', 'merge', 'remove', 'drop'] as const;
/**
 * - add: the text (or the corrected `label`) joins that list, and the members who typed it get it as their answer
 * - merge: it is the listed option `to`
 * - remove: it stays out of the list and leaves the queue; the members keep "Other"
 * - drop: takes back an earlier "add"
 */
export const StudentTypedDecision = z
  .object({
    panel: PanelCode,
    question: names,
    scope: z.string().trim().max(200).default(''),
    text: z.string().trim().min(1).max(120),
    action: z.enum(STUDENT_TYPED_ACTIONS),
    label: z.string().trim().min(2).max(80).optional(),
    to: z.string().trim().min(1).max(200).optional(),
    /** With add: also put it in the same list of the other panels. */
    everywhere: z.boolean().default(false),
  })
  .strict()
  .refine((b) => b.action !== 'merge' || b.to, { path: ['to'], message: 'Choose the answer it belongs to' });
export type StudentTypedDecision = z.infer<typeof StudentTypedDecision>;
export interface StudentTypedResult {
  /** Members whose answer changed. */
  members: number;
  answer: string | null;
  /** The other panels that took it too, and those that did not. */
  also: { panel: PanelCode; ok: boolean; message: string | null }[];
}

export const StudentListQuery = z
  .object({
    panel: PanelCode,
    question: names,
    scope: z.string().max(200).default(''),
    q: z.string().max(100).default(''),
  })
  .strict();
export type StudentListQuery = z.infer<typeof StudentListQuery>;
