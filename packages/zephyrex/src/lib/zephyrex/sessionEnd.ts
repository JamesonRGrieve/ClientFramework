// SPDX-License-Identifier: AGPL-3.0-or-later
// What a 401 means for the page, in one place: ZephyrexClient and useUpload both answer it here,
// so an ended session is handled alike whichever request met it. Internal: not a package export.
import { type StepUpRequiredError, stepUpRefusal } from '../api/stepUp';
import { notifySessionChanged } from './sessionSignal';

/**
 * The message a page posts its service worker when the session has ended without a /logout
 * navigation (it expired, or an API sign-out): the worker purges its cached API answers. The
 * literal is the contract with the worker.
 */
export const SIGNED_OUT_MESSAGE = { type: 'zephyrex:signed-out' } as const;

/** The session (`sessionIdentity`) the worker was last told had ended; null before the first. */
let signedOutPostedFor: string | null = null;

/**
 * Tells the page's service worker, once per session, that the session a request was sent with has
 * ended: a later session in the same page life (another sign-in) is told of again when it ends.
 */
function postSignedOut(sentAs: string): void {
  // No page (SSR), or a browser without service workers: nothing to tell.
  if (sentAs === signedOutPostedFor || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  const { controller } = navigator.serviceWorker;
  if (controller === null) {
    return;
  }
  signedOutPostedFor = sentAs;
  controller.postMessage(SIGNED_OUT_MESSAGE);
}

/**
 * Answers a 401 to a request sent as the session `sentAs`, whose answer's body is `body`.
 *
 * A step-up refusal leaves the session as it was: nothing ended, so no one is told, and the
 * refusal is returned for the caller to throw. Any other 401 ended the session (the server cleared
 * its cookies with the answer): the service worker is told once per session, every session reader
 * looks again, and null is returned for the caller to throw its own error.
 */
export function answerUnauthorized(body: string, sentAs: string): StepUpRequiredError | null {
  const stepUp = stepUpRefusal(body);
  if (stepUp !== null) {
    return stepUp;
  }
  postSignedOut(sentAs);
  notifySessionChanged();
  return null;
}
