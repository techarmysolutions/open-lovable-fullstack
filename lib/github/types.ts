/**
 * GitHub Integration Types
 * 
 * Comprehensive type definitions for GitHub import/export operations,
 * repository management, and project synchronization.
 */

// ============================================================================
// AUTHENTICATION TYPES
// ============================================================================

export interface GitHubAuthConfig {
  /** GitHub Personal Access Token or OAuth token */
  token: string;
  /** Token type - 'pat' for personal access token, 'oauth' for OAuth */
  tokenType: 'pat' | 'oauth';
  /** Scopes granted to the token */
  scopes?: string[];
  /** Token expiration date (for OAuth) */
  expiresAt?: Date;
}

export interface GitHubUser {
  id: number;
  login: string;
  name: string | null;
  email: string | null;
  avatarUrl: string;
  bio: string | null;
  company: string | null;
  location: string | null;
  publicRepos: number;
  privateRepos: number;
  followers: number;
  following: number;
  createdAt: string;
  updatedAt: string;
}

export interface GitHubOrganization {
  id: number;
  login: string;
  name: string | null;
  description: string | null;
  avatarUrl: string;
  membersCount?: number;
  reposCount?: number;
}

// ============================================================================
// REPOSITORY TYPES
// ============================================================================

export interface GitHubRepository {
  id: number;
  nodeId: string;
  name: string;
  fullName: string;
  owner: {
    login: string;
    id: number;
    avatarUrl: string;
    type: 'User' | 'Organization';
  };
  private: boolean;
  description: string | null;
  fork: boolean;
  url: string;
  htmlUrl: string;
  cloneUrl: string;
  sshUrl: string;
  gitUrl: string;
  
  // Repository stats
  stargazersCount: number;
  watchersCount: number;
  forksCount: number;
  openIssuesCount: number;
  size: number; // in KB
  
  // Languages and topics
  language: string | null;
  topics: string[];
  
  // Branch info
  defaultBranch: string;
  
  // Permissions
  permissions?: {
    admin: boolean;
    push: boolean;
    pull: boolean;
  };
  
  // Timestamps
  createdAt: string;
  updatedAt: string;
  pushedAt: string;
  
  // Features
  hasIssues: boolean;
  hasProjects: boolean;
  hasWiki: boolean;
  hasPages: boolean;
  hasDownloads: boolean;
  archived: boolean;
  disabled: boolean;
  
  // License
  license: {
    key: string;
    name: string;
    spdxId: string;
  } | null;
}

export interface GitHubBranch {
  name: string;
  commit: {
    sha: string;
    url: string;
  };
  protected: boolean;
  protectionUrl?: string;
}

export interface GitHubCommit {
  sha: string;
  nodeId: string;
  message: string;
  author: {
    name: string;
    email: string;
    date: string;
  };
  committer: {
    name: string;
    email: string;
    date: string;
  };
  tree: {
    sha: string;
    url: string;
  };
  parents: Array<{
    sha: string;
    url: string;
  }>;
  url: string;
  htmlUrl: string;
}

export interface GitHubTreeItem {
  path: string;
  mode: '100644' | '100755' | '040000' | '160000' | '120000';
  type: 'blob' | 'tree' | 'commit';
  sha: string;
  size?: number;
  url: string;
}

export interface GitHubTree {
  sha: string;
  url: string;
  tree: GitHubTreeItem[];
  truncated: boolean;
}

export interface GitHubBlob {
  sha: string;
  nodeId: string;
  size: number;
  url: string;
  content: string;
  encoding: 'base64' | 'utf-8';
}

export interface GitHubContent {
  type: 'file' | 'dir' | 'symlink' | 'submodule';
  encoding?: 'base64';
  size: number;
  name: string;
  path: string;
  content?: string;
  sha: string;
  url: string;
  gitUrl: string;
  htmlUrl: string;
  downloadUrl: string | null;
}

