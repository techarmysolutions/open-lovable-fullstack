/**
 * Repository Importer
 * 
 * Handles importing repositories from GitHub, URLs, ZIP files, and local folders.
 * Includes project detection, file parsing, and sandbox integration.
 */

import { GitHubService } from './github-service';
import {
  ImportConfig,
  ImportResult,
  ImportedFile,
  DetectedProjectInfo,
  ProjectType,
  FrameworkInfo,
  GitHubImportSource,
  UrlImportSource,
  ZipImportSource,
  LocalFolderSource,
  ProgressCallback,
  ProgressUpdate,
  GitHubTree,
  GitHubTreeItem,
} from './types';

// ============================================================================
// CONSTANTS
// ============================================================================

const DEFAULT_EXCLUDE_PATTERNS = [
  'node_modules/**',
  '.git/**',
  '.next/**',
  '.nuxt/**',
  'dist/**',
  'build/**',
  '.cache/**',
  '__pycache__/**',
  '*.pyc',
  '.DS_Store',
  'Thumbs.db',
  '*.log',
  '.env.local',
  '.env.*.local',
  'coverage/**',
  '.nyc_output/**',
  '.vscode/**',
  '.idea/**',
];

const MAX_FILE_SIZE = 1024 * 1024 * 10; // 10MB
const MAX_TOTAL_SIZE = 1024 * 1024 * 100; // 100MB

// Project detection patterns
const PROJECT_PATTERNS: Record<ProjectType, {
  files: string[];
  deps: string[];
  confidence: number;
}> = {
  'nextjs': {
    files: ['next.config.js', 'next.config.ts', 'next.config.mjs'],
    deps: ['next'],
    confidence: 0.95,
  },
  'react': {
    files: ['src/App.tsx', 'src/App.jsx', 'src/App.js'],
    deps: ['react', 'react-dom'],
    confidence: 0.85,
  },
  'vue': {
    files: ['vue.config.js', 'src/App.vue'],
    deps: ['vue'],
    confidence: 0.9,
  },
  'nuxt': {
    files: ['nuxt.config.ts', 'nuxt.config.js'],
    deps: ['nuxt'],
    confidence: 0.95,
  },
  'svelte': {
    files: ['svelte.config.js'],
    deps: ['svelte'],
    confidence: 0.9,
  },
  'sveltekit': {
    files: ['svelte.config.js', 'src/routes/+page.svelte'],
    deps: ['@sveltejs/kit'],
    confidence: 0.95,
  },
  'astro': {
    files: ['astro.config.mjs', 'astro.config.ts'],
    deps: ['astro'],
    confidence: 0.95,
  },
  'remix': {
    files: ['remix.config.js'],
    deps: ['@remix-run/react'],
    confidence: 0.95,
  },
  'angular': {
    files: ['angular.json', 'src/app/app.module.ts'],
    deps: ['@angular/core'],
    confidence: 0.95,
  },
  'solid': {
    files: ['vite.config.ts'],
    deps: ['solid-js'],
    confidence: 0.85,
  },
  'qwik': {
    files: ['qwik.config.ts'],
    deps: ['@builder.io/qwik'],
    confidence: 0.95,
  },
  'express': {
    files: ['app.js', 'server.js', 'index.js'],
    deps: ['express'],
    confidence: 0.8,
  },
  'nestjs': {
    files: ['nest-cli.json', 'src/app.module.ts'],
    deps: ['@nestjs/core'],
    confidence: 0.95,
  },
  'fastify': {
    files: ['app.js', 'server.js'],
    deps: ['fastify'],
    confidence: 0.85,
  },
  'hono': {
    files: ['src/index.ts'],
    deps: ['hono'],
    confidence: 0.85,
  },
  'fastapi': {
    files: ['main.py', 'app/main.py', 'requirements.txt'],
    deps: ['fastapi'],
    confidence: 0.9,
  },
  'django': {
    files: ['manage.py', 'settings.py'],
    deps: ['django'],
    confidence: 0.95,
  },
  'flask': {
    files: ['app.py', 'wsgi.py'],
    deps: ['flask'],
    confidence: 0.85,
  },
  'rails': {
    files: ['Gemfile', 'config/routes.rb'],
    deps: ['rails'],
    confidence: 0.95,
  },
  'laravel': {
    files: ['artisan', 'composer.json'],
    deps: ['laravel/framework'],
    confidence: 0.95,
  },
  'go': {
    files: ['go.mod', 'main.go'],
    deps: [],
    confidence: 0.9,
  },
  'rust': {
    files: ['Cargo.toml', 'src/main.rs'],
    deps: [],
    confidence: 0.95,
  },
  'static': {
    files: ['index.html'],
    deps: [],
    confidence: 0.5,
  },
  'monorepo': {
    files: ['pnpm-workspace.yaml', 'lerna.json', 'nx.json', 'turbo.json'],
    deps: [],
    confidence: 0.95,
  },
  'unknown': {
    files: [],
    deps: [],
    confidence: 0,
  },
};

