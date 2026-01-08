import { NextRequest, NextResponse } from 'next/server';
import JSZip from 'jszip';
import { ProjectAnalyzer, ProjectAnalysis, ServiceConfig } from '@/lib/project-analyzer';
import { MultiServiceRunner, generateProcfile } from '@/lib/multi-service-runner';

const TEXT_EXTENSIONS = new Set([
  '.js', '.jsx', '.ts', '.tsx',
  '.css', '.scss', '.sass',
  '.html', '.htm',
  '.json', '.yml', '.yaml',
  '.md', '.txt',
  '.env',
  '.gitignore', '.gitattributes',
  '.lock',
  '.py', '.pyw',        // Python
  '.rb',                // Ruby
  '.php',               // PHP
  '.java',              // Java
  '.go',                // Go
  '.rs',                // Rust
  '.c', '.cpp', '.h',   // C/C++
  '.cs',                // C#
  '.swift',             // Swift
  '.kt', '.kts',        // Kotlin
  '.sql',               // SQL
  '.sh', '.bash',       // Shell
  '.toml',              // TOML (Cargo, pyproject)
  '.cfg', '.ini',       // Config files
  '.xml',               // XML
  '.svg',               // SVG (text-based)
  '.replit',            // Replit config
  '.dockerignore',      // Docker
  '.editorconfig',      // Editor config
  '.eslintrc',          // ESLint
  '.prettierrc',        // Prettier
  '.nvmrc',             // Node version
]);

type ProjectType = 'vite' | 'nextjs' | 'cra' | 'node' | 'python' | 'static' | 'monorepo' | 'hybrid' | 'unknown';

interface ProjectInfo {
  type: ProjectType;
  hasPackageJson: boolean;
  devScript?: string;
  framework?: string;
  files: string[];
  analysis?: ProjectAnalysis;
  services?: ServiceConfig[];
}

const IGNORE_PREFIXES = [
  '__MACOSX/',
  '.git/',
  'node_modules/',
  '.next/',
  'dist/',
  'build/',
  'coverage/',
  '.venv/',
  '__pycache__/',
  '.pytest_cache/',
  '.mypy_cache/',
  'venv/',
  'env/',
];

function normalizeZipPath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\//, '');
}

function shouldIgnorePath(p: string): boolean {
  const normalized = normalizeZipPath(p);
  return IGNORE_PREFIXES.some(prefix => normalized.startsWith(prefix));
}

function extname(p: string): string {
  const idx = p.lastIndexOf('.');
  if (idx === -1) return '';
  return p.substring(idx).toLowerCase();
}

function isLikelyTextFile(path: string): boolean {
  const ext = extname(path);
  if (!ext) {
    // Allow common extensionless config files
    const base = path.split('/').pop()?.toLowerCase() || '';
    return ['dockerfile', 'makefile', 'license', 'procfile', 'gemfile', 'rakefile'].includes(base);
  }
  return TEXT_EXTENSIONS.has(ext);
}

/**
 * Advanced project detection using ProjectAnalyzer
 * Handles monorepos, hybrid projects, multi-service apps
 */
async function detectProjectType(
  zip: JSZip,
  strippedPaths: string[],
  strippedToOriginal: Map<string, string>
): Promise<ProjectInfo> {
  const info: ProjectInfo = {
    type: 'unknown',
    hasPackageJson: false,
    files: strippedPaths,
  };

  // Build a files map with content for the analyzer
  const filesMap = new Map<string, string>();
  
  for (const strippedPath of strippedPaths) {
    const original = strippedToOriginal.get(strippedPath);
    if (!original) continue;
    
    const entry = zip.file(original);
    if (!entry) continue;
    
    // Only read text files for analysis
    if (isLikelyTextFile(strippedPath)) {
      try {
        const content = await entry.async('string');
        filesMap.set(strippedPath, content);
      } catch {
        filesMap.set(strippedPath, '');
      }
    } else {
      filesMap.set(strippedPath, '');
    }
  }

  // Use advanced analyzer
  const analyzer = new ProjectAnalyzer(filesMap);
  const analysis = await analyzer.analyze();
  
  info.analysis = analysis;
  info.services = analysis.services;
  info.hasPackageJson = analysis.services.some(s => 
    ['vite', 'nextjs', 'cra', 'node', 'express'].includes(s.type)
  );

  // Determine overall project type
  if (analysis.structure === 'hybrid') {
    info.type = 'hybrid';
    info.framework = `Hybrid (${analysis.services.map(s => s.type).join(' + ')})`;
  } else if (analysis.structure === 'monorepo') {
    info.type = 'monorepo';
    info.framework = `Monorepo (${analysis.services.length} services)`;
  } else if (analysis.services.length > 0) {
    const primary = analysis.services[0];
    info.type = primary.type as ProjectType;
    info.framework = `${primary.type.charAt(0).toUpperCase() + primary.type.slice(1)}`;
    info.devScript = primary.startCommand;
  }

  // Add complexity indicator
  if (analysis.estimatedComplexity === 'enterprise' || analysis.estimatedComplexity === 'complex') {
    info.framework = `${info.framework} (${analysis.estimatedComplexity})`;
  }

  console.log('[import-zip] Advanced analysis:', {
    structure: analysis.structure,
    services: analysis.services.map(s => ({ name: s.name, type: s.type, port: s.port })),
    complexity: analysis.estimatedComplexity,
    hasDocker: analysis.hasDocker,
    databases: analysis.databases,
  });

  return info;
}

