// SPDX-License-Identifier: AGPL-3.0-or-later
// Server extensions with no client code yet: the registry carries each one's name and description,
// and a @zephyrex/<extension> package extends its entry (imported from `zephyrex/extensions`) when
// its pages land.
import type { ZephyrexClientExtension } from '../types';
import { createExtension } from './createExtension';

const entry = (name: string, displayName: string, description: string): ZephyrexClientExtension =>
  createExtension(name, { displayName, description });

// AI agents: @zephyrex/ai-agents extends this with the pages for agents and projects.
export const aiAgentsExtension = entry('ai_agents', 'AI Agents', 'Agents, their abilities, memories, projects and activity');
// AI chains: @zephyrex/ai-chains extends this with the pages for chains, their steps and runs.
export const aiChainsExtension = entry('ai_chains', 'AI Chains', 'Chains of AI steps for automating multi-step tasks');
// AI memories: an agent's, so no pages of their own; @zephyrex/ai-memories provides the panel an
// agent's page shows.
export const aiMemoriesExtension = entry(
  'ai_memories',
  'AI Memories',
  'Long-term memory: storage, retrieval and consolidation',
);
// AI prompts: @zephyrex/ai-prompts extends this with the pages for stored prompts and their arguments.
export const aiPromptsExtension = entry('ai_prompts', 'AI Prompts', 'Prompt templates and their arguments');
export const aiTuningExtension = entry('ai_tuning', 'AI Tuning', 'Model fine-tuning and training runs');
// Books: @zephyrex/book extends this with the pages for writing them.
export const bookExtension = entry(
  'book',
  'Books',
  'Books and their chapters, written and downloaded as Markdown, HTML or EPUB',
);
// Conversations: @zephyrex/conversations extends this with the pages for direct messages and group chats.
export const conversationsExtension = entry(
  'conversations',
  'Conversations',
  'Direct and group conversations, threaded messages, feedback and artifacts',
);
// E-commerce: @zephyrex/ecommerce extends this with the pages for the stores' orders, products and returns.
export const ecommerceExtension = entry(
  'ecommerce',
  'E-commerce',
  'Orders, products and returns from Shopify, WooCommerce, Etsy, eBay, Amazon, Walmart and AliExpress',
);
// ERP: @zephyrex/erp extends this with the pages for the operator's ERPNext sites' documents.
export const erpExtension = entry('erp', 'ERP', 'ERPNext DocTypes and documents, read and saved live on the site');
// Health: @zephyrex/health extends this with the pages for the user's log.
export const healthExtension = entry('health', 'Health', 'A log of activities, meals, weights and sleep');
// Calendar: @zephyrex/calendar extends this with the page for shared availability.
export const calendarExtension = entry(
  'calendar',
  'Calendar',
  'Your own calendars on Google, Microsoft 365 and CalDAV, shared availability, and booking a time together',
);
// Agreements: @zephyrex/agreements extends this with the page for someone's agreements.
export const agreementsExtension = entry(
  'agreements',
  'Agreements',
  'Written agreements between people, confirmed by each of them and revisited together',
);
// Gatherings: @zephyrex/gatherings extends this with the page for someone's gatherings.
export const gatheringsExtension = entry(
  'gatherings',
  'Gatherings',
  'Events a host invites people to: yes, maybe or no, a waitlist, other times proposed, and calendars',
);
// Gifts: @zephyrex/gifts extends this with the page for someone's gift list.
export const giftsExtension = entry(
  'gifts',
  'Gifts',
  'A private list of gift ideas for the people in your life, with links to the shop',
);
// Live sync: one person's own windows and devices on a named channel (a teleprompter driven from a
// phone). No client package: zephyrex's useLiveSync joins a channel, and Zephyreader's own LiveChannel
// can move onto it.
export const liveSyncExtension = entry(
  'live_sync',
  'Live sync',
  'Your own windows and devices kept in step on a named channel, one of them in control',
);
// Maps: @zephyrex/maps extends this with the page for meeting in the middle.
export const mapsExtension = entry(
  'maps',
  'Maps',
  'Places, routes and the point halfway between people, through OpenStreetMap, Google or Apple Maps',
);
// Attachments: @zephyrex/attachments extends this with the upload, attach and gallery pieces an
// app's record pages use; it has no pages of its own.
export const attachmentsExtension = entry(
  'attachments',
  'Attachments',
  'Files in cloud storage, attached to any record and read by whoever can view it',
);
// Media: @zephyrex/media extends this with the page for shared watch-lists.
export const mediaExtension = entry('media', 'Media', 'Films and videos from TMDb and YouTube, and shared watch-lists');
// Rooms: @zephyrex/rooms extends this with useRoom, the live change stream an app's pages follow;
// it has no pages of its own.
export const roomsExtension = entry(
  'rooms',
  'Rooms',
  'Live changes to a record for everyone who may see it, so shared pages stay current',
);
// Rota: @zephyrex/rota extends this with the page for the nights rota and its swaps.
export const rotaExtension = entry('rota', 'Nights rota', 'A repeating rota of nights, and swaps both people agree to');
// Social: @zephyrex/social extends this with the pages for what was published.
export const socialExtension = entry(
  'social',
  'Social Media',
  'Posting to X, Facebook, Instagram, Threads, TikTok and Postiz, and the record of what was published',
);

