/**
 * Advanced Project Analyzer
 * Detects complex monorepo structures, multi-service apps, and hybrid projects
 * Inspired by Replit's project detection capabilities
 */

export type ServiceType = 
  | 'vite' 
  | 'nextjs' 
  | 'cra' 
  | 'express' 
  | 'fastapi' 
  | 'flask' 
  | 'django' 
  | 'node' 
  | 'python'
  | 'static'
  | 'docker'
  | 'unknown';

export type ProjectStructure = 'monorepo' | 'single' | 'hybrid';

export interface ServiceConfig {
  name: string;
  type: ServiceType;
  path: string;           // Relative path from root
  port: number;
  startCommand: string;
  installCommand?: string;
  healthCheck?: string;   // URL path to check if service is up
  dependencies?: string[]; // Other services this depends on
  env?: Record<string, string>;
}

export interface ProjectAnalysis {
  structure: ProjectStructure;
  primaryLanguage: 'javascript' | 'typescript' | 'python' | 'mixed';
  services: ServiceConfig[];
  hasDocker: boolean;
  hasDockerCompose: boolean;
  hasTurboRepo: boolean;
  hasNx: boolean;
  hasLerna: boolean;
  hasPnpmWorkspaces: boolean;
  hasYarnWorkspaces: boolean;
  packageManager: 'npm' | 'pnpm' | 'yarn' | 'bun' | null;
  databases: string[];       // detected databases (supabase, postgres, mongodb, etc.)
  envFiles: string[];
  estimatedComplexity: 'simple' | 'medium' | 'complex' | 'enterprise';
  runConfig: RunConfiguration;
}

export interface RunConfiguration {
  // Replit-style run configuration
  entrypoint?: string;
  run: string[];           // Commands to run all services
  install: string[];       // Commands to install all dependencies
  build?: string[];        // Optional build commands
  env?: Record<string, string>;
  ports: PortMapping[];
}

export interface PortMapping {
  internal: number;
  external?: number;
  service: string;
  description: string;
}

// Common port assignments
const KNOWN_PORTS: Record<string, number> = {
  vite: 5173,
  'vite-preview': 4173,
  nextjs: 3000,
  cra: 3000,
  express: 3000,
  fastapi: 8000,
  flask: 5000,
  django: 8000,
  storybook: 6006,
  prisma: 5555,
  postgres: 5432,
  redis: 6379,
  mongodb: 27017,
};

/**
 * Analyzes a project structure from file paths and contents
 */
export class ProjectAnalyzer {
  private files: Map<string, string> = new Map();
  private filePaths: string[] = [];

  constructor(files: Map<string, string>) {
    this.files = files;
    this.filePaths = Array.from(files.keys());
  }

  static fromFileList(paths: string[]): ProjectAnalyzer {
    const files = new Map<string, string>();
    paths.forEach(p => files.set(p, ''));
    return new ProjectAnalyzer(files);
  }

  async analyze(): Promise<ProjectAnalysis> {
    const services = await this.detectServices();
    const structure = this.detectStructure(services);
    const packageManager = this.detectPackageManager();
    const databases = this.detectDatabases();
    
    const analysis: ProjectAnalysis = {
      structure,
      primaryLanguage: this.detectPrimaryLanguage(),
      services,
      hasDocker: this.hasFile('Dockerfile'),
      hasDockerCompose: this.hasFile('docker-compose.yml') || this.hasFile('docker-compose.yaml'),
      hasTurboRepo: this.hasFile('turbo.json'),
      hasNx: this.hasFile('nx.json'),
      hasLerna: this.hasFile('lerna.json'),
      hasPnpmWorkspaces: this.hasFile('pnpm-workspace.yaml'),
      hasYarnWorkspaces: this.detectYarnWorkspaces(),
      packageManager,
      databases,
      envFiles: this.filePaths.filter(p => p.includes('.env')),
      estimatedComplexity: this.estimateComplexity(services),
      runConfig: this.generateRunConfig(services, packageManager),
    };

    return analysis;
  }

  private hasFile(name: string): boolean {
    return this.filePaths.some(p => 
      p === name || 
      p.endsWith('/' + name) || 
      p.toLowerCase() === name.toLowerCase()
    );
  }

