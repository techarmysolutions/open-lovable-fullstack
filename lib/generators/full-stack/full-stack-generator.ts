/**
 * FullStackGenerator Core Class
 * Orchestrates the generation of complete full-stack applications
 */

import type {
  FullStackConfig,
  GeneratorResult,
  GeneratedFile,
  ServiceDefinition,
} from './types';
import { SchemaGenerator } from './schema-generator';
import { NginxGenerator } from './nginx-generator';
import { DockerComposeGenerator } from './docker-compose-generator';
import { FastAPIGenerator } from './fastapi-generator';

/**
 * Main generator class that orchestrates full-stack app generation
 */
export class FullStackGenerator {
  private config: FullStackConfig;
  private files: GeneratedFile[] = [];
  private errors: string[] = [];
  private warnings: string[] = [];

  constructor(config: FullStackConfig) {
    this.config = config;
    this.validateConfig();
  }

  /**
   * Validate the configuration before generation
   */
  private validateConfig(): void {
    if (!this.config.projectName) {
      this.errors.push('Project name is required');
    }

    if (!this.config.frontend?.framework) {
      this.errors.push('Frontend framework is required');
    }

    if (!this.config.backend?.framework) {
      this.errors.push('Backend framework is required');
    }

    if (!this.config.database?.type) {
      this.errors.push('Database type is required');
    }

    if (!this.config.database?.schema?.models?.length) {
      this.warnings.push('No database models defined - generating with example schema');
    }

    // Validate model names
    this.config.database?.schema?.models?.forEach((model) => {
      if (!/^[A-Z][a-zA-Z0-9]*$/.test(model.name)) {
        this.warnings.push(
          `Model name "${model.name}" should be PascalCase`
        );
      }
    });
  }

  /**
   * Generate the complete full-stack application
   */
  async generate(): Promise<GeneratorResult> {
    if (this.errors.length > 0) {
      return {
        success: false,
        files: [],
        errors: this.errors,
        warnings: this.warnings,
        summary: { totalFiles: 0, frontend: 0, backend: 0, config: 0, documentation: 0 },
      };
    }

    try {
      // Generate project structure
      await this.generateProjectStructure();

      // Generate frontend
      await this.generateFrontend();

      // Generate backend based on framework
      await this.generateBackend();

      // Generate database schemas and migrations
      await this.generateDatabase();

      // Generate Docker configuration
      await this.generateDocker();

      // Generate documentation
      await this.generateDocumentation();

      // Generate CI/CD if enabled
      if (this.config.features?.ci) {
        await this.generateCICD();
      }

      return this.buildResult();
    } catch (error) {
      this.errors.push(`Generation failed: ${error instanceof Error ? error.message : String(error)}`);
      return this.buildResult();
    }
  }

  /**
   * Build the final result object
   */
  private buildResult(): GeneratorResult {
    const summary = {
      totalFiles: this.files.length,
      frontend: this.files.filter((f) => f.path.startsWith('frontend/')).length,
      backend: this.files.filter((f) => f.path.startsWith('backend/')).length,
      config: this.files.filter((f) => 
        f.path.includes('docker') || 
        f.path.includes('nginx') || 
        f.path.endsWith('.yml') || 
        f.path.endsWith('.yaml')
      ).length,
      documentation: this.files.filter((f) => 
        f.path.endsWith('.md') || f.path.includes('docs/')
      ).length,
    };

    return {
      success: this.errors.length === 0,
      files: this.files,
      errors: this.errors.length > 0 ? this.errors : undefined,
      warnings: this.warnings.length > 0 ? this.warnings : undefined,
      summary,
    };
  }

  /**
   * Add a generated file to the output
   */
  private addFile(path: string, content: string, description?: string): void {
    this.files.push({ path, content, description });
  }

