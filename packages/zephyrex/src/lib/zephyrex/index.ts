// SPDX-License-Identifier: AGPL-3.0-or-later

// Core
export { ZephyrexApp } from './ZephyrexApp';
export { ZephyrexProvider, useZephyrexConfig } from './ZephyrexProvider';
export { ZephyrexRouter } from './ZephyrexRouter';
export { createMiddleware, NONCE_HEADER } from './createMiddleware';
export { accountsEnabled, DEFAULT_AUTH_PATH, MANAGE_PAGE, YOUR_TEAMS_ANCHOR } from './authPath';
export type { CspAdditions, CspDirective } from './contentSecurityPolicy';
export { securityConfig, type ResolvedSecurity, type SecurityConfig } from './securityConfig';
export { publicEnv } from './publicEnv';

// Text
export { echoes, echoRatio, trigrams, words } from '../text/echo';

// API Client
export {
  ZephyrexClient,
  ApiError,
  PaymentRequiredError,
  RateLimitError,
  StaleWriteError,
  etagOf,
  isAbortError,
  LIST_MAX_ROWS,
  SIGNED_OUT_MESSAGE,
} from './client';
// A 401 that asks for a recent sign-in, from either client (see StepUpRequiredError).
export { isStepUpRequired, StepUpRequiredError } from '../api/stepUp';
export type { SignInMethods } from '../api/stepUp';
// Signing in again for a guarded action, mounted by ZephyrexApp: guard an action that may ask for it.
export { AccountSwitchedError, StepUpCancelledError, StepUpProvider, useStepUp } from '@zephyrex/auth';
export type { StepUp, StepUpMethods } from '@zephyrex/auth';
export type {
  ZephyrexClientConfig,
  IntegrityCode,
  JsonValue,
  JsonBody,
  JsonRecord,
  ListOptions,
  ReadOptions,
  Versioned,
} from './client';

// Data Hooks
export {
  ClientProvider,
  useClient,
  useHasSession,
  useMayAsk,
  useProtectedKey,
  useRead,
  useUser,
  useRole,
  useTeams,
  useTeam,
  useSelectedTeam,
  SYSTEM_TEAM_ID,
  useServerExtensions,
  useProviders,
  useNotifications,
  useMarkNotificationRead,
  ADMIN_ROLE_ID,
  SUPERADMIN_ROLE_ID,
  useBuiltInRoles,
} from './hooks';
export type { BuiltInRole } from './builtInRoles';
export type { User, Role, Team, TeamMembership, ServerExtension, Provider, Notification, UseReadOptions } from './hooks';
export type { RoleGate, RoleFlags } from './roleGate';
export { activeTeamId, clearCookie, setActiveTeam } from './cookies';

