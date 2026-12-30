// SPDX-License-Identifier: AGPL-3.0-or-later
import { ACTIVITY_PARAM, linkTo } from 'zephyrex';

/** Where the agent and project pages mount in the app (the extension's routes and links). */
export const AGENTS_PATH = '/agents';
export const PROJECTS_PATH = '/projects';

/** The name an agent's page takes injected content under (an extension's `pageSlots`), handed `{ agentId }`. */
export const AGENT_PAGE = 'agent';

export const agentPagePath = (agentId: string): string => `${AGENTS_PATH}/${encodeURIComponent(agentId)}`;
/** A link that opens an agent's page at one activity, its turn opened: `?activity=<id>`. */
export const activityLinkPath = (agentId: string, activityId: string): string =>
  linkTo(agentPagePath(agentId), ACTIVITY_PARAM, activityId);
export const projectPagePath = (projectId: string): string => `${PROJECTS_PATH}/${encodeURIComponent(projectId)}`;