  /**
   * Generate root project structure
   */
  private async generateProjectStructure(): Promise<void> {
    // Root package.json for monorepo management
    const rootPackageJson = {
      name: this.config.projectName,
      version: '1.0.0',
      private: true,
      description: this.config.description || `${this.config.projectName} full-stack application`,
      scripts: {
        'dev': 'docker-compose up -d && docker-compose logs -f',
        'dev:frontend': 'cd frontend && npm run dev',
        'dev:backend': 'cd backend && npm run dev',
        'build': 'docker-compose build',
        'start': 'docker-compose up -d',
        'stop': 'docker-compose down',
        'logs': 'docker-compose logs -f',
        'clean': 'docker-compose down -v --rmi local',
        'test': 'npm run test:frontend && npm run test:backend',
        'test:frontend': 'cd frontend && npm test',
        'test:backend': 'cd backend && npm test',
        'lint': 'npm run lint:frontend && npm run lint:backend',
        'lint:frontend': 'cd frontend && npm run lint',
        'lint:backend': 'cd backend && npm run lint',
        'db:migrate': 'cd backend && npm run migrate',
        'db:seed': 'cd backend && npm run seed',
      },
      engines: {
        node: '>=18.0.0',
      },
    };

    this.addFile('package.json', JSON.stringify(rootPackageJson, null, 2), 'Root package.json for monorepo');

    // Root .gitignore
    const gitignore = `# Dependencies
node_modules/
__pycache__/
*.pyc
.venv/
venv/

# Build outputs
dist/
build/
.next/
*.egg-info/

# Environment
.env
.env.local
.env.*.local
!.env.example

# IDE
.vscode/
.idea/
*.swp
*.swo

# OS
.DS_Store
Thumbs.db

# Docker
.docker/

# Logs
logs/
*.log
npm-debug.log*

# Testing
coverage/
.pytest_cache/
.coverage
htmlcov/

# Database
*.sqlite
*.db
`;

    this.addFile('.gitignore', gitignore, 'Git ignore configuration');

    // Environment example file
    const envExample = this.generateEnvExample();
    this.addFile('.env.example', envExample, 'Environment variables template');
  }

  /**
   * Generate environment example file
   */
  private generateEnvExample(): string {
    const lines: string[] = [
      '# Application',
      `APP_NAME=${this.config.projectName}`,
      'NODE_ENV=development',
      '',
      '# Frontend',
      'VITE_API_URL=http://localhost:8000',
      '',
      '# Backend',
      'BACKEND_PORT=8000',
      'SECRET_KEY=your-secret-key-change-in-production',
      'CORS_ORIGINS=http://localhost:5173,http://localhost:3000',
      '',
    ];

    // Database config based on type
    switch (this.config.database.type) {
      case 'postgres':
      case 'supabase':
        lines.push(
          '# PostgreSQL',
          'POSTGRES_HOST=localhost',
          'POSTGRES_PORT=5432',
          'POSTGRES_USER=postgres',
          'POSTGRES_PASSWORD=postgres',
          `POSTGRES_DB=${this.config.projectName.toLowerCase().replace(/-/g, '_')}`,
          'DATABASE_URL=postgresql://postgres:postgres@localhost:5432/${POSTGRES_DB}',
          ''
        );
        break;
      case 'mysql':
        lines.push(
          '# MySQL',
          'MYSQL_HOST=localhost',
          'MYSQL_PORT=3306',
          'MYSQL_USER=root',
          'MYSQL_PASSWORD=mysql',
          `MYSQL_DATABASE=${this.config.projectName.toLowerCase().replace(/-/g, '_')}`,
          'DATABASE_URL=mysql://root:mysql@localhost:3306/${MYSQL_DATABASE}',
          ''
        );
        break;
      case 'mongodb':
        lines.push(
          '# MongoDB',
          'MONGODB_HOST=localhost',
          'MONGODB_PORT=27017',
          `MONGODB_DATABASE=${this.config.projectName.toLowerCase().replace(/-/g, '_')}`,
          'DATABASE_URL=mongodb://localhost:27017/${MONGODB_DATABASE}',
          ''
        );
        break;
    }

    // Auth config
    if (this.config.auth) {
      lines.push('# Authentication');
      if (this.config.auth.method === 'jwt') {
        lines.push(
          'JWT_SECRET=your-jwt-secret-change-in-production',
          'JWT_EXPIRES_IN=7d',
          ''
        );
      }
      if (this.config.auth.providers?.includes('google')) {
        lines.push(
          'GOOGLE_CLIENT_ID=',
          'GOOGLE_CLIENT_SECRET=',
          ''
        );
      }
      if (this.config.auth.providers?.includes('github')) {
        lines.push(
          'GITHUB_CLIENT_ID=',
          'GITHUB_CLIENT_SECRET=',
          ''
        );
      }
    }

    return lines.join('\n');
  }