/**
 * Simple fallback detection when full analysis isn't needed
 */
function quickDetectProjectType(strippedPaths: string[]): ProjectInfo {
  const info: ProjectInfo = {
    type: 'unknown',
    hasPackageJson: false,
    files: strippedPaths,
  };

  // Check for Python projects
  const pythonFiles = strippedPaths.filter(p => p.endsWith('.py'));
  if (pythonFiles.length > 0) {
    info.type = 'python';
    info.framework = 'Python';
    
    const hasManagePy = strippedPaths.some(p => p === 'manage.py');
    if (hasManagePy) {
      info.framework = 'Django';
    }
  }

  // Check for package.json
  info.hasPackageJson = strippedPaths.some(p => 
    p === 'package.json' || p.endsWith('/package.json')
  );

  // Check for monorepo indicators
  const hasMultiplePackageJson = strippedPaths.filter(p => p.endsWith('package.json')).length > 1;
  const hasWorkspaces = strippedPaths.some(p => 
    p === 'pnpm-workspace.yaml' || p === 'lerna.json' || p === 'nx.json' || p === 'turbo.json'
  );
  
  if (hasMultiplePackageJson || hasWorkspaces) {
    info.type = 'monorepo';
    info.framework = 'Monorepo';
  }

  // Check for hybrid (Node + Python)
  const hasNodeFiles = strippedPaths.some(p => p.endsWith('.js') || p.endsWith('.ts'));
  if (pythonFiles.length > 0 && hasNodeFiles && info.hasPackageJson) {
    info.type = 'hybrid';
    info.framework = 'Hybrid (Node + Python)';
  }

  // Check for static HTML sites
  if (info.type === 'unknown') {
    const hasIndexHtml = strippedPaths.some(p => 
      p === 'index.html' || p === 'public/index.html'
    );
    if (hasIndexHtml) {
      info.type = 'static';
      info.framework = 'Static HTML';
    }
  }

  return info;
}

function stripCommonRootFolder(paths: string[]): { root?: string; stripped: string[] } {
  // If every file is under a single top-level folder, strip it.
  const topLevel = paths
    .map(p => p.split('/')[0])
    .filter(Boolean);

  if (topLevel.length === 0) return { stripped: paths };
  const unique = new Set(topLevel);
  if (unique.size !== 1) return { stripped: paths };

  const root = topLevel[0];
  const stripped = paths.map(p => p.startsWith(root + '/') ? p.slice(root.length + 1) : p);
  return { root, stripped };
}

