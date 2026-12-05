// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import * as lite from './index';

describe('@zephyrex/lite', () => {
  it('exports the record handlers, the owners (local and accounts) and the request helpers', () => {
    expect(Object.keys(lite).sort()).toEqual(
      [
        'ApiError',
        'LOCAL_OWNER_ID',
        'MAX_BODY_BYTES',
        'SESSION_COOKIE',
        'accountRoutes',
        'accountsOwner',
        'hashPassword',
        'refuseCrossSiteWrite',
        'secureCompare',
        'sessionAccount',
        'sessionToken',
        'verifyPassword',
        'apiErrorResponse',
        'columnsOf',
        'crudRoutes',
        'mergeRoutes',
        'mountRoutes',
        'routeFor',
        'fieldsOf',
        'jsonList',
        'jsonObject',
        'plain',
        'setErrorReporter',
        'STATUS',
        'KEEPALIVE_MS',
        'KEEP_FINISHED_MS',
        'createDetachedStreams',
        'detachedStreams',
        'streamRoutes',
        'collectionRoutes',
        'entityTag',
        'evaluateIfMatch',
        'frameworkTimestamp',
        'localOwner',
        'logUnexpected',
        'nextUpdateStamp',
        'notFound',
        'optionalString',
        'parseBody',
        'readBytes',
        'readJsonObject',
        'recordError',
        'recordRoutes',
        'requiredString',
        'toDto',
        'validationError',
      ].sort(),
    );
  });
});
