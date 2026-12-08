// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import type { ReactElement } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { ApiError } from '../client';
import { ErrorBoundary } from './ErrorBoundary';

const SERVICE_UNAVAILABLE = 503;
const ROTA = 'The rota for this week: 12 shifts, 3 open.';
const SHIFTS = /12 shifts/;

/** The parts that fail as they render until a story mends them. */
const broken = new Set<string>();

/** A part of the page that fails as it renders while it is broken, then shows what it holds. */
function Flaky({ id, error }: { id: string; error: Error }): ReactElement {
  if (broken.has(id)) {
    throw error;
  }
  return <p>{ROTA}</p>;
}

/** A Storybook loader that breaks `id` before the story renders. */
const breaking = (id: string): Array<() => Promise<Record<string, never>>> => [
  async (): Promise<Record<string, never>> => {
    broken.add(id);
    return Promise.resolve({});
  },
];

const meta: Meta<typeof ErrorBoundary> = {
  title: 'zephyrex/ErrorBoundary',
  component: ErrorBoundary,
  parameters: { layout: 'padded' },
  args: { onError: fn() },
};
export default meta;

type Story = StoryObj<typeof ErrorBoundary>;

/** Nothing fails: the boundary shows its children and nothing else. */
export const NothingWrong: Story = {
  args: { children: <p>{ROTA}</p> },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(SHIFTS)).toBeInTheDocument();
  },
};

/** A part fails: the default fallback says so, with the error's message and a way to try again. */
export const SomethingWrong: Story = {
  args: { children: <Flaky id='wrong' error={new Error('Cannot read the rota’s shifts.')} /> },
  loaders: breaking('wrong'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: 'Something went wrong' })).toBeInTheDocument();
    await expect(canvas.getByText('Cannot read the rota’s shifts.')).toBeInTheDocument();
  },
};

/** Once the fault is mended, Try Again renders the part afresh and it loads. */
export const RecoversOnRetry: Story = {
  args: { children: <Flaky id='retry' error={new Error('A hiccup.')} /> },
  loaders: breaking('retry'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('A hiccup.')).toBeInTheDocument();
    broken.delete('retry');
    await userEvent.click(canvas.getByRole('button', { name: 'Try Again' }));
    await expect(await canvas.findByText(SHIFTS)).toBeInTheDocument();
  },
};

/** The server answered 5xx: a countdown to the next try, and a button to try at once. */
export const ServerDown: Story = {
  args: { children: <Flaky id='down' error={new ApiError(SERVICE_UNAVAILABLE, '')} /> },
  loaders: breaking('down'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: 'Server unavailable' })).toBeInTheDocument();
    await expect(canvas.getByText(/Trying again in/)).toBeInTheDocument();
  },
};

/** The caller's own fallback, given the error and the retry. */
export const OwnFallback: Story = {
  args: {
    children: <Flaky id='own' error={new Error('The calendar feed is malformed.')} />,
    fallback: (error: Error, retry: () => void) => (
      <div role='alert' className='rounded-md border p-4 text-sm'>
        <p>This calendar could not be shown: {error.message}</p>
        <button type='button' className='underline' onClick={retry}>
          Reload the calendar
        </button>
      </div>
    ),
  },
  loaders: breaking('own'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('alert')).toHaveTextContent('The calendar feed is malformed.');
    await expect(canvas.getByRole('button', { name: 'Reload the calendar' })).toBeInTheDocument();
  },
};