async function getSandboxProvider(sandboxId?: string): Promise<any> {
  // Use the globally tracked provider. This matches the rest of the API routes.
  // If a sandboxId is provided, we *assume* it matches the active sandbox.
  const provider = (global as any).activeSandboxProvider || (global as any).sandboxState?.sandbox;
  if (!provider) throw new Error('No active sandbox. Create a sandbox first.');

  const activeId = (global as any).sandboxData?.sandboxId || (global as any).sandboxState?.sandboxData?.sandboxId;
  if (sandboxId && activeId && sandboxId !== activeId) {
    throw new Error(`Sandbox mismatch. Active sandbox is ${activeId}, request was ${sandboxId}.`);
  }

  return provider;
}

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get('content-type') || '';

    let sandboxId: string | undefined;
    let replace = true;
    let zipBuffer: Buffer | null = null;

    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      sandboxId = (form.get('sandboxId') as string | null) || undefined;
      replace = (form.get('replace') as string | null) !== 'false';

      const zipFile = form.get('zip');
      if (!zipFile || typeof zipFile === 'string') {
        return NextResponse.json({ success: false, error: 'zip file field is required' }, { status: 400 });
      }

      const arrayBuffer = await (zipFile as File).arrayBuffer();
      zipBuffer = Buffer.from(arrayBuffer);
    } else {
      const { zipBase64, sandboxId: jsonSandboxId, replace: jsonReplace = true } = await req.json();
      sandboxId = jsonSandboxId;
      replace = jsonReplace;

      if (!zipBase64 || typeof zipBase64 !== 'string') {
        return NextResponse.json({ success: false, error: 'zipBase64 is required' }, { status: 400 });
      }

      zipBuffer = Buffer.from(zipBase64, 'base64');
    }

    const provider = await getSandboxProvider(sandboxId);

    if (!zipBuffer) {
      return NextResponse.json({ success: false, error: 'No ZIP content provided' }, { status: 400 });
    }

    const zip = await JSZip.loadAsync(zipBuffer);

    const entries = Object.values(zip.files)
      .filter(f => !f.dir)
      .map(f => normalizeZipPath(f.name))
      .filter(p => p.length > 0)
      .filter(p => !shouldIgnorePath(p));

    const { stripped: strippedPaths } = stripCommonRootFolder(entries);

    // Build a map from stripped path -> original path in zip
    const strippedToOriginal = new Map<string, string>();
    for (let i = 0; i < entries.length; i++) {
      strippedToOriginal.set(strippedPaths[i], entries[i]);
    }

    // Optionally clear the default Vite template files to avoid mixing projects.
    if (replace) {
      const cleanupTargets = [
        'src',
        'public',
        'index.html',
        'package.json',
        'package-lock.json',
        'pnpm-lock.yaml',
        'yarn.lock',
        'vite.config.js',
        'vite.config.ts',
        'tailwind.config.js',
        'tailwind.config.ts',
        'postcss.config.js',
        'postcss.config.cjs',
        'tsconfig.json',
      ];

      for (const target of cleanupTargets) {
        if (target.includes('.')) {
          await provider.runCommand(`rm -f ${target}`);
        } else {
          await provider.runCommand(`rm -rf ${target}`);
        }
      }
    }

    let writtenFiles = 0;
    let writtenTextFiles = 0;
    let skippedFiles = 0;
    let hasPackageJson = false;

    for (const strippedPath of strippedPaths) {
      const original = strippedToOriginal.get(strippedPath);
      if (!original) continue;

      if (!strippedPath) {
        skippedFiles++;
        continue;
      }

      if (shouldIgnorePath(strippedPath)) {
        skippedFiles++;
        continue;
      }

      // Skip dangerous paths
      if (strippedPath.startsWith('..') || strippedPath.includes('/../')) {
        skippedFiles++;
        continue;
      }

      const entry = zip.file(original);
      if (!entry) {
        skippedFiles++;
        continue;
      }

      if (strippedPath.toLowerCase() === 'package.json') {
        hasPackageJson = true;
      }

      if (isLikelyTextFile(strippedPath)) {
        const content = await entry.async('string');
        await provider.writeFile(strippedPath, content);

        // Update global cache for text files (helps the AI “see” the imported project quickly)
        if ((global as any).sandboxState?.fileCache?.files) {
          (global as any).sandboxState.fileCache.files[strippedPath] = {
            path: strippedPath,
            content,
            lastModified: Date.now(),
          };
        }
        if ((global as any).existingFiles) {
          (global as any).existingFiles.add(strippedPath);
        }

        writtenFiles++;
        writtenTextFiles++;
      } else {
        const bytes = await entry.async('uint8array');
        const buf = Buffer.from(bytes);
        await provider.writeFile(strippedPath, buf);

        if ((global as any).existingFiles) {
          (global as any).existingFiles.add(strippedPath);
        }

        writtenFiles++;
      }
    }

    // Detect project type for smart handling
    const projectInfo = await detectProjectType(zip, strippedPaths, strippedToOriginal);
    console.log('[import-zip] Detected project:', projectInfo.type, projectInfo.framework);

    let devServerStarted = false;
    let devServerError: string | undefined;

    // Handle based on project type
    if (projectInfo.hasPackageJson) {
      try {
        console.log('[import-zip] Running npm install...');
        const installResult = await provider.runCommand('npm install');
        console.log('[import-zip] npm install result:', installResult);
      } catch (e: any) {
        console.error('[import-zip] npm install failed:', e);
        devServerError = `npm install failed: ${e.message}`;
      }
    }

    // Try to start dev server based on project type
    if (projectInfo.type === 'vite' || projectInfo.type === 'cra' || projectInfo.type === 'nextjs') {
      try {
        if (typeof provider.restartViteServer === 'function') {
          await provider.restartViteServer();
          devServerStarted = true;
        }
      } catch (e: any) {
        console.error('[import-zip] Failed to start dev server:', e);
        devServerError = `Dev server failed: ${e.message}`;
      }
    } else if (projectInfo.type === 'node' && projectInfo.devScript) {
      // For Node.js servers, try to start with the detected script
      try {
        await provider.runCommand(`nohup ${projectInfo.devScript} > /tmp/server.log 2>&1 &`);
        devServerStarted = true;
      } catch (e: any) {
        console.error('[import-zip] Failed to start Node server:', e);
        devServerError = `Server start failed: ${e.message}`;
      }
    } else if (projectInfo.type === 'static') {
      // For static sites, serve with a simple HTTP server
      try {
        await provider.runCommand('npm install -g serve');
        await provider.runCommand('nohup serve -s . -l 5173 > /tmp/serve.log 2>&1 &');
        devServerStarted = true;
      } catch {
        devServerError = 'Static HTML project - files imported. Preview may work if index.html is present.';
      }
    } else if (projectInfo.type === 'python') {
      // Python projects - try to start FastAPI/Flask if detected
      const analysis = projectInfo.analysis;
      const pythonService = analysis?.services.find(s => 
        ['fastapi', 'flask', 'django'].includes(s.type)
      );
      
      if (pythonService) {
        try {
          // Install Python dependencies
          await provider.runCommand('pip install -r requirements.txt 2>/dev/null || pip install fastapi uvicorn flask 2>/dev/null || true');
          await provider.runCommand(`nohup ${pythonService.startCommand} > /tmp/python.log 2>&1 &`);
          devServerStarted = true;
          devServerError = `Started ${pythonService.type} on port ${pythonService.port}. Note: Preview may not work - use the API directly.`;
        } catch (e: any) {
          devServerError = `Python ${pythonService.type} project detected. Failed to start: ${e.message}`;
        }
      } else {
        devServerError = `This appears to be a ${projectInfo.framework || 'Python'} project. Files were imported but the sandbox is optimized for Node.js projects.`;
      }
    } else if (projectInfo.type === 'hybrid' || projectInfo.type === 'monorepo') {
      // Complex multi-service project
      const analysis = projectInfo.analysis;
      const services = analysis?.services || [];
      
      console.log(`[import-zip] Multi-service project detected: ${services.length} services`);
      
      // Install dependencies for all services
      const installErrors: string[] = [];
      for (const service of services) {
        if (service.installCommand && service.path !== '.') {
          try {
            await provider.runCommand(`cd ${service.path} && ${service.installCommand}`);
          } catch (e: any) {
            installErrors.push(`${service.name}: ${e.message}`);
          }
        }
      }
      
      // Install root dependencies
      if (projectInfo.hasPackageJson) {
        try {
          await provider.runCommand('npm install');
        } catch (e: any) {
          installErrors.push(`root: ${e.message}`);
        }
      }
      
      // Start services (frontend first for preview)
      const frontendService = services.find(s => 
        ['vite', 'nextjs', 'cra'].includes(s.type)
      );
      
      if (frontendService) {
        try {
          const cmd = frontendService.path === '.' 
            ? frontendService.startCommand 
            : `cd ${frontendService.path} && ${frontendService.startCommand}`;
          await provider.runCommand(`nohup ${cmd} > /tmp/${frontendService.name}.log 2>&1 &`);
          devServerStarted = true;
        } catch (e: any) {
          installErrors.push(`${frontendService.name} start: ${e.message}`);
        }
      }
      
      // Generate Procfile for reference
      if (analysis) {
        const procfile = generateProcfile(analysis);
        await provider.writeFile('Procfile.generated', procfile);
      }
      
      if (installErrors.length > 0) {
        devServerError = `Multi-service project: ${installErrors.join('; ')}`;
      } else {
        devServerError = `Multi-service project (${services.length} services). Primary frontend started on port ${frontendService?.port || 5173}.`;
      }
    } else if (projectInfo.type === 'unknown' && !projectInfo.hasPackageJson) {
      devServerError = 'Unknown project type with no package.json. Files imported but no dev server was started.';
    }

    // Store project analysis in global state for other routes to use
    if (projectInfo.analysis) {
      (global as any).projectAnalysis = projectInfo.analysis;
    }

    return NextResponse.json({
      success: true,
      writtenFiles,
      writtenTextFiles,
      skippedFiles,
      projectType: projectInfo.type,
      framework: projectInfo.framework,
      hasPackageJson: projectInfo.hasPackageJson,
      devServerStarted,
      devServerError,
      services: projectInfo.services?.map(s => ({
        name: s.name,
        type: s.type,
        port: s.port,
        path: s.path,
      })),
      complexity: projectInfo.analysis?.estimatedComplexity,
      message: devServerStarted 
        ? `Imported ${projectInfo.framework || 'project'}: ${writtenFiles} files. Dev server started.`
        : `Imported ${writtenFiles} files. ${devServerError || 'No dev server was started.'}`,
    });
  } catch (error: any) {
    console.error('[import-zip] Error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to import zip' },
      { status: 500 }
    );
  }
}
