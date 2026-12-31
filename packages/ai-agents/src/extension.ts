// SPDX-License-Identifier: AGPL-3.0-or-later
import { CONVERSATION_PAGE } from '@zephyrex/conversations';
import type { ZephyrexClientExtension } from 'zephyrex';
import { aiAgentsExtension as registered } from 'zephyrex/extensions';
import { AgentPage } from './AgentPage';
import { AgentsPage } from './AgentsPage';
import { ConversationAgentsSlot } from './ConversationAgents';
import { ExtensionChoices } from './ExtensionChoices';
import { ProjectPage } from './ProjectPage';
import { ProjectsPage } from './ProjectsPage';
import { AGENTS_PATH, PROJECTS_PATH } from './routes';
import { TeamExtensionRules } from './TeamExtensionRules';

const EXTENSION_CHOICES_PRIORITY = 45;

/** The AI agents client extension with its pages and menu entries, for an app's `extensions`. */
export const aiAgentsExtension: ZephyrexClientExtension = {
  ...registered,
  privateRoutes: [AGENTS_PATH, PROJECTS_PATH],
  pages: [
    { path: AGENTS_PATH, component: AgentsPage },
    { path: `${AGENTS_PATH}/:agentId`, component: AgentPage },
    { path: PROJECTS_PATH, component: ProjectsPage },
    { path: `${PROJECTS_PATH}/:projectId`, component: ProjectPage },
  ],
  navItems: [
    { title: 'Agents', url: AGENTS_PATH },
    { title: 'Projects', url: PROJECTS_PATH },
  ],
  // A chat's own page lists the agents in it, and seats more there.
  pageSlots: { [CONVERSATION_PAGE]: [{ position: 'after', component: ConversationAgentsSlot }] },
  // A team's admins say which extensions its agents may use; each person chooses where it is left to them.
  teamSections: [TeamExtensionRules],
  managementTabs: [
    { id: 'agent-extensions', label: 'Agent extensions', component: ExtensionChoices, priority: EXTENSION_CHOICES_PRIORITY },
  ],
};
