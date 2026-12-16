// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useCallback } from 'react';
import type { SWRResponse } from 'swr';
import {
  ApiError,
  type GuardedSave,
  recordApi,
  useClient,
  useGuardedSave,
  useList,
  useProtectedKey,
  useTypedSWR,
  type ZephyrexClient,
} from 'zephyrex';
import { z } from 'zod';

export const PROJECT_ENDPOINT = '/v1/project';
export const PROJECT_CONTEXT_PROMPT_ENDPOINT = '/v1/project_context_prompt';
export const PROJECT_CONVERSATION_ENDPOINT = '/v1/project_conversation';

const HTTP_NOT_FOUND = 404;

const optionalText = z.string().nullable().optional();
const versioned = { created_at: optionalText, updated_at: optionalText };

/** A project: a container for conversations, with prompts put into their context; projects nest. */
export const ProjectSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: optionalText,
  parent_id: optionalText,
  user_id: optionalText,
  team_id: optionalText,
  ...versioned,
});
export type Project = z.infer<typeof ProjectSchema>;

/** A prompt put into the context of the project's conversations. */
export const ProjectContextPromptSchema = z.object({
  id: z.string(),
  project_id: z.string(),
  prompt_id: z.string(),
  ...versioned,
});
export type ProjectContextPrompt = z.infer<typeof ProjectContextPromptSchema>;

/** A conversation filed in the project. */
export const ProjectConversationSchema = z.object({
  id: z.string(),
  project_id: z.string(),
  conversation_id: z.string(),
  ...versioned,
});
export type ProjectConversation = z.infer<typeof ProjectConversationSchema>;

const ProjectEnvelopeSchema = z.object({ project: ProjectSchema });

/** What a change to a project may send: its words, and the project it sits in. */
type ProjectChanges = Partial<Pick<Project, 'name' | 'description' | 'parent_id'>>;

const projectRecords = recordApi<Project, NewProject, ProjectChanges>({
  endpoint: PROJECT_ENDPOINT,
  resource: 'project',
  schema: ProjectSchema,
});
/** A link is made and removed, never changed. */
const promptLinks = recordApi<ProjectContextPrompt, { project_id: string; prompt_id: string }>({
  endpoint: PROJECT_CONTEXT_PROMPT_ENDPOINT,
  resource: 'project_context_prompt',
  schema: ProjectContextPromptSchema,
});
const filings = recordApi<ProjectConversation, { project_id: string; conversation_id: string }>({
  endpoint: PROJECT_CONVERSATION_ENDPOINT,
  resource: 'project_conversation',
  schema: ProjectConversationSchema,
});

/** The projects the user can see, by name. */
export function useProjects(): SWRResponse<Project[], Error, undefined> {
  return useList(PROJECT_ENDPOINT, 'projects', ProjectSchema, { sort: (a, b) => a.name.localeCompare(b.name) });
}

/** One project, or `null` when it doesn't exist or isn't the user's to see (the server answers 404 for both). */
export function useProject(id: string): SWRResponse<Project | null, Error, undefined> {
  const client = useClient();
  return useTypedSWR<Project | null>(useProtectedKey(projectRecords.path(id)), async () => {
    try {
      return ProjectEnvelopeSchema.parse(await client.get(projectRecords.path(id))).project;
    } catch (error) {
      if (error instanceof ApiError && error.status === HTTP_NOT_FOUND) {
        return null;
      }
      throw error;
    }
  });
}

/** The project's context prompts. */
export function useProjectContextPrompts(projectId: string): SWRResponse<ProjectContextPrompt[], Error, undefined> {
  return useList(PROJECT_CONTEXT_PROMPT_ENDPOINT, 'project_context_prompts', ProjectContextPromptSchema, {
    params: { project_id: projectId },
  });
}

/** The conversations filed in the project. */
export function useProjectConversations(projectId: string): SWRResponse<ProjectConversation[], Error, undefined> {
  return useList(PROJECT_CONVERSATION_ENDPOINT, 'project_conversations', ProjectConversationSchema, {
    params: { project_id: projectId },
  });
}

/** What a new project is made from: a name, and the project it sits in, if any. A type, not an interface: it is sent as a JSON body, whose type needs an index signature. */
export type NewProject = {
  name: string;
  description: string | null;
  parent_id: string | null;
};

/** Makes a project the user's; resolves to what the server stored. */
export async function createProject(client: ZephyrexClient, project: NewProject): Promise<Project> {
  return projectRecords.create(client, project);
}

/** Puts a prompt into the context of the project's conversations. */
export async function linkProjectPrompt(client: ZephyrexClient, projectId: string, promptId: string): Promise<void> {
  await promptLinks.create(client, { project_id: projectId, prompt_id: promptId });
}

/** Files a conversation in the project. */
export async function fileConversation(client: ZephyrexClient, projectId: string, conversationId: string): Promise<void> {
  await filings.create(client, { project_id: projectId, conversation_id: conversationId });
}

export interface ProjectActions {
  /** `update.save(project, changes)`: change it, guarded by it as loaded. */
  update: GuardedSave<Project>;
  /** `remove.save(project, {})`: delete it, guarded by it as loaded. */
  remove: GuardedSave<Project>;
}

/**
 * The writes to project `id`. The projects listed take each write through themselves; the project
 * shown is read again after a change.
 */
export function useProjectActions(id: string): ProjectActions {
  const client = useClient();
  const { mutate: refreshProject } = useProject(id);
  const update = useCallback(
    async (seen: Project, changes: Partial<Project>): Promise<void> => {
      await projectRecords.update(client, seen, changes);
      await refreshProject();
    },
    [client, refreshProject],
  );
  const remove = useCallback(
    async (seen: Project): Promise<void> => {
      await projectRecords.remove(client, seen);
    },
    [client],
  );
  return { update: useGuardedSave(update, ProjectSchema), remove: useGuardedSave(remove, ProjectSchema) };
}

/** Unlinking a project's context prompts and unfiling its conversations, each guarded by the link as loaded. */
export function useProjectLinkActions(projectId: string): {
  unlinkPrompt: GuardedSave<ProjectContextPrompt>;
  unfile: GuardedSave<ProjectConversation>;
} {
  const client = useClient();
  // Their lists are held mounted here (the page's own reads share them), so each write is taken through by them.
  useProjectContextPrompts(projectId);
  useProjectConversations(projectId);
  const unlinkPrompt = useCallback(
    async (seen: ProjectContextPrompt): Promise<void> => {
      await promptLinks.remove(client, seen);
    },
    [client],
  );
  const unfile = useCallback(
    async (seen: ProjectConversation): Promise<void> => {
      await filings.remove(client, seen);
    },
    [client],
  );
  return {
    unlinkPrompt: useGuardedSave(unlinkPrompt, ProjectContextPromptSchema),
    unfile: useGuardedSave(unfile, ProjectConversationSchema),
  };
}
