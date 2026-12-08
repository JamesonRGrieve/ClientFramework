// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { PageHeader } from 'zephyrex/ui/page-header';
import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ProblemText } from 'zephyrex/ui/problem-text';
import { useConversations } from '@zephyrex/conversations';
import { Button } from '@jgrieve/forms/components/ui/button';
import { Input } from '@jgrieve/forms/components/ui/input';
import { Label } from '@jgrieve/forms/components/ui/label';
import Link from 'next/link.js';
import { useRouter } from 'next/navigation.js';
import { type ReactElement, type SyntheticEvent, useId, useState } from 'react';
import {
  type ConflictField,
  GuardedConflict,
  useClient,
  useDraft,
  useEditBase,
  useWriteNotice,
  writeProblem,
} from 'zephyrex';
import { Card, CardContent, CardHeader, CardTitle } from 'zephyrex/ui/card';
import { conversationName } from './AgentConversations';
import {
  fileConversation,
  linkProjectPrompt,
  type Project,
  useProject,
  useProjectActions,
  useProjectContextPrompts,
  useProjectConversations,
  useProjectLinkActions,
  useProjects,
} from './projectsApi';
import { PromptLinks } from './PromptLinks';
import { PROJECTS_PATH } from './routes';

const TOP_LEVEL = '';
const SAVE_FAILURE = 'The project could not be saved.';
const REMOVE_FAILURE = 'The project could not be deleted.';

const CONFLICT_FIELDS: readonly ConflictField<Project>[] = [
  { key: 'name', label: 'Name' },
  { key: 'description', label: 'Description' },
  { key: 'parent_id', label: 'Inside', format: ({ parent_id: parent }) => parent ?? 'No other project' },
];

interface ProjectDraft {
  name: string;
  description: string;
  parentId: string;
}

const draftOf = ({ name, description, parent_id: parent }: Project): ProjectDraft => ({
  name,
  description: description ?? '',
  parentId: parent ?? TOP_LEVEL,
});

/** Only what the user changed, so a save never rewrites what someone else changed. */
export function projectChanges(project: Project, draft: ProjectDraft): Partial<Project> {
  const changes: Partial<Project> = {};
  if (draft.name.trim() !== project.name) {
    changes.name = draft.name.trim();
  }
  const description = draft.description.trim() === '' ? null : draft.description.trim();
  if (description !== (project.description ?? null)) {
    changes.description = description;
  }
  const parent = draft.parentId === TOP_LEVEL ? null : draft.parentId;
  if (parent !== (project.parent_id ?? null)) {
    changes.parent_id = parent;
  }
  return changes;
}

/** A project's name, description and place, saved over it as loaded; or deleting it. */
function ProjectDetails({ project }: { project: Project }): ReactElement {
  const router = useRouter();
  const ids = { name: useId(), description: useId(), parent: useId() };
  const { data: projects = [] } = useProjects();
  const { update, remove } = useProjectActions(project.id);
  const { base, rebaseOnSave } = useEditBase(project);
  const [draft, setDraft] = useDraft(base, draftOf);
  const { notice, say, clear, settle } = useWriteNotice();
  const edit = <K extends keyof ProjectDraft>(field: K, value: ProjectDraft[K]): void => {
    setDraft((current) => ({ ...current, [field]: value }));
    clear();
  };

  const settleSave = (saving: Promise<boolean>): Promise<void> => settle(rebaseOnSave(saving), 'Saved.', SAVE_FAILURE);
  const settleRemove = (removing: Promise<boolean>): Promise<void> =>
    settle(removing, () => router.push(PROJECTS_PATH), REMOVE_FAILURE);

  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (draft.name.trim() === '') {
      say('A project needs a name.');
      return;
    }
    const changes = projectChanges(base, draft);
    if (Object.keys(changes).length === 0) {
      say('Nothing to save.', 'status');
      return;
    }
    void settleSave(update.save(base, changes));
  };

  return (
    <div className='grid gap-3'>
      <form aria-label='Project details' className='grid gap-3' noValidate onSubmit={submit}>
        <div className='grid gap-1'>
          <Label htmlFor={ids.name}>Name</Label>
          <Input id={ids.name} value={draft.name} onChange={(event) => edit('name', event.target.value)} />
        </div>
        <div className='grid gap-1'>
          <Label htmlFor={ids.description}>Description</Label>
          <Input
            id={ids.description}
            value={draft.description}
            onChange={(event) => edit('description', event.target.value)}
          />
        </div>
        <div className='grid gap-1'>
          <Label htmlFor={ids.parent}>Inside</Label>
          <select
            id={ids.parent}
            className='rounded-md border bg-background px-2 py-2 text-sm'
            value={draft.parentId}
            onChange={(event) => edit('parentId', event.target.value)}
          >
            <option value={TOP_LEVEL}>No other project</option>
            {projects
              .filter(({ id }) => id !== project.id)
              .map((other) => (
                <option key={other.id} value={other.id}>
                  {other.name}
                </option>
              ))}
          </select>
        </div>
        <div className='flex flex-wrap gap-2'>
          <Button type='submit'>Save project</Button>
          <Button
            type='button'
            variant='outline'
            className='ml-auto'
            onClick={() => {
              clear();
              void settleRemove(remove.save(project, {}));
            }}
          >
            Delete project
          </Button>
        </div>
      </form>
      <GuardedConflict
        action={update}
        fields={CONFLICT_FIELDS}
        onResolve={(writing) => {
          void settleSave(writing);
        }}
      />
      <GuardedConflict
        action={remove}
        applyLabel='Delete anyway'
        onResolve={(writing) => {
          void settleRemove(writing);
        }}
      />
      <ProblemText {...notice} />
    </div>
  );
}

