/**
 * GitHub Service
 * 
 * Core service for GitHub API interactions including authentication,
 * repository management, file operations, and rate limit handling.
 */

import {
  GitHubAuthConfig,
  GitHubUser,
  GitHubOrganization,
  GitHubRepository,
  GitHubBranch,
  GitHubCommit,
  GitHubTree,
  GitHubTreeItem,
  GitHubBlob,
  GitHubContent,
  GitHubApiError,
  RateLimitInfo,
} from './types';

// ============================================================================
// CONSTANTS
// ============================================================================

const GITHUB_API_BASE = 'https://api.github.com';
const GITHUB_RAW_BASE = 'https://raw.githubusercontent.com';
const DEFAULT_PER_PAGE = 100;

// Binary file extensions that should not be decoded as text
const BINARY_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.bmp', '.svg',
  '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
  '.zip', '.tar', '.gz', '.rar', '.7z',
  '.mp3', '.mp4', '.wav', '.avi', '.mov', '.webm',
  '.ttf', '.otf', '.woff', '.woff2', '.eot',
  '.exe', '.dll', '.so', '.dylib',
  '.pyc', '.pyo', '.class',
  '.sqlite', '.db',
]);

// ============================================================================
// GITHUB SERVICE CLASS
// ============================================================================

export class GitHubService {
  private token: string | null = null;
  private user: GitHubUser | null = null;
  private rateLimitInfo: RateLimitInfo | null = null;
  
  constructor(token?: string) {
    if (token) {
      this.token = token;
    }
  }

  // ==========================================================================
  // AUTHENTICATION
  // ==========================================================================

  /**
   * Set authentication token
   */
  setToken(token: string): void {
    this.token = token;
    this.user = null; // Reset cached user
  }

  /**
   * Clear authentication
   */
  clearAuth(): void {
    this.token = null;
    this.user = null;
  }

  /**
   * Check if authenticated
   */
  isAuthenticated(): boolean {
    return !!this.token;
  }

  /**
   * Get current token (masked for security)
   */
  getMaskedToken(): string | null {
    if (!this.token) return null;
    const len = this.token.length;
    return `${this.token.slice(0, 4)}${'*'.repeat(len - 8)}${this.token.slice(-4)}`;
  }

  /**
   * Validate token by making a test API call
   */
  async validateToken(): Promise<{ valid: boolean; user?: GitHubUser; error?: string }> {
    try {
      const user = await this.getCurrentUser();
      return { valid: true, user };
    } catch (error) {
      return { 
        valid: false, 
        error: error instanceof Error ? error.message : 'Unknown error' 
      };
    }
  }

  // ==========================================================================
  // USER & ORGANIZATION
  // ==========================================================================

  /**
   * Get authenticated user
   */
  async getCurrentUser(): Promise<GitHubUser> {
    if (this.user) return this.user;
    
    const response = await this.request<any>('/user');
    this.user = this.transformUser(response);
    return this.user;
  }

  /**
   * Get a specific user by username
   */
  async getUser(username: string): Promise<GitHubUser> {
    const response = await this.request<any>(`/users/${username}`);
    return this.transformUser(response);
  }

  /**
   * Get user's organizations
   */
  async getUserOrganizations(): Promise<GitHubOrganization[]> {
    const response = await this.request<any[]>('/user/orgs');
    return response.map(org => this.transformOrganization(org));
  }

  /**
   * Get organization details
   */
  async getOrganization(name: string): Promise<GitHubOrganization> {
    const response = await this.request<any>(`/orgs/${name}`);
    return this.transformOrganization(response);
  }

  // ==========================================================================
  // REPOSITORIES
  // ==========================================================================