// ============================================================================
// IMPORT/EXPORT CONFIGURATION
// ============================================================================

export interface ImportConfig {
  /** Source of import */
  source: ImportSource;
  /** Target sandbox ID (optional - creates new if not provided) */
  targetSandboxId?: string;
  /** Options for import behavior */
  options: ImportOptions;
}

export type ImportSource = 
  | GitHubImportSource
  | UrlImportSource
  | ZipImportSource
  | LocalFolderSource;

export interface GitHubImportSource {
  type: 'github';
  /** Full repository URL or owner/repo format */
  repository: string;
  /** Branch to import (default: main/master) */
  branch?: string;
  /** Specific commit SHA to import */
  commitSha?: string;
  /** Subdirectory to import (for monorepos) */
  subdirectory?: string;
  /** GitHub auth token (for private repos) */
  token?: string;
}

export interface UrlImportSource {
  type: 'url';
  /** Direct URL to repository archive (zip/tar) */
  url: string;
  /** Authentication header if needed */
  authHeader?: string;
}

export interface ZipImportSource {
  type: 'zip';
  /** Base64 encoded zip content */
  content: string;
  /** Original filename */
  filename?: string;
}

export interface LocalFolderSource {
  type: 'local';
  /** Absolute path to local folder */
  path: string;
  /** File patterns to include */
  include?: string[];
  /** File patterns to exclude */
  exclude?: string[];
}

export interface ImportOptions {
  /** Automatically detect and install dependencies */
  autoInstallDeps?: boolean;
  /** Detect project type and configure accordingly */
  autoDetectType?: boolean;
  /** Preserve git history (if applicable) */
  preserveGitHistory?: boolean;
  /** Override existing files in target */
  overwriteExisting?: boolean;
  /** Maximum file size to import (in bytes) */
  maxFileSize?: number;
  /** Maximum total import size (in bytes) */
  maxTotalSize?: number;
  /** File patterns to exclude */
  excludePatterns?: string[];
  /** Only include these patterns */
  includePatterns?: string[];
  /** Transform file paths during import */
  pathTransforms?: Array<{
    match: string | RegExp;
    replace: string;
  }>;
}

export interface ExportConfig {
  /** Target for export */
  target: ExportTarget;
  /** Source sandbox ID */
  sourceSandboxId: string;
  /** Options for export behavior */
  options: ExportOptions;
}

export type ExportTarget = 
  | GitHubExportTarget
  | ZipExportTarget
  | LocalFolderTarget;

export interface GitHubExportTarget {
  type: 'github';
  /** Repository in owner/repo format (or full URL) */
  repository: string;
  /** Branch to push to */
  branch?: string;
  /** Create new branch if specified */
  createBranch?: boolean;
  /** Commit message */
  commitMessage: string;
  /** Author info */
  author?: {
    name: string;
    email: string;
  };
  /** Create repo if doesn't exist */
  createIfNotExists?: boolean;
  /** New repo settings (if creating) */
  newRepoSettings?: {
    private: boolean;
    description?: string;
    topics?: string[];
    hasIssues?: boolean;
    hasWiki?: boolean;
    autoInit?: boolean;
    license?: string;
  };
  /** GitHub auth token */
  token: string;
}

export interface ZipExportTarget {
  type: 'zip';
  /** Filename for the zip */
  filename?: string;
  /** Compression level (0-9) */
  compressionLevel?: number;
}

export interface LocalFolderTarget {
  type: 'local';
  /** Absolute path to target folder */
  path: string;
  /** Create folder if doesn't exist */
  createIfNotExists?: boolean;
  /** Backup existing folder before overwrite */
  backupExisting?: boolean;
}

