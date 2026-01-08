# GitHub Integration Module

Complete GitHub import/export system for seamless repository management.

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    GITHUB INTEGRATION                           │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  ┌─────────────────┐    ┌─────────────────┐                    │
│  │  GitHubService  │───▶│  RepoImporter   │                    │
│  │  (API Client)   │    │  (Clone/Fetch)  │                    │
│  └────────┬────────┘    └────────┬────────┘                    │
│           │                      │                              │
│           │    ┌─────────────────┴─────────────────┐           │
│           │    │                                    │           │
│           ▼    ▼                                    ▼           │
│  ┌─────────────────┐    ┌─────────────────┐  ┌──────────────┐ │
│  │  RepoExporter   │    │  FolderScanner  │  │ProjectLoader │ │
│  │  (Push/Create)  │    │  (Local Files)  │  │  (Sandbox)   │ │
│  └─────────────────┘    └─────────────────┘  └──────────────┘ │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                      API ENDPOINTS                              │
├─────────────────────────────────────────────────────────────────┤
│  /api/github/auth         - OAuth & token validation            │
│  /api/github/repos        - List, search, create repos          │
│  /api/github/import       - Import repositories                 │
│  /api/github/export       - Export to GitHub                    │
│  /api/project/open        - Open projects from any source       │
│  /api/project/files       - Manage project files                │
│  /api/project/scan-folder - Scan local folders                  │
└─────────────────────────────────────────────────────────────────┘
```

## File Structure

```
lib/github/
├── index.ts              # Module exports
├── types.ts              # All type definitions (700+ lines)
├── github-service.ts     # GitHub API client (900+ lines)
├── repo-importer.ts      # Import from GitHub/URL/ZIP (600+ lines)
├── repo-exporter.ts      # Export to GitHub/ZIP/Local (700+ lines)
├── folder-scanner.ts     # Local folder scanning (500+ lines)
└── project-loader.ts     # Load projects into sandbox (400+ lines)

app/api/
├── github/
│   ├── auth/route.ts     # OAuth flow, token validation
│   ├── repos/route.ts    # Repository management
│   ├── import/route.ts   # Import operations
│   └── export/route.ts   # Export operations
└── project/
    ├── open/route.ts     # Open projects from any source
    ├── files/route.ts    # File operations
    └── scan-folder/route.ts # Local folder scanning
```

## Core Types

### Import Source Types

```typescript
type ImportSource = 
  | GitHubImportSource    // GitHub repository
  | UrlImportSource       // Direct URL to archive
  | ZipImportSource       // Base64 ZIP content
  | LocalFolderSource;    // Local filesystem path

interface GitHubImportSource {
  type: 'github';
  repository: string;     // 'owner/repo' or full URL
  branch?: string;        // Default: main/master
  subdirectory?: string;  // For monorepo imports
  token?: string;         // For private repos
}

interface ImportConfig {
  source: ImportSource;
  targetSandboxId?: string;
  options: {
    autoInstallDeps?: boolean;
    autoDetectType?: boolean;
    excludePatterns?: string[];
    maxFileSize?: number;
    maxTotalSize?: number;
  };
}
```

### Export Target Types

```typescript
type ExportTarget = 
  | GitHubExportTarget    // Push to GitHub
  | ZipExportTarget       // Download as ZIP
  | LocalFolderTarget;    // Save to local folder

interface GitHubExportTarget {
  type: 'github';
  repository: string;
  branch?: string;
  commitMessage: string;
  createIfNotExists?: boolean;
  createBranch?: boolean;
  token: string;
  newRepoSettings?: {
    private: boolean;
    description?: string;
    topics?: string[];
  };
}
```

### Project Detection

```typescript
type ProjectType = 
  | 'react' | 'nextjs' | 'vue' | 'nuxt' | 'svelte' | 'sveltekit'
  | 'astro' | 'remix' | 'angular' | 'solid' | 'qwik'
  | 'express' | 'nestjs' | 'fastify' | 'hono'
  | 'fastapi' | 'django' | 'flask'
  | 'rails' | 'laravel'
  | 'go' | 'rust'
  | 'static' | 'monorepo' | 'unknown';

interface DetectedProjectInfo {
  type: ProjectType;
  frameworks: FrameworkInfo[];
  packageManager: 'npm' | 'yarn' | 'pnpm' | 'bun' | 'pip' | 'poetry' | 'cargo' | 'go';
  entryPoint?: string;
  buildCommand?: string;
  startCommand?: string;
  outputDir?: string;
  envVars: string[];
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
  configFiles: string[];
  port?: number;
}
```

## API Usage

### Import GitHub Repository

```typescript
// POST /api/github/import
const response = await fetch('/api/github/import', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': 'Bearer YOUR_GITHUB_TOKEN'
  },
  body: JSON.stringify({
    source: {
      type: 'github',
      repository: 'vercel/next.js',
      branch: 'canary',
      subdirectory: 'examples/with-tailwindcss'
    },
    options: {
      autoInstallDeps: true,
      autoDetectType: true
    }
  })
});

