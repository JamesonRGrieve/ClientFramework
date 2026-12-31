// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type PageSlotDefinition, PageSlotsProvider } from 'zephyrex';
import { PromptPage } from './PromptPage';
import { SUMMARY_ID } from './prompts.mocks';
import { renderPrompts } from './testing.mocks';

describe('PromptPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the prompt, its arguments and trying it', async () => {
    const view = renderPrompts(<PromptPage params={{ promptId: SUMMARY_ID }} />);
    expect(await view.findByRole('heading', { level: 1, name: 'Summary' })).toBeInTheDocument();
    expect(view.getByRole('form', { name: 'Prompt details' })).toBeInTheDocument();
    expect(await view.findByRole('list', { name: 'Arguments' })).toBeInTheDocument();
    expect(view.getByRole('form', { name: 'Try the prompt' })).toBeInTheDocument();
  });

  it('shows what an extension adds to the page, handed the prompt', async () => {
    const Added: PageSlotDefinition['component'] = ({ pageProps }) => <p>Added for {String(pageProps?.['promptId'])}</p>;
    const view = renderPrompts(
      <PageSlotsProvider slots={{ prompt: [{ position: 'after', component: Added }] }}>
        <PromptPage params={{ promptId: SUMMARY_ID }} />
      </PageSlotsProvider>,
    );
    expect(await view.findByText(`Added for ${SUMMARY_ID}`)).toBeInTheDocument();
  });

  it('says a prompt that isn’t there does not exist for the user', async () => {
    const view = renderPrompts(<PromptPage params={{ promptId: 'gone' }} />);
    expect(await view.findByText(/does not exist or is not yours to see/)).toBeInTheDocument();
  });
});