export interface ExportOptions {
  /** Files to exclude from export */
  excludePatterns?: string[];
  /** Only include these files */
  includePatterns?: string[];
  /** Include node_modules */
  includeNodeModules?: boolean;
  /** Include .git folder */
  includeGit?: boolean;
  /** Include environment files */
  includeEnvFiles?: boolean;
  /** Transform file paths during export */
  pathTransforms?: Array<{
    match: string | RegExp;
    replace: string;
  }>;
}

// ============================================================================
// OPERATION RESULTS
// ============================================================================

export interface ImportResult {
  success: boolean;
  /** Sandbox ID where project was imported */
  sandboxId: string;
  /** Import statistics */
  stats: {
    totalFiles: number;
    totalSize: number;
    importedFiles: number;
    skippedFiles: number;
    duration: number;
  };
  /** Detected project information */
  projectInfo: DetectedProjectInfo;
  /** Files that were imported */
  files: ImportedFile[];
  /** Errors encountered (non-fatal) */
  warnings: string[];
  /** Fatal errors */
  errors: string[];
}

export interface ImportedFile {
  path: string;
  size: number;
  sha?: string;
  imported: boolean;
  skipped?: boolean;
  skipReason?: string;
}

export interface ExportResult {
  success: boolean;
  /** Export statistics */
  stats: {
    totalFiles: number;
    totalSize: number;
    exportedFiles: number;
    duration: number;
  };
  /** Target-specific result data */
  targetResult: GitHubExportResult | ZipExportResult | LocalExportResult;
  /** Errors encountered */
  errors: string[];
  warnings: string[];
}

export interface GitHubExportResult {
  type: 'github';
  repository: string;
  branch: string;
  commitSha: string;
  commitUrl: string;
  repoUrl: string;
  created: boolean; // true if repo was created
}

export interface ZipExportResult {
  type: 'zip';
  filename: string;
  size: number;
  /** Base64 encoded zip content */
  content: string;
  /** Download URL if uploaded somewhere */
  downloadUrl?: string;
}

export interface LocalExportResult {
  type: 'local';
  path: string;
  backedUpTo?: string;
}

// ============================================================================
// PROJECT DETECTION
// ============================================================================

export interface DetectedProjectInfo {
  /** Detected project type */
  type: ProjectType;
  /** Detected frameworks */
  frameworks: FrameworkInfo[];
  /** Package manager used */
  packageManager: 'npm' | 'yarn' | 'pnpm' | 'bun' | 'pip' | 'poetry' | 'cargo' | 'go' | 'unknown';
  /** Entry point file */
  entryPoint?: string;
  /** Build command */
  buildCommand?: string;
  /** Start/dev command */
  startCommand?: string;
  /** Output directory */
  outputDir?: string;
  /** Environment variables needed */
  envVars: string[];
  /** Dependencies */
  dependencies: Record<string, string>;
  /** Dev dependencies */
  devDependencies: Record<string, string>;
  /** Config files found */
  configFiles: string[];
  /** README content (if found) */
  readme?: string;
  /** Detected port */
  port?: number;
}

export type ProjectType = 
  | 'react'
  | 'nextjs'
  | 'vue'
  | 'nuxt'
  | 'svelte'
  | 'sveltekit'
  | 'astro'
  | 'remix'
  | 'angular'
  | 'solid'
  | 'qwik'
  | 'express'
  | 'nestjs'
  | 'fastify'
  | 'hono'
  | 'fastapi'
  | 'django'
  | 'flask'
  | 'rails'
  | 'laravel'
  | 'go'
  | 'rust'
  | 'static'
  | 'monorepo'
  | 'unknown';

export interface FrameworkInfo {
  name: string;
  version?: string;
  confidence: number; // 0-1
}

// ============================================================================
// SYNC OPERATIONS
// ============================================================================

export interface SyncConfig {
  /** Sandbox ID */
  sandboxId: string;
  /** GitHub repository */
  repository: string;
  /** Branch to sync with */
  branch: string;
  /** Auth token */
  token: string;
  /** Sync direction */
  direction: 'push' | 'pull' | 'both';
  /** Conflict resolution strategy */
  conflictStrategy: 'local' | 'remote' | 'manual';
}

