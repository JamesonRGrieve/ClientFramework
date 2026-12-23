// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useCallback } from 'react';
import type { KeyedMutator } from 'swr';
import { z } from 'zod';
import { StaleWriteError } from '../../../client';
import { useClient, useRead } from '../../../hooks';
import { type Conflict, useGuardedSave } from '../../../useGuardedSave';
import { rememberDeletion, useDeletionNotice } from './deletionNotice';
import { type ProfileChanges, type UserProfile, UserProfileResponseSchema, UserProfileSchema } from './profileModel';

export const PROFILE_ENDPOINT = '/v1/user';

/**
 * Where the user downloads everything the server holds about them: the server's self-service
 * export, at most five times an hour (past that it answers 429).
 */
const DATA_EXPORT = '/v1/privacy/export';

const PasswordChangeResponseSchema = z.object({ message: z.string() });

/**
 * What the server keeps after deleting an account: per eraser, until when (ISO 8601, UTC) or
 * `forever`. Empty when nothing is kept. Only what the server chooses to say is here.
 */
const RetainedSchema = z.object({
  retained: z.record(z.string(), z.union([z.literal('forever'), z.iso.datetime({ offset: true, local: true })])),
});

export type Retained = z.infer<typeof RetainedSchema>['retained'];

export interface ProfileState {
  profile: UserProfile | undefined;
  error: Error | undefined;
  isLoading: boolean;
  mutate: KeyedMutator<UserProfile>;
  /**
   * PUT only the changed fields, guarded by `seen`, the profile the form was filled from: true
   * once saved, false when someone changed it first (see `conflict`).
   */
  update: (seen: UserProfile, changes: ProfileChanges) => Promise<boolean>;
  /** An update refused because the profile changed first, until resolved or discarded. */
  conflict: Conflict<UserProfile> | null;
  resolve: (merged: Partial<UserProfile>) => Promise<boolean>;
  discard: () => void;
  /** PATCH the password; resolves with the server's confirmation. */
  changePassword: (currentPassword: string, newPassword: string) => Promise<string>;
  /**
   * DELETE the account, guarded by the profile as loaded; the server erases what it holds first.
   * Resolves with what it keeps, and until when; the profile is not asked for again after it.
   */
  deleteAccount: () => Promise<Retained>;
  /** Where to download the user's data (at most five times an hour). */
  exportUrl: string;
}

/** The signed-in user's own profile, with the self-service writes the server allows. */
export function useProfile(): ProfileState {
  const client = useClient();
  // Held outside the component: deleting the account ends its session, which remounts the page.
  const deleted = useDeletionNotice() !== null;
  const { data, error, isLoading, mutate } = useRead(
    PROFILE_ENDPOINT,
    async (reader, path) => UserProfileResponseSchema.parse(await reader.get(path)).user,
    // Once the account is deleted its session is gone too: asking again (on focus, say) would only
    // draw a 401, so nothing is asked while the outcome is up (the page shows only that). Not paused:
    // SWR decides a new key's first read with the config of the render before, so a read paused
    // there (signed out, outcome up) and keyed by the next sign-in was never made.
    { enabled: !deleted },
  );

  const write = useCallback(
    async (seen: UserProfile, changes: Partial<UserProfile>): Promise<void> => {
      const { user } = UserProfileResponseSchema.parse(await client.put(PROFILE_ENDPOINT, { user: changes }, seen));
      await mutate(user, { revalidate: false });
    },
    [client, mutate],
  );
  const { save: update, conflict, resolve, discard } = useGuardedSave(write, UserProfileSchema);

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string): Promise<string> => {
      if (data === undefined) {
        throw new Error('The profile has not loaded yet.');
      }
      try {
        return PasswordChangeResponseSchema.parse(
          await client.patch(PROFILE_ENDPOINT, { current_password: currentPassword, new_password: newPassword }, data),
        ).message;
      } catch (failure) {
        if (!(failure instanceof StaleWriteError)) {
          throw failure;
        }
        // The account changed elsewhere first: show it as it is now, and let the user try again.
        await (failure.current === null
          ? mutate()
          : mutate(UserProfileSchema.parse(failure.current), { revalidate: false }));
        throw new Error('Your account changed since this page loaded. It has been refreshed; change your password again.', {
          cause: failure,
        });
      }
    },
    [client, data, mutate],
  );

  const deleteAccount = useCallback(async (): Promise<Retained> => {
    if (data === undefined) {
      throw new Error('The profile has not loaded yet.');
    }
    const { retained } = RetainedSchema.parse(await client.delete(PROFILE_ENDPOINT, data));
    rememberDeletion(retained);
    return retained;
  }, [client, data]);

  const exportUrl = client.url(DATA_EXPORT);

  return {
    profile: data,
    error,
    isLoading,
    mutate,
    update,
    conflict,
    resolve,
    discard,
    changePassword,
    deleteAccount,
    exportUrl,
  };
}