/** The conversations filed in a project, unfiling each guarded by its link, and filing another of the user's. */
function ProjectConversations({ projectId }: { projectId: string }): ReactElement {
  const client = useClient();
  const id = useId();
  const { data: loadedFiled, error: filedError, mutate: retryFiled } = useProjectConversations(projectId);
  const filed = loadedFiled ?? [];
  const { data: conversations = [] } = useConversations();
  const { unfile } = useProjectLinkActions(projectId);
  const [chosen, setChosen] = useState(TOP_LEVEL);
  const [problem, setProblem] = useState<string | null>(null);
  const filedIds = new Set(filed.map(({ conversation_id: conversation }) => conversation));
  const settle = (writing: Promise<boolean | undefined>, fallback: string): void => {
    void writeProblem(writing, fallback).then(setProblem);
  };

  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (chosen === TOP_LEVEL) {
      setProblem('Choose a conversation.');
      return;
    }
    settle(
      (async (): Promise<undefined> => {
        await fileConversation(client, projectId, chosen);
        setChosen(TOP_LEVEL);
        return undefined;
      })(),
      'The conversation could not be filed.',
    );
  };

  return (
    <div className='grid gap-3'>
      {filedError !== undefined && (
        <LoadProblem what='the conversations filed here' error={filedError} onRetry={retryFiled} />
      )}
      {filedError === undefined && filed.length === 0 && (
        <p className='text-sm text-muted-foreground'>No conversations filed here.</p>
      )}
      {filed.length > 0 && (
        <ul aria-label='Filed conversations' className='divide-y rounded-md border'>
          {filed.map((link) => (
            <li key={link.id} className='flex items-center justify-between gap-2 px-4 py-2 text-sm'>
              <span>
                {conversationName(conversations.find(({ id: conversation }) => conversation === link.conversation_id))}
              </span>
              <Button
                type='button'
                size='sm'
                variant='ghost'
                onClick={() => settle(unfile.save(link, {}), 'It could not be unfiled.')}
              >
                Unfile
              </Button>
            </li>
          ))}
        </ul>
      )}
      <GuardedConflict
        action={unfile}
        applyLabel='Unfile anyway'
        onResolve={(writing) => settle(writing, 'It could not be unfiled.')}
      />
      <form aria-label='File it here' className='flex flex-wrap items-end gap-2' noValidate onSubmit={submit}>
        <div className='grid flex-1 gap-1'>
          <Label htmlFor={id}>File a conversation</Label>
          <select
            id={id}
            className='rounded-md border bg-background px-2 py-2 text-sm'
            value={chosen}
            onChange={(event) => setChosen(event.target.value)}
          >
            <option value={TOP_LEVEL}>Choose a conversation…</option>
            {conversations
              .filter(({ id: conversation }) => !filedIds.has(conversation))
              .map((conversation) => (
                <option key={conversation.id} value={conversation.id}>
                  {conversationName(conversation)}
                </option>
              ))}
          </select>
        </div>
        {/* Until what is filed has loaded, a conversation already filed can't be told apart. */}
        <Button type='submit' disabled={loadedFiled === undefined}>
          File
        </Button>
      </form>
      <ProblemText>{problem}</ProblemText>
    </div>
  );
}

/** The prompts put into the context of the project's conversations. */
function ProjectContext({ projectId }: { projectId: string }): ReactElement {
  const client = useClient();
  const links = useProjectContextPrompts(projectId);
  const { unlinkPrompt } = useProjectLinkActions(projectId);
  return (
    <PromptLinks
      links={links}
      unlink={unlinkPrompt}
      link={async (promptId) => {
        await linkProjectPrompt(client, projectId, promptId);
      }}
    />
  );
}

/** One project: its conversations, the prompts in their context, and its details. */
export function ProjectPage({ params }: { params: Record<string, string> }): ReactElement {
  const projectId = params['projectId'] ?? '';
  const { data: project, error, isLoading, mutate } = useProject(projectId);

  if (error !== undefined) {
    return <LoadProblem className='m-4' what='the project' error={error} onRetry={mutate} />;
  }
  if (project === undefined || project === null) {
    return (
      <p className='p-4 text-sm text-muted-foreground'>
        {isLoading ? 'Loading…' : 'This project does not exist or is not yours to see.'}{' '}
        <Link href={PROJECTS_PATH} className='underline'>
          Back to your projects
        </Link>
      </p>
    );
  }

  return (
    <main className='mx-auto flex w-full max-w-4xl flex-col gap-6 p-4 md:p-10'>
      <PageHeader
        title={project.name}
        back={{ href: PROJECTS_PATH, label: 'Projects' }}
        description={(project.description ?? '') === '' ? undefined : project.description}
      />
      <Card>
        <CardHeader>
          <CardTitle>Conversations</CardTitle>
        </CardHeader>
        <CardContent>
          <ProjectConversations projectId={project.id} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Context</CardTitle>
        </CardHeader>
        <CardContent>
          <ProjectContext projectId={project.id} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Details</CardTitle>
        </CardHeader>
        <CardContent>
          <ProjectDetails key={project.id} project={project} />
        </CardContent>
      </Card>
    </main>
  );
}
