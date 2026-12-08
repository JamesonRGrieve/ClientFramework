// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactElement } from 'react';
import { PageHeader } from 'zephyrex/ui/page-header';
import { STORE_PATH } from './routes';

/** A store records page's heading, under a link back to the stores. */
export function RecordsHeader({ title }: { title: string }): ReactElement {
  return <PageHeader title={title} back={{ href: STORE_PATH, label: 'Stores' }} />;
}
