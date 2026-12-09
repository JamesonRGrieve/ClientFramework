// SPDX-License-Identifier: AGPL-3.0-or-later
// The client half of the server's cloud extension: the signed-in user's own Google Drive, browsed,
// searched and read as text through /v1/cloud, as a picker and as an account page tab.
export {
  CLOUD_ENDPOINT,
  CloudFileContentSchema,
  CloudFileSchema,
  cloudRefusal,
  filesPath,
  GOOGLE_DRIVE,
  GOOGLE_DRIVE_NAME,
  MAX_SEARCH_LENGTH,
  readCloudFile,
  useCloudFiles,
} from './cloudApi';
export type { CloudFile, CloudFileContent, CloudRefusal } from './cloudApi';
export { CloudFilePicker, type CloudFilePickerProps } from './CloudFilePicker';
export { CloudFiles } from './CloudFiles';
export { cloudExtension } from './extension';
