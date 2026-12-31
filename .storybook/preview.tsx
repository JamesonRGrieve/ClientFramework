// SPDX-License-Identifier: AGPL-3.0-or-later
import type { AnyHandler } from 'msw';
import type { MswParameter, mswLoader as MswLoader } from 'msw-storybook-addon/csf3';
import React from 'react';
import { TooltipProvider } from '../packages/zephyrex/src/components/ui/tooltip';
import { BUILT_IN_ROLES_PATH, DEFAULT_BUILT_IN_ROLES } from '../packages/zephyrex/src/lib/zephyrex/builtInRoles';
import './storybook.css';

type MswStoryLoader = ReturnType<typeof MswLoader>;

let msw: Promise<MswStoryLoader> | undefined;

/** A story's own handlers, in any of the forms `parameters.msw` takes (as the addon reads them). */
function storyHandlers(parameter: MswParameter | undefined): AnyHandler[] {
  if (parameter === undefined) {
    return [];
  }
  if (Array.isArray(parameter)) {
    return parameter;
  }
  const { handlers } = parameter;
  if (handlers === undefined) {
    return [];
  }
  return Array.isArray(handlers) ? handlers : Object.values(handlers).flat();
}

/**
 * msw-storybook-addon's loader, with answers every story gets unless it mocks the request itself. A
 * story's handlers go first: the addon hands the list to msw, which answers with the first handler
 * that matches. The defaults are needed by stories that mock nothing: the shell asks the server which
 * extensions it runs on every signed-in page, and unanswered, that went to the network, failed, and
 * put the extensions banner on stories that have nothing to do with extensions.
 */
async function loadMsw(): Promise<MswStoryLoader> {
  // msw/http: the HTTP half is all the defaults need.
  const [{ mswLoader }, { http, HttpResponse }] = await Promise.all([
    import('msw-storybook-addon/csf3'),
    import('msw/http'),
  ]);
  const load = mswLoader();
  const defaults: AnyHandler[] = [
    // The default for every story: the server runs no extensions. A story that needs some overrides it
    // with its own `/v1/extension` handler (testing/msw's `serverExtensions(...)`, or a failing answer).
    http.get('*/v1/extension', () => HttpResponse.json({ extensions: [] })),
    // The server's built-in roles, at its default ids: role checks read them, never fixed ids.
    http.get(`*${BUILT_IN_ROLES_PATH}`, () => HttpResponse.json({ roles: DEFAULT_BUILT_IN_ROLES })),
  ];
  return async (context) => {
    // The loader is given this render's own context, not a copy: it sets `context.msw`, and the addon's
    // beforeEach starts a second worker when that is missing (the global WebSocket is then patched
    // twice, and every story fails). This render's parameters get the defaults added to them.
    context.parameters = { ...context.parameters, msw: [...storyHandlers(context.parameters.msw), ...defaults] };
    return load(context);
  };
}

/**
 * msw-storybook-addon's loader, imported the first time a story loads rather than with the preview,
 * so importing this module (preview.test.ts) does not pull in msw. A cold `import('./preview')` took
 * over 30 s on a loaded runner when it did (zcui-b22).
 */
async function mswStoryLoader(context: Parameters<MswStoryLoader>[0]): ReturnType<MswStoryLoader> {
  msw ??= loadMsw();
  const load = await msw;
  return load(context);
}

const preview = {
  parameters: {
    actions: { argTypesRegex: '^on[A-Z].*' },
    controls: { matchers: { color: /(background|color)$/i, date: /Date$/ } },
    // No docs.page: Storybook's own DocsPage is Title, Subtitle, Description, Primary, Controls and
    // Stories, the page this file used to spell out (and import addon-docs' blocks for).
    nextjs: {
      appDirectory: true, // Set to true if your project uses the app directory
    },
  },
  // A loader, not a parameter: Storybook runs preview-level loaders before each story. The addon's
  // default worker starts quietly and lets requests no story mocks through to the network.
  loaders: [mswStoryLoader],
  // The providers ZephyrexApp puts around every page, so a story sees the tree it renders in. Without
  // TooltipProvider any story holding a Tooltip fails ("`Tooltip` must be used within `TooltipProvider`").
  decorators: [
    (Story: React.ComponentType) => (
      <TooltipProvider>
        <Story />
      </TooltipProvider>
    ),
  ],
};

export default preview;
