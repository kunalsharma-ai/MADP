import { z } from 'zod';
import type { BrandSelection } from './auth.js';
import type { DataMode } from './audience.js';
import { ExportScreen } from './files.js';

/**
 * Second-admin approval for every download (Kunal, 28 Dec 2026: "koi bhi user download kare kuch bhi toh second admin
 * ka approval lage"). A download button makes the file and keeps it encrypted in MADP; a different admin with
 * `export.approve` approves or rejects it; the admin who asked then downloads it once, within 24 hours.
 */
export const DOWNLOAD_LINK_HOURS = 24;
/** A request nobody decided is closed after this many days, and its file is erased. */
export const DOWNLOAD_PENDING_DAYS = 7;
/** Why the admin needs the file, URI-encoded, on every export route. */
export const DOWNLOAD_REASON_HEADER = 'x-madp-download-reason';
export const DownloadReason = z.string().trim().min(5, 'Say why, in at least 5 characters').max(500);

export const DOWNLOAD_STATES = ['pending', 'approved', 'rejected', 'downloaded', 'expired'] as const;
export type DownloadState = (typeof DOWNLOAD_STATES)[number];

export const DownloadDecision = z
  .object({ decision: z.enum(['approve', 'reject']), note: z.string().trim().max(500).optional() })
  .refine((d) => d.decision === 'approve' || (d.note ?? '').length >= 5, {
    message: 'Say why you reject it, in at least 5 characters',
    path: ['note'],
  });
export type DownloadDecision = z.infer<typeof DownloadDecision>;

/** A text file the browser made itself (a CSV of ticked rows, a guide), sent through the same approval. */
export const TextExportRequest = z.object({
  screen: ExportScreen,
  title: z.string().trim().min(1).max(160),
  name: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,79}\.(csv|md)$/),
  content: z.string().min(1).max(5_000_000),
  rows: z.number().int().min(0).max(1_000_000).optional(),
});
export type TextExportRequest = z.infer<typeof TextExportRequest>;

/** The answer of every export route: nothing is downloaded yet. */
export interface DownloadRequested {
  requested: true;
  id: string;
  title: string;
}

export interface DownloadRequestView {
  id: string;
  brand: BrandSelection;
  dataMode: DataMode;
  title: string;
  fileName: string;
  format: string;
  sizeBytes: number;
  rows: number | null;
  /** Column names in the file, and the filters it was made with. Never the values. */
  columns: string[];
  scope: string | null;
  pii: boolean;
  reason: string;
  state: DownloadState;
  requestedBy: string | null;
  requestedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  /** Approved: when the one-time download closes. */
  expiresAt: string | null;
  downloadedAt: string | null;
  mine: boolean;
  canDecide: boolean;
}
export interface DownloadList {
  /** Waiting for this admin's decision. */
  waiting: DownloadRequestView[];
  /** This admin's own requests, newest first. */
  mine: DownloadRequestView[];
  /** Decided requests of other admins, for those who may approve. */
  history: DownloadRequestView[];
  canApprove: boolean;
}
export interface DownloadAlerts {
  waiting: number;
  ready: number;
}
