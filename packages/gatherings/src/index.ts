// SPDX-License-Identifier: AGPL-3.0-or-later
// The client half of the server's gatherings extension (zephyrex[gatherings]): events a host
// invites people to, with yes, maybe or no, a waitlist, other times proposed, and calendars.
export { gatheringsExtension } from './extension';
export { GatheringForm } from './GatheringForm';
export type { GatheringFormProps } from './GatheringForm';
export {
  GATHERINGS_ENDPOINT,
  gatheringsApi,
  STALE_GATHERING,
  TOO_MANY_NOTICES,
  useGathering,
  useMyGatherings,
} from './gatheringsApi';
export type { GatheringChanges, NewGathering } from './gatheringsApi';
export { ANSWERS, answerLabel, GatheringSchema, gatheringIcs, LIMITS, standing } from './gatheringsModel';
export type { Answer, Booked, Gathering, GatheringPerson, GuestEntry, Proposal } from './gatheringsModel';
export { GatheringsPage } from './GatheringsPage';
export type { GatheringsPageProps } from './GatheringsPage';
export { GatheringView } from './GatheringView';
export type { GatheringViewProps } from './GatheringView';
export { GATHERINGS_PATH } from './routes';
