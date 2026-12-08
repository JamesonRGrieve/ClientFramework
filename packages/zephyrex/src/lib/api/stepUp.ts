// SPDX-License-Identifier: AGPL-3.0-or-later
import { z } from 'zod';
import { HTTP_STATUS } from './httpStatus';

/**
 * The server's step-up refusal: a 401 whose detail is `step_up_required`, with the sign-in window
 * in seconds. Any other 401 is an ended session.
 */
const NamedProviderSchema = z.object({ id: z.string(), name: z.string() });

/** How this user may sign in again, as the server lists them (the push after server 7bf21792). */
const SignInMethodsSchema = z.object({
  password: z.boolean(),
  passkey: z.boolean(),
  oauth: z.array(NamedProviderSchema),
  saml: z.array(NamedProviderSchema),
});

/** The ways a step-up can be satisfied: a password, a passkey, or one of the named providers. */
export type SignInMethods = z.infer<typeof SignInMethodsSchema>;

const StepUpBodySchema = z.object({
  detail: z.object({
    code: z.literal('step_up_required'),
    message: z.string(),
    max_age_seconds: z.number().int().nonnegative(),
    // Read leniently: a server without it, or a list this client can't read, gives none.
    sign_in_methods: SignInMethodsSchema.optional().catch(undefined),
  }),
});

/**
 * The action needs a recent sign-in, and this session's is older (a step-up). The session itself
 * stands: the user signs in again (password, then a second factor if they have one) and the action
 * is sent again. Neither client takes the signed-out path for it, and nothing retries it by itself.
 *
 * Both clients throw it in place of their ApiError for this 401: check `isStepUpRequired` before
 * an `instanceof ApiError` that would read a 401 as signed out. It carries `status` 401, so a
 * failed read shown through LoadProblem is not tried again every 10 s.
 */
export class StepUpRequiredError extends Error {
  readonly status = HTTP_STATUS.UNAUTHORIZED;
  readonly code = 'step_up_required';
  /** How recent a sign-in the action needs, in seconds (the server's window, 900 by default). */
  readonly maxAgeSeconds: number;
  /** How the user may sign in again, when the server said; absent from a server that doesn't. */
  readonly signInMethods?: SignInMethods;

  constructor(message: string, maxAgeSeconds: number, signInMethods?: SignInMethods) {
    super(message);
    this.name = 'StepUpRequiredError';
    this.maxAgeSeconds = maxAgeSeconds;
    if (signInMethods !== undefined) {
      this.signInMethods = signInMethods;
    }
  }
}

/** The step-up refusal a 401's `body` carries, or null when it is any other 401. */
export function stepUpRefusal(body: string): StepUpRequiredError | null {
  try {
    const parsed = StepUpBodySchema.safeParse(JSON.parse(body));
    if (!parsed.success) {
      return null;
    }
    const { message, max_age_seconds: maxAge, sign_in_methods: methods } = parsed.data.detail;
    return new StepUpRequiredError(message, maxAge, methods);
  } catch {
    // Not JSON: not the step-up refusal.
    return null;
  }
}

/**
 * Whether `error` asks for a recent sign-in rather than saying the session ended. Generic, as
 * `isAbortError` is, so a catch clause's variable goes in as it is, with no cast.
 */
export function isStepUpRequired<E>(error: E): error is E & StepUpRequiredError {
  return error instanceof StepUpRequiredError;
}