  /**
   * List user's repositories
   */
  async listUserRepos(options: {
    type?: 'all' | 'owner' | 'public' | 'private' | 'member';
    sort?: 'created' | 'updated' | 'pushed' | 'full_name';
    direction?: 'asc' | 'desc';
    perPage?: number;
    page?: number;
  } = {}): Promise<{ repos: GitHubRepository[]; hasMore: boolean }> {
    const params = new URLSearchParams({
      type: options.type || 'all',
      sort: options.sort || 'updated',
      direction: options.direction || 'desc',
      per_page: String(options.perPage || DEFAULT_PER_PAGE),
      page: String(options.page || 1),
    });

    const response = await this.request<any[]>(`/user/repos?${params}`);
    return {
      repos: response.map(repo => this.transformRepository(repo)),
      hasMore: response.length === (options.perPage || DEFAULT_PER_PAGE),
    };
  }

  /**
   * List organization repositories
   */
  async listOrgRepos(org: string, options: {
    type?: 'all' | 'public' | 'private' | 'forks' | 'sources' | 'member';
    sort?: 'created' | 'updated' | 'pushed' | 'full_name';
    direction?: 'asc' | 'desc';
    perPage?: number;
    page?: number;
  } = {}): Promise<{ repos: GitHubRepository[]; hasMore: boolean }> {
    const params = new URLSearchParams({
      type: options.type || 'all',
      sort: options.sort || 'updated',
      direction: options.direction || 'desc',
      per_page: String(options.perPage || DEFAULT_PER_PAGE),
      page: String(options.page || 1),
    });

    const response = await this.request<any[]>(`/orgs/${org}/repos?${params}`);
    return {
      repos: response.map(repo => this.transformRepository(repo)),
      hasMore: response.length === (options.perPage || DEFAULT_PER_PAGE),
    };
  }

  /**
   * Get repository details
   */
  async getRepository(owner: string, repo: string): Promise<GitHubRepository> {
    const response = await this.request<any>(`/repos/${owner}/${repo}`);
    return this.transformRepository(response);
  }

  /**
   * Create a new repository
   */
  async createRepository(options: {
    name: string;
    description?: string;
    private?: boolean;
    autoInit?: boolean;
    gitignoreTemplate?: string;
    licenseTemplate?: string;
    org?: string; // If creating in an org
  }): Promise<GitHubRepository> {
    const endpoint = options.org 
      ? `/orgs/${options.org}/repos` 
      : '/user/repos';

    const body: Record<string, any> = {
      name: options.name,
      private: options.private ?? false,
      auto_init: options.autoInit ?? false,
    };

    if (options.description) body.description = options.description;
    if (options.gitignoreTemplate) body.gitignore_template = options.gitignoreTemplate;
    if (options.licenseTemplate) body.license_template = options.licenseTemplate;

    const response = await this.request<any>(endpoint, {
      method: 'POST',
      body,
    });
    return this.transformRepository(response);
  }

  /**
   * Delete a repository
   */
  async deleteRepository(owner: string, repo: string): Promise<void> {
    await this.request(`/repos/${owner}/${repo}`, { method: 'DELETE' });
  }

  /**
   * Fork a repository
   */
  async forkRepository(owner: string, repo: string, options?: {
    organization?: string;
    name?: string;
    defaultBranchOnly?: boolean;
  }): Promise<GitHubRepository> {
    const body: Record<string, any> = {};
    if (options?.organization) body.organization = options.organization;
    if (options?.name) body.name = options.name;
    if (options?.defaultBranchOnly) body.default_branch_only = options.defaultBranchOnly;

    const response = await this.request<any>(`/repos/${owner}/${repo}/forks`, {
      method: 'POST',
      body: Object.keys(body).length > 0 ? body : undefined,
    });
    return this.transformRepository(response);
  }

  /**
   * Search repositories
   */
  async searchRepositories(query: string, options?: {
    sort?: 'stars' | 'forks' | 'help-wanted-issues' | 'updated';
    order?: 'asc' | 'desc';
    perPage?: number;
    page?: number;
  }): Promise<{ repos: GitHubRepository[]; totalCount: number; hasMore: boolean }> {
    const params = new URLSearchParams({
      q: query,
      sort: options?.sort || 'stars',
      order: options?.order || 'desc',
      per_page: String(options?.perPage || DEFAULT_PER_PAGE),
      page: String(options?.page || 1),
    });

    const response = await this.request<any>(`/search/repositories?${params}`);
    return {
      repos: response.items.map((repo: any) => this.transformRepository(repo)),
      totalCount: response.total_count,
      hasMore: response.items.length === (options?.perPage || DEFAULT_PER_PAGE),
    };
  }

