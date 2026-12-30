// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { PageHeader } from 'zephyrex/ui/page-header';
import { LoadProblem } from 'zephyrex/ui/load-problem';
import Link from 'next/link.js';
import type { ReactElement } from 'react';
import { PageWithSlots, useUser } from 'zephyrex';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from 'zephyrex/ui/card';
import { Artifacts } from './Artifacts';
import { ConversationDetails } from './ConversationDetails';
import { useConversation, useParticipants } from './conversationsApi';
import { conversationTitle } from './display';
import { Messages } from './Messages';
import { ConversationTags } from './ConversationTags';
import { Participants } from './Participants';
import { Replying } from './Replying';
import { ShareConversation, ShareNotice } from './Sharing';
import { CONVERSATION_PAGE, CONVERSATIONS_PATH } from './routes';
import { TranscriptActions } from './transcript';

/** One conversation: its messages, who is in it, and (for a group chat) its details. */
export function ConversationPage({ params }: { params: Record<string, string> }): ReactElement {
  const conversationId = params['conversationId'] ?? '';
  const { data: conversation, error, isLoading, mutate } = useConversation(conversationId);
  const { data: seats = [] } = useParticipants(conversationId);
  const { data: user } = useUser();

  if (error !== undefined) {
    return <LoadProblem className='m-4' what='the conversation' error={error} onRetry={mutate} />;
  }
  if (conversation === undefined || conversation === null) {
    return (
      <p className='p-4 text-sm text-muted-foreground'>
        {isLoading ? 'Loading…' : 'This conversation does not exist or you are not in it.'}{' '}
        <Link href={CONVERSATIONS_PATH} className='underline'>
          Back to your conversations
        </Link>
      </p>
    );
  }

  const viewerOwns = user !== undefined && user.id === conversation.user_id;
  const title = conversationTitle(conversation, seats, user?.id);
  return (
    <main className='mx-auto flex w-full max-w-4xl flex-col gap-6 p-4 md:p-10'>
      <PageHeader
        title={title}
        back={{ href: CONVERSATIONS_PATH, label: 'Conversations' }}
        description={(conversation.description ?? '') === '' ? undefined : conversation.description}
      />
      <ShareNotice conversationId={conversation.id} />
      {/* Extensions add to the page here: the agents in the chat come from @zephyrex/ai-agents. */}
      <PageWithSlots name={CONVERSATION_PAGE} pageProps={{ conversationId: conversation.id }}>
        <Card>
          <CardHeader className='flex flex-row flex-wrap items-center justify-between gap-2 space-y-0'>
            <CardTitle>Messages</CardTitle>
            <TranscriptActions conversationId={conversation.id} title={title} />
          </CardHeader>
          <CardContent>
            <Messages conversationId={conversation.id} viewerId={user?.id} ownerView={viewerOwns} />
            <Replying conversationId={conversation.id} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Files</CardTitle>
            <CardDescription>What has been kept with this conversation.</CardDescription>
          </CardHeader>
          <CardContent>
            <Artifacts conversationId={conversation.id} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>People</CardTitle>
            <CardDescription>
              {conversation.is_group_chat ? 'Who is in this group chat.' : 'The two of you in this direct conversation.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Participants key={conversation.id} conversation={conversation} viewerId={user?.id} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Tags</CardTitle>
            <CardDescription>Your own tags for this conversation; others don’t see them.</CardDescription>
          </CardHeader>
          <CardContent>
            <ConversationTags conversationId={conversation.id} />
          </CardContent>
        </Card>
        {viewerOwns && (
          <Card>
            <CardHeader>
              <CardTitle>Share by link</CardTitle>
              <CardDescription>A read-only copy for people without an account.</CardDescription>
            </CardHeader>
            <CardContent>
              <ShareConversation conversationId={conversation.id} />
            </CardContent>
          </Card>
        )}
        {(conversation.is_group_chat || viewerOwns) && (
          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent>
              <ConversationDetails key={conversation.id} conversation={conversation} viewerOwns={viewerOwns} />
            </CardContent>
          </Card>
        )}
      </PageWithSlots>
    </main>
  );
}