// Response
{
  success: true,
  sandboxId: 'sandbox-abc123',
  stats: { totalFiles: 45, totalSize: 125000, importedFiles: 42 },
  projectInfo: {
    type: 'nextjs',
    packageManager: 'npm',
    frameworks: [{ name: 'nextjs', confidence: 0.95 }]
  },
  files: [...]
}
```

### Preview Repository Before Import

```typescript
// GET /api/github/import?repo=owner/repo&branch=main
const preview = await fetch('/api/github/import?repo=vercel/next.js&branch=canary', {
  headers: { 'Authorization': 'Bearer YOUR_TOKEN' }
});

// Response
{
  repository: {
    name: 'next.js',
    description: 'The React Framework',
    private: false,
    language: 'TypeScript',
    stars: 100000,
    defaultBranch: 'canary'
  },
  branches: [
    { name: 'canary', protected: true },
    { name: 'main', protected: true }
  ],
  preview: {
    fileCount: 5000,
    totalSize: 50000000,
    truncated: false
  }
}
```

### Export to GitHub

```typescript
// POST /api/github/export
const response = await fetch('/api/github/export', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': 'Bearer YOUR_GITHUB_TOKEN'
  },
  body: JSON.stringify({
    action: 'push',
    repository: 'myusername/my-project',
    branch: 'main',
    commitMessage: 'Update from Open Lovable',
    files: [
      { path: 'src/App.tsx', content: '...' },
      { path: 'package.json', content: '...' }
    ]
  })
});

// Response
{
  success: true,
  repository: 'myusername/my-project',
  branch: 'main',
  commitSha: 'abc123def456',
  commitUrl: 'https://github.com/myusername/my-project/commit/abc123def456'
}
```

### Create New Repository

```typescript
// POST /api/github/export
const response = await fetch('/api/github/export', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': 'Bearer YOUR_GITHUB_TOKEN'
  },
  body: JSON.stringify({
    action: 'create-repo',
    name: 'my-new-project',
    description: 'Created with Open Lovable',
    isPrivate: false,
    files: [
      { path: 'src/App.tsx', content: '...' },
      { path: 'package.json', content: '...' },
      { path: 'README.md', content: '# My Project\nCreated with Open Lovable' }
    ]
  })
});
```

### Fork and Push

```typescript
// POST /api/github/export
const response = await fetch('/api/github/export', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': 'Bearer YOUR_TOKEN'
  },
  body: JSON.stringify({
    action: 'fork-and-push',
    sourceRepo: 'facebook/react',
    newName: 'my-react-fork',
    commitMessage: 'My customizations',
    files: [
      { path: 'src/custom.ts', content: '...' }
    ]
  })
});
```

### Create Pull Request

```typescript
// POST /api/github/export
const response = await fetch('/api/github/export', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': 'Bearer YOUR_TOKEN'
  },
  body: JSON.stringify({
    action: 'create-pr',
    targetRepo: 'facebook/react',
    sourceBranch: 'my-feature',
    sourceRepo: 'myusername/my-react-fork',
    title: 'Add awesome feature',
    body: 'This PR adds...',
    targetBranch: 'main'
  })
});
```

### Open Project from Various Sources

```typescript
// POST /api/project/open
const response = await fetch('/api/project/open', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    action: 'load-from-github',
    repository: 'owner/repo',
    branch: 'main',
    token: 'YOUR_TOKEN',
    options: {
      autoInstallDeps: true,
      autoStart: true,
      envVars: {
        DATABASE_URL: 'postgresql://...',
        API_KEY: '...'
      }
    }
  })
});

// Response
{
  success: true,
  sandboxId: 'sandbox-xyz789',
  sandboxUrl: 'https://sandbox-xyz789.e2b.dev',
  devServerUrl: 'https://sandbox-xyz789-3000.e2b.dev',
  projectInfo: { type: 'react', packageManager: 'pnpm' }
}
```

### Scan Local Folder

```typescript
// POST /api/project/scan-folder
const response = await fetch('/api/project/scan-folder', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    action: 'scan',
    path: 'C:\\Projects\\my-app',
    options: {
      maxDepth: 10,
      includeHidden: false,
      exclude: ['node_modules', '.git'],
      readContent: true
    }
  })
});