  // ==========================================================================
  // BRANCHES
  // ==========================================================================

  /**
   * List branches
   */
  async listBranches(owner: string, repo: string, options?: {
    protected?: boolean;
    perPage?: number;
    page?: number;
  }): Promise<GitHubBranch[]> {
    const params = new URLSearchParams({
      per_page: String(options?.perPage || DEFAULT_PER_PAGE),
      page: String(options?.page || 1),
    });
    if (options?.protected !== undefined) {
      params.set('protected', String(options.protected));
    }

    const response = await this.request<any[]>(`/repos/${owner}/${repo}/branches?${params}`);
    return response.map(branch => ({
      name: branch.name,
      commit: {
        sha: branch.commit.sha,
        url: branch.commit.url,
      },
      protected: branch.protected,
      protectionUrl: branch.protection_url,
    }));
  }

  /**
   * Get branch details
   */
  async getBranch(owner: string, repo: string, branch: string): Promise<GitHubBranch> {
    const response = await this.request<any>(`/repos/${owner}/${repo}/branches/${branch}`);
    return {
      name: response.name,
      commit: {
        sha: response.commit.sha,
        url: response.commit.url,
      },
      protected: response.protected,
      protectionUrl: response.protection_url,
    };
  }

  /**
   * Create a branch
   */
  async createBranch(owner: string, repo: string, branchName: string, fromSha: string): Promise<void> {
    await this.request(`/repos/${owner}/${repo}/git/refs`, {
      method: 'POST',
      body: {
        ref: `refs/heads/${branchName}`,
        sha: fromSha,
      },
    });
  }

  /**
   * Delete a branch
   */
  async deleteBranch(owner: string, repo: string, branch: string): Promise<void> {
    await this.request(`/repos/${owner}/${repo}/git/refs/heads/${branch}`, {
      method: 'DELETE',
    });
  }

  // ==========================================================================
  // COMMITS & TREES
  // ==========================================================================

  /**
   * Get commit details
   */
  async getCommit(owner: string, repo: string, ref: string): Promise<GitHubCommit> {
    const response = await this.request<any>(`/repos/${owner}/${repo}/git/commits/${ref}`);
    return this.transformCommit(response);
  }

  /**
   * List commits
   */
  async listCommits(owner: string, repo: string, options?: {
    sha?: string;
    path?: string;
    author?: string;
    since?: string;
    until?: string;
    perPage?: number;
    page?: number;
  }): Promise<GitHubCommit[]> {
    const params = new URLSearchParams({
      per_page: String(options?.perPage || DEFAULT_PER_PAGE),
      page: String(options?.page || 1),
    });
    if (options?.sha) params.set('sha', options.sha);
    if (options?.path) params.set('path', options.path);
    if (options?.author) params.set('author', options.author);
    if (options?.since) params.set('since', options.since);
    if (options?.until) params.set('until', options.until);

    const response = await this.request<any[]>(`/repos/${owner}/${repo}/commits?${params}`);
    return response.map(c => this.transformCommit(c.commit || c));
  }

  /**
   * Get tree (directory listing)
   */
  async getTree(owner: string, repo: string, treeSha: string, recursive?: boolean): Promise<GitHubTree> {
    const params = recursive ? '?recursive=1' : '';
    const response = await this.request<any>(`/repos/${owner}/${repo}/git/trees/${treeSha}${params}`);
    return {
      sha: response.sha,
      url: response.url,
      tree: response.tree.map((item: any) => ({
        path: item.path,
        mode: item.mode,
        type: item.type,
        sha: item.sha,
        size: item.size,
        url: item.url,
      })),
      truncated: response.truncated,
    };
  }

