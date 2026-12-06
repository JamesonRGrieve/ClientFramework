// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TypeAhead } from './type-ahead';

const LABEL = 'Find a film';
const PAUSE_MS = 300;

interface Film {
  id: number;
  title: string;
}

function Films({ search }: { search: (query: string, signal: AbortSignal) => Promise<readonly Film[]> }): React.JSX.Element {
  return (
    <TypeAhead<Film> label={LABEL} search={search}>
      {(films) => (
        <ul>
          {films.map((film) => (
            <li key={film.id}>{film.title}</li>
          ))}
        </ul>
      )}
    </TypeAhead>
  );
}

const typeInto = (text: string): void => {
  fireEvent.change(screen.getByLabelText(LABEL), { target: { value: text } });
};
const wait = async (ms: number): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

describe('TypeAhead', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('asks nothing under two characters, then asks once typing pauses for 300 ms', async () => {
    const search = vi.fn(async () => Promise.resolve([{ id: 1, title: 'Alien' }]));
    render(<Films search={search} />);
    typeInto('a');
    await wait(PAUSE_MS * 2);
    expect(search).not.toHaveBeenCalled();
    typeInto('al');
    await wait(PAUSE_MS - 1);
    expect(search).not.toHaveBeenCalled();
    await wait(1);
    expect(search).toHaveBeenCalledExactlyOnceWith('al', expect.any(AbortSignal));
    await wait(0);
    expect(screen.getByText('Alien')).toBeInTheDocument();
  });

  it('aborts the older request when the query changes, and never shows its answer', async () => {
    const signals: AbortSignal[] = [];
    let answerFirst: ((films: readonly Film[]) => void) | undefined;
    const search = vi.fn(async (query: string, signal: AbortSignal) => {
      signals.push(signal);
      if (query === 'al') {
        return new Promise<readonly Film[]>((resolve) => {
          answerFirst = resolve;
        });
      }
      return Promise.resolve([{ id: 2, title: 'Aliens' }]);
    });
    render(<Films search={search} />);
    typeInto('al');
    await wait(PAUSE_MS);
    typeInto('alie');
    expect(signals[0]?.aborted).toBe(true);
    await wait(PAUSE_MS);
    answerFirst?.([{ id: 1, title: 'Alien' }]);
    await wait(0);
    expect(screen.getByText('Aliens')).toBeInTheDocument();
    expect(screen.queryByText('Alien')).toBeNull();
  });

  it('says when nothing matches, and when the search fails', async () => {
    const search = vi.fn(async (query: string) =>
      query === 'zz' ? Promise.resolve([]) : Promise.reject(new Error('The server did not answer.')),
    );
    render(<Films search={search} />);
    typeInto('zz');
    await wait(PAUSE_MS);
    expect(screen.getByText('Nothing matches “zz”.')).toBeInTheDocument();
    typeInto('boom');
    await wait(PAUSE_MS);
    expect(screen.getByRole('alert')).toHaveTextContent('The server did not answer.');
  });
});
