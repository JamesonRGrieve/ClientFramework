// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { useAuthentication } from '@zephyrex/auth';
import { createElement, type ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import { renderWithAuthentication, TEST_AUTH_SERVER, withAuthentication } from './authentication.mocks';

function AuthServer(): ReactElement {
  const config = useAuthentication();
  return createElement('p', null, `${config.authServer} ${config.authPath}`);
}

describe('the auth test configuration', () => {
  it('renders under the auth pages’ configuration, against the test server', () => {
    const view = renderWithAuthentication(createElement(AuthServer));
    expect(view.getByText(`${TEST_AUTH_SERVER} /user`)).toBeInTheDocument();
  });

  it('decorates a story the same way', () => {
    const view = render(withAuthentication(AuthServer));
    expect(view.getByText(`${TEST_AUTH_SERVER} /user`)).toBeInTheDocument();
  });
});
