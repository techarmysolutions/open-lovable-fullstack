/**
 * Docker Compose Generator
 * Generates production-ready Docker Compose configurations for full-stack applications
 */

import type {
  FullStackConfig,
  ServiceDefinition,
  DockerComposeConfig,
  DockerComposeService,
} from './types';

/**
 * Generates Docker Compose configuration
 */
export class DockerComposeGenerator {
  private config: FullStackConfig;
  private services: ServiceDefinition[];

  constructor(config: FullStackConfig, services: ServiceDefinition[]) {
    this.config = config;
    this.services = services;
  }

  /**
   * Generate docker-compose.yml content
   */
  generate(): string {
    const compose = this.buildComposeConfig();
    return this.serializeYAML(compose);
  }

  /**
   * Build the Docker Compose configuration object
   */
  private buildComposeConfig(): DockerComposeConfig {
    const composeServices: Record<string, DockerComposeService> = {};

    // Add services
    for (const service of this.services) {
      switch (service.type) {
        case 'frontend':
          composeServices[service.name] = this.buildFrontendService(service);
          break;
        case 'backend':
          composeServices[service.name] = this.buildBackendService(service);
          break;
        case 'database':
          composeServices[service.name] = this.buildDatabaseService(service);
          break;
      }
    }

    // Add NGINX if we have multiple services
    if (this.services.length > 1) {
      composeServices['nginx'] = this.buildNginxService();
    }

    // Add Redis if caching is enabled
    if (this.config.features?.monitoring) {
      composeServices['redis'] = this.buildRedisService();
    }

    return {
      services: composeServices,
      networks: {
        app_network: {
          driver: 'bridge',
        },
      },
      volumes: {
        db_data: {},
        ...(this.config.features?.monitoring && { redis_data: {} }),
      },
    };
  }

  /**
   * Build frontend service configuration
   */
  private buildFrontendService(service: ServiceDefinition): DockerComposeService {
    return {
      build: {
        context: './frontend',
        dockerfile: 'Dockerfile',
      },
      ports: [`${service.port}:80`],
      environment: {
        NODE_ENV: 'production',
        VITE_API_URL: 'http://localhost:8000',
      },
      networks: ['app_network'],
      restart: 'unless-stopped',
      healthcheck: {
        test: ['CMD', 'wget', '--no-verbose', '--tries=1', '--spider', 'http://localhost:80/'],
        interval: '30s',
        timeout: '10s',
        retries: 3,
        start_period: '40s',
      },
      depends_on: service.dependencies?.reduce(
        (acc, dep) => ({ ...acc, [dep]: { condition: 'service_healthy' } }),
        {}
      ),
    };
  }

  /**
   * Build backend service configuration
   */
  private buildBackendService(service: ServiceDefinition): DockerComposeService {
    const env: Record<string, string> = {
      ...this.getBackendEnvironment(),
      ...service.env,
    };

    return {
      build: {
        context: './backend',
        dockerfile: 'Dockerfile',
      },
      ports: [`${service.port}:${service.port}`],
      environment: env,
      volumes: ['./backend:/app'],
      networks: ['app_network'],
      restart: 'unless-stopped',
      healthcheck: {
        test: ['CMD', 'curl', '-f', `http://localhost:${service.port}/health`],
        interval: '30s',
        timeout: '10s',
        retries: 3,
        start_period: '40s',
      },
      depends_on: {
        db: { condition: 'service_healthy' },
        ...(this.config.features?.monitoring && { redis: { condition: 'service_healthy' } }),
      },
    };
  }

  /**
   * Build database service configuration
   */
  private buildDatabaseService(service: ServiceDefinition): DockerComposeService {
    switch (this.config.database.type) {
      case 'postgres':
      case 'supabase':
        return this.buildPostgresService();
      case 'mysql':
        return this.buildMySQLService();
      case 'mongodb':
        return this.buildMongoDBService();
      default:
        return this.buildPostgresService();
    }
  }

