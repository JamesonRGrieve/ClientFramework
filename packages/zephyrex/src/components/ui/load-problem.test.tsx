// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { LoadProblem } from './load-problem';
import { ApiError } from '@/lib/zephyrex/client';

const JSON_PUNCTUATION = /[[\]{}"]/;
const COUNTDOWN = /Trying again in/;
const TRY_AGAIN = /Try again/;

describe('LoadProblem', () => {
  it('says what did not load and why', () => {
    render(<LoadProblem what='your gift list' error={new Error('Server unavailable')} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Your gift list could not be loaded.');
    expect(screen.getByText('Server unavailable')).toBeInTheDocument();
  });

  it('says an answer of the wrong shape in plain words, its schema issues behind Details', () => {
    const { error } = z.object({ extensions: z.array(z.string()) }).safeParse({ extensions: {} });
    expect(error).toBeInstanceOf(z.ZodError);
    render(<LoadProblem what='the list of features this server runs' error={error} />);
    const box = screen.getByRole('alert');
    expect(box).toHaveTextContent('The server’s answer was not in the form this app expects.');
    expect(box).not.toHaveTextContent(JSON_PUNCTUATION);
    expect(box).not.toHaveTextContent('invalid_type');
    fireEvent.click(screen.getByRole('button', { name: 'Details' }));
    expect(box).toHaveTextContent('invalid_type');
  });

  it('says an answer that is not JSON in plain words', () => {
    render(<LoadProblem what='your teams' error={new SyntaxError('Unexpected token < in JSON at position 0')} />);
    const box = screen.getByRole('alert');
    expect(box).toHaveTextContent('The server’s answer was not in the form this app expects.');
    expect(box).not.toHaveTextContent('Unexpected token');
  });

  it('takes a page’s spacing on the alert itself, keeping its own look', () => {
    render(<LoadProblem what='your gift list' className='m-4 p-4' />);
    const box = screen.getByRole('alert');
    expect(box).toHaveClass('m-4', 'p-4', 'flex', 'items-start');
  });

  it('offers no retry without a way to load again', () => {
    render(<LoadProblem what='the network' />);
    expect(screen.queryByRole('button', { name: TRY_AGAIN })).not.toBeInTheDocument();
  });

  it('loads again on Try again, and is busy while it does', async () => {
    let finish: () => void = () => undefined;
    const onRetry = vi.fn(
      async () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    render(<LoadProblem what='your rotas' onRetry={onRetry} />);
    const button = screen.getByRole('button', { name: TRY_AGAIN });
    fireEvent.click(button);
    expect(onRetry).toHaveBeenCalledOnce();
    expect(button).toBeDisabled();
    finish();
    await vi.waitFor(() => expect(button).toBeEnabled());
  });

  it('tries again by itself every 10 s, saying when the next try is', async () => {
    vi.useFakeTimers();
    try {
      const onRetry = vi.fn(async () => Promise.reject(new Error('still down')));
      render(<LoadProblem what='your rotas' onRetry={onRetry} />);
      expect(screen.getByText('Trying again in 10 s…')).toBeInTheDocument();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(4000);
      });
      expect(screen.getByText('Trying again in 6 s…')).toBeInTheDocument();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(6000);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(onRetry).toHaveBeenCalledOnce();
      expect(screen.getByText('Trying again in 10 s…')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('leaves retrying to the button when autoRetry is off', async () => {
    vi.useFakeTimers();
    try {
      const onRetry = vi.fn(async () => Promise.resolve());
      render(<LoadProblem what='your rotas' onRetry={onRetry} autoRetry={false} />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000);
      });
      expect(onRetry).not.toHaveBeenCalled();
      expect(screen.queryByText(COUNTDOWN)).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('waits on the button, not the clock, for a 4xx that will not change by itself', async () => {
    vi.useFakeTimers();
    try {
      const onRetry = vi.fn(async () => Promise.resolve());
      const refused = new ApiError(403, '{"detail":"Not yours to see."}');
      render(<LoadProblem what='the team' error={refused} onRetry={onRetry} />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000);
      });
      expect(onRetry).not.toHaveBeenCalled();
      expect(screen.queryByText(COUNTDOWN)).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: TRY_AGAIN }));
      expect(onRetry).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([408, 429, 503])('still tries again by itself after a %i', async (status) => {
    vi.useFakeTimers();
    try {
      const onRetry = vi.fn(async () => Promise.resolve());
      render(<LoadProblem what='the team' error={new ApiError(status, '')} onRetry={onRetry} />);
      expect(screen.getByText(COUNTDOWN)).toBeInTheDocument();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(onRetry).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });
});