  /**
   * Create a tree
   */
  async createTree(owner: string, repo: string, tree: Array<{
    path: string;
    mode: '100644' | '100755' | '040000' | '160000' | '120000';
    type: 'blob' | 'tree' | 'commit';
    sha?: string;
    content?: string;
  }>, baseTree?: string): Promise<GitHubTree> {
    const body: Record<string, any> = { tree };
    if (baseTree) body.base_tree = baseTree;

    const response = await this.request<any>(`/repos/${owner}/${repo}/git/trees`, {
      method: 'POST',
      body,
    });
    return {
      sha: response.sha,
      url: response.url,
      tree: response.tree,
      truncated: response.truncated,
    };
  }

  /**
   * Create a commit
   */
  async createCommit(owner: string, repo: string, message: string, treeSha: string, parents: string[], author?: {
    name: string;
    email: string;
    date?: string;
  }): Promise<GitHubCommit> {
    const body: Record<string, any> = {
      message,
      tree: treeSha,
      parents,
    };
    if (author) body.author = author;

    const response = await this.request<any>(`/repos/${owner}/${repo}/git/commits`, {
      method: 'POST',
      body,
    });
    return this.transformCommit(response);
  }

  /**
   * Update a reference (e.g., branch head)
   */
  async updateRef(owner: string, repo: string, ref: string, sha: string, force?: boolean): Promise<void> {
    await this.request(`/repos/${owner}/${repo}/git/refs/${ref}`, {
      method: 'PATCH',
      body: {
        sha,
        force: force ?? false,
      },
    });
  }

  // ==========================================================================
  // FILE OPERATIONS
  // ==========================================================================

  /**
   * Get blob (file content)
   */
  async getBlob(owner: string, repo: string, sha: string): Promise<GitHubBlob> {
    const response = await this.request<any>(`/repos/${owner}/${repo}/git/blobs/${sha}`);
    return {
      sha: response.sha,
      nodeId: response.node_id,
      size: response.size,
      url: response.url,
      content: response.content,
      encoding: response.encoding,
    };
  }

  /**
   * Create a blob
   */
  async createBlob(owner: string, repo: string, content: string, encoding: 'utf-8' | 'base64' = 'utf-8'): Promise<{ sha: string; url: string }> {
    const response = await this.request<any>(`/repos/${owner}/${repo}/git/blobs`, {
      method: 'POST',
      body: { content, encoding },
    });
    return { sha: response.sha, url: response.url };
  }

  /**
   * Get file contents
   */
  async getContents(owner: string, repo: string, path: string, ref?: string): Promise<GitHubContent | GitHubContent[]> {
    const params = ref ? `?ref=${ref}` : '';
    const response = await this.request<any>(`/repos/${owner}/${repo}/contents/${path}${params}`);
    
    if (Array.isArray(response)) {
      return response.map(item => this.transformContent(item));
    }
    return this.transformContent(response);
  }

  /**
   * Get raw file content directly
   */
  async getRawContent(owner: string, repo: string, path: string, ref: string = 'main'): Promise<string> {
    const url = `${GITHUB_RAW_BASE}/${owner}/${repo}/${ref}/${path}`;
    const response = await fetch(url, {
      headers: this.token ? { Authorization: `Bearer ${this.token}` } : {},
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch raw content: ${response.status}`);
    }

    return response.text();
  }

  /**
   * Create or update file contents
   */
  async createOrUpdateFile(owner: string, repo: string, path: string, options: {
    message: string;
    content: string; // Base64 encoded
    sha?: string; // Required for updates
    branch?: string;
    committer?: { name: string; email: string };
    author?: { name: string; email: string };
  }): Promise<{ commit: GitHubCommit; content: GitHubContent }> {
    const body: Record<string, any> = {
      message: options.message,
      content: options.content,
    };
    if (options.sha) body.sha = options.sha;
    if (options.branch) body.branch = options.branch;
    if (options.committer) body.committer = options.committer;
    if (options.author) body.author = options.author;

    const response = await this.request<any>(`/repos/${owner}/${repo}/contents/${path}`, {
      method: 'PUT',
      body,
    });

    return {
      commit: this.transformCommit(response.commit),
      content: this.transformContent(response.content),
    };
  }

  /**
   * Delete a file
   */
  async deleteFile(owner: string, repo: string, path: string, options: {
    message: string;
    sha: string;
    branch?: string;
    committer?: { name: string; email: string };
    author?: { name: string; email: string };
  }): Promise<GitHubCommit> {
    const body: Record<string, any> = {
      message: options.message,
      sha: options.sha,
    };
    if (options.branch) body.branch = options.branch;
    if (options.committer) body.committer = options.committer;
    if (options.author) body.author = options.author;

    const response = await this.request<any>(`/repos/${owner}/${repo}/contents/${path}`, {
      method: 'DELETE',
      body,
    });

    return this.transformCommit(response.commit);
  }

  /**
   * Download repository archive
   */
  async downloadArchive(owner: string, repo: string, format: 'zipball' | 'tarball' = 'zipball', ref?: string): Promise<ArrayBuffer> {
    const endpoint = `/repos/${owner}/${repo}/${format}${ref ? `/${ref}` : ''}`;
    const response = await fetch(`${GITHUB_API_BASE}${endpoint}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
      },
      redirect: 'follow',
    });

