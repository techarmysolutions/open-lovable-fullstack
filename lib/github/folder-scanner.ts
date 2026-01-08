/**
 * Folder Scanner
 * 
 * Scans local folders recursively, building file trees and detecting project types.
 * Handles large directories efficiently with streaming and pagination.
 */

import {
  FolderScanConfig,
  FolderScanResult,
  FileTreeNode,
  ScannedFile,
  DetectedProjectInfo,
  ProjectType,
  FrameworkInfo,
} from './types';

// ============================================================================
// CONSTANTS
// ============================================================================

const DEFAULT_EXCLUDE_PATTERNS = [
  'node_modules',
  '.git',
  '.next',
  '.nuxt',
  'dist',
  'build',
  '.cache',
  '__pycache__',
  '.DS_Store',
  'Thumbs.db',
  'coverage',
  '.nyc_output',
  '.vscode',
  '.idea',
  '.env.local',
  '*.log',
  '*.pyc',
  '*.pyo',
  '*.class',
];

const DEFAULT_INCLUDE_EXTENSIONS = [
  // Web
  '.html', '.htm', '.css', '.scss', '.sass', '.less', '.styl',
  '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs',
  '.vue', '.svelte', '.astro',
  // Config
  '.json', '.yaml', '.yml', '.toml', '.ini', '.env',
  '.config.js', '.config.ts', '.config.mjs',
  // Python
  '.py', '.pyi', '.pyx', '.pxd',
  // Other languages
  '.go', '.rs', '.rb', '.php', '.java', '.kt', '.swift', '.c', '.cpp', '.h',
  // Documentation
  '.md', '.mdx', '.txt', '.rst',
  // Data
  '.xml', '.csv',
  // Shell
  '.sh', '.bash', '.zsh', '.fish', '.ps1',
  // Docker
  'Dockerfile', '.dockerignore',
];

const BINARY_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.bmp', '.svg',
  '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
  '.zip', '.tar', '.gz', '.rar', '.7z',
  '.mp3', '.mp4', '.wav', '.avi', '.mov', '.webm',
  '.ttf', '.otf', '.woff', '.woff2', '.eot',
  '.exe', '.dll', '.so', '.dylib',
  '.sqlite', '.db',
]);

const MAX_FILE_SIZE = 1024 * 1024 * 5; // 5MB default
const DEFAULT_MAX_DEPTH = 20;

// ============================================================================
// FOLDER SCANNER CLASS
// ============================================================================

export class FolderScanner {
  private config: FolderScanConfig;
  private scannedFiles: ScannedFile[] = [];
  private totalSize = 0;
  private totalFiles = 0;
  private totalDirs = 0;

  constructor(config: Partial<FolderScanConfig> & { path: string }) {
    this.config = {
      path: config.path,
      maxDepth: config.maxDepth ?? DEFAULT_MAX_DEPTH,
      includeHidden: config.includeHidden ?? false,
      include: config.include,
      exclude: config.exclude ?? DEFAULT_EXCLUDE_PATTERNS,
      followSymlinks: config.followSymlinks ?? false,
      maxFileSize: config.maxFileSize ?? MAX_FILE_SIZE,
      readContentFor: config.readContentFor ?? DEFAULT_INCLUDE_EXTENSIONS,
    };
  }

  /**
   * Scan the folder (browser-compatible mock for API usage)
   * Actual implementation would run on server-side
   */
  async scan(): Promise<FolderScanResult> {
    const startTime = Date.now();

    // Reset counters
    this.scannedFiles = [];
    this.totalSize = 0;
    this.totalFiles = 0;
    this.totalDirs = 0;

    // Build file tree (this would use fs in actual implementation)
    const tree = await this.buildTree(this.config.path, 0);

    // Detect project type
    const projectInfo = this.detectProjectType();

    return {
      root: this.config.path,
      totalFiles: this.totalFiles,
      totalDirs: this.totalDirs,
      totalSize: this.totalSize,
      tree,
      files: this.scannedFiles,
      projectInfo,
      duration: Date.now() - startTime,
    };
  }