// Money: payment's pricing table waits for the federated checkout.
export const paymentExtension = entry('payment', 'Payments', 'Payments through Stripe, Square, PayPal, Helcim or Moneris');
// Billing: internal cost accounting; @zephyrex/billing extends this with the read-only cost_summary report.
export const billingExtension = entry('billing', 'Billing', 'Cost models, daily cost summaries and per-tenant cost audit');
// An external virtual tabletop's world (Foundry VTT), which the server reads and writes as its GM.
// Whether it gets client pages is not decided yet.
export const externalVttExtension = entry(
  'external_vtt',
  'External VTT',
  "An external virtual tabletop's world (Foundry VTT), read and written as its GM",
);

// Identity protocols, each a consumer (sign in through another system) or a provider (this server
// as one). Their client pages wait for the server's routes.
const consumer = (name: string, displayName: string, description: string): ZephyrexClientExtension =>
  entry(`${name}_consumer`, `${displayName} sign-in`, description);
const provider = (name: string, displayName: string, description: string): ZephyrexClientExtension =>
  entry(`${name}_provider`, `${displayName} provider`, description);

export const forwardAuthConsumerExtension = consumer(
  'forward_auth',
  'Forward auth',
  'Sign-in through a forward-auth subrequest',
);
export const forwardAuthProviderExtension = provider('forward_auth', 'Forward auth', 'A forward-auth endpoint for proxies');
export const kerberosConsumerExtension = consumer(
  'kerberos',
  'Kerberos',
  'Sign-in through Kerberos/SPNEGO against an external KDC',
);
export const kerberosProviderExtension = provider('kerberos', 'Kerberos', 'This server as a Kerberos KDC');
export const ldapConsumerExtension = consumer('ldap', 'LDAP', 'Sign-in against an LDAP or Active Directory server');
export const ldapProviderExtension = provider('ldap', 'LDAP', 'This server as an LDAP directory');
export const oauthProviderExtension = provider(
  'oauth',
  'OAuth',
  'This server as an OAuth 2.0 authorization server and OpenID Connect provider',
);
export const proxyAuthConsumerExtension = consumer('proxy_auth', 'Proxy auth', 'Sign-in from trusted proxy headers');
export const proxyAuthProviderExtension = provider(
  'proxy_auth',
  'Proxy auth',
  'Trusted auth headers for downstream services',
);
export const radiusConsumerExtension = consumer('radius', 'RADIUS', 'Sign-in against a RADIUS server');
export const radiusProviderExtension = provider('radius', 'RADIUS', 'This server as a RADIUS authenticator');
export const samlConsumerExtension = consumer('saml', 'SAML', 'Sign-in through a SAML 2.0 identity provider');
export const samlProviderExtension = provider('saml', 'SAML', 'This server as a SAML 2.0 identity provider');
export const scimConsumerExtension = consumer('scim', 'SCIM', 'Users and groups provisioned from a SCIM 2.0 provider');
export const scimProviderExtension = provider('scim', 'SCIM', 'Users and groups provisioned to SCIM 2.0 services');
// Passkeys: @zephyrex/webauthn-consumer extends this with passkey sign-in and the account page's passkeys.
export const webauthnConsumerExtension = consumer('webauthn', 'Passkey', 'Sign-in with WebAuthn passkeys');
export const webauthnProviderExtension = provider('webauthn', 'WebAuthn', 'This server as a WebAuthn relying party');
export const x509ConsumerExtension = consumer('x509', 'Certificate', 'Sign-in with X.509 client certificates');
export const x509ProviderExtension = provider('x509', 'X.509', 'This server as a certificate authority');

/** Every registry-only extension, for the registry. */
export const registryOnlyExtensions: readonly ZephyrexClientExtension[] = [
  aiAgentsExtension,
  aiChainsExtension,
  aiMemoriesExtension,
  aiPromptsExtension,
  aiTuningExtension,
  attachmentsExtension,
  billingExtension,
  bookExtension,
  conversationsExtension,
  ecommerceExtension,
  erpExtension,
  externalVttExtension,
  forwardAuthConsumerExtension,
  forwardAuthProviderExtension,
  healthExtension,
  kerberosConsumerExtension,
  kerberosProviderExtension,
  ldapConsumerExtension,
  ldapProviderExtension,
  oauthProviderExtension,
  paymentExtension,
  proxyAuthConsumerExtension,
  proxyAuthProviderExtension,
  radiusConsumerExtension,
  radiusProviderExtension,
  calendarExtension,
  agreementsExtension,
  gatheringsExtension,
  giftsExtension,
  liveSyncExtension,
  mapsExtension,
  mediaExtension,
  roomsExtension,
  rotaExtension,
  samlConsumerExtension,
  samlProviderExtension,
  scimConsumerExtension,
  scimProviderExtension,
  socialExtension,
  webauthnConsumerExtension,
  webauthnProviderExtension,
  x509ConsumerExtension,
  x509ProviderExtension,
];