  /**
   * Build PostgreSQL service
   */
  private buildPostgresService(): DockerComposeService {
    const dbName = this.config.projectName.toLowerCase().replace(/-/g, '_');

    return {
      image: 'postgres:16-alpine',
      ports: ['5432:5432'],
      environment: {
        POSTGRES_USER: '${POSTGRES_USER:-postgres}',
        POSTGRES_PASSWORD: '${POSTGRES_PASSWORD:-postgres}',
        POSTGRES_DB: `\${POSTGRES_DB:-${dbName}}`,
      },
      volumes: ['db_data:/var/lib/postgresql/data'],
      networks: ['app_network'],
      restart: 'unless-stopped',
      healthcheck: {
        test: ['CMD-SHELL', 'pg_isready -U postgres'],
        interval: '10s',
        timeout: '5s',
        retries: 5,
        start_period: '10s',
      },
    };
  }

  /**
   * Build MySQL service
   */
  private buildMySQLService(): DockerComposeService {
    const dbName = this.config.projectName.toLowerCase().replace(/-/g, '_');

    return {
      image: 'mysql:8.0',
      ports: ['3306:3306'],
      environment: {
        MYSQL_ROOT_PASSWORD: '${MYSQL_ROOT_PASSWORD:-mysql}',
        MYSQL_DATABASE: `\${MYSQL_DATABASE:-${dbName}}`,
        MYSQL_USER: '${MYSQL_USER:-app}',
        MYSQL_PASSWORD: '${MYSQL_PASSWORD:-mysql}',
      },
      volumes: ['db_data:/var/lib/mysql'],
      networks: ['app_network'],
      restart: 'unless-stopped',
      healthcheck: {
        test: ['CMD', 'mysqladmin', 'ping', '-h', 'localhost'],
        interval: '10s',
        timeout: '5s',
        retries: 5,
        start_period: '30s',
      },
    };
  }

  /**
   * Build MongoDB service
   */
  private buildMongoDBService(): DockerComposeService {
    const dbName = this.config.projectName.toLowerCase().replace(/-/g, '_');

    return {
      image: 'mongo:7.0',
      ports: ['27017:27017'],
      environment: {
        MONGO_INITDB_ROOT_USERNAME: '${MONGO_USER:-mongo}',
        MONGO_INITDB_ROOT_PASSWORD: '${MONGO_PASSWORD:-mongo}',
        MONGO_INITDB_DATABASE: `\${MONGO_DATABASE:-${dbName}}`,
      },
      volumes: ['db_data:/data/db'],
      networks: ['app_network'],
      restart: 'unless-stopped',
      healthcheck: {
        test: ['CMD', 'mongosh', '--eval', "db.adminCommand('ping')"],
        interval: '10s',
        timeout: '5s',
        retries: 5,
        start_period: '20s',
      },
    };
  }

  /**
   * Build NGINX service
   */
  private buildNginxService(): DockerComposeService {
    const ports = ['80:80'];
    if (this.config.deployment.ssl) {
      ports.push('443:443');
    }

    return {
      build: {
        context: './nginx',
        dockerfile: 'Dockerfile',
      },
      ports,
      volumes: [
        './nginx/nginx.conf:/etc/nginx/nginx.conf:ro',
        './nginx/conf.d:/etc/nginx/conf.d:ro',
        ...(this.config.deployment.ssl ? ['./nginx/ssl:/etc/nginx/ssl:ro'] : []),
      ],
      networks: ['app_network'],
      restart: 'unless-stopped',
      depends_on: {
        frontend: { condition: 'service_healthy' },
        backend: { condition: 'service_healthy' },
      },
      healthcheck: {
        test: ['CMD', 'nginx', '-t'],
        interval: '30s',
        timeout: '10s',
        retries: 3,
      },
    };
  }

  /**
   * Build Redis service
   */
  private buildRedisService(): DockerComposeService {
    return {
      image: 'redis:7-alpine',
      ports: ['6379:6379'],
      volumes: ['redis_data:/data'],
      networks: ['app_network'],
      restart: 'unless-stopped',
      command: ['redis-server', '--appendonly', 'yes'],
      healthcheck: {
        test: ['CMD', 'redis-cli', 'ping'],
        interval: '10s',
        timeout: '5s',
        retries: 5,
      },
    };
  }