  /**
   * Generate frontend application
   */
  private async generateFrontend(): Promise<void> {
    const { framework, styling, stateManagement } = this.config.frontend;

    // Generate package.json for frontend
    const frontendPackage = this.generateFrontendPackageJson();
    this.addFile('frontend/package.json', JSON.stringify(frontendPackage, null, 2));

    // Generate frontend config files based on framework
    switch (framework) {
      case 'react-vite':
        await this.generateViteReactFrontend();
        break;
      case 'nextjs':
        await this.generateNextJSFrontend();
        break;
      default:
        this.warnings.push(`Frontend framework ${framework} not fully implemented yet`);
    }

    // Generate TypeScript config
    const tsConfig = {
      compilerOptions: {
        target: 'ES2020',
        useDefineForClassFields: true,
        lib: ['ES2020', 'DOM', 'DOM.Iterable'],
        module: 'ESNext',
        skipLibCheck: true,
        moduleResolution: 'bundler',
        allowImportingTsExtensions: true,
        resolveJsonModule: true,
        isolatedModules: true,
        noEmit: true,
        jsx: 'react-jsx',
        strict: true,
        noUnusedLocals: true,
        noUnusedParameters: true,
        noFallthroughCasesInSwitch: true,
        baseUrl: '.',
        paths: {
          '@/*': ['src/*'],
        },
      },
      include: ['src'],
      references: [{ path: './tsconfig.node.json' }],
    };
    this.addFile('frontend/tsconfig.json', JSON.stringify(tsConfig, null, 2));

    // Generate API client for backend communication
    await this.generateAPIClient();
  }

  /**
   * Generate frontend package.json
   */
  private generateFrontendPackageJson(): Record<string, unknown> {
    const { framework, styling, stateManagement } = this.config.frontend;
    
    const deps: Record<string, string> = {
      'react': '^18.3.1',
      'react-dom': '^18.3.1',
      'react-router-dom': '^6.26.0',
      'axios': '^1.7.2',
    };

    const devDeps: Record<string, string> = {
      '@types/react': '^18.3.3',
      '@types/react-dom': '^18.3.0',
      '@vitejs/plugin-react': '^4.3.1',
      'typescript': '^5.5.3',
      'vite': '^5.4.0',
    };

    // Add styling dependencies
    if (styling === 'tailwind' || styling === 'shadcn') {
      devDeps['tailwindcss'] = '^3.4.1';
      devDeps['postcss'] = '^8.4.35';
      devDeps['autoprefixer'] = '^10.4.17';
    }

    if (styling === 'shadcn') {
      deps['@radix-ui/react-slot'] = '^1.0.2';
      deps['class-variance-authority'] = '^0.7.0';
      deps['clsx'] = '^2.1.0';
      deps['tailwind-merge'] = '^2.2.1';
      deps['lucide-react'] = '^0.363.0';
    }

    // Add state management
    if (stateManagement === 'zustand') {
      deps['zustand'] = '^4.5.2';
    } else if (stateManagement === 'tanstack-query') {
      deps['@tanstack/react-query'] = '^5.45.0';
    } else if (stateManagement === 'jotai') {
      deps['jotai'] = '^2.8.0';
    }

    return {
      name: `${this.config.projectName}-frontend`,
      private: true,
      version: '0.0.0',
      type: 'module',
      scripts: {
        'dev': 'vite',
        'build': 'tsc && vite build',
        'lint': 'eslint . --ext ts,tsx --report-unused-disable-directives --max-warnings 0',
        'preview': 'vite preview',
        'test': 'vitest',
      },
      dependencies: deps,
      devDependencies: devDeps,
    };
  }