// ============================================================================
// REPO IMPORTER CLASS
// ============================================================================

export class RepoImporter {
  private github: GitHubService;
  private progressCallback?: ProgressCallback;

  constructor(githubToken?: string) {
    this.github = new GitHubService(githubToken);
  }

  /**
   * Set GitHub token for private repo access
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
   * Import from any supported source
   */
  async import(config: ImportConfig): Promise<ImportResult> {
    const startTime = Date.now();
    const warnings: string[] = [];
    const errors: string[] = [];

    try {
      this.emitProgress('init', 'Starting import...', 0, 100);

      let files: ImportedFile[] = [];
      let projectInfo: DetectedProjectInfo;

      switch (config.source.type) {
        case 'github':
          files = await this.importFromGitHub(config.source, config.options);
          break;
        case 'url':
          files = await this.importFromUrl(config.source, config.options);
          break;
        case 'zip':
          files = await this.importFromZip(config.source, config.options);
          break;
        case 'local':
          files = await this.importFromLocal(config.source, config.options);
          break;
        default:
          throw new Error(`Unsupported import source type`);
      }

      this.emitProgress('parse', 'Detecting project type...', 70, 100);
      
      // Detect project type
      projectInfo = await this.detectProjectType(files);

      this.emitProgress('complete', 'Import complete!', 100, 100);

      const importedFiles = files.filter(f => f.imported);
      const skippedFiles = files.filter(f => f.skipped);

      return {
        success: true,
        sandboxId: config.targetSandboxId || this.generateSandboxId(),
        stats: {
          totalFiles: files.length,
          totalSize: files.reduce((sum, f) => sum + f.size, 0),
          importedFiles: importedFiles.length,
          skippedFiles: skippedFiles.length,
          duration: Date.now() - startTime,
        },
        projectInfo,
        files,
        warnings,
        errors,
      };
    } catch (error) {
      errors.push(error instanceof Error ? error.message : 'Unknown error');
      return {
        success: false,
        sandboxId: '',
        stats: {
          totalFiles: 0,
          totalSize: 0,
          importedFiles: 0,
          skippedFiles: 0,
          duration: Date.now() - startTime,
        },
        projectInfo: this.getUnknownProjectInfo(),
        files: [],
        warnings,
        errors,
      };
    }
  }

