// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderX509 } from './testing.mocks';
import { emptyX509Store } from './x509.mocks';
import { useAuthorities, useCertificates } from './x509Api';

function Counts(): string {
  const certificates = useCertificates().data?.length ?? 0;
  const authorities = useAuthorities().data?.length ?? 0;
  return `${String(certificates)} certificates, ${String(authorities)} CAs`;
}

describe('renderX509', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders under the Zephyrex test app, answering the x509_provider routes from the given store', async () => {
    const view = renderX509(<Counts />);
    expect(await view.findByText('2 certificates, 2 CAs')).toBeInTheDocument();
  });

  it('serves none from an empty store', async () => {
    const view = renderX509(<Counts />, emptyX509Store());
    expect(await view.findByText('0 certificates, 0 CAs')).toBeInTheDocument();
  });
});