  /**
   * Generate Vite + React frontend
   */
  private async generateViteReactFrontend(): Promise<void> {
    // Vite config
    const viteConfig = `import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
})
`;
    this.addFile('frontend/vite.config.ts', viteConfig);

    // Main entry point
    const mainTsx = `import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
)
`;
    this.addFile('frontend/src/main.tsx', mainTsx);

    // App component with routing
    const appTsx = `import { Routes, Route } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import Layout from './components/Layout'
import HomePage from './pages/HomePage'
import NotFoundPage from './pages/NotFoundPage'

const queryClient = new QueryClient()

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Layout>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Layout>
    </QueryClientProvider>
  )
}

export default App
`;
    this.addFile('frontend/src/App.tsx', appTsx);

    // Layout component
    const layoutTsx = `import { ReactNode } from 'react'

interface LayoutProps {
  children: ReactNode
}

export default function Layout({ children }: LayoutProps) {
  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white shadow-sm">
        <div className="max-w-7xl mx-auto px-4 py-4">
          <h1 className="text-xl font-semibold text-gray-900">
            ${this.config.projectName}
          </h1>
        </div>
      </header>
      <main className="max-w-7xl mx-auto px-4 py-8">
        {children}
      </main>
    </div>
  )
}
`;
    this.addFile('frontend/src/components/Layout.tsx', layoutTsx);

    // Home page
    const homePage = `export default function HomePage() {
  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold text-gray-900">
        Welcome to ${this.config.projectName}
      </h2>
      <p className="text-gray-600">
        Your full-stack application is ready. Start building amazing things!
      </p>
    </div>
  )
}
`;
    this.addFile('frontend/src/pages/HomePage.tsx', homePage);

    // 404 page
    const notFoundPage = `import { Link } from 'react-router-dom'

export default function NotFoundPage() {
  return (
    <div className="text-center py-16">
      <h2 className="text-4xl font-bold text-gray-900 mb-4">404</h2>
      <p className="text-gray-600 mb-6">Page not found</p>
      <Link 
        to="/" 
        className="text-blue-600 hover:text-blue-800 underline"
      >
        Go back home
      </Link>
    </div>
  )
}
`;
    this.addFile('frontend/src/pages/NotFoundPage.tsx', notFoundPage);

    // Index CSS with Tailwind
    if (this.config.frontend.styling === 'tailwind' || this.config.frontend.styling === 'shadcn') {
      const indexCss = `@tailwind base;
@tailwind components;
@tailwind utilities;
`;
      this.addFile('frontend/src/index.css', indexCss);

      // Tailwind config
      const tailwindConfig = `/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {},
  },
  plugins: [],
}
`;
      this.addFile('frontend/tailwind.config.js', tailwindConfig);

      // PostCSS config
      const postcssConfig = `export default {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
}
`;
      this.addFile('frontend/postcss.config.js', postcssConfig);
    }

    // Index HTML
    const indexHtml = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/svg+xml" href="/vite.svg" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${this.config.projectName}</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`;
    this.addFile('frontend/index.html', indexHtml);
  }

  /**
   * Generate Next.js frontend (stub)
   */
  private async generateNextJSFrontend(): Promise<void> {
    this.warnings.push('Next.js frontend generation is a stub - implement fully as needed');
  }

  /**
   * Generate API client for frontend
   */
  private async generateAPIClient(): Promise<void> {
    const apiClient = `import axios from 'axios'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

export const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
})

// Request interceptor to add auth token
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token')
  if (token) {
    config.headers.Authorization = \`Bearer \${token}\`
  }
  return config
})

// Response interceptor for error handling
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('token')
      window.location.href = '/login'
    }
    return Promise.reject(error)
  }
)

export default api
`;
    this.addFile('frontend/src/lib/api.ts', apiClient);

    // Generate API hooks for each model
    const models = this.config.database.schema.models;
    for (const model of models) {
      const hookContent = this.generateModelHook(model.name);
      this.addFile(
        `frontend/src/hooks/use${model.name}.ts`,
        hookContent
      );
    }
  }