  private hasFileInDir(dir: string, name: string): boolean {
    const normalizedDir = dir.replace(/\/$/, '');
    return this.filePaths.some(p => 
      p === `${normalizedDir}/${name}` ||
      p.startsWith(`${normalizedDir}/`) && p.endsWith(`/${name}`)
    );
  }

  private getFileContent(name: string): string | null {
    for (const [path, content] of this.files) {
      if (path === name || path.endsWith('/' + name)) {
        return content;
      }
    }
    return null;
  }

  private getDirectories(): string[] {
    const dirs = new Set<string>();
    for (const path of this.filePaths) {
      const parts = path.split('/');
      if (parts.length > 1) {
        dirs.add(parts[0]);
      }
    }
    return Array.from(dirs);
  }

  private async detectServices(): Promise<ServiceConfig[]> {
    const services: ServiceConfig[] = [];
    const dirs = this.getDirectories();

    // Check root level
    const rootService = await this.analyzeDirectory('.');
    if (rootService && rootService.type !== 'unknown') {
      services.push(rootService);
    }

    // Check subdirectories for additional services
    for (const dir of dirs) {
      // Skip common non-service directories
      if (['node_modules', '.git', '.venv', '__pycache__', 'dist', 'build', '.next', 'coverage'].includes(dir)) {
        continue;
      }

      const service = await this.analyzeDirectory(dir);
      if (service && service.type !== 'unknown') {
        // Avoid duplicates
        if (!services.some(s => s.path === service.path)) {
          services.push(service);
        }
      }
    }

    // Assign ports
    this.assignPorts(services);

    return services;
  }

  private async analyzeDirectory(dir: string): Promise<ServiceConfig | null> {
    const prefix = dir === '.' ? '' : dir + '/';
    const hasPackageJson = this.filePaths.some(p => p === `${prefix}package.json`);
    const hasRequirementsTxt = this.filePaths.some(p => p === `${prefix}requirements.txt`);
    const hasPyprojectToml = this.filePaths.some(p => p === `${prefix}pyproject.toml`);
    const hasMainPy = this.filePaths.some(p => p === `${prefix}main.py` || p === `${prefix}app.py`);

    // Detect Node.js projects
    if (hasPackageJson) {
      const pkgContent = this.getFileContent(`${prefix}package.json`);
      if (pkgContent) {
        try {
          const pkg = JSON.parse(pkgContent);
          return this.analyzeNodeProject(dir, pkg);
        } catch {
          // Invalid JSON, continue
        }
      }
      // Package.json exists but couldn't read content
      return {
        name: dir === '.' ? 'root' : dir,
        type: 'node',
        path: dir,
        port: 3000,
        startCommand: 'npm run dev',
        installCommand: 'npm install',
      };
    }

    // Detect Python projects
    if (hasRequirementsTxt || hasPyprojectToml || hasMainPy) {
      return this.analyzePythonProject(dir);
    }

    // Detect static sites
    const hasIndexHtml = this.filePaths.some(p => 
      p === `${prefix}index.html` || p === `${prefix}public/index.html`
    );
    if (hasIndexHtml) {
      return {
        name: dir === '.' ? 'static-site' : dir,
        type: 'static',
        path: dir,
        port: 8080,
        startCommand: 'npx serve .',
      };
    }

    return null;
  }

  private analyzeNodeProject(dir: string, pkg: any): ServiceConfig {
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    const scripts = pkg.scripts || {};
    const name = pkg.name || (dir === '.' ? 'root' : dir);

    let type: ServiceType = 'node';
    let port = 3000;
    let startCommand = 'npm start';

    // Detect framework
    if (deps['next']) {
      type = 'nextjs';
      port = 3000;
      startCommand = scripts.dev ? 'npm run dev' : 'npm start';
    } else if (deps['vite']) {
      type = 'vite';
      port = 5173;
      startCommand = scripts.dev ? 'npm run dev' : 'npm run preview';
    } else if (deps['react-scripts']) {
      type = 'cra';
      port = 3000;
      startCommand = 'npm start';
    } else if (deps['express'] || deps['fastify'] || deps['koa'] || deps['hapi']) {
      type = 'express';
      port = 3000;
      startCommand = scripts.dev ? 'npm run dev' : 'npm start';
    }

    // Override port from scripts if specified
    const devScript = scripts.dev || scripts.start || '';
    const portMatch = devScript.match(/--port\s+(\d+)|PORT=(\d+)|-p\s+(\d+)/);
    if (portMatch) {
      port = parseInt(portMatch[1] || portMatch[2] || portMatch[3], 10);
    }

    // Detect start command
    if (scripts.dev) {
      startCommand = 'npm run dev';
    } else if (scripts.start) {
      startCommand = 'npm start';
    } else if (scripts.serve) {
      startCommand = 'npm run serve';
    }

    return {
      name,
      type,
      path: dir,
      port,
      startCommand,
      installCommand: 'npm install',
      healthCheck: '/',
    };
  }

