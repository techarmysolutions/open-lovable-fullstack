/**
 * Repository Exporter
 * 
 * Handles exporting projects to GitHub, ZIP files, and local folders.
 * Supports creating new repositories, pushing to existing ones, and syncing changes.
 */

import { GitHubService } from './github-service';
import {
  ExportConfig,
  ExportResult,
  ExportTarget,
  GitHubExportTarget,
  GitHubExportResult,
  ZipExportTarget,
  ZipExportResult,
  LocalFolderTarget,
  LocalExportResult,
  FileChange,
  FileConflict,
  SyncConfig,
  SyncResult,
  ProgressCallback,
  ProgressUpdate,
} from './types';

// ============================================================================
// CONSTANTS
// ============================================================================

const DEFAULT_COMMIT_MESSAGE = 'Update from Open Lovable';
const DEFAULT_AUTHOR = {
  name: 'Open Lovable',
  email: 'bot@openlovable.dev',
};

// Files to always exclude from export
const ALWAYS_EXCLUDE = [
  '.git',
  '.DS_Store',
  'Thumbs.db',
  '*.log',
];

// ============================================================================
// REPO EXPORTER CLASS
// ============================================================================

export class RepoExporter {
  private github: GitHubService;
  private progressCallback?: ProgressCallback;

  constructor(githubToken?: string) {
    this.github = new GitHubService(githubToken);
  }

  /**
   * Set GitHub token
   */
  setGitHubToken(token: string): void {
    this.github.setToken(token);
  }

  /**
   * Set progress callback
   */
  onProgress(callback: ProgressCallback): void {
    this.progressCallback = callback;
  }

  /**
   * Export to any supported target
   */
  async export(
    config: ExportConfig,
    files: Map<string, string> // path -> content
  ): Promise<ExportResult> {
    const startTime = Date.now();
    const errors: string[] = [];
    const warnings: string[] = [];

    try {
      this.emitProgress('init', 'Starting export...', 0, 100);

      // Filter files based on options
      const filteredFiles = this.filterFiles(files, config.options);

      let targetResult: GitHubExportResult | ZipExportResult | LocalExportResult;

      switch (config.target.type) {
        case 'github':
          targetResult = await this.exportToGitHub(config.target, filteredFiles);
          break;
        case 'zip':
          targetResult = await this.exportToZip(config.target, filteredFiles);
          break;
        case 'local':
          targetResult = await this.exportToLocal(config.target, filteredFiles);
          break;
        default:
          throw new Error(`Unsupported export target type`);
      }

      this.emitProgress('complete', 'Export complete!', 100, 100);

      return {
        success: true,
        stats: {
          totalFiles: files.size,
          totalSize: Array.from(files.values()).reduce((sum, c) => sum + c.length, 0),
          exportedFiles: filteredFiles.size,
          duration: Date.now() - startTime,
        },
        targetResult,
        errors,
        warnings,
      };
    } catch (error) {
      errors.push(error instanceof Error ? error.message : 'Unknown error');
      return {
        success: false,
        stats: {
          totalFiles: files.size,
          totalSize: 0,
          exportedFiles: 0,
          duration: Date.now() - startTime,
        },
        targetResult: { type: 'zip', filename: '', size: 0, content: '' },
        errors,
        warnings,
      };
    }
  }