  /**
   * Generate React Query hook for a model
   */
  private generateModelHook(modelName: string): string {
    const lowerName = modelName.toLowerCase();
    const pluralName = lowerName + 's';

    return `import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import api from '@/lib/api'

export interface ${modelName} {
  id: string
  // TODO: Add model fields
  created_at: string
  updated_at: string
}

export interface Create${modelName}Input {
  // TODO: Add input fields
}

export interface Update${modelName}Input {
  // TODO: Add input fields
}

// Fetch all ${pluralName}
export function use${modelName}s() {
  return useQuery({
    queryKey: ['${pluralName}'],
    queryFn: async () => {
      const { data } = await api.get<${modelName}[]>('/api/${pluralName}')
      return data
    },
  })
}

// Fetch single ${lowerName}
export function use${modelName}(id: string) {
  return useQuery({
    queryKey: ['${pluralName}', id],
    queryFn: async () => {
      const { data } = await api.get<${modelName}>(\`/api/${pluralName}/\${id}\`)
      return data
    },
    enabled: !!id,
  })
}

// Create ${lowerName}
export function useCreate${modelName}() {
  const queryClient = useQueryClient()
  
  return useMutation({
    mutationFn: async (input: Create${modelName}Input) => {
      const { data } = await api.post<${modelName}>('/api/${pluralName}', input)
      return data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['${pluralName}'] })
    },
  })
}

// Update ${lowerName}
export function useUpdate${modelName}() {
  const queryClient = useQueryClient()
  
  return useMutation({
    mutationFn: async ({ id, ...input }: Update${modelName}Input & { id: string }) => {
      const { data } = await api.put<${modelName}>(\`/api/${pluralName}/\${id}\`, input)
      return data
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['${pluralName}'] })
      queryClient.invalidateQueries({ queryKey: ['${pluralName}', data.id] })
    },
  })
}

// Delete ${lowerName}
export function useDelete${modelName}() {
  const queryClient = useQueryClient()
  
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(\`/api/${pluralName}/\${id}\`)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['${pluralName}'] })
    },
  })
}
`;
  }

  /**
   * Generate backend application
   */
  private async generateBackend(): Promise<void> {
    const { framework } = this.config.backend;

    switch (framework) {
      case 'fastapi':
        const fastApiGen = new FastAPIGenerator(this.config);
        const fastApiFiles = fastApiGen.generate();
        fastApiFiles.forEach((f: GeneratedFile) => this.files.push(f));
        break;
      case 'express':
        await this.generateExpressBackend();
        break;
      default:
        this.warnings.push(`Backend framework ${framework} not fully implemented yet`);
    }
  }

  /**
   * Generate Express.js backend (stub)
   */
  private async generateExpressBackend(): Promise<void> {
    this.warnings.push('Express backend generation is a stub - implement fully as needed');
  }

  /**
   * Generate database schemas and migrations
   */
  private async generateDatabase(): Promise<void> {
    const schemaGen = new SchemaGenerator(this.config.database);
    const schemaFiles = schemaGen.generate();
    schemaFiles.forEach((f: GeneratedFile) => {
      // Prefix with backend/ for organization
      this.files.push({
        ...f,
        path: `backend/${f.path}`,
      });
    });
  }

  /**
   * Generate Docker configuration
   */
  private async generateDocker(): Promise<void> {
    // Get services definition
    const services = this.getServiceDefinitions();

    // Generate docker-compose.yml
    const dockerGen = new DockerComposeGenerator(this.config, services);
    const composeContent = dockerGen.generate();
    this.addFile('docker-compose.yml', composeContent, 'Docker Compose configuration');

    // Generate NGINX config if we have multiple services
    if (services.length > 1) {
      const nginxGen = new NginxGenerator(this.config, services);
      const nginxFiles = nginxGen.generate();
      nginxFiles.forEach((f: GeneratedFile) => this.files.push(f));
    }

    // Generate Dockerfiles
    await this.generateDockerfiles();
  }

  /**
   * Get service definitions based on config
   */
  private getServiceDefinitions(): ServiceDefinition[] {
    const services: ServiceDefinition[] = [];

    // Frontend service
    services.push({
      name: 'frontend',
      type: 'frontend',
      framework: this.config.frontend.framework,
      port: 5173,
      healthCheck: '/',
    });

    // Backend service
    services.push({
      name: 'backend',
      type: 'backend',
      framework: this.config.backend.framework,
      port: 8000,
      healthCheck: '/health',
      dependencies: ['db'],
    });

    // Database service
    services.push({
      name: 'db',
      type: 'database',
      framework: this.config.database.type,
      port: this.getDatabasePort(),
    });

    return services;
  }

