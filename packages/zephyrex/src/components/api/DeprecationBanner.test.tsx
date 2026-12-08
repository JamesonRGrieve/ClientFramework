// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, render, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DeprecationBanner } from './DeprecationBanner';
import { useDeprecations } from '@/hooks/api';
import type { DeprecationInfo } from '@/lib/api/types';

// The store and its wiring to the API client are useDeprecations' (tested there); here, the notices.
vi.mock('@/hooks/api', () => ({ useDeprecations: vi.fn() }));

const SUNSET = 'Wed, 01 Jan 2031 00:00:00 GMT';
const WIDGETS = '/v1/widgets';
const REPORTS = '/v1/reports';
const DEPRECATED = 'Mon, 01 Dec 2025 00:00:00 GMT';
const dismiss = vi.fn<(resource: string) => void>();

const showing = (notices: DeprecationInfo[]): void => {
  vi.mocked(useDeprecations).mockReturnValue({ notices, dismiss });
};

describe('DeprecationBanner', () => {
  beforeEach(() => {
    dismiss.mockClear();
  });

  it('renders nothing while no endpoint is deprecated', () => {
    showing([]);
    const { container } = render(<DeprecationBanner />);
    expect(container).toBeEmptyDOMElement();
  });

  it('lists each deprecated resource with its deprecation and sunset dates', () => {
    showing([
      { resource: WIDGETS, deprecation: DEPRECATED, sunset: SUNSET },
      { resource: REPORTS, deprecation: 'true' },
    ]);
    const view = render(<DeprecationBanner />);
    const [widgets, reports] = view.getAllByRole('alert');
    expect(widgets).toHaveTextContent(WIDGETS);
    expect(widgets).toHaveTextContent(`Deprecated: ${DEPRECATED}`);
    expect(widgets).toHaveTextContent(`Sunset: ${SUNSET}`);
    expect(reports).toHaveTextContent(REPORTS);
    expect(reports).toHaveTextContent('Deprecated: true');
    // No Sunset header, no sunset line.
    expect(reports).not.toHaveTextContent('Sunset');
  });

  it('shows a sunset alone when the server sent no Deprecation date', () => {
    showing([{ resource: '/v1/legacy', sunset: SUNSET }]);
    const notice = render(<DeprecationBanner />).getByRole('alert');
    expect(notice).toHaveTextContent(`Sunset: ${SUNSET}`);
    expect(notice).not.toHaveTextContent('Deprecated:');
  });

  it("dismisses the notice it belongs to, by that notice's resource", () => {
    showing([
      { resource: WIDGETS, deprecation: 'true' },
      { resource: REPORTS, deprecation: 'true' },
    ]);
    const view = render(<DeprecationBanner />);
    // One Dismiss per notice, each in its own alert, in the notices' order.
    for (const notice of view.getAllByRole('alert')) {
      fireEvent.click(within(notice).getByRole('button', { name: 'Dismiss' }));
    }
    expect(dismiss.mock.calls).toEqual([[WIDGETS], [REPORTS]]);
  });
});
