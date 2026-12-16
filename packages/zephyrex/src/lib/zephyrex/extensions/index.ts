// SPDX-License-Identifier: AGPL-3.0-or-later
// One client extension per extension bundled with the Zephyrex server, name-for-name: the
// registry's metadata. An extension with client code ships it as @zephyrex/<extension>, whose
// extension object extends the entry here.
import type { ZephyrexClientExtension } from '../types';
import { aclRbacExtension } from './acl_rbac';
import { auditRetentionExtension } from './audit_retention';
import { authApiKeysExtension } from './auth_api_keys';
import { authDevicePairingExtension } from './auth_device_pairing';
import { authEmailVerificationExtension } from './auth_email_verification';
import { authInvitationsExtension } from './auth_invitations';
import { authLockoutExtension } from './auth_lockout';
import { authMagicLinkExtension } from './auth_magic_link';
import { authMarketplaceExtension } from './auth_marketplace';
import { authMergeExtension } from './auth_merge';
import { authMfaExtension } from './auth_mfa';
import { authNotificationsExtension } from './auth_notifications';
import { authPrivacyExtension } from './auth_privacy';
import { authRecoveryQuestionsExtension } from './auth_recovery_questions';
import { authSessionExtension } from './auth_session';
import { backupRestoreExtension } from './backup_restore';
import { databaseExtension } from './database';
import { databaseMemoryExtension } from './database_memory';
import { emailExtension } from './email';
import { entitlementsExtension } from './entitlements';
import { federationExtension } from './federation';
import { abilityExtensions } from './abilities';
import { genealogyExtension } from './genealogy';
import { metadataExtension } from './metadata';
import { metaLabelsExtension } from './meta_labels';
import { metaLoggingExtension } from './meta_logging';
import { metaSdkPyExtension } from './meta_sdk_py';
import { metaSdkRsExtension } from './meta_sdk_rs';
import { metaSdkTsExtension } from './meta_sdk_ts';
import { oauthConsumerExtension } from './oauth_consumer';
import { observabilityExtension } from './observability';
import { privacyExtension } from './privacy';
import { quotaExtension } from './quota';
import { registryOnlyExtensions } from './registryOnly';
import { secretVaultExtension } from './secret_vault';
import { webhooksExtension } from './webhooks';

export {
  aclRbacExtension,
  auditRetentionExtension,
  authApiKeysExtension,
  authDevicePairingExtension,
  authEmailVerificationExtension,
  authInvitationsExtension,
  authLockoutExtension,
  authMagicLinkExtension,
  authMarketplaceExtension,
  authMergeExtension,
  authMfaExtension,
  authNotificationsExtension,
  authPrivacyExtension,
  authRecoveryQuestionsExtension,
  authSessionExtension,
  backupRestoreExtension,
  databaseExtension,
  databaseMemoryExtension,
  emailExtension,
  entitlementsExtension,
  federationExtension,
  genealogyExtension,
  metadataExtension,
  metaLabelsExtension,
  metaLoggingExtension,
  metaSdkPyExtension,
  metaSdkRsExtension,
  metaSdkTsExtension,
  oauthConsumerExtension,
  observabilityExtension,
  privacyExtension,
  quotaExtension,
  secretVaultExtension,
  webhooksExtension,
};
export {
  aiExtension,
  automotiveExtension,
  cadExtension,
  cloudExtension,
  contactsExtension,
  cryptoExtension,
  fdmSlaPrintingExtension,
  localAiExtension,
  localAiGgufExtension,
  localAiTorchExtension,
  mathExtension,
  mcpClientExtension,
  messagingExtension,
  smsExtension,
  sourceExtension,
  wearableExtension,
  websearchExtension,
  wikiExtension,
} from './abilities';
// Each registry-only entry, for the package that will extend it.
export * from './registryOnly';

export { createExtension } from './createExtension';

export const allExtensions: ZephyrexClientExtension[] = [
  aclRbacExtension,
  auditRetentionExtension,
  authApiKeysExtension,
  authDevicePairingExtension,
  authEmailVerificationExtension,
  authInvitationsExtension,
  authLockoutExtension,
  authMagicLinkExtension,
  authMarketplaceExtension,
  authMergeExtension,
  authMfaExtension,
  authNotificationsExtension,
  authPrivacyExtension,
  authRecoveryQuestionsExtension,
  authSessionExtension,
  backupRestoreExtension,
  databaseExtension,
  databaseMemoryExtension,
  emailExtension,
  entitlementsExtension,
  federationExtension,
  genealogyExtension,
  metadataExtension,
  metaLabelsExtension,
  metaLoggingExtension,
  metaSdkPyExtension,
  metaSdkRsExtension,
  metaSdkTsExtension,
  oauthConsumerExtension,
  observabilityExtension,
  privacyExtension,
  quotaExtension,
  secretVaultExtension,
  webhooksExtension,
  ...abilityExtensions,
  ...registryOnlyExtensions,
];
