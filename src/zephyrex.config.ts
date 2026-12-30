// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  Activity,
  AlertOctagon,
  BookOpen,
  Boxes,
  Cable,
  Gauge,
  HelpCircle,
  KeyRound,
  ListChecks,
  Rocket,
  Server,
  Users,
  Vault,
  VenetianMask,
  Workflow,
} from 'lucide-react';
import type { ZephyrexConfig } from 'zephyrex';

const config: ZephyrexConfig = {
  server: {
    // Same origin: the middleware proxies /v1 and /graphql to API_URI, read at runtime.
    baseUrl: '',
    // Where a dev machine with no API_URI finds the API.
    fallbackUpstreamUrl: 'http://127.0.0.1:1996',
  },
  // The chat input's voice button records in the page itself.
  security: { headers: { permissions: { microphone: '(self)' } } },
  app: {
    name: process.env.NEXT_PUBLIC_APP_NAME ?? 'Zephyrex',
    description: process.env.NEXT_PUBLIC_APP_DESCRIPTION ?? 'Zephyrex Framework Server',
    defaultTheme: process.env.NEXT_PUBLIC_THEME_DEFAULT_MODE === 'light' ? 'light' : 'dark',
  },
  auth: {
    privateRoutes: (process.env.PRIVATE_ROUTES ?? '/team,/provider,/connections,/admin').split(','),
    landingOnly: process.env.LANDING_ONLY === 'true',
  },
  // The pages this template mounts under src/app; an app lists its own.
  navItems: [
    { title: 'Connections', url: '/connections', icon: Cable },
    { title: 'Providers', url: '/provider', icon: Server },
    { title: 'Team', url: '/team', icon: Users },
    {
      title: 'Documentation',
      url: '/docs/getting-started',
      icon: BookOpen,
      children: [
        { title: 'Getting Started', url: '/docs/getting-started', icon: Rocket },
        { title: 'API Reference', url: '/docs/api-reference', icon: BookOpen },
        { title: 'Support', url: '/docs/support', icon: HelpCircle },
        { title: 'Privacy Policy', url: '/docs/privacy', icon: VenetianMask },
      ],
    },
    // The ROOT account's operations pages: the server answers them for ROOT only, and the entries
    // show only to ROOT (GET /v1/user's is_root), hidden while the user loads.
    { title: 'Health', url: '/admin/health', icon: Activity, group: 'Admin', role: 'root' },
    { title: 'DLQ', url: '/admin/dlq', icon: AlertOctagon, role: 'root' },
    { title: 'Services', url: '/admin/services', icon: ListChecks, role: 'root' },
    { title: 'Rotations', url: '/admin/rotations', icon: Workflow, role: 'root' },
    { title: 'Extensions', url: '/admin/extensions', icon: Boxes, role: 'root' },
    { title: 'Root Providers', url: '/admin/providers', icon: KeyRound, role: 'root' },
    { title: 'Secret Vault', url: '/admin/secret-vault', icon: Vault, role: 'root' },
    { title: 'Observability', url: '/admin/observability', icon: Gauge, role: 'root' },
  ],
};

export default config;