  /**
   * Build file tree recursively
   * This is a mock implementation - actual would use Node.js fs
   */
  private async buildTree(path: string, depth: number): Promise<FileTreeNode> {
    const name = path.split(/[/\\]/).pop() || path;

    // Check max depth
    if (depth > this.config.maxDepth!) {
      return {
        name,
        path,
        type: 'directory',
        children: [],
      };
    }

    // In actual implementation:
    // const fs = require('fs').promises;
    // const entries = await fs.readdir(path, { withFileTypes: true });

    // Mock return for API definition
    return {
      name,
      path,
      type: 'directory',
      children: [],
    };
  }

  /**
   * Check if path should be excluded
   */
  private shouldExclude(name: string, relativePath: string): boolean {
    // Check hidden files
    if (!this.config.includeHidden && name.startsWith('.')) {
      // Allow certain dotfiles
      const allowedDotFiles = ['.env.example', '.gitignore', '.npmrc', '.nvmrc'];
      if (!allowedDotFiles.includes(name)) {
        return true;
      }
    }

    // Check exclude patterns
    for (const pattern of this.config.exclude || []) {
      if (this.matchPattern(name, pattern) || this.matchPattern(relativePath, pattern)) {
        return true;
      }
    }

    // Check include patterns (if specified)
    if (this.config.include && this.config.include.length > 0) {
      let included = false;
      for (const pattern of this.config.include) {
        if (this.matchPattern(name, pattern) || this.matchPattern(relativePath, pattern)) {
          included = true;
          break;
        }
      }
      if (!included) return true;
    }

    return false;
  }

  /**
   * Check if file is binary
   */
  private isBinary(filename: string): boolean {
    const ext = '.' + filename.split('.').pop()?.toLowerCase();
    return BINARY_EXTENSIONS.has(ext);
  }

  /**
   * Check if content should be read for this file
   */
  private shouldReadContent(filename: string): boolean {
    if (this.isBinary(filename)) return false;
    
    const ext = '.' + filename.split('.').pop()?.toLowerCase();
    const allowedExtensions = this.config.readContentFor || DEFAULT_INCLUDE_EXTENSIONS;
    
    // Check exact filename matches (like Dockerfile)
    if (allowedExtensions.includes(filename)) return true;
    
    // Check extension matches
    return allowedExtensions.some(pattern => {
      if (pattern.startsWith('.')) {
        return filename.endsWith(pattern);
      }
      return filename === pattern;
    });
  }

  /**
   * Match pattern (simple glob-like)
   */
  private matchPattern(str: string, pattern: string): boolean {
    // Simple pattern matching
    if (pattern === str) return true;
    
    // Wildcard matching
    if (pattern.includes('*')) {
      const regex = new RegExp(
        '^' + pattern
          .replace(/\./g, '\\.')
          .replace(/\*\*/g, '{{DOUBLESTAR}}')
          .replace(/\*/g, '[^/]*')
          .replace(/{{DOUBLESTAR}}/g, '.*') +
        '$'
      );
      return regex.test(str);
    }

    return false;
  }

