// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { expect, userEvent, within } from 'storybook/test';
import { TypeAhead } from './type-ahead';

interface Film {
  id: number;
  title: string;
  year: number;
}

const FILMS: readonly Film[] = [
  { id: 1, title: 'Alien', year: 1979 },
  { id: 2, title: 'Aliens', year: 1986 },
  { id: 3, title: 'Arrival', year: 2016 },
  { id: 4, title: 'Blade Runner', year: 1982 },
];

/** How long the stand-in search takes to answer. */
const ANSWER_MS = 400;

/** A stand-in for a TMDB-backed search: answers after ANSWER_MS, and stops if aborted. */
async function searchFilms(query: string, signal: AbortSignal): Promise<readonly Film[]> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      resolve(FILMS.filter((film) => film.title.toLowerCase().includes(query.toLowerCase())));
    }, ANSWER_MS);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    });
  });
}

const meta: Meta<typeof TypeAhead> = {
  title: 'UI/TypeAhead',
  component: TypeAhead,
  parameters: { layout: 'padded' },
};
export default meta;

type Story = StoryObj<typeof TypeAhead>;

/** A watch list's search: results as the caller draws them (here a list; posters in the media app). */
export const WatchList: Story = {
  render: () => (
    <div className='max-w-sm'>
      <TypeAhead<Film> label='Add to your watch list' placeholder='Search films' search={searchFilms}>
        {(films) => (
          <ul className='grid gap-1'>
            {films.map((film) => (
              <li key={film.id} className='rounded-md border px-3 py-2 text-sm'>
                {film.title} <span className='text-muted-foreground'>({film.year})</span>
              </li>
            ))}
          </ul>
        )}
      </TypeAhead>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText('Add to your watch list'), 'ali');
    await expect(await canvas.findByText('Aliens', {}, { timeout: 3000 })).toBeInTheDocument();
  },
};
