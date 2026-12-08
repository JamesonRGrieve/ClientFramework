// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from './client';
import { rootOnlyView } from './rootOnlyView';

const HTTP_FORBIDDEN = 403;
const HTTP_SERVER_ERROR = 500;
const SUBJECT = 'widget status';

const fallbackText = (view: ReturnType<typeof rootOnlyView>): string | null =>
  view.fallback === null ? null : render(view.fallback).container.textContent;

describe('rootOnlyView', () => {
  it('says the view is root only when the server refuses', () => {
    const view = rootOnlyView({ data: undefined, error: new ApiError(HTTP_FORBIDDEN, 'Root only') }, SUBJECT);
    expect(fallbackText(view)).toBe(`Only the root user can view ${SUBJECT}.`);
  });

  it('says loading failed on any other error, with the reason and a way to try again', async () => {
    const mutate = vi.fn(async () => Promise.resolve(undefined));
    const view = rootOnlyView({ data: undefined, error: new ApiError(HTTP_SERVER_ERROR, 'boom'), mutate }, SUBJECT);
    expect(view.fallback).not.toBeNull();
    render(<div>{view.fallback}</div>);
    expect(screen.getByRole('alert')).toHaveTextContent(`Widget status could not be loaded.boom`);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(mutate).toHaveBeenCalledOnce();
  });

  it('says it is loading until there is data', () => {
    expect(fallbackText(rootOnlyView({ data: undefined, error: undefined }, SUBJECT))).toBe('Loading…');
  });

  it('hands over the data once it has loaded', () => {
    expect(rootOnlyView({ data: { ready: true }, error: undefined }, SUBJECT)).toEqual({
      data: { ready: true },
      fallback: null,
    });
  });
});