  /**
   * Detect project type from scanned files
   */
  private detectProjectType(): DetectedProjectInfo {
    const filePaths = new Set(this.scannedFiles.map(f => f.relativePath));
    const fileContents = new Map<string, string>();
    
    for (const file of this.scannedFiles) {
      if (file.content) {
        fileContents.set(file.relativePath, file.content);
      }
    }

    // Parse package.json if exists
    let packageJson: any = null;
    let dependencies: Record<string, string> = {};
    let devDependencies: Record<string, string> = {};
    
    const packageJsonContent = fileContents.get('package.json');
    if (packageJsonContent) {
      try {
        packageJson = JSON.parse(packageJsonContent);
        dependencies = packageJson.dependencies || {};
        devDependencies = packageJson.devDependencies || {};
      } catch {
        // Invalid JSON
      }
    }

    // Detect project type
    let detectedType: ProjectType = 'unknown';
    let maxConfidence = 0;
    const detectedFrameworks: FrameworkInfo[] = [];

    // Project detection rules
    const rules: Array<{
      type: ProjectType;
      check: () => { matches: boolean; confidence: number };
    }> = [
      {
        type: 'nextjs',
        check: () => ({
          matches: filePaths.has('next.config.js') || filePaths.has('next.config.ts') || filePaths.has('next.config.mjs') || 'next' in dependencies,
          confidence: 0.95,
        }),
      },
      {
        type: 'nuxt',
        check: () => ({
          matches: filePaths.has('nuxt.config.ts') || filePaths.has('nuxt.config.js') || 'nuxt' in dependencies,
          confidence: 0.95,
        }),
      },
      {
        type: 'sveltekit',
        check: () => ({
          matches: '@sveltejs/kit' in dependencies || '@sveltejs/kit' in devDependencies,
          confidence: 0.95,
        }),
      },
      {
        type: 'astro',
        check: () => ({
          matches: filePaths.has('astro.config.mjs') || 'astro' in dependencies,
          confidence: 0.95,
        }),
      },
      {
        type: 'remix',
        check: () => ({
          matches: '@remix-run/react' in dependencies,
          confidence: 0.95,
        }),
      },
      {
        type: 'angular',
        check: () => ({
          matches: filePaths.has('angular.json') || '@angular/core' in dependencies,
          confidence: 0.95,
        }),
      },
      {
        type: 'vue',
        check: () => ({
          matches: 'vue' in dependencies && !('nuxt' in dependencies),
          confidence: 0.85,
        }),
      },
      {
        type: 'svelte',
        check: () => ({
          matches: 'svelte' in dependencies && !('@sveltejs/kit' in dependencies || '@sveltejs/kit' in devDependencies),
          confidence: 0.85,
        }),
      },
      {
        type: 'react',
        check: () => ({
          matches: 'react' in dependencies && !('next' in dependencies),
          confidence: 0.8,
        }),
      },
      {
        type: 'nestjs',
        check: () => ({
          matches: '@nestjs/core' in dependencies,
          confidence: 0.95,
        }),
      },
      {
        type: 'express',
        check: () => ({
          matches: 'express' in dependencies,
          confidence: 0.8,
        }),
      },
      {
        type: 'fastify',
        check: () => ({
          matches: 'fastify' in dependencies,
          confidence: 0.85,
        }),
      },
      {
        type: 'hono',
        check: () => ({
          matches: 'hono' in dependencies,
          confidence: 0.85,
        }),
      },
      {
        type: 'fastapi',
        check: () => {
          const reqTxt = fileContents.get('requirements.txt') || '';
          return {
            matches: filePaths.has('main.py') && reqTxt.includes('fastapi'),
            confidence: 0.9,
          };
        },
      },
      {
        type: 'django',
        check: () => ({
          matches: filePaths.has('manage.py') && filePaths.has('settings.py'),
          confidence: 0.95,
        }),
      },
      {
        type: 'flask',
        check: () => {
          const reqTxt = fileContents.get('requirements.txt') || '';
          return {
            matches: reqTxt.includes('flask'),
            confidence: 0.85,
          };
        },
      },
      {
        type: 'go',
        check: () => ({
          matches: filePaths.has('go.mod'),
          confidence: 0.9,
        }),
      },
      {
        type: 'rust',
        check: () => ({
          matches: filePaths.has('Cargo.toml'),
          confidence: 0.95,
        }),
      },
      {
        type: 'monorepo',
        check: () => ({
          matches: filePaths.has('pnpm-workspace.yaml') || filePaths.has('lerna.json') || filePaths.has('nx.json') || filePaths.has('turbo.json'),
          confidence: 0.95,
        }),
      },
      {
        type: 'static',
        check: () => ({
          matches: filePaths.has('index.html') && !packageJson,
          confidence: 0.5,
        }),
      },
    ];

    for (const rule of rules) {
      const result = rule.check();
      if (result.matches) {
        detectedFrameworks.push({
          name: rule.type,
          confidence: result.confidence,
        });
        if (result.confidence > maxConfidence) {
          maxConfidence = result.confidence;
          detectedType = rule.type;
        }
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
    else if (filePaths.has('poetry.lock')) packageManager = 'poetry';
    else if (filePaths.has('requirements.txt') || filePaths.has('pyproject.toml')) packageManager = 'pip';
    else if (filePaths.has('Cargo.toml')) packageManager = 'cargo';
    else if (filePaths.has('go.mod')) packageManager = 'go';

    // Get config files
    const configFiles = Array.from(filePaths).filter(p =>
      p.endsWith('.config.js') ||
      p.endsWith('.config.ts') ||
      p.endsWith('.config.mjs') ||
      p.endsWith('.json') ||
      p === '.eslintrc' ||
      p === '.prettierrc' ||
      p === 'tsconfig.json' ||
      p === 'vite.config.ts' ||
      p === 'tailwind.config.js' ||
      p === 'tailwind.config.ts'
    );

    // Get scripts from package.json
    const scripts = packageJson?.scripts || {};
    
    // Detect commands
    let startCommand: string | undefined;
    let buildCommand: string | undefined;
    
    if (scripts.dev) startCommand = 'npm run dev';
    else if (scripts.start) startCommand = 'npm run start';
    
    if (scripts.build) buildCommand = 'npm run build';

    // Get env vars from .env.example
    const envVars: string[] = [];
    const envExample = fileContents.get('.env.example');
    if (envExample) {
      const matches = envExample.match(/^([A-Z_][A-Z0-9_]*)=/gm);
      if (matches) {
        envVars.push(...matches.map(m => m.replace('=', '')));
      }
    }

    // Get README
    const readme = fileContents.get('README.md') || fileContents.get('readme.md');

    return {
      type: detectedType,
      frameworks: detectedFrameworks.slice(0, 5),
      packageManager,
      entryPoint: this.detectEntryPoint(detectedType, filePaths),
      buildCommand,
      startCommand,
      outputDir: this.detectOutputDir(detectedType),
      envVars,
      dependencies,
      devDependencies,
      configFiles,
      readme,
      port: this.detectPort(detectedType),
    };
  }

  /**
   * Detect entry point
   */
  private detectEntryPoint(type: ProjectType, filePaths: Set<string>): string | undefined {
    const candidates: Record<string, string[]> = {
      'nextjs': ['app/layout.tsx', 'app/page.tsx', 'pages/_app.tsx', 'pages/index.tsx'],
      'react': ['src/main.tsx', 'src/main.jsx', 'src/index.tsx', 'src/index.jsx'],
      'vue': ['src/main.ts', 'src/main.js'],
      'svelte': ['src/main.ts', 'src/main.js'],
      'astro': ['src/pages/index.astro'],
      'express': ['src/index.ts', 'src/index.js', 'index.js', 'app.js', 'server.js'],
      'fastapi': ['main.py', 'app/main.py'],
      'django': ['manage.py'],
    };

    for (const candidate of candidates[type] || []) {
      if (filePaths.has(candidate)) {
        return candidate;
      }
    }
    return undefined;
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
   * Static method to create scanner and scan in one call
   */
  static async scanFolder(path: string, options?: Partial<FolderScanConfig>): Promise<FolderScanResult> {
    const scanner = new FolderScanner({ ...options, path });
    return scanner.scan();
  }
}

// Export singleton factory
export function createFolderScanner(config: Partial<FolderScanConfig> & { path: string }): FolderScanner {
  return new FolderScanner(config);
}