  /**
   * Get database port based on type
   */
  private getDatabasePort(): number {
    switch (this.config.database.type) {
      case 'postgres':
      case 'supabase':
        return 5432;
      case 'mysql':
        return 3306;
      case 'mongodb':
        return 27017;
      default:
        return 5432;
    }
  }

  /**
   * Generate Dockerfiles for each service
   */
  private async generateDockerfiles(): Promise<void> {
    // Frontend Dockerfile
    const frontendDockerfile = `# Frontend Dockerfile
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package files
COPY package*.json ./
RUN npm ci

# Copy source and build
COPY . .
RUN npm run build

# Production stage
FROM nginx:alpine AS production

# Copy built assets
COPY --from=builder /app/dist /usr/share/nginx/html

# Copy nginx config
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
`;
    this.addFile('frontend/Dockerfile', frontendDockerfile);

    // Frontend nginx config for serving SPA
    const frontendNginx = `server {
    listen 80;
    server_name localhost;
    root /usr/share/nginx/html;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /api {
        proxy_pass http://backend:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
`;
    this.addFile('frontend/nginx.conf', frontendNginx);

    // Backend Dockerfile based on framework
    if (this.config.backend.framework === 'fastapi') {
      const backendDockerfile = `# Backend Dockerfile
FROM python:3.12-slim

WORKDIR /app

# Install dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application
COPY . .

# Run with uvicorn
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
`;
      this.addFile('backend/Dockerfile', backendDockerfile);
    } else {
      const backendDockerfile = `# Backend Dockerfile
FROM node:20-alpine

WORKDIR /app

# Copy package files
COPY package*.json ./
RUN npm ci --only=production

# Copy application
COPY . .

EXPOSE 8000
CMD ["node", "dist/index.js"]
`;
      this.addFile('backend/Dockerfile', backendDockerfile);
    }
  }

  /**
   * Generate documentation
   */
  private async generateDocumentation(): Promise<void> {
    const readme = this.generateReadme();
    this.addFile('README.md', readme, 'Project documentation');

    // API documentation
    if (this.config.features?.swagger) {
      const apiDocs = this.generateAPIDocs();
      this.addFile('docs/API.md', apiDocs, 'API documentation');
    }

    // Development guide
    const devGuide = this.generateDevGuide();
    this.addFile('docs/DEVELOPMENT.md', devGuide, 'Development guide');
  }

  /**
   * Generate README.md
   */
  private generateReadme(): string {
    return `# ${this.config.projectName}

${this.config.description || 'A full-stack application generated with Open Lovable'}

## Tech Stack

### Frontend
- **Framework**: ${this.config.frontend.framework}
- **Styling**: ${this.config.frontend.styling || 'CSS'}
- **State Management**: ${this.config.frontend.stateManagement || 'React Context'}

### Backend
- **Framework**: ${this.config.backend.framework}
- **API Style**: ${this.config.backend.apiStyle || 'REST'}
- **Database**: ${this.config.database.type}

## Quick Start

### Prerequisites
- Docker and Docker Compose
- Node.js >= 18 (for local development)
${this.config.backend.framework === 'fastapi' ? '- Python >= 3.11 (for local development)' : ''}

### Development with Docker

\`\`\`bash
# Clone the repository
git clone <repository-url>
cd ${this.config.projectName}

# Copy environment variables
cp .env.example .env

# Start all services
docker-compose up -d

# View logs
docker-compose logs -f
\`\`\`

### Local Development

#### Frontend
\`\`\`bash
cd frontend
npm install
npm run dev
\`\`\`

#### Backend
\`\`\`bash
cd backend
${this.config.backend.framework === 'fastapi' 
  ? `python -m venv venv
source venv/bin/activate  # or venv\\Scripts\\activate on Windows
pip install -r requirements.txt
uvicorn app.main:app --reload`
  : `npm install
npm run dev`}
\`\`\`

## Project Structure

\`\`\`
${this.config.projectName}/
├── frontend/           # Frontend application
│   ├── src/
│   │   ├── components/ # React components
│   │   ├── hooks/      # Custom hooks
│   │   ├── lib/        # Utilities
│   │   └── pages/      # Page components
│   └── ...
├── backend/            # Backend API
│   ├── app/
│   │   ├── api/        # API routes
│   │   ├── models/     # Database models
│   │   └── schemas/    # Pydantic schemas
│   └── ...
├── docker-compose.yml  # Docker orchestration
└── README.md
\`\`\`

## API Documentation

${this.config.features?.swagger 
  ? 'API documentation is available at `http://localhost:8000/docs` when running the backend.'
  : 'See `docs/API.md` for API documentation.'}

## License

MIT
`;
  }

  /**
   * Generate API documentation
   */
  private generateAPIDocs(): string {
    const models = this.config.database.schema.models;
    let docs = `# API Documentation

## Base URL
\`http://localhost:8000/api\`

## Authentication
${this.config.auth 
  ? `This API uses ${this.config.auth.method} authentication. Include the token in the Authorization header:
\`\`\`
Authorization: Bearer <token>
\`\`\``
  : 'No authentication configured.'}