  private analyzePythonProject(dir: string): ServiceConfig {
    const prefix = dir === '.' ? '' : dir + '/';
    
    // Check for FastAPI
    const hasFastapi = this.filePaths.some(p => {
      const content = this.files.get(p);
      return content?.includes('fastapi') || content?.includes('FastAPI');
    });

    // Check for Flask
    const hasFlask = this.filePaths.some(p => {
      const content = this.files.get(p);
      return content?.includes('flask') || content?.includes('Flask');
    });

    // Check for Django
    const hasDjango = this.filePaths.some(p => p.includes('manage.py'));

    let type: ServiceType = 'python';
    let port = 8000;
    let startCommand = 'python main.py';

    if (hasFastapi) {
      type = 'fastapi';
      port = 8000;
      const mainFile = this.filePaths.find(p => 
        p === `${prefix}main.py` || p === `${prefix}app.py` || p === `${prefix}api/main.py`
      );
      const modulePath = mainFile?.replace('.py', '').replace(/\//g, '.') || 'main';
      startCommand = `uvicorn ${modulePath}:app --host 0.0.0.0 --port ${port} --reload`;
    } else if (hasFlask) {
      type = 'flask';
      port = 5000;
      startCommand = 'flask run --host=0.0.0.0';
    } else if (hasDjango) {
      type = 'django';
      port = 8000;
      startCommand = 'python manage.py runserver 0.0.0.0:8000';
    }

    return {
      name: dir === '.' ? 'api' : dir,
      type,
      path: dir,
      port,
      startCommand,
      installCommand: 'pip install -r requirements.txt',
      healthCheck: type === 'fastapi' ? '/docs' : '/',
    };
  }

  private assignPorts(services: ServiceConfig[]): void {
    const usedPorts = new Set<number>();
    
    // First pass: assign known ports
    for (const service of services) {
      if (!usedPorts.has(service.port)) {
        usedPorts.add(service.port);
      }
    }

    // Second pass: resolve conflicts
    for (const service of services) {
      if (usedPorts.has(service.port)) {
        // Find next available port
        let newPort = service.port;
        while (usedPorts.has(newPort)) {
          newPort++;
        }
        service.port = newPort;
        usedPorts.add(newPort);
      }
    }
  }

  private detectStructure(services: ServiceConfig[]): ProjectStructure {
    if (services.length === 0) return 'single';
    if (services.length === 1) return 'single';
    
    const hasNode = services.some(s => ['vite', 'nextjs', 'cra', 'express', 'node'].includes(s.type));
    const hasPython = services.some(s => ['fastapi', 'flask', 'django', 'python'].includes(s.type));
    
    if (hasNode && hasPython) return 'hybrid';
    return 'monorepo';
  }

  private detectPrimaryLanguage(): 'javascript' | 'typescript' | 'python' | 'mixed' {
    const tsFiles = this.filePaths.filter(p => p.endsWith('.ts') || p.endsWith('.tsx'));
    const jsFiles = this.filePaths.filter(p => p.endsWith('.js') || p.endsWith('.jsx'));
    const pyFiles = this.filePaths.filter(p => p.endsWith('.py'));

    const total = tsFiles.length + jsFiles.length + pyFiles.length;
    if (total === 0) return 'javascript';

    const tsRatio = tsFiles.length / total;
    const jsRatio = jsFiles.length / total;
    const pyRatio = pyFiles.length / total;

    if (pyRatio > 0.3 && (tsRatio > 0.3 || jsRatio > 0.3)) return 'mixed';
    if (pyRatio > 0.5) return 'python';
    if (tsRatio > jsRatio) return 'typescript';
    return 'javascript';
  }

  private detectPackageManager(): 'npm' | 'pnpm' | 'yarn' | 'bun' | null {
    if (this.hasFile('pnpm-lock.yaml')) return 'pnpm';
    if (this.hasFile('yarn.lock')) return 'yarn';
    if (this.hasFile('bun.lockb')) return 'bun';
    if (this.hasFile('package-lock.json')) return 'npm';
    if (this.hasFile('package.json')) return 'npm';
    return null;
  }

  private detectYarnWorkspaces(): boolean {
    const pkgContent = this.getFileContent('package.json');
    if (!pkgContent) return false;
    try {
      const pkg = JSON.parse(pkgContent);
      return !!pkg.workspaces;
    } catch {
      return false;
    }
  }

  private detectDatabases(): string[] {
    const databases: string[] = [];
    
    if (this.filePaths.some(p => p.includes('supabase'))) {
      databases.push('supabase');
    }
    if (this.filePaths.some(p => p.includes('prisma'))) {
      databases.push('prisma');
    }
    if (this.hasFile('.env') || this.hasFile('.env.local')) {
      const envContent = this.getFileContent('.env') || this.getFileContent('.env.local') || '';
      if (envContent.includes('POSTGRES') || envContent.includes('DATABASE_URL')) {
        databases.push('postgres');
      }
      if (envContent.includes('MONGO')) {
        databases.push('mongodb');
      }
      if (envContent.includes('REDIS')) {
        databases.push('redis');
      }
    }
    
    return databases;
  }

  private estimateComplexity(services: ServiceConfig[]): 'simple' | 'medium' | 'complex' | 'enterprise' {
    const serviceCount = services.length;
    const fileCount = this.filePaths.length;
    
    if (serviceCount >= 5 || fileCount > 500) return 'enterprise';
    if (serviceCount >= 3 || fileCount > 200) return 'complex';
    if (serviceCount >= 2 || fileCount > 50) return 'medium';
    return 'simple';
  }

  private generateRunConfig(services: ServiceConfig[], packageManager: string | null): RunConfiguration {
    const pm = packageManager || 'npm';
    const install: string[] = [];
    const run: string[] = [];
    const ports: PortMapping[] = [];

    // Generate install commands
    const hasNodeServices = services.some(s => 
      ['vite', 'nextjs', 'cra', 'express', 'node'].includes(s.type)
    );
    const hasPythonServices = services.some(s => 
      ['fastapi', 'flask', 'django', 'python'].includes(s.type)
    );

    if (hasNodeServices) {
      if (this.hasTurboRepo || this.hasNx) {
        install.push(`${pm} install`);
      } else {
        for (const service of services) {
          if (service.installCommand && service.path !== '.') {
            install.push(`cd ${service.path} && ${service.installCommand}`);
          }
        }
        if (this.hasFile('package.json')) {
          install.unshift(`${pm} install`);
        }
      }
    }

    if (hasPythonServices) {
      install.push('pip install -r requirements.txt');
    }

    // Generate run commands
    for (const service of services) {
      if (service.path === '.') {
        run.push(service.startCommand);
      } else {
        run.push(`cd ${service.path} && ${service.startCommand}`);
      }
      
      ports.push({
        internal: service.port,
        service: service.name,
        description: `${service.type} - ${service.name}`,
      });
    }

    return {
      install,
      run,
      ports,
    };
  }

  private get hasTurboRepo(): boolean {
    return this.hasFile('turbo.json');
  }

  private get hasNx(): boolean {
    return this.hasFile('nx.json');
  }
}

/**
 * Quick analysis from just file paths (no content needed)
 */
export function quickAnalyze(paths: string[]): Partial<ProjectAnalysis> {
  const analyzer = ProjectAnalyzer.fromFileList(paths);
  
  return {
    hasDocker: paths.some(p => p.toLowerCase().includes('dockerfile')),
    hasDockerCompose: paths.some(p => p.includes('docker-compose')),
    hasTurboRepo: paths.some(p => p === 'turbo.json'),
    packageManager: paths.some(p => p === 'pnpm-lock.yaml') ? 'pnpm' :
                    paths.some(p => p === 'yarn.lock') ? 'yarn' :
                    paths.some(p => p === 'bun.lockb') ? 'bun' : 'npm',
    primaryLanguage: paths.filter(p => p.endsWith('.py')).length > 
                     paths.filter(p => p.endsWith('.ts') || p.endsWith('.js')).length 
                     ? 'python' : 'typescript',
  };
}