// Response
{
  root: 'C:\\Projects\\my-app',
  totalFiles: 150,
  totalDirs: 25,
  totalSize: 2500000,
  tree: { name: 'my-app', type: 'directory', children: [...] },
  files: [
    { path: 'src/App.tsx', content: '...', size: 1500 },
    ...
  ],
  duration: 450
}
```

### Manage Project Files

```typescript
// POST /api/project/files
// Write single file
await fetch('/api/project/files', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    action: 'write',
    sandboxId: 'sandbox-abc123',
    path: 'src/components/NewComponent.tsx',
    content: 'export const NewComponent = () => <div>Hello</div>;'
  })
});

// Write multiple files
await fetch('/api/project/files', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    action: 'write-multiple',
    sandboxId: 'sandbox-abc123',
    files: [
      { path: 'src/a.tsx', content: '...' },
      { path: 'src/b.tsx', content: '...' }
    ]
  })
});

// Delete file
await fetch('/api/project/files', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    action: 'delete',
    sandboxId: 'sandbox-abc123',
    path: 'src/old-file.tsx'
  })
});

// Rename/move file
await fetch('/api/project/files', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    action: 'rename',
    sandboxId: 'sandbox-abc123',
    path: 'src/old-name.tsx',
    newPath: 'src/components/new-name.tsx'
  })
});
```

## Service Classes

### GitHubService

```typescript
import { GitHubService } from '@/lib/github';

const github = new GitHubService('YOUR_TOKEN');

// User operations
const user = await github.getCurrentUser();
const orgs = await github.getUserOrganizations();

// Repository operations
const repos = await github.listUserRepos({ type: 'all', sort: 'updated' });
const repo = await github.getRepository('owner', 'repo');
const newRepo = await github.createRepository({ name: 'my-repo', private: false });
const fork = await github.forkRepository('owner', 'repo');
const search = await github.searchRepositories('react framework');

// Branch operations
const branches = await github.listBranches('owner', 'repo');
await github.createBranch('owner', 'repo', 'feature-branch', 'main-sha');

// File operations
const contents = await github.getContents('owner', 'repo', 'src/App.tsx');
const raw = await github.getRawContent('owner', 'repo', 'README.md');
const blob = await github.getBlob('owner', 'repo', 'sha');

// Commit operations
const tree = await github.getTree('owner', 'repo', 'sha', true);
const commit = await github.createCommit('owner', 'repo', 'message', 'tree-sha', ['parent-sha']);
await github.updateRef('owner', 'repo', 'heads/main', 'new-sha');

// Archive
const archive = await github.downloadArchive('owner', 'repo', 'zipball', 'main');
```

### RepoImporter

```typescript
import { RepoImporter } from '@/lib/github';

const importer = new RepoImporter('YOUR_TOKEN');

// Progress tracking
importer.onProgress((update) => {
  console.log(`${update.phase}: ${update.message} (${update.percentage}%)`);
});

// Import from GitHub
const result = await importer.import({
  source: {
    type: 'github',
    repository: 'owner/repo',
    branch: 'main',
    subdirectory: 'packages/app'
  },
  options: {
    autoInstallDeps: true,
    excludePatterns: ['*.test.ts', '__tests__/**']
  }
});
```

### RepoExporter

```typescript
import { RepoExporter } from '@/lib/github';

const exporter = new RepoExporter('YOUR_TOKEN');

// Export files to GitHub
const files = new Map<string, string>();
files.set('src/App.tsx', 'export default function App() {}');
files.set('package.json', JSON.stringify({ name: 'my-app' }));

const result = await exporter.export({
  target: {
    type: 'github',
    repository: 'owner/repo',
    branch: 'main',
    commitMessage: 'Update from Open Lovable',
    token: 'YOUR_TOKEN'
  },
  sourceSandboxId: 'sandbox-123',
  options: {
    excludePatterns: ['node_modules/**', '.env']
  }
}, files);

// Sync bidirectionally
const syncResult = await exporter.sync({
  sandboxId: 'sandbox-123',
  repository: 'owner/repo',
  branch: 'main',
  token: 'YOUR_TOKEN',
  direction: 'both',
  conflictStrategy: 'local'
}, localFiles);
```

### ProjectLoader

```typescript
import { ProjectLoader } from '@/lib/github';

const loader = new ProjectLoader('e2b'); // or 'vercel'

// Load from import result
const loadResult = await loader.load({
  importResult, // From RepoImporter
  autoInstallDeps: true,
  autoStart: true,
  envVars: {
    DATABASE_URL: 'postgresql://localhost/db'
  }
});

// Load files directly
const directLoad = await loader.loadFromFiles(
  'sandbox-123',
  [
    { path: 'src/App.tsx', content: '...' },
    { path: 'package.json', content: '...' }
  ],
  { type: 'react', packageManager: 'npm' }
);