## Endpoints

`;

    for (const model of models) {
      const plural = model.name.toLowerCase() + 's';
      docs += `### ${model.name}

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | \`/${plural}\` | List all ${plural} |
| GET | \`/${plural}/{id}\` | Get a single ${model.name.toLowerCase()} |
| POST | \`/${plural}\` | Create a new ${model.name.toLowerCase()} |
| PUT | \`/${plural}/{id}\` | Update a ${model.name.toLowerCase()} |
| DELETE | \`/${plural}/{id}\` | Delete a ${model.name.toLowerCase()} |

`;
    }

    return docs;
  }

  /**
   * Generate development guide
   */
  private generateDevGuide(): string {
    return `# Development Guide

## Environment Setup

1. Copy \`.env.example\` to \`.env\`
2. Update environment variables as needed
3. Start the development environment

## Code Style

- Frontend: ESLint + Prettier
- Backend: ${this.config.backend.framework === 'fastapi' ? 'Black + Ruff' : 'ESLint + Prettier'}

## Testing

### Frontend Tests
\`\`\`bash
cd frontend && npm test
\`\`\`

### Backend Tests
\`\`\`bash
cd backend && ${this.config.backend.framework === 'fastapi' ? 'pytest' : 'npm test'}
\`\`\`

## Database Migrations

${this.config.backend.framework === 'fastapi' 
  ? `\`\`\`bash
cd backend
alembic upgrade head     # Apply migrations
alembic revision --autogenerate -m "description"  # Create new migration
\`\`\``
  : `\`\`\`bash
cd backend
npm run migrate          # Apply migrations
npm run migrate:create   # Create new migration
\`\`\``}

## Deployment

See \`docker-compose.yml\` for production deployment configuration.
`;
  }

  /**
   * Generate CI/CD configuration
   */
  private async generateCICD(): Promise<void> {
    const githubActions = `name: CI/CD

on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main]

jobs:
  test-frontend:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'
          cache-dependency-path: frontend/package-lock.json
      
      - name: Install dependencies
        working-directory: frontend
        run: npm ci
      
      - name: Run linter
        working-directory: frontend
        run: npm run lint
      
      - name: Run tests
        working-directory: frontend
        run: npm test

  test-backend:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      ${this.config.backend.framework === 'fastapi' 
        ? `- uses: actions/setup-python@v5
        with:
          python-version: '3.12'
          cache: 'pip'
          cache-dependency-path: backend/requirements.txt
      
      - name: Install dependencies
        working-directory: backend
        run: pip install -r requirements.txt -r requirements-dev.txt
      
      - name: Run linter
        working-directory: backend
        run: ruff check .
      
      - name: Run tests
        working-directory: backend
        run: pytest`
        : `- uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'
          cache-dependency-path: backend/package-lock.json
      
      - name: Install dependencies
        working-directory: backend
        run: npm ci
      
      - name: Run linter
        working-directory: backend
        run: npm run lint
      
      - name: Run tests
        working-directory: backend
        run: npm test`}

  build:
    needs: [test-frontend, test-backend]
    runs-on: ubuntu-latest
    if: github.ref == 'refs/heads/main'
    steps:
      - uses: actions/checkout@v4
      
      - name: Build Docker images
        run: docker-compose build
`;

    this.addFile('.github/workflows/ci.yml', githubActions, 'GitHub Actions CI/CD');
  }
}
