// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { AccessDenials } from './AccessDenials';
import { denialHandlers, denialOf, INTERN_ROLE, peopleHandlers, RECORD, TEAM, TEAMMATE } from './denials.mocks';
import { withSignedIn, withZephyrexApi } from '@/testing/storyRoot';

const meta: Meta<typeof AccessDenials> = {
  title: 'zephyrex/pages/access/AccessDenials',
  component: AccessDenials,
  args: { resourceType: RECORD.type, resourceId: RECORD.id },
  parameters: {
    nextjs: { appDirectory: true },
    layout: 'padded',
    msw: {
      handlers: denialHandlers([
        denialOf('denial-grace', { user_id: TEAMMATE, deny_edit: true, deny_share: true }),
        denialOf('denial-interns', {
          team_id: TEAM,
          role_id: INTERN_ROLE,
          deny_view: true,
          expires_at: '2027-01-31T23:59:59Z',
        }),
      ]),
    },
  },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof AccessDenials>;

/** A teammate may not change or share the agent, and the team's interns may not see it until February. */
export const SomeoneKeptOut: Story = {};

/** Nobody kept out yet: the form names a person or a team, what they may not do, and until when. */
export const NobodyYet: Story = { parameters: { msw: { handlers: denialHandlers([]) } } };

/** A viewer who may not share the record: the server shows them no denials, and they change none. */
export const MayNotShare: Story = { parameters: { msw: { handlers: denialHandlers([], { mayShare: false }) } } };

/** A server without acl_rbac: nobody can be kept out by name, and nothing is asked. */
export const ServerWithoutDenials: Story = { parameters: { msw: { handlers: peopleHandlers() } } };