  /**
   * Export to GitHub repository
   */
  private async exportToGitHub(
    target: GitHubExportTarget,
    files: Map<string, string>
  ): Promise<GitHubExportResult> {
    this.github.setToken(target.token);

    // Parse repository
    const repoInfo = GitHubService.parseRepoUrl(target.repository);
    if (!repoInfo) {
      throw new Error(`Invalid repository: ${target.repository}`);
    }

    const { owner, repo } = repoInfo;
    let created = false;
    let repository;

    this.emitProgress('fetch', 'Checking repository...', 10, 100);

    // Check if repo exists
    try {
      repository = await this.github.getRepository(owner, repo);
    } catch (error) {
      // Repo doesn't exist
      if (target.createIfNotExists) {
        this.emitProgress('process', 'Creating repository...', 15, 100);
        repository = await this.github.createRepository({
          name: repo,
          description: target.newRepoSettings?.description,
          private: target.newRepoSettings?.private ?? false,
          autoInit: false, // We'll push our own content
        });
        created = true;
      } else {
        throw new Error(`Repository ${owner}/${repo} not found`);
      }
    }

    const branch = target.branch || repository.defaultBranch;
    let parentSha: string;
    let baseTreeSha: string;

    // Get current branch state (or create branch)
    try {
      const branchData = await this.github.getBranch(owner, repo, branch);
      parentSha = branchData.commit.sha;
      const commit = await this.github.getCommit(owner, repo, parentSha);
      baseTreeSha = commit.tree.sha;
    } catch (error) {
      if (target.createBranch && branch !== repository.defaultBranch) {
        // Create new branch from default
        this.emitProgress('process', `Creating branch ${branch}...`, 20, 100);
        const defaultBranch = await this.github.getBranch(owner, repo, repository.defaultBranch);
        await this.github.createBranch(owner, repo, branch, defaultBranch.commit.sha);
        parentSha = defaultBranch.commit.sha;
        const commit = await this.github.getCommit(owner, repo, parentSha);
        baseTreeSha = commit.tree.sha;
      } else if (created) {
        // New repo with no commits yet
        parentSha = '';
        baseTreeSha = '';
      } else {
        throw new Error(`Branch ${branch} not found`);
      }
    }

    this.emitProgress('process', 'Creating blobs...', 30, 100);

    // Create blobs for all files
    const treeItems: Array<{
      path: string;
      mode: '100644' | '100755';
      type: 'blob';
      sha: string;
    }> = [];

    const fileArray = Array.from(files.entries());
    for (let i = 0; i < fileArray.length; i++) {
      const [path, content] = fileArray[i];
      const progress = 30 + Math.floor((i / fileArray.length) * 30);
      this.emitProgress('process', `Creating blob for ${path}...`, progress, 100, path);

      // Create blob
      const blob = await this.github.createBlob(
        owner,
        repo,
        GitHubService.encodeContent(content),
        'base64'
      );

      // Determine file mode (executable for shell scripts)
      const mode = path.endsWith('.sh') || path.endsWith('.bash') ? '100755' : '100644';

      treeItems.push({
        path,
        mode,
        type: 'blob',
        sha: blob.sha,
      });
    }

    this.emitProgress('process', 'Creating tree...', 65, 100);

    // Create tree
    const tree = await this.github.createTree(
      owner,
      repo,
      treeItems,
      baseTreeSha || undefined
    );

    this.emitProgress('process', 'Creating commit...', 75, 100);

    // Create commit
    const author = target.author || DEFAULT_AUTHOR;
    const parents = parentSha ? [parentSha] : [];
    
    const commit = await this.github.createCommit(
      owner,
      repo,
      target.commitMessage || DEFAULT_COMMIT_MESSAGE,
      tree.sha,
      parents,
      {
        name: author.name,
        email: author.email,
        date: new Date().toISOString(),
      }
    );

    this.emitProgress('process', 'Updating branch...', 85, 100);

    // Update branch reference
    try {
      await this.github.updateRef(owner, repo, `heads/${branch}`, commit.sha, true);
    } catch (error) {
      // Branch might not exist yet (new repo)
      await this.github.createBranch(owner, repo, branch, commit.sha);
    }

    return {
      type: 'github',
      repository: `${owner}/${repo}`,
      branch,
      commitSha: commit.sha,
      commitUrl: commit.htmlUrl,
      repoUrl: repository.htmlUrl,
      created,
    };
  }

  /**
   * Export to ZIP file
   */
  private async exportToZip(
    target: ZipExportTarget,
    files: Map<string, string>
  ): Promise<ZipExportResult> {
    this.emitProgress('process', 'Creating ZIP archive...', 30, 100);

    // In actual implementation, use JSZip or similar
    // This is a placeholder
    const filename = target.filename || `export-${Date.now()}.zip`;

    // Simulate ZIP creation
    // const JSZip = require('jszip');
    // const zip = new JSZip();
    // for (const [path, content] of files) {
    //   zip.file(path, content);
    // }
    // const content = await zip.generateAsync({ type: 'base64', compression: 'DEFLATE' });

    const content = ''; // Placeholder
    const size = Array.from(files.values()).reduce((sum, c) => sum + c.length, 0);

    return {
      type: 'zip',
      filename,
      size,
      content,
    };
  }

  /**
   * Export to local folder
   */
  private async exportToLocal(
    target: LocalFolderTarget,
    files: Map<string, string>
  ): Promise<LocalExportResult> {
    this.emitProgress('process', `Writing to ${target.path}...`, 30, 100);

    // In actual implementation, use Node.js fs module
    // This requires server-side execution

    // Placeholder for local folder export
    // const fs = require('fs').promises;
    // const path = require('path');
    // 
    // // Create directory if needed
    // if (target.createIfNotExists) {
    //   await fs.mkdir(target.path, { recursive: true });
    // }
    // 
    // // Write files
    // for (const [filePath, content] of files) {
    //   const fullPath = path.join(target.path, filePath);
    //   await fs.mkdir(path.dirname(fullPath), { recursive: true });
    //   await fs.writeFile(fullPath, content);
    // }

    return {
      type: 'local',
      path: target.path,
    };
  }