  /**
   * Import from GitHub repository
   */
  private async importFromGitHub(
    source: GitHubImportSource,
    options: ImportConfig['options']
  ): Promise<ImportedFile[]> {
    // Set token if provided
    if (source.token) {
      this.github.setToken(source.token);
    }

    // Parse repository URL
    const repoInfo = GitHubService.parseRepoUrl(source.repository);
    if (!repoInfo) {
      throw new Error(`Invalid repository URL: ${source.repository}`);
    }

    const { owner, repo } = repoInfo;
    
    this.emitProgress('fetch', `Fetching repository ${owner}/${repo}...`, 10, 100);

    // Get repository info
    const repoData = await this.github.getRepository(owner, repo);
    const branch = source.branch || repoData.defaultBranch;

    // Get branch info
    const branchData = await this.github.getBranch(owner, repo, branch);
    const commitSha = source.commitSha || branchData.commit.sha;

    this.emitProgress('fetch', 'Fetching file tree...', 20, 100);

    // Get full tree
    const tree = await this.github.getTree(owner, repo, commitSha, true);

    // Filter files based on options and subdirectory
    let files = tree.tree.filter(item => item.type === 'blob');
    
    if (source.subdirectory) {
      const prefix = source.subdirectory.replace(/^\/|\/$/g, '') + '/';
      files = files.filter(item => item.path.startsWith(prefix));
      // Remove prefix from paths
      files = files.map(item => ({
        ...item,
        path: item.path.slice(prefix.length),
      }));
    }

    // Apply filters
    files = this.filterFiles(files.map(f => f.path), options)
      .map(path => files.find(f => f.path === path)!)
      .filter(Boolean);

    this.emitProgress('fetch', `Found ${files.length} files to import`, 30, 100);

    // Fetch file contents
    const importedFiles: ImportedFile[] = [];
    let totalSize = 0;
    const maxTotalSize = options.maxTotalSize || MAX_TOTAL_SIZE;
    const maxFileSize = options.maxFileSize || MAX_FILE_SIZE;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const progress = 30 + Math.floor((i / files.length) * 40);
      this.emitProgress('fetch', `Fetching ${file.path}...`, progress, 100, file.path);

      // Skip if file is too large
      if (file.size && file.size > maxFileSize) {
        importedFiles.push({
          path: file.path,
          size: file.size || 0,
          sha: file.sha,
          imported: false,
          skipped: true,
          skipReason: `File size (${file.size} bytes) exceeds limit (${maxFileSize} bytes)`,
        });
        continue;
      }

      // Skip if total size exceeds limit
      if (totalSize + (file.size || 0) > maxTotalSize) {
        importedFiles.push({
          path: file.path,
          size: file.size || 0,
          sha: file.sha,
          imported: false,
          skipped: true,
          skipReason: `Total import size would exceed limit (${maxTotalSize} bytes)`,
        });
        continue;
      }

      try {
        // Fetch blob content
        const blob = await this.github.getBlob(owner, repo, file.sha);
        
        importedFiles.push({
          path: file.path,
          size: blob.size,
          sha: file.sha,
          imported: true,
        });

        // Store content for later use (in actual implementation, write to sandbox)
        // This is a simplified version - actual implementation would write to sandbox
        totalSize += blob.size;
      } catch (error) {
        importedFiles.push({
          path: file.path,
          size: file.size || 0,
          sha: file.sha,
          imported: false,
          skipped: true,
          skipReason: error instanceof Error ? error.message : 'Failed to fetch',
        });
      }
    }