export interface SyncResult {
  success: boolean;
  /** Changes pushed to remote */
  pushed: FileChange[];
  /** Changes pulled from remote */
  pulled: FileChange[];
  /** Conflicts that need resolution */
  conflicts: FileConflict[];
  /** Current commit after sync */
  commitSha: string;
}

export interface FileChange {
  path: string;
  type: 'added' | 'modified' | 'deleted' | 'renamed';
  oldPath?: string; // for renames
}

export interface FileConflict {
  path: string;
  localContent: string;
  remoteContent: string;
  baseContent?: string; // common ancestor
}

// ============================================================================
// WEBHOOK & AUTOMATION
// ============================================================================

export interface WebhookConfig {
  /** Repository to watch */
  repository: string;
  /** Events to listen for */
  events: WebhookEvent[];
  /** Webhook secret for verification */
  secret: string;
  /** Action to take on event */
  action: WebhookAction;
}

export type WebhookEvent = 
  | 'push'
  | 'pull_request'
  | 'release'
  | 'create'
  | 'delete';

export interface WebhookAction {
  type: 'sync' | 'rebuild' | 'notify' | 'custom';
  config: Record<string, unknown>;
}

// ============================================================================
// API RESPONSE TYPES
// ============================================================================

export interface GitHubApiError {
  message: string;
  documentation_url?: string;
  errors?: Array<{
    resource: string;
    code: string;
    field: string;
    message?: string;
  }>;
  status: number;
}

export interface RateLimitInfo {
  limit: number;
  remaining: number;
  reset: number; // Unix timestamp
  used: number;
  resource: 'core' | 'search' | 'graphql' | 'integration_manifest';
}

// ============================================================================
// LOCAL FOLDER TYPES
// ============================================================================

export interface FolderScanConfig {
  /** Root path to scan */
  path: string;
  /** Maximum depth to scan (-1 for unlimited) */
  maxDepth?: number;
  /** Include hidden files */
  includeHidden?: boolean;
  /** Include patterns */
  include?: string[];
  /** Exclude patterns */
  exclude?: string[];
  /** Follow symlinks */
  followSymlinks?: boolean;
  /** Maximum file size to read content */
  maxFileSize?: number;
  /** File extensions to read content for */
  readContentFor?: string[];
}

export interface FolderScanResult {
  /** Root path that was scanned */
  root: string;
  /** Total files found */
  totalFiles: number;
  /** Total directories found */
  totalDirs: number;
  /** Total size in bytes */
  totalSize: number;
  /** File tree */
  tree: FileTreeNode;
  /** Flat list of all files */
  files: ScannedFile[];
  /** Detected project info */
  projectInfo: DetectedProjectInfo;
  /** Scan duration in ms */
  duration: number;
}

export interface FileTreeNode {
  name: string;
  path: string;
  type: 'file' | 'directory';
  size?: number;
  children?: FileTreeNode[];
  extension?: string;
  modified?: string;
}

export interface ScannedFile {
  path: string;
  relativePath: string;
  name: string;
  extension: string;
  size: number;
  modified: string;
  content?: string;
  binary: boolean;
  encoding?: string;
}

// ============================================================================
// UTILITY TYPES
// ============================================================================

export interface ProgressCallback {
  (progress: ProgressUpdate): void;
}

export interface ProgressUpdate {
  phase: 'init' | 'fetch' | 'parse' | 'process' | 'write' | 'complete';
  message: string;
  current: number;
  total: number;
  percentage: number;
  currentFile?: string;
}

export interface CacheConfig {
  /** Enable caching */
  enabled: boolean;
  /** Cache TTL in seconds */
  ttl: number;
  /** Max cache size in bytes */
  maxSize: number;
}

// Export everything as a namespace for convenience
export type * from './types';