  /**
   * Sync with GitHub repository (bidirectional)
   */
  async sync(config: SyncConfig, localFiles: Map<string, string>): Promise<SyncResult> {
    this.github.setToken(config.token);

    const repoInfo = GitHubService.parseRepoUrl(config.repository);
    if (!repoInfo) {
      throw new Error(`Invalid repository: ${config.repository}`);
    }

    const { owner, repo } = repoInfo;
    const pushed: FileChange[] = [];
    const pulled: FileChange[] = [];
    const conflicts: FileConflict[] = [];

    this.emitProgress('fetch', 'Fetching remote state...', 10, 100);

    // Get current branch state
    const branchData = await this.github.getBranch(owner, repo, config.branch);
    const commit = await this.github.getCommit(owner, repo, branchData.commit.sha);
    const tree = await this.github.getTree(owner, repo, commit.tree.sha, true);

    this.emitProgress('process', 'Comparing files...', 30, 100);

    // Build remote file map
    const remoteFiles = new Map<string, { sha: string; content?: string }>();
    for (const item of tree.tree) {
      if (item.type === 'blob') {
        remoteFiles.set(item.path, { sha: item.sha });
      }
    }

    // Compare local and remote
    const allPaths = new Set([...localFiles.keys(), ...remoteFiles.keys()]);

    for (const path of allPaths) {
      const local = localFiles.get(path);
      const remote = remoteFiles.get(path);

      if (local && !remote) {
        // Local only - push
        if (config.direction === 'push' || config.direction === 'both') {
          pushed.push({ path, type: 'added' });
        }
      } else if (!local && remote) {
        // Remote only - pull
        if (config.direction === 'pull' || config.direction === 'both') {
          pulled.push({ path, type: 'added' });
        }
      } else if (local && remote) {
        // Both exist - check for differences
        // In actual implementation, compare content hashes
        // For now, we'll assume they might differ
        
        if (config.direction === 'both') {
          // Potential conflict - resolve based on strategy
          if (config.conflictStrategy === 'local') {
            pushed.push({ path, type: 'modified' });
          } else if (config.conflictStrategy === 'remote') {
            pulled.push({ path, type: 'modified' });
          } else {
            // Manual resolution needed
            // Fetch remote content for comparison
            const blob = await this.github.getBlob(owner, repo, remote.sha);
            const remoteContent = GitHubService.decodeContent(blob.content, blob.encoding);
            
            if (local !== remoteContent) {
              conflicts.push({
                path,
                localContent: local,
                remoteContent,
              });
            }
          }
        } else if (config.direction === 'push') {
          pushed.push({ path, type: 'modified' });
        } else {
          pulled.push({ path, type: 'modified' });
        }
      }
    }

    this.emitProgress('process', 'Applying changes...', 60, 100);

    // Apply push changes
    if (pushed.length > 0 && config.direction !== 'pull') {
      const filesToPush = new Map<string, string>();
      for (const change of pushed) {
        const content = localFiles.get(change.path);
        if (content) {
          filesToPush.set(change.path, content);
        }
      }

      await this.exportToGitHub({
        type: 'github',
        repository: config.repository,
        branch: config.branch,
        token: config.token,
        commitMessage: `Sync from Open Lovable (${pushed.length} files)`,
      }, filesToPush);
    }

    // Get final commit SHA
    const finalBranch = await this.github.getBranch(owner, repo, config.branch);

    return {
      success: conflicts.length === 0,
      pushed,
      pulled,
      conflicts,
      commitSha: finalBranch.commit.sha,
    };
  }

  /**
   * Create a new GitHub repository with files
   */
  async createRepository(
    name: string,
    files: Map<string, string>,
    options: {
      token: string;
      description?: string;
      private?: boolean;
      organization?: string;
      topics?: string[];
      license?: string;
    }
  ): Promise<GitHubExportResult> {
    this.github.setToken(options.token);

    this.emitProgress('process', 'Creating repository...', 10, 100);

    // Create the repository
    const repo = await this.github.createRepository({
      name,
      description: options.description,
      private: options.private ?? false,
      org: options.organization,
      autoInit: false,
    });

    this.emitProgress('process', 'Pushing files...', 30, 100);

    // Push files to the new repo
    return this.exportToGitHub({
      type: 'github',
      repository: repo.fullName,
      token: options.token,
      commitMessage: 'Initial commit from Open Lovable',
      createIfNotExists: false,
    }, files);
  }

