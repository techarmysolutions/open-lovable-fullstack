/**
 * GitHub Module Index
 * 
 * Re-exports all GitHub integration components for easy importing.
 */

// Types
export * from './types';

// Services
export { GitHubService, githubService } from './github-service';

// Import/Export
export { RepoImporter, repoImporter } from './repo-importer';
export { RepoExporter, repoExporter } from './repo-exporter';

// Folder Operations
export { FolderScanner, createFolderScanner } from './folder-scanner';

// Project Loading
export { ProjectLoader, projectLoader } from './project-loader';
export type { LoadConfig, LoadResult, SandboxFile } from './project-loader';

// Convenience re-exports of commonly used types
export type {
  GitHubUser,
  GitHubRepository,
  GitHubBranch,
  GitHubCommit,
  ImportConfig,
  ImportResult,
  ExportConfig,
  ExportResult,
  SyncConfig,
  SyncResult,
  DetectedProjectInfo,
  ProjectType,
  FolderScanConfig,
  FolderScanResult,
  ProgressCallback,
  ProgressUpdate,
} from './types';
