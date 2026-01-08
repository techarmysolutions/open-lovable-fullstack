/**
 * Project Loader
 * 
 * Loads imported projects into sandboxes, handles dependency installation,
 * environment setup, and project configuration.
 */

import {
  ImportResult,
  DetectedProjectInfo,
  ProjectType,
  ImportedFile,
  ProgressCallback,
  ProgressUpdate,
} from './types';

// ============================================================================
// TYPES
// ============================================================================

export interface LoadConfig {
  /** Import result from RepoImporter */
  importResult: ImportResult;
  /** Target sandbox ID (creates new if not provided) */
  sandboxId?: string;
  /** Auto-install dependencies */
  autoInstallDeps?: boolean;
  /** Auto-start dev server */
  autoStart?: boolean;
  /** Override detected project settings */
  overrides?: Partial<DetectedProjectInfo>;
  /** Environment variables to set */
  envVars?: Record<string, string>;
}

export interface LoadResult {
  success: boolean;
  sandboxId: string;
  sandboxUrl?: string;
  projectInfo: DetectedProjectInfo;
  installedDeps: boolean;
  devServerStarted: boolean;
  devServerUrl?: string;
  errors: string[];
  warnings: string[];
  duration: number;
}

export interface SandboxFile {
  path: string;
  content: string;
  encoding?: 'utf-8' | 'base64';
}

// ============================================================================
// PROJECT LOADER CLASS
// ============================================================================

export class ProjectLoader {
  private progressCallback?: ProgressCallback;
  private sandboxProvider: string;

  constructor(sandboxProvider: string = 'e2b') {
    this.sandboxProvider = sandboxProvider;
  }

  /**
   * Set progress callback
   */
  onProgress(callback: ProgressCallback): void {
    this.progressCallback = callback;
  }

  /**
   * Load project into sandbox
   */
  async load(config: LoadConfig): Promise<LoadResult> {
    const startTime = Date.now();
    const errors: string[] = [];
    const warnings: string[] = [];

    try {
      this.emitProgress('init', 'Initializing sandbox...', 0, 100);

      // Create or get sandbox
      const sandboxId = config.sandboxId || await this.createSandbox(config.importResult.projectInfo);

      this.emitProgress('process', 'Writing files...', 20, 100);

      // Write files to sandbox
      await this.writeFilesToSandbox(sandboxId, config.importResult.files);

      // Merge project info with overrides
      const projectInfo: DetectedProjectInfo = {
        ...config.importResult.projectInfo,
        ...config.overrides,
      };

      // Set environment variables
      if (config.envVars && Object.keys(config.envVars).length > 0) {
        this.emitProgress('process', 'Setting environment variables...', 40, 100);
        await this.setEnvVars(sandboxId, config.envVars);
      }

      let installedDeps = false;
      let devServerStarted = false;
      let devServerUrl: string | undefined;

      // Install dependencies
      if (config.autoInstallDeps) {
        this.emitProgress('process', 'Installing dependencies...', 50, 100);
        try {
          await this.installDependencies(sandboxId, projectInfo);
          installedDeps = true;
        } catch (error) {
          warnings.push(`Failed to install dependencies: ${error instanceof Error ? error.message : 'Unknown error'}`);
        }
      }

      // Start dev server
      if (config.autoStart) {
        this.emitProgress('process', 'Starting development server...', 80, 100);
        try {
          const result = await this.startDevServer(sandboxId, projectInfo);
          devServerStarted = true;
          devServerUrl = result.url;
        } catch (error) {
          warnings.push(`Failed to start dev server: ${error instanceof Error ? error.message : 'Unknown error'}`);
        }
      }

      this.emitProgress('complete', 'Project loaded successfully!', 100, 100);

      return {
        success: true,
        sandboxId,
        sandboxUrl: this.getSandboxUrl(sandboxId),
        projectInfo,
        installedDeps,
        devServerStarted,
        devServerUrl,
        errors,
        warnings,
        duration: Date.now() - startTime,
      };
    } catch (error) {
      errors.push(error instanceof Error ? error.message : 'Unknown error');
      return {
        success: false,
        sandboxId: config.sandboxId || '',
        projectInfo: config.importResult.projectInfo,
        installedDeps: false,
        devServerStarted: false,
        errors,
        warnings,
        duration: Date.now() - startTime,
      };
    }
  }