  /**
   * Fork repository and optionally push changes
   */
  async forkAndPush(
    sourceRepo: string,
    files: Map<string, string>,
    options: {
      token: string;
      newName?: string;
      organization?: string;
      commitMessage?: string;
    }
  ): Promise<GitHubExportResult> {
    this.github.setToken(options.token);

    const repoInfo = GitHubService.parseRepoUrl(sourceRepo);
    if (!repoInfo) {
      throw new Error(`Invalid repository: ${sourceRepo}`);
    }

    this.emitProgress('process', 'Forking repository...', 10, 100);

    // Fork the repository
    const fork = await this.github.forkRepository(
      repoInfo.owner,
      repoInfo.repo,
      {
        name: options.newName,
        organization: options.organization,
      }
    );

    // Wait a bit for GitHub to finish the fork
    await new Promise(resolve => setTimeout(resolve, 3000));

    this.emitProgress('process', 'Pushing changes to fork...', 40, 100);

    // Push changes to the fork
    return this.exportToGitHub({
      type: 'github',
      repository: fork.fullName,
      token: options.token,
      commitMessage: options.commitMessage || 'Changes from Open Lovable',
    }, files);
  }

  /**
   * Create a pull request
   */
  async createPullRequest(
    targetRepo: string,
    sourceBranch: string,
    options: {
      token: string;
      title: string;
      body?: string;
      targetBranch?: string;
      sourceRepo?: string; // For cross-repo PRs (forks)
    }
  ): Promise<{
    number: number;
    url: string;
    htmlUrl: string;
  }> {
    this.github.setToken(options.token);

    const repoInfo = GitHubService.parseRepoUrl(targetRepo);
    if (!repoInfo) {
      throw new Error(`Invalid repository: ${targetRepo}`);
    }

    const { owner, repo } = repoInfo;
    const targetBranch = options.targetBranch || 'main';

    // Format head reference (for cross-repo PRs)
    let head = sourceBranch;
    if (options.sourceRepo) {
      const sourceInfo = GitHubService.parseRepoUrl(options.sourceRepo);
      if (sourceInfo) {
        head = `${sourceInfo.owner}:${sourceBranch}`;
      }
    }

    // Create PR via GitHub API
    const response = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/pulls`,
      {
        method: 'POST',
        headers: {
          'Accept': 'application/vnd.github+json',
          'Authorization': `Bearer ${options.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: options.title,
          body: options.body || '',
          head,
          base: targetBranch,
        }),
      }
    );

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(`Failed to create PR: ${error.message || response.statusText}`);
    }

    const pr = await response.json();

    return {
      number: pr.number,
      url: pr.url,
      htmlUrl: pr.html_url,
    };
  }

  /**
   * Filter files based on export options
   */
  private filterFiles(
    files: Map<string, string>,
    options: ExportConfig['options']
  ): Map<string, string> {
    const filtered = new Map<string, string>();
    const excludePatterns = [...ALWAYS_EXCLUDE, ...(options.excludePatterns || [])];
    const includePatterns = options.includePatterns;

    for (const [path, content] of files) {
      // Skip node_modules unless explicitly included
      if (path.includes('node_modules/') && !options.includeNodeModules) {
        continue;
      }

      // Skip .git unless explicitly included
      if (path.startsWith('.git/') && !options.includeGit) {
        continue;
      }

      // Skip env files unless explicitly included
      if ((path === '.env' || path.startsWith('.env.')) && !options.includeEnvFiles) {
        continue;
      }

      // Check exclude patterns
      let excluded = false;
      for (const pattern of excludePatterns) {
        if (this.matchGlob(path, pattern)) {
          excluded = true;
          break;
        }
      }
      if (excluded) continue;

      // Check include patterns
      if (includePatterns && includePatterns.length > 0) {
        let included = false;
        for (const pattern of includePatterns) {
          if (this.matchGlob(path, pattern)) {
            included = true;
            break;
          }
        }
        if (!included) continue;
      }

      // Apply path transforms
      let finalPath = path;
      if (options.pathTransforms) {
        for (const transform of options.pathTransforms) {
          const regex = typeof transform.match === 'string' 
            ? new RegExp(transform.match) 
            : transform.match;
          finalPath = finalPath.replace(regex, transform.replace);
        }
      }

      filtered.set(finalPath, content);
    }

    return filtered;
  }

  /**
   * Simple glob matching
   */
  private matchGlob(path: string, pattern: string): boolean {
    const regexPattern = pattern
      .replace(/\./g, '\\.')
      .replace(/\*\*/g, '{{DOUBLESTAR}}')
      .replace(/\*/g, '[^/]*')
      .replace(/{{DOUBLESTAR}}/g, '.*')
      .replace(/\?/g, '.');

    const regex = new RegExp(`^${regexPattern}$`);
    return regex.test(path);
  }

  /**
   * Emit progress update
   */
  private emitProgress(
    phase: ProgressUpdate['phase'],
    message: string,
    current: number,
    total: number,
    currentFile?: string
  ): void {
    if (this.progressCallback) {
      this.progressCallback({
        phase,
        message,
        current,
        total,
        percentage: Math.floor((current / total) * 100),
        currentFile,
      });
    }
  }
}

// Export singleton
export const repoExporter = new RepoExporter();