  /**
   * Get backend environment variables
   */
  private getBackendEnvironment(): Record<string, string> {
    const env: Record<string, string> = {
      SECRET_KEY: '${SECRET_KEY:-changeme}',
      DEBUG: '${DEBUG:-false}',
      CORS_ORIGINS: '${CORS_ORIGINS:-http://localhost:5173,http://localhost:3000}',
    };

    // Database URL based on type
    switch (this.config.database.type) {
      case 'postgres':
      case 'supabase':
        env.DATABASE_URL = '${DATABASE_URL:-postgresql://postgres:postgres@db:5432/app}';
        break;
      case 'mysql':
        env.DATABASE_URL = '${DATABASE_URL:-mysql://app:mysql@db:3306/app}';
        break;
      case 'mongodb':
        env.DATABASE_URL = '${DATABASE_URL:-mongodb://mongo:mongo@db:27017/app}';
        break;
    }

    // Auth configuration
    if (this.config.auth) {
      if (this.config.auth.method === 'jwt') {
        env.JWT_SECRET = '${JWT_SECRET:-changeme}';
        env.JWT_EXPIRES_IN = '${JWT_EXPIRES_IN:-7d}';
      }
    }

    // Redis if enabled
    if (this.config.features?.monitoring) {
      env.REDIS_URL = '${REDIS_URL:-redis://redis:6379}';
    }

    return env;
  }

  /**
   * Serialize configuration to YAML format
   */
  private serializeYAML(config: DockerComposeConfig): string {
    const lines: string[] = [
      '# Docker Compose configuration',
      `# Generated for ${this.config.projectName}`,
      '',
    ];

    // Services
    lines.push('services:');
    for (const [name, service] of Object.entries(config.services)) {
      lines.push(`  ${name}:`);
      lines.push(...this.serializeService(service, 4));
      lines.push('');
    }

    // Networks
    if (config.networks) {
      lines.push('networks:');
      for (const [name, network] of Object.entries(config.networks)) {
        lines.push(`  ${name}:`);
        if (network.driver) {
          lines.push(`    driver: ${network.driver}`);
        }
        if (network.external) {
          lines.push(`    external: true`);
        }
      }
      lines.push('');
    }

    // Volumes
    if (config.volumes) {
      lines.push('volumes:');
      for (const [name, volume] of Object.entries(config.volumes)) {
        if (Object.keys(volume).length === 0) {
          lines.push(`  ${name}:`);
        } else {
          lines.push(`  ${name}:`);
          if (volume.driver) {
            lines.push(`    driver: ${volume.driver}`);
          }
          if (volume.external) {
            lines.push(`    external: true`);
          }
        }
      }
    }

    return lines.join('\n');
  }

