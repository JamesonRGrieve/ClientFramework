// SPDX-License-Identifier: AGPL-3.0-or-later
// The client half of the server's privacy extension (zephyrex[privacy]): legal holds on a user's
// data, which ROOT places and releases; while one is in place nothing of the user's is erased.
export { privacyExtension } from './extension';
export { LegalHolds, STALE_HOLD } from './LegalHolds';
export {
  LEGAL_HOLD_ENDPOINT,
  LegalHoldSchema,
  legalHoldPath,
  MAX_REASON,
  placeLegalHold,
  releaseLegalHold,
  useLegalHold,
} from './legalHoldApi';
export type { LegalHold } from './legalHoldApi';