// Reload project
await loader.reload('sandbox-123');
```

## Workflow Examples

### Complete GitHub → Edit → GitHub Workflow

```typescript
// 1. Import from GitHub
const importResult = await fetch('/api/github/import', {
  method: 'POST',
  headers: { 
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  },
  body: JSON.stringify({
    source: { type: 'github', repository: 'myorg/myproject' },
    options: { autoInstallDeps: true }
  })
}).then(r => r.json());

// 2. Load into sandbox with dev server
const loadResult = await fetch('/api/project/open', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    action: 'load-files',
    sandboxId: importResult.sandboxId,
    files: importResult.files
  })
}).then(r => r.json());

// 3. Edit files with AI
const aiEdits = await fetch('/api/generate-ai-code-stream', {
  method: 'POST',
  body: JSON.stringify({
    sandboxId: importResult.sandboxId,
    prompt: 'Add a dark mode toggle to the header'
  })
});

// 4. Export back to GitHub
const exportResult = await fetch('/api/github/export', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  },
  body: JSON.stringify({
    action: 'push',
    repository: 'myorg/myproject',
    branch: 'feature/dark-mode',
    commitMessage: 'Add dark mode toggle',
    files: modifiedFiles
  })
}).then(r => r.json());

// 5. Create PR
const prResult = await fetch('/api/github/export', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  },
  body: JSON.stringify({
    action: 'create-pr',
    targetRepo: 'myorg/myproject',
    sourceBranch: 'feature/dark-mode',
    title: 'Add dark mode toggle',
    body: 'This PR adds a dark mode toggle to the header component.'
  })
}).then(r => r.json());
```

### Local Folder → Edit → GitHub

```typescript
// 1. Scan local folder
const scanResult = await fetch('/api/project/scan-folder', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    action: 'scan',
    path: 'C:\\Projects\\my-app',
    options: { readContent: true }
  })
}).then(r => r.json());

// 2. Load into sandbox
const loadResult = await fetch('/api/project/open', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    action: 'load-files',
    files: scanResult.files,
    projectInfo: scanResult.projectInfo
  })
}).then(r => r.json());

// 3. Make edits...

// 4. Create new GitHub repo and push
const createResult = await fetch('/api/github/export', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  },
  body: JSON.stringify({
    action: 'create-repo',
    name: 'my-app',
    description: 'My awesome app',
    isPrivate: false,
    files: modifiedFiles
  })
}).then(r => r.json());
```

## Error Handling

```typescript
try {
  const result = await fetch('/api/github/import', { ... });
  const data = await result.json();
  
  if (!result.ok) {
    // API error
    console.error('API Error:', data.error);
    return;
  }
  
  if (!data.success) {
    // Operation failed
    console.error('Import failed:', data.errors);
    console.warn('Warnings:', data.warnings);
    return;
  }
  
  // Success
  console.log('Imported to sandbox:', data.sandboxId);
} catch (error) {
  // Network or parsing error
  console.error('Request failed:', error);
}
```

## Rate Limiting

GitHub API has rate limits:
- **Authenticated**: 5,000 requests/hour
- **Unauthenticated**: 60 requests/hour

The `GitHubService` tracks rate limits:

```typescript
const github = new GitHubService(token);

// After any request, check rate limit
const rateLimit = github.getCachedRateLimit();
console.log(`${rateLimit.remaining}/${rateLimit.limit} requests remaining`);
console.log(`Resets at: ${new Date(rateLimit.reset * 1000)}`);

// Or fetch fresh rate limit info
const freshLimit = await github.getRateLimit();
```

## Environment Variables

Add these to your `.env.local`:

```env
# GitHub OAuth App
GITHUB_CLIENT_ID=your_client_id
GITHUB_CLIENT_SECRET=your_client_secret

# Optional: GitHub Personal Access Token (for server-side operations)
GITHUB_TOKEN=ghp_xxxxx

# Optional: GitHub App credentials
GITHUB_APP_ID=123456
GITHUB_PRIVATE_KEY="-----BEGIN RSA PRIVATE KEY-----\n...\n-----END RSA PRIVATE KEY-----"
```

## Security Considerations

1. **Token Storage**: Never store GitHub tokens in client-side code or localStorage
2. **OAuth Scopes**: Request minimum required scopes (repo, read:user)
3. **Rate Limiting**: Implement proper rate limit handling and backoff
4. **Private Repos**: Always validate user has access before importing
5. **File Size Limits**: Enforce maximum file/total size limits
6. **Path Validation**: Sanitize file paths to prevent directory traversal