  /**
   * Serialize a service to YAML lines
   */
  private serializeService(service: DockerComposeService, indent: number): string[] {
    const lines: string[] = [];
    const pad = ' '.repeat(indent);

    // Image or build
    if (service.image) {
      lines.push(`${pad}image: ${service.image}`);
    }
    if (service.build) {
      lines.push(`${pad}build:`);
      lines.push(`${pad}  context: ${service.build.context}`);
      if (service.build.dockerfile) {
        lines.push(`${pad}  dockerfile: ${service.build.dockerfile}`);
      }
      if (service.build.args) {
        lines.push(`${pad}  args:`);
        for (const [key, value] of Object.entries(service.build.args)) {
          lines.push(`${pad}    ${key}: ${value}`);
        }
      }
    }

    // Container name
    if (service.labels?.['container_name']) {
      lines.push(`${pad}container_name: ${service.labels['container_name']}`);
    }

    // Ports
    if (service.ports && service.ports.length > 0) {
      lines.push(`${pad}ports:`);
      for (const port of service.ports) {
        lines.push(`${pad}  - "${port}"`);
      }
    }

    // Environment
    if (service.environment && Object.keys(service.environment).length > 0) {
      lines.push(`${pad}environment:`);
      for (const [key, value] of Object.entries(service.environment)) {
        lines.push(`${pad}  ${key}: ${value}`);
      }
    }

    // Volumes
    if (service.volumes && service.volumes.length > 0) {
      lines.push(`${pad}volumes:`);
      for (const volume of service.volumes) {
        lines.push(`${pad}  - ${volume}`);
      }
    }

    // Networks
    if (service.networks && service.networks.length > 0) {
      lines.push(`${pad}networks:`);
      for (const network of service.networks) {
        lines.push(`${pad}  - ${network}`);
      }
    }

    // Restart policy
    if (service.restart) {
      lines.push(`${pad}restart: ${service.restart}`);
    }

    // Command
    if (service.command) {
      if (Array.isArray(service.command)) {
        lines.push(`${pad}command:`);
        for (const cmd of service.command) {
          lines.push(`${pad}  - ${cmd}`);
        }
      } else {
        lines.push(`${pad}command: ${service.command}`);
      }
    }

    // Health check
    if (service.healthcheck) {
      lines.push(`${pad}healthcheck:`);
      lines.push(`${pad}  test: [${service.healthcheck.test.map((t) => `"${t}"`).join(', ')}]`);
      lines.push(`${pad}  interval: ${service.healthcheck.interval}`);
      lines.push(`${pad}  timeout: ${service.healthcheck.timeout}`);
      lines.push(`${pad}  retries: ${service.healthcheck.retries}`);
      if (service.healthcheck.start_period) {
        lines.push(`${pad}  start_period: ${service.healthcheck.start_period}`);
      }
    }

    // Depends on
    if (service.depends_on) {
      lines.push(`${pad}depends_on:`);
      if (Array.isArray(service.depends_on)) {
        for (const dep of service.depends_on) {
          lines.push(`${pad}  - ${dep}`);
        }
      } else {
        for (const [dep, condition] of Object.entries(service.depends_on)) {
          lines.push(`${pad}  ${dep}:`);
          lines.push(`${pad}    condition: ${condition.condition}`);
        }
      }
    }

    // Labels
    if (service.labels && Object.keys(service.labels).length > 0) {
      const filteredLabels = Object.entries(service.labels).filter(
        ([key]) => key !== 'container_name'
      );
      if (filteredLabels.length > 0) {
        lines.push(`${pad}labels:`);
        for (const [key, value] of filteredLabels) {
          lines.push(`${pad}  ${key}: "${value}"`);
        }
      }
    }

    return lines;
  }

  /**
   * Generate docker-compose.override.yml for development
   */
  generateDevOverride(): string {
    const lines: string[] = [
      '# Docker Compose development override',
      '# Use with: docker-compose -f docker-compose.yml -f docker-compose.override.yml up',
      '',
      'services:',
    ];

    // Frontend with hot reload
    lines.push('  frontend:');
    lines.push('    build:');
    lines.push('      context: ./frontend');
    lines.push('      target: development');
    lines.push('    volumes:');
    lines.push('      - ./frontend:/app');
    lines.push('      - /app/node_modules');
    lines.push('    environment:');
    lines.push('      NODE_ENV: development');
    lines.push('    command: npm run dev');
    lines.push('');

    // Backend with hot reload
    lines.push('  backend:');
    lines.push('    volumes:');
    lines.push('      - ./backend:/app');
    lines.push('    environment:');
    lines.push('      DEBUG: "true"');

    if (this.config.backend.framework === 'fastapi') {
      lines.push('    command: uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload');
    }

    return lines.join('\n');
  }

  /**
   * Generate docker-compose.prod.yml for production
   */
  generateProdOverride(): string {
    const lines: string[] = [
      '# Docker Compose production configuration',
      '# Use with: docker-compose -f docker-compose.yml -f docker-compose.prod.yml up -d',
      '',
      'services:',
    ];

    // Frontend production build
    lines.push('  frontend:');
    lines.push('    build:');
    lines.push('      context: ./frontend');
    lines.push('      target: production');
    lines.push('    environment:');
    lines.push('      NODE_ENV: production');
    lines.push('');

    // Backend production config
    lines.push('  backend:');
    lines.push('    environment:');
    lines.push('      DEBUG: "false"');
    lines.push('    deploy:');
    lines.push('      replicas: 2');
    lines.push('      resources:');
    lines.push('        limits:');
    lines.push('          cpus: "1"');
    lines.push('          memory: 512M');
    lines.push('');

    // Database with resource limits
    lines.push('  db:');
    lines.push('    deploy:');
    lines.push('      resources:');
    lines.push('        limits:');
    lines.push('          cpus: "2"');
    lines.push('          memory: 1G');

    return lines.join('\n');
  }
}