  /**
   * Create a new sandbox
   */
  private async createSandbox(projectInfo: DetectedProjectInfo): Promise<string> {
    // Map project type to sandbox template
    const template = this.getTemplateForProject(projectInfo);

    // Call sandbox creation API
    const response = await fetch('/api/create-ai-sandbox-v2', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        template,
        projectType: projectInfo.type,
      }),
    });

    if (!response.ok) {
      throw new Error(`Failed to create sandbox: ${response.statusText}`);
    }

    const data = await response.json();
    return data.sandboxId;
  }

  /**
   * Get template for project type
   */
  private getTemplateForProject(projectInfo: DetectedProjectInfo): string {
    const templates: Record<string, string> = {
      'nextjs': 'nextjs',
      'react': 'react-vite',
      'vue': 'vue-vite',
      'nuxt': 'nuxt',
      'svelte': 'svelte-vite',
      'sveltekit': 'sveltekit',
      'astro': 'astro',
      'angular': 'angular',
      'express': 'node',
      'nestjs': 'node',
      'fastapi': 'python',
      'django': 'python',
      'flask': 'python',
      'static': 'static',
    };

    return templates[projectInfo.type] || 'node';
  }

  /**
   * Write files to sandbox
   */
  private async writeFilesToSandbox(sandboxId: string, files: ImportedFile[]): Promise<void> {
    // Batch files for efficient writing
    const BATCH_SIZE = 50;
    const importedFiles = files.filter(f => f.imported);

    for (let i = 0; i < importedFiles.length; i += BATCH_SIZE) {
      const batch = importedFiles.slice(i, i + BATCH_SIZE);
      const progress = 20 + Math.floor((i / importedFiles.length) * 20);
      this.emitProgress('write', `Writing files (${i}/${importedFiles.length})...`, progress, 100);

      // In actual implementation, this would write to the sandbox
      // Using the sandbox provider's file writing API
      await this.writeBatchToSandbox(sandboxId, batch);
    }
  }

  /**
   * Write a batch of files
   */
  private async writeBatchToSandbox(sandboxId: string, files: ImportedFile[]): Promise<void> {
    // This would integrate with the actual sandbox provider
    // For E2B, it would use the E2B SDK
    // For other providers, their respective APIs

    const response = await fetch('/api/apply-ai-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sandboxId,
        files: files.map(f => ({
          path: f.path,
          // Content would come from the actual import
          content: '', // Placeholder
        })),
      }),
    });

    if (!response.ok) {
      throw new Error(`Failed to write files: ${response.statusText}`);
    }
  }

  /**
   * Set environment variables in sandbox
   */
  private async setEnvVars(sandboxId: string, envVars: Record<string, string>): Promise<void> {
    // Create .env file content
    const envContent = Object.entries(envVars)
      .map(([key, value]) => `${key}=${value}`)
      .join('\n');

    await this.writeBatchToSandbox(sandboxId, [{
      path: '.env',
      size: envContent.length,
      imported: true,
    }]);
  }

  /**
   * Install dependencies based on project type
   */
  private async installDependencies(sandboxId: string, projectInfo: DetectedProjectInfo): Promise<void> {
    let installCommand: string;

    switch (projectInfo.packageManager) {
      case 'npm':
        installCommand = 'npm install';
        break;
      case 'yarn':
        installCommand = 'yarn install';
        break;
      case 'pnpm':
        installCommand = 'pnpm install';
        break;
      case 'bun':
        installCommand = 'bun install';
        break;
      case 'pip':
        installCommand = 'pip install -r requirements.txt';
        break;
      case 'poetry':
        installCommand = 'poetry install';
        break;
      case 'cargo':
        installCommand = 'cargo build';
        break;
      case 'go':
        installCommand = 'go mod download';
        break;
      default:
        // Try to detect from files
        installCommand = 'npm install';
    }

    const response = await fetch('/api/run-command-v2', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sandboxId,
        command: installCommand,
        timeout: 300000, // 5 minutes
      }),
    });

    if (!response.ok) {
      throw new Error(`Failed to install dependencies: ${response.statusText}`);
    }

    const result = await response.json();
    if (result.exitCode !== 0) {
      throw new Error(`Install failed: ${result.stderr || result.stdout}`);
    }
  }

  /**
   * Start development server
   */
  private async startDevServer(
    sandboxId: string,
    projectInfo: DetectedProjectInfo
  ): Promise<{ url: string; port: number }> {
    const startCommand = projectInfo.startCommand || this.getDefaultStartCommand(projectInfo);
    const port = projectInfo.port || 3000;

    const response = await fetch('/api/run-command-v2', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sandboxId,
        command: startCommand,
        background: true, // Run in background
        port,
      }),
    });

    if (!response.ok) {
      throw new Error(`Failed to start dev server: ${response.statusText}`);
    }

    // Wait for server to be ready
    await this.waitForServer(sandboxId, port);

    return {
      url: this.getDevServerUrl(sandboxId, port),
      port,
    };
  }

  /**
   * Get default start command
   */
  private getDefaultStartCommand(projectInfo: DetectedProjectInfo): string {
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
      'fastapi': 'uvicorn main:app --reload --host 0.0.0.0',
      'django': 'python manage.py runserver 0.0.0.0:8000',
      'flask': 'flask run --host 0.0.0.0',
    };

    return commands[projectInfo.type] || 'npm run dev';
  }

  /**
   * Wait for server to be ready
   */
  private async waitForServer(sandboxId: string, port: number, timeout: number = 60000): Promise<void> {
    const startTime = Date.now();
    const checkInterval = 2000; // 2 seconds

    while (Date.now() - startTime < timeout) {
      try {
        const response = await fetch('/api/sandbox-status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sandboxId, port }),
        });

        if (response.ok) {
          const data = await response.json();
          if (data.ready) {
            return;
          }
        }
      } catch {
        // Server not ready yet
      }

      await new Promise(resolve => setTimeout(resolve, checkInterval));
    }

    throw new Error(`Server did not start within ${timeout}ms`);
  }

  /**
   * Get sandbox URL
   */
  private getSandboxUrl(sandboxId: string): string {
    // This would be provider-specific
    return `https://${sandboxId}.e2b.dev`;
  }

  /**
   * Get dev server URL
   */
  private getDevServerUrl(sandboxId: string, port: number): string {
    return `https://${sandboxId}-${port}.e2b.dev`;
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
   * Load project from existing files (for editing)
   */
  async loadFromFiles(
    sandboxId: string,
    files: SandboxFile[],
    projectInfo?: Partial<DetectedProjectInfo>
  ): Promise<LoadResult> {
    const startTime = Date.now();

    try {
      this.emitProgress('write', 'Writing files...', 20, 100);

      // Convert to ImportedFile format
      const importedFiles: ImportedFile[] = files.map(f => ({
        path: f.path,
        size: f.content.length,
        imported: true,
      }));

      // Write files to sandbox
      await this.writeFilesWithContent(sandboxId, files);

      this.emitProgress('complete', 'Files loaded!', 100, 100);

      return {
        success: true,
        sandboxId,
        sandboxUrl: this.getSandboxUrl(sandboxId),
        projectInfo: {
          type: 'unknown',
          frameworks: [],
          packageManager: 'unknown',
          envVars: [],
          dependencies: {},
          devDependencies: {},
          configFiles: [],
          ...projectInfo,
        },
        installedDeps: false,
        devServerStarted: false,
        errors: [],
        warnings: [],
        duration: Date.now() - startTime,
      };
    } catch (error) {
      return {
        success: false,
        sandboxId,
        projectInfo: {
          type: 'unknown',
          frameworks: [],
          packageManager: 'unknown',
          envVars: [],
          dependencies: {},
          devDependencies: {},
          configFiles: [],
        },
        installedDeps: false,
        devServerStarted: false,
        errors: [error instanceof Error ? error.message : 'Unknown error'],
        warnings: [],
        duration: Date.now() - startTime,
      };
    }
  }

  /**
   * Write files with content to sandbox
   */
  private async writeFilesWithContent(sandboxId: string, files: SandboxFile[]): Promise<void> {
    const response = await fetch('/api/apply-ai-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sandboxId,
        files: files.map(f => ({
          path: f.path,
          content: f.content,
          encoding: f.encoding || 'utf-8',
        })),
      }),
    });

    if (!response.ok) {
      throw new Error(`Failed to write files: ${response.statusText}`);
    }
  }

  /**
   * Reload project in existing sandbox
   */
  async reload(sandboxId: string): Promise<{ success: boolean; error?: string }> {
    try {
      // Restart the dev server
      const response = await fetch('/api/restart-vite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sandboxId }),
      });

      if (!response.ok) {
        throw new Error(`Failed to restart: ${response.statusText}`);
      }

      return { success: true };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }
}

// Export singleton
export const projectLoader = new ProjectLoader();
