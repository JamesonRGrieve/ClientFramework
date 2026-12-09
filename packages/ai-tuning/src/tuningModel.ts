// SPDX-License-Identifier: AGPL-3.0-or-later
import { MAX_DATASET_BYTES, MAX_MODEL_CHARACTERS, MAX_SUFFIX_CHARACTERS } from './tuningApi';

/** The provider's statuses, in words; one this page doesn't know shows as the provider wrote it. */
const STATUS_WORDS: Readonly<Record<string, string>> = {
  validating_files: 'Checking the files',
  queued: 'Queued',
  running: 'Training',
  succeeded: 'Done',
  failed: 'Failed',
  cancelled: 'Cancelled',
};

/** The statuses a job stays in: cancelling or refreshing one changes nothing more. */
const FINISHED: ReadonlySet<string> = new Set(['succeeded', 'failed', 'cancelled']);

export const statusWords = (status: string): string => STATUS_WORDS[status] ?? status;

export const isFinished = (status: string): boolean => FINISHED.has(status);

/** What the start form holds: the account, the model, the datasets as read, and the optional settings as typed. */
export interface JobDraft {
  accountId: string;
  baseModel: string;
  training: string;
  validation: string;
  suffix: string;
  epochs: string;
}

export const EMPTY_DRAFT: JobDraft = { accountId: '', baseModel: '', training: '', validation: '', suffix: '', epochs: '' };

const bytes = (text: string): number => new TextEncoder().encode(text).length;
const BYTES_PER_MIB = 1_048_576;

/** Why `draft` can't be sent, in the server's terms, or null when it can. The server checks every line itself. */
export function draftProblem(draft: JobDraft): string | null {
  if (draft.accountId === '') {
    return 'Choose the account to train on.';
  }
  const baseModel = draft.baseModel.trim();
  if (baseModel === '' || baseModel.length > MAX_MODEL_CHARACTERS) {
    return `Name the model to tune (at most ${String(MAX_MODEL_CHARACTERS)} characters).`;
  }
  if (draft.training.trim() === '') {
    return 'Choose a training file: chat-format JSONL, one example a line.';
  }
  if (bytes(draft.training) > MAX_DATASET_BYTES || bytes(draft.validation) > MAX_DATASET_BYTES) {
    return `Each file is at most ${String(MAX_DATASET_BYTES / BYTES_PER_MIB)} MiB.`;
  }
  if (draft.suffix.trim().length > MAX_SUFFIX_CHARACTERS) {
    return `The suffix is at most ${String(MAX_SUFFIX_CHARACTERS)} characters.`;
  }
  if (draft.epochs !== '' && !/^[1-9]\d*$/.test(draft.epochs.trim())) {
    return 'Epochs is a positive whole number, or blank for the provider’s choice.';
  }
  return null;
}
