/**
 * Multi-Service Runner
 * Manages running multiple services (frontend, backend, etc.) in a sandbox
 * Similar to how Replit handles multi-process apps
 */

import { ServiceConfig, ProjectAnalysis, RunConfiguration } from './project-analyzer';

export interface ServiceStatus {
  name: string;
  status: 'stopped' | 'starting' | 'running' | 'error' | 'crashed';
  port: number;
  url?: string;
  pid?: number;
  logs: string[];
  startedAt?: Date;
  error?: string;
}

export interface MultiServiceState {
  services: Map<string, ServiceStatus>;
  primaryService?: string;
  allHealthy: boolean;
}

export class MultiServiceRunner {
  private provider: any;
  private analysis: ProjectAnalysis;
  private state: MultiServiceState;
  private baseUrl: string;

  constructor(provider: any, analysis: ProjectAnalysis, baseUrl: string) {
    this.provider = provider;
    this.analysis = analysis;
    this.baseUrl = baseUrl;
    this.state = {
      services: new Map(),
      allHealthy: false,
    };

    // Initialize service statuses
    for (const service of analysis.services) {
      this.state.services.set(service.name, {
        name: service.name,
        status: 'stopped',
        port: service.port,
        logs: [],
      });
    }

    // Set primary service (usually the frontend)
    const frontendService = analysis.services.find(s => 
      ['vite', 'nextjs', 'cra'].includes(s.type)
    );
    this.state.primaryService = frontendService?.name || analysis.services[0]?.name;
  }

  /**
   * Install all dependencies for all services
   */
  async installAll(): Promise<{ success: boolean; errors: string[] }> {
    const errors: string[] = [];
    const { install } = this.analysis.runConfig;

    console.log('[MultiServiceRunner] Installing dependencies...');

    for (const cmd of install) {
      try {
        console.log(`[MultiServiceRunner] Running: ${cmd}`);
        const result = await this.provider.runCommand(cmd);
        if (result.exitCode !== 0) {
          errors.push(`${cmd}: ${result.stderr || 'Failed'}`);
        }
      } catch (e: any) {
        errors.push(`${cmd}: ${e.message}`);
      }
    }

    return { success: errors.length === 0, errors };
  }

  /**
   * Start all services in order (respecting dependencies)
   */
  async startAll(): Promise<{ success: boolean; errors: string[] }> {
    const errors: string[] = [];
    const services = this.analysis.services;

    console.log(`[MultiServiceRunner] Starting ${services.length} services...`);

    // Start backend services first (APIs, databases)
    const backendServices = services.filter(s => 
      ['fastapi', 'flask', 'django', 'express', 'node'].includes(s.type)
    );
    
    for (const service of backendServices) {
      const error = await this.startService(service);
      if (error) errors.push(error);
    }

    // Wait for backends to be ready
    await this.sleep(3000);

    // Then start frontend services
    const frontendServices = services.filter(s => 
      ['vite', 'nextjs', 'cra', 'static'].includes(s.type)
    );

    for (const service of frontendServices) {
      const error = await this.startService(service);
      if (error) errors.push(error);
    }

    // Wait for all services to initialize
    await this.sleep(5000);

    // Check health of all services
    await this.checkAllHealth();

    return { success: errors.length === 0, errors };
  }

  /**
   * Start a single service
   */
  async startService(service: ServiceConfig): Promise<string | null> {
    const status = this.state.services.get(service.name);
    if (!status) return `Service ${service.name} not found`;

    status.status = 'starting';
    console.log(`[MultiServiceRunner] Starting ${service.name} on port ${service.port}...`);

    try {
      // Build the command with proper path handling
      let cmd: string;
      if (service.path === '.') {
        cmd = `nohup ${service.startCommand} > /tmp/${service.name}.log 2>&1 &`;
      } else {
        cmd = `cd ${service.path} && nohup ${service.startCommand} > /tmp/${service.name}.log 2>&1 &`;
      }

      await this.provider.runCommand(cmd);
      
      status.status = 'running';
      status.startedAt = new Date();
      status.url = this.getServiceUrl(service);

      return null;
    } catch (e: any) {
      status.status = 'error';
      status.error = e.message;
      return `Failed to start ${service.name}: ${e.message}`;
    }
  }

  /**
   * Stop a single service
   */
  async stopService(serviceName: string): Promise<void> {
    const status = this.state.services.get(serviceName);
    if (!status) return;

    try {
      // Kill process by port
      await this.provider.runCommand(`fuser -k ${status.port}/tcp || true`);
      status.status = 'stopped';
    } catch (e) {
      console.error(`Failed to stop ${serviceName}:`, e);
    }
  }

  /**
   * Stop all services
   */
  async stopAll(): Promise<void> {
    for (const service of this.analysis.services) {
      await this.stopService(service.name);
    }
  }

