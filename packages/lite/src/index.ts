// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * @zephyrex/lite: the API a Zephyrex app's lite edition answers from its own Next.js route
 * handlers, in exactly the shape server-framework answers it, so one UI runs on either back end.
 * Server-only: import it from `route.lite.ts` handlers, never from a client component.
 */

export {
  type AccountStore,
  accountRoutes,
  accountsOwner,
  hashPassword,
  type LocalAccount,
  SESSION_COOKIE,
  secureCompare,
  sessionAccount,
  sessionToken,
  verifyPassword,
} from './accounts';
export {
  ApiError,
  apiErrorResponse,
  type ErrorDetail,
  logUnexpected,
  recordError,
  setErrorReporter,
  validationError,
  type ValueSource,
} from './apiErrors';
export { type Column, type Columns, columnsOf, type FieldValue, fieldsOf, jsonList, jsonObject, plain } from './columns';
export { entityTag, evaluateIfMatch, type IfMatchResult, nextUpdateStamp } from './conditionalRequest';
export {
  type BeginOptions,
  createDetachedStreams,
  type DetachedStreamOptions,
  type DetachedStreams,
  detachedStreams,
  KEEP_FINISHED_MS,
  KEEPALIVE_MS,
  type StreamNow,
  type StreamRun,
} from './detachedStreams';
export { LOCAL_OWNER_ID, localOwner, refuseCrossSiteWrite } from './localOwner';
export {
  collectionRoutes,
  frameworkTimestamp,
  notFound,
  type Owner,
  parseBody,
  type OwnerResolver,
  type RecordRow,
  type ResourceSpec,
  recordRoutes,
  toDto,
} from './records';
export {
  type CatchAllHandler,
  crudRoutes,
  mergeRoutes,
  type MountOptions,
  mountRoutes,
  type ResourceRoutes,
  type RouteHandler,
  type RouteMethod,
  type RouteMethods,
  type RouteTable,
  routeFor,
} from './routes';
export { MAX_BODY_BYTES, optionalString, readBytes, readJsonObject, requiredString } from './requestBody';
export { STATUS } from './status';
export { type StreamRouteSpec, type StreamRoutes, streamRoutes } from './streamRoutes';
