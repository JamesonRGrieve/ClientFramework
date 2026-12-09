// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { MAX_DATASET_BYTES, MAX_SUFFIX_CHARACTERS } from './tuningApi';
import { draftProblem, EMPTY_DRAFT, isFinished, type JobDraft, statusWords } from './tuningModel';

const READY: JobDraft = {
  ...EMPTY_DRAFT,
  accountId: 'inst-1',
  baseModel: 'gpt-4o-mini-2024-07-18',
  training: '{"messages":[]}',
};

describe('tuningModel', () => {
  it('words the provider’s statuses, and shows one it doesn’t know as written', () => {
    expect(statusWords('running')).toBe('Training');
    expect(statusWords('validating_files')).toBe('Checking the files');
    expect(statusWords('paused_by_provider')).toBe('paused_by_provider');
  });

  it('knows which jobs are finished', () => {
    expect(['succeeded', 'failed', 'cancelled'].every(isFinished)).toBe(true);
    expect(isFinished('running')).toBe(false);
  });

  it('accepts a draft with an account, a model and a training file', () => {
    expect(draftProblem(READY)).toBeNull();
    expect(draftProblem({ ...READY, epochs: '3', suffix: 'support' })).toBeNull();
  });

  it('says what is missing or wrong, one thing at a time', () => {
    expect(draftProblem(EMPTY_DRAFT)).toBe('Choose the account to train on.');
    expect(draftProblem({ ...READY, baseModel: ' ' })).toMatch(/^Name the model to tune/);
    expect(draftProblem({ ...READY, training: '' })).toMatch(/^Choose a training file/);
    expect(draftProblem({ ...READY, training: 'x'.repeat(MAX_DATASET_BYTES + 1) })).toBe('Each file is at most 10 MiB.');
    expect(draftProblem({ ...READY, suffix: 's'.repeat(MAX_SUFFIX_CHARACTERS + 1) })).toBe(
      'The suffix is at most 64 characters.',
    );
    expect(draftProblem({ ...READY, epochs: '0' })).toMatch(/^Epochs is a positive whole number/);
    expect(draftProblem({ ...READY, epochs: '2.5' })).toMatch(/^Epochs is a positive whole number/);
  });
});