  /**
   * Restart a single service
   */
  async restartService(serviceName: string): Promise<string | null> {
    const service = this.analysis.services.find(s => s.name === serviceName);
    if (!service) return `Service ${serviceName} not found`;

    await this.stopService(serviceName);
    await this.sleep(1000);
    return this.startService(service);
  }

  /**
   * Check health of all services
   */
  async checkAllHealth(): Promise<void> {
    let allHealthy = true;

    for (const service of this.analysis.services) {
      const status = this.state.services.get(service.name);
      if (!status) continue;

      const isHealthy = await this.checkServiceHealth(service);
      if (!isHealthy) {
        allHealthy = false;
        if (status.status === 'running') {
          status.status = 'error';
        }
      }
    }

    this.state.allHealthy = allHealthy;
  }

  /**
   * Check if a specific service is healthy
   */
  async checkServiceHealth(service: ServiceConfig): Promise<boolean> {
    try {
      // Check if port is listening
      const result = await this.provider.runCommand(
        `nc -z localhost ${service.port} && echo "UP" || echo "DOWN"`
      );
      return result.stdout?.includes('UP') || false;
    } catch {
      return false;
    }
  }

  /**
   * Get logs for a service
   */
  async getServiceLogs(serviceName: string, lines: number = 100): Promise<string> {
    try {
      const result = await this.provider.runCommand(
        `tail -n ${lines} /tmp/${serviceName}.log 2>/dev/null || echo "No logs available"`
      );
      return result.stdout || '';
    } catch {
      return 'Failed to retrieve logs';
    }
  }

  /**
   * Get the public URL for a service
   */
  getServiceUrl(service: ServiceConfig): string {
    // Replace port in base URL
    const basePort = 5173; // Default sandbox port
    if (service.port === basePort) {
      return this.baseUrl;
    }
    // For other ports, construct URL (depends on sandbox provider)
    return this.baseUrl.replace(String(basePort), String(service.port));
  }

  /**
   * Get current state of all services
   */
  getState(): MultiServiceState {
    return this.state;
  }

  /**
   * Get primary service URL (for preview iframe)
   */
  getPrimaryUrl(): string | null {
    if (!this.state.primaryService) return null;
    const service = this.analysis.services.find(s => s.name === this.state.primaryService);
    return service ? this.getServiceUrl(service) : null;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

/**
 * Generate a Replit-style .replit configuration
 */
export function generateReplitConfig(analysis: ProjectAnalysis): string {
  const config: any = {
    run: analysis.runConfig.run.join(' && '),
    entrypoint: analysis.services[0]?.path === '.' 
      ? 'package.json' 
      : `${analysis.services[0]?.path}/package.json`,
    modules: [],
    hidden: ['.git', 'node_modules', '__pycache__', '.venv'],
    language: analysis.primaryLanguage,
  };

  // Add Nix channel if needed
  if (analysis.primaryLanguage === 'python' || analysis.primaryLanguage === 'mixed') {
    config.nix = {
      channel: 'stable-24_05',
    };
  }

  // Add port mappings
  config.ports = analysis.runConfig.ports.map(p => ({
    localPort: p.internal,
    externalPort: p.external || p.internal,
  }));

  return `# Generated by Open Lovable
# Based on project analysis

${Object.entries(config).map(([key, value]) => {
  if (typeof value === 'object') {
    return `[${key}]\n${JSON.stringify(value, null, 2)}`;
  }
  return `${key} = "${value}"`;
}).join('\n\n')}
`;
}

/**
 * Generate a Procfile for multi-service apps
 */
export function generateProcfile(analysis: ProjectAnalysis): string {
  const lines: string[] = [];
  
  for (const service of analysis.services) {
    const cmdPrefix = service.path === '.' ? '' : `cd ${service.path} && `;
    lines.push(`${service.name}: ${cmdPrefix}${service.startCommand}`);
  }

  return lines.join('\n');
}

/**
 * Generate docker-compose.yml for multi-service apps
 */
export function generateDockerCompose(analysis: ProjectAnalysis): string {
  const services: Record<string, any> = {};

  for (const service of analysis.services) {
    const svc: any = {
      build: service.path === '.' ? '.' : `./${service.path}`,
      ports: [`${service.port}:${service.port}`],
      environment: service.env || {},
    };

    if (service.dependencies?.length) {
      svc.depends_on = service.dependencies;
    }

    services[service.name] = svc;
  }

  return `version: '3.8'
services:
${Object.entries(services).map(([name, config]) => `  ${name}:
${Object.entries(config).map(([key, value]) => {
  if (Array.isArray(value)) {
    return `    ${key}:\n${value.map(v => `      - "${v}"`).join('\n')}`;
  }
  if (value !== null && typeof value === 'object') {
    return `    ${key}:\n${Object.entries(value as Record<string, unknown>).map(([k, v]) => `      ${k}: "${v}"`).join('\n')}`;
  }
  return `    ${key}: ${value}`;
}).join('\n')}`).join('\n\n')}
`;
}