// Feature Hooks
export { useSearch } from './useSearch';
export type { SearchOptions, SearchState } from './useSearch';
export { useFileUpload } from './useFileUpload';
export type { FileUpload, UploadResult } from './useFileUpload';
export { useUpload } from './useUpload';
export type { Upload, UploadProgress, UploadRequest } from './useUpload';
export { useSubscription } from './useSubscription';
export { AppDrawerContent, AppDrawerProvider, useAppDrawer } from '../../components/appwrapper/src/AppDrawer';
export type { AppDrawerApi } from '../../components/appwrapper/src/AppDrawer';
export { RETRY_INTERVAL_MS, useRetryCountdown } from './useRetryCountdown';
export type { RetryCountdown } from './useRetryCountdown';
export { ENTITLEMENT_PATH, EntitlementSchema, hasFeature, limitOf, useEntitlement, withinLimit } from './useEntitlement';
export type { Entitlement } from './useEntitlement';
export type { SubscriptionOptions, SubscriptionState } from './useSubscription';
// Server-sent event streams: one shared follower, and the conversation feed and live sync on it.
export { STREAM_RETRY_MAX_MS, STREAM_RETRY_MS, useEventStream } from './useEventStream';
export type { EventFrame, EventStreamOptions, EventStreamStatus, FrameHandler, RefusalVerdict } from './useEventStream';
export { ConversationFrameSchema, useConversationFeed } from './useConversationFeed';
export type { ConversationFeed, ConversationFeedOptions, ConversationFrame } from './useConversationFeed';
export { LiveDeviceSchema, useLiveSync } from './useLiveSync';
export type { LiveDevice, LiveMessage, LiveSync, LiveSyncOptions } from './useLiveSync';
export { useOnline } from './useOnline';
export { useDraft, useEditBase, useGuardedSave, writeProblem } from './useGuardedSave';
export { serverInstant, shownTime } from './serverTime';
export type { Conflict, EditBase, GuardedSave } from './useGuardedSave';
export { useWriteNotice } from './useWriteNotice';
export type { WriteNotice } from './useWriteNotice';
export { useRateLimit } from './useRateLimit';
export { rootProviderStatusQuery, useRootProviderStatus } from './useRootProviderStatus';
export { sdkDownloadPath, useSdks } from './useSdks';
export type { Sdk } from './useSdks';
export { rootOnlyView } from './rootOnlyView';
export type { RootOnlyView } from './rootOnlyView';
export { recordApi } from './recordApi';
export type { RecordApi, RecordApiOptions, RecordRow } from './recordApi';
export { useList } from './useList';
export type { ListResponse, ListWrites, UseListOptions } from './useList';
export { useTypedSWR } from './useTypedSWR';
export { clearLinkToken, linkToken } from './linkToken';
export { changesFeed, listChanges } from './listChanges';
export type { Changes, FetchChanges } from './listChanges';
export {
  useProviderExtensionLinks,
  useProviderInstances,
  useProviderInstanceDetail,
  useProviderInstanceActions,
} from './useProviderInstances';
export type {
  EditableProviderInstance,
  NewProviderInstance,
  ProviderInstanceActions,
  ProviderInstanceChanges,
  ProviderInstanceSetting,
  ProviderInstanceUsage,
} from './useProviderInstances';
export { fieldDescription, settingRows, useProviderSettingCatalogue } from './providerSettings';
export type { ProviderSettingRow, ProviderSettingSpec } from './providerSettings';
export {
  EMPTY_SELECTION,
  providerLabel,
  providersInExtension,
  scopeProviderInstances,
  selectExtension,
} from './providerScope';
export type { ProviderExtensionLink, ProviderInstance, ProviderScopeSelection, ScopedProvider } from './providerScope';
export type {
  ProviderHealth,
  RootProviderSetting,
  RootProviderStatusEntry,
  RootProviderStatusOptions,
  RootProviderStatusResponse,
} from './useRootProviderStatus';

// Components
export { RequireRole, type RequireRoleProps } from './components/RequireRole';
export { useNavItems } from './useNavItems';
export { RequireFeature, UpgradePrompt } from './components/RequireFeature';
export { ErrorBoundary } from './components/ErrorBoundary';
export { NotificationBell } from './components/NotificationBell';
export { SearchInput } from './components/SearchInput';
export type { SearchInputProps } from './components/SearchInput';
export { PushToTalk } from './components/PushToTalk';
export type { PushToTalkProps } from './components/PushToTalk';
export { useRecorder } from './useRecorder';
export {
  ACTIVITY_PARAM,
  activityElementId,
  linkTo,
  MESSAGE_PARAM,
  messageElementId,
  useLinkedId,
  useLinkedTarget,
} from './linkedTarget';
export type { LinkParam } from './linkedTarget';
export type { Recorder, RecorderOptions, RecorderStage, Recording, RecordingFormat } from './useRecorder';
export { canRecord, toBase64, voiceFilename } from './recording';
export { canMakeWav, encodeWav, toWav, WAV_SAMPLE_RATE } from './wav';
export { RateLimitBanner } from './components/RateLimitBanner';
export { RootProviderStatus } from './components/RootProviderStatus';
export { SdkDownloads } from './components/SdkDownloads';
export { ConflictPanel } from './components/ConflictPanel';
export type { ConflictField } from './components/ConflictPanel';
export { GuardedConflict } from './components/GuardedConflict';
export type { GuardedConflictProps } from './components/GuardedConflict';
export { RecordSidebar } from './components/RecordSidebar';
export type { RecordSidebarAction, RecordSidebarProps, SwitchableRecord } from './components/RecordSidebar';

// Page Injection
export { PageSlotsProvider, usePageSlots, PageWithSlots } from './PageSlots';
export type { PageSlotDefinition, PageSlots } from './PageSlots';

// Management Tab Injection
export {
  ManagementTabProvider,
  ManagementSections,
  collectTabs,
  managementAnchor,
  useManagementTabs,
  visibleTabs,
} from './ManagementTabRegistry';

// Extension System
export { useActiveExtensions, useExtensionsProblem, AutoSettingsPanel } from './ExtensionRegistry';
export { notifySessionChanged, SESSION_CHANGED_EVENT } from './sessionSignal';
export type { ExtensionsProblem } from './ExtensionRegistry';

// Types
export type {
  ZephyrexConfig,
  ZephyrexClientExtension,
  RouteDefinition,
  NavItemDefinition,
  MiddlewareHook,
  ManagementTab,
  TeamSectionProps,
  AuthPageDefinition,
} from './types';