    if (!response.ok) {
      throw new Error(`Failed to download archive: ${response.status}`);
    }

    return response.arrayBuffer();
  }

  // ==========================================================================
  // RATE LIMIT
  // ==========================================================================

  /**
   * Get rate limit information
   */
  async getRateLimit(): Promise<RateLimitInfo> {
    const response = await this.request<any>('/rate_limit');
    this.rateLimitInfo = {
      limit: response.resources.core.limit,
      remaining: response.resources.core.remaining,
      reset: response.resources.core.reset,
      used: response.resources.core.used,
      resource: 'core',
    };
    return this.rateLimitInfo;
  }

  /**
   * Get cached rate limit info (updated after each request)
   */
  getCachedRateLimit(): RateLimitInfo | null {
    return this.rateLimitInfo;
  }

  // ==========================================================================
  // HELPERS
  // ==========================================================================

  /**
   * Parse repository URL to owner/repo
   */
  static parseRepoUrl(url: string): { owner: string; repo: string } | null {
    // Handle various GitHub URL formats
    const patterns = [
      /github\.com\/([^\/]+)\/([^\/\.]+)/,         // https://github.com/owner/repo
      /github\.com:([^\/]+)\/([^\/\.]+)/,           // git@github.com:owner/repo
      /^([^\/]+)\/([^\/]+)$/,                        // owner/repo
    ];

    for (const pattern of patterns) {
      const match = url.match(pattern);
      if (match) {
        return {
          owner: match[1],
          repo: match[2].replace(/\.git$/, ''),
        };
      }
    }

    return null;
  }

  /**
   * Check if file is binary based on extension
   */
  static isBinaryFile(path: string): boolean {
    const ext = '.' + path.split('.').pop()?.toLowerCase();
    return BINARY_EXTENSIONS.has(ext);
  }

  /**
   * Decode base64 content
   */
  static decodeContent(content: string, encoding: 'base64' | 'utf-8' = 'base64'): string {
    if (encoding === 'utf-8') return content;
    return Buffer.from(content, 'base64').toString('utf-8');
  }

  /**
   * Encode content to base64
   */
  static encodeContent(content: string): string {
    return Buffer.from(content, 'utf-8').toString('base64');
  }

  // ==========================================================================
  // PRIVATE METHODS
  // ==========================================================================

  private async request<T>(endpoint: string, options?: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: any;
    headers?: Record<string, string>;
  }): Promise<T> {
    const url = endpoint.startsWith('http') ? endpoint : `${GITHUB_API_BASE}${endpoint}`;
    
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...options?.headers,
    };

    if (this.token) {
      headers.Authorization = `Bearer ${this.token}`;
    }

    if (options?.body) {
      headers['Content-Type'] = 'application/json';
    }

    const response = await fetch(url, {
      method: options?.method || 'GET',
      headers,
      body: options?.body ? JSON.stringify(options.body) : undefined,
    });

    // Update rate limit info from headers
    const rateLimit = response.headers.get('x-ratelimit-limit');
    const rateRemaining = response.headers.get('x-ratelimit-remaining');
    const rateReset = response.headers.get('x-ratelimit-reset');
    if (rateLimit && rateRemaining && rateReset) {
      this.rateLimitInfo = {
        limit: parseInt(rateLimit),
        remaining: parseInt(rateRemaining),
        reset: parseInt(rateReset),
        used: parseInt(rateLimit) - parseInt(rateRemaining),
        resource: 'core',
      };
    }

    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: response.statusText }));
      const apiError: GitHubApiError = {
        message: error.message || 'Unknown error',
        documentation_url: error.documentation_url,
        errors: error.errors,
        status: response.status,
      };
      throw new Error(`GitHub API Error (${response.status}): ${apiError.message}`);
    }

    // Handle 204 No Content
    if (response.status === 204) {
      return undefined as unknown as T;
    }

    return response.json();
  }

  private transformUser(data: any): GitHubUser {
    return {
      id: data.id,
      login: data.login,
      name: data.name,
      email: data.email,
      avatarUrl: data.avatar_url,
      bio: data.bio,
      company: data.company,
      location: data.location,
      publicRepos: data.public_repos,
      privateRepos: data.total_private_repos || 0,
      followers: data.followers,
      following: data.following,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    };
  }

  private transformOrganization(data: any): GitHubOrganization {
    return {
      id: data.id,
      login: data.login,
      name: data.name,
      description: data.description,
      avatarUrl: data.avatar_url,
      membersCount: data.members_count,
      reposCount: data.repos_count,
    };
  }

  private transformRepository(data: any): GitHubRepository {
    return {
      id: data.id,
      nodeId: data.node_id,
      name: data.name,
      fullName: data.full_name,
      owner: {
        login: data.owner.login,
        id: data.owner.id,
        avatarUrl: data.owner.avatar_url,
        type: data.owner.type,
      },
      private: data.private,
      description: data.description,
      fork: data.fork,
      url: data.url,
      htmlUrl: data.html_url,
      cloneUrl: data.clone_url,
      sshUrl: data.ssh_url,
      gitUrl: data.git_url,
      stargazersCount: data.stargazers_count,
      watchersCount: data.watchers_count,
      forksCount: data.forks_count,
      openIssuesCount: data.open_issues_count,
      size: data.size,
      language: data.language,
      topics: data.topics || [],
      defaultBranch: data.default_branch,
      permissions: data.permissions,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
      pushedAt: data.pushed_at,
      hasIssues: data.has_issues,
      hasProjects: data.has_projects,
      hasWiki: data.has_wiki,
      hasPages: data.has_pages,
      hasDownloads: data.has_downloads,
      archived: data.archived,
      disabled: data.disabled,
      license: data.license ? {
        key: data.license.key,
        name: data.license.name,
        spdxId: data.license.spdx_id,
      } : null,
    };
  }

  private transformCommit(data: any): GitHubCommit {
    return {
      sha: data.sha,
      nodeId: data.node_id,
      message: data.message,
      author: {
        name: data.author?.name || 'Unknown',
        email: data.author?.email || 'unknown@unknown.com',
        date: data.author?.date || new Date().toISOString(),
      },
      committer: {
        name: data.committer?.name || 'Unknown',
        email: data.committer?.email || 'unknown@unknown.com',
        date: data.committer?.date || new Date().toISOString(),
      },
      tree: {
        sha: data.tree?.sha || '',
        url: data.tree?.url || '',
      },
      parents: (data.parents || []).map((p: any) => ({
        sha: p.sha,
        url: p.url,
      })),
      url: data.url,
      htmlUrl: data.html_url,
    };
  }

  private transformContent(data: any): GitHubContent {
    return {
      type: data.type,
      encoding: data.encoding,
      size: data.size,
      name: data.name,
      path: data.path,
      content: data.content,
      sha: data.sha,
      url: data.url,
      gitUrl: data.git_url,
      htmlUrl: data.html_url,
      downloadUrl: data.download_url,
    };
  }
}

// Export singleton instance for convenience
export const githubService = new GitHubService();