    return importedFiles;
  }

  /**
   * Import from URL (archive)
   */
  private async importFromUrl(
    source: UrlImportSource,
    options: ImportConfig['options']
  ): Promise<ImportedFile[]> {
    this.emitProgress('fetch', 'Downloading archive...', 10, 100);

    const headers: Record<string, string> = {};
    if (source.authHeader) {
      headers.Authorization = source.authHeader;
    }

    const response = await fetch(source.url, { headers });
    if (!response.ok) {
      throw new Error(`Failed to download: ${response.status} ${response.statusText}`);
    }

    const buffer = await response.arrayBuffer();
    const base64 = Buffer.from(buffer).toString('base64');

    // Delegate to ZIP import
    return this.importFromZip({ type: 'zip', content: base64 }, options);
  }

  /**
   * Import from ZIP file
   */
  private async importFromZip(
    source: ZipImportSource,
    options: ImportConfig['options']
  ): Promise<ImportedFile[]> {
    this.emitProgress('parse', 'Extracting archive...', 30, 100);

    // In actual implementation, use a ZIP library like 'jszip'
    // This is a placeholder that would need the actual ZIP parsing logic
    const importedFiles: ImportedFile[] = [];

    // Simulate ZIP extraction
    // In real implementation:
    // const JSZip = require('jszip');
    // const zip = await JSZip.loadAsync(Buffer.from(source.content, 'base64'));
    // for (const [path, file] of Object.entries(zip.files)) { ... }

    return importedFiles;
  }

  /**
   * Import from local folder
   */
  private async importFromLocal(
    source: LocalFolderSource,
    options: ImportConfig['options']
  ): Promise<ImportedFile[]> {
    this.emitProgress('fetch', `Scanning folder ${source.path}...`, 10, 100);

    // In actual implementation, use Node.js fs module
    // This requires server-side execution
    const importedFiles: ImportedFile[] = [];

    // Placeholder for local folder scanning
    // Would use fs.readdirSync/fs.readFileSync in actual implementation

    return importedFiles;
  }

  /**
   * Detect project type from imported files
   */
  private async detectProjectType(files: ImportedFile[]): Promise<DetectedProjectInfo> {
    const filePaths = new Set(files.map(f => f.path));
    
    // Find package.json
    const packageJsonFile = files.find(f => f.path === 'package.json');
    let packageJson: any = null;
    let dependencies: Record<string, string> = {};
    let devDependencies: Record<string, string> = {};

    // In actual implementation, read and parse package.json content
    // For now, we'll simulate detection

    // Detect project type
    let detectedType: ProjectType = 'unknown';
    let maxConfidence = 0;
    const detectedFrameworks: FrameworkInfo[] = [];

    for (const [type, patterns] of Object.entries(PROJECT_PATTERNS)) {
      let confidence = 0;
      let matches = 0;

      // Check for config files
      for (const file of patterns.files) {
        if (filePaths.has(file)) {
          matches++;
          confidence += patterns.confidence / patterns.files.length;
        }
      }

      // Check for dependencies (if we have package.json)
      for (const dep of patterns.deps) {
        if (dependencies[dep] || devDependencies[dep]) {
          matches++;
          confidence += patterns.confidence / (patterns.deps.length || 1);
        }
      }

      if (confidence > maxConfidence && matches > 0) {
        maxConfidence = confidence;
        detectedType = type as ProjectType;
      }

      if (matches > 0) {
        detectedFrameworks.push({
          name: type,
          confidence: Math.min(confidence, 1),
        });
      }
    }

    // Sort frameworks by confidence
    detectedFrameworks.sort((a, b) => b.confidence - a.confidence);

    // Detect package manager
    let packageManager: DetectedProjectInfo['packageManager'] = 'unknown';
    if (filePaths.has('pnpm-lock.yaml')) packageManager = 'pnpm';
    else if (filePaths.has('yarn.lock')) packageManager = 'yarn';
    else if (filePaths.has('package-lock.json')) packageManager = 'npm';
    else if (filePaths.has('bun.lockb')) packageManager = 'bun';
    else if (filePaths.has('requirements.txt') || filePaths.has('pyproject.toml')) {
      packageManager = filePaths.has('poetry.lock') ? 'poetry' : 'pip';
    }
    else if (filePaths.has('Cargo.toml')) packageManager = 'cargo';
    else if (filePaths.has('go.mod')) packageManager = 'go';

    // Detect config files
    const configFiles = files
      .filter(f => 
        f.path.endsWith('.config.js') ||
        f.path.endsWith('.config.ts') ||
        f.path.endsWith('.config.mjs') ||
        f.path.endsWith('.json') ||
        f.path === '.eslintrc' ||
        f.path === '.prettierrc'
      )
      .map(f => f.path);

    // Detect environment variables
    const envVars: string[] = [];
    const envFiles = files.filter(f => 
      f.path === '.env.example' || 
      f.path === '.env.template' ||
      f.path === '.env.sample'
    );
    // In actual implementation, parse these files to extract var names

    return {
      type: detectedType,
      frameworks: detectedFrameworks.slice(0, 5),
      packageManager,
      entryPoint: this.detectEntryPoint(detectedType, filePaths),
      buildCommand: this.detectBuildCommand(detectedType),
      startCommand: this.detectStartCommand(detectedType),
      outputDir: this.detectOutputDir(detectedType),
      envVars,
      dependencies,
      devDependencies,
      configFiles,
      port: this.detectPort(detectedType),
    };
  }

  /**
   * Detect entry point file
   */
  private detectEntryPoint(type: ProjectType, filePaths: Set<string>): string | undefined {
    const entryPointCandidates: Record<string, string[]> = {
      'nextjs': ['pages/_app.tsx', 'pages/_app.js', 'app/layout.tsx', 'app/page.tsx'],
      'react': ['src/main.tsx', 'src/main.jsx', 'src/index.tsx', 'src/index.jsx', 'src/App.tsx'],
      'vue': ['src/main.ts', 'src/main.js', 'src/App.vue'],
      'svelte': ['src/main.ts', 'src/main.js', 'src/App.svelte'],
      'express': ['src/index.ts', 'src/index.js', 'index.js', 'app.js', 'server.js'],
      'fastapi': ['main.py', 'app/main.py', 'src/main.py'],
      'django': ['manage.py'],
      'flask': ['app.py', 'wsgi.py'],
    };

    const candidates = entryPointCandidates[type] || [];
    for (const candidate of candidates) {
      if (filePaths.has(candidate)) {
        return candidate;
      }
    }

    return undefined;
  }

  /**
   * Detect build command
   */
  private detectBuildCommand(type: ProjectType): string | undefined {
    const commands: Record<string, string> = {
      'nextjs': 'npm run build',
      'react': 'npm run build',
      'vue': 'npm run build',
      'nuxt': 'npm run build',
      'svelte': 'npm run build',
      'sveltekit': 'npm run build',
      'astro': 'npm run build',
      'angular': 'npm run build',
      'nestjs': 'npm run build',
      'fastapi': 'pip install -r requirements.txt',
      'django': 'pip install -r requirements.txt',
      'go': 'go build',
      'rust': 'cargo build',
    };

    return commands[type];
  }

  /**
   * Detect start command
   */
  private detectStartCommand(type: ProjectType): string | undefined {
    const commands: Record<string, string> = {
      'nextjs': 'npm run dev',
      'react': 'npm run dev',
      'vue': 'npm run dev',
      'nuxt': 'npm run dev',
      'svelte': 'npm run dev',
      'sveltekit': 'npm run dev',
      'astro': 'npm run dev',
      'angular': 'npm run start',
      'express': 'npm run start',
      'nestjs': 'npm run start:dev',
      'fastapi': 'uvicorn main:app --reload',
      'django': 'python manage.py runserver',
      'flask': 'flask run',
      'go': 'go run .',
      'rust': 'cargo run',
    };

    return commands[type];
  }

  /**
   * Detect output directory
   */
  private detectOutputDir(type: ProjectType): string | undefined {
    const dirs: Record<string, string> = {
      'nextjs': '.next',
      'react': 'dist',
      'vue': 'dist',
      'nuxt': '.output',
      'svelte': 'build',
      'sveltekit': '.svelte-kit',
      'astro': 'dist',
      'angular': 'dist',
    };

    return dirs[type];
  }

  /**
   * Detect default port
   */
  private detectPort(type: ProjectType): number | undefined {
    const ports: Record<string, number> = {
      'nextjs': 3000,
      'react': 5173,
      'vue': 5173,
      'nuxt': 3000,
      'svelte': 5173,
      'sveltekit': 5173,
      'astro': 4321,
      'angular': 4200,
      'express': 3000,
      'nestjs': 3000,
      'fastapi': 8000,
      'django': 8000,
      'flask': 5000,
    };

    return ports[type];
  }

  /**
   * Filter files based on options
   */
  private filterFiles(paths: string[], options: ImportConfig['options']): string[] {
    const excludePatterns = [
      ...DEFAULT_EXCLUDE_PATTERNS,
      ...(options.excludePatterns || []),
    ];

    const includePatterns = options.includePatterns;

    return paths.filter(path => {
      // Check exclude patterns
      for (const pattern of excludePatterns) {
        if (this.matchGlob(path, pattern)) {
          return false;
        }
      }

      // Check include patterns (if specified)
      if (includePatterns && includePatterns.length > 0) {
        let included = false;
        for (const pattern of includePatterns) {
          if (this.matchGlob(path, pattern)) {
            included = true;
            break;
          }
        }
        if (!included) return false;
      }

      return true;
    });
  }

  /**
   * Simple glob matching
   */
  private matchGlob(path: string, pattern: string): boolean {
    // Convert glob to regex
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

  /**
   * Generate sandbox ID
   */
  private generateSandboxId(): string {
    return `sandbox-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  /**
   * Get default unknown project info
   */
  private getUnknownProjectInfo(): DetectedProjectInfo {
    return {
      type: 'unknown',
      frameworks: [],
      packageManager: 'unknown',
      envVars: [],
      dependencies: {},
      devDependencies: {},
      configFiles: [],
    };
  }
}

// Export singleton
export const repoImporter = new RepoImporter();
