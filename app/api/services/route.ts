import { NextRequest, NextResponse } from 'next/server';
import { ProjectAnalysis } from '@/lib/project-analyzer';
import { MultiServiceRunner } from '@/lib/multi-service-runner';

/**
 * API endpoint to manage multiple services in a complex project
 * 
 * GET /api/services - List all services and their status
 * POST /api/services - Perform action on services (start, stop, restart)
 */

export async function GET() {
  try {
    const analysis: ProjectAnalysis | undefined = (global as any).projectAnalysis;
    const provider = (global as any).activeSandboxProvider;
    const sandboxData = (global as any).sandboxData;

    if (!analysis) {
      return NextResponse.json({
        success: true,
        services: [],
        message: 'No project analysis available. Import a project first.',
      });
    }

    // Check status of each service
    const servicesWithStatus = await Promise.all(
      analysis.services.map(async (service) => {
        let status = 'unknown';
        
        if (provider) {
          try {
            const result = await provider.runCommand(
              `nc -z localhost ${service.port} 2>/dev/null && echo "UP" || echo "DOWN"`
            );
            status = result.stdout?.includes('UP') ? 'running' : 'stopped';
          } catch {
            status = 'unknown';
          }
        }

        return {
          name: service.name,
          type: service.type,
          port: service.port,
          path: service.path,
          status,
          startCommand: service.startCommand,
          url: sandboxData?.url 
            ? sandboxData.url.replace('5173', String(service.port))
            : null,
        };
      })
    );

    return NextResponse.json({
      success: true,
      projectType: analysis.structure,
      complexity: analysis.estimatedComplexity,
      primaryLanguage: analysis.primaryLanguage,
      hasDocker: analysis.hasDocker,
      databases: analysis.databases,
      services: servicesWithStatus,
      runConfig: analysis.runConfig,
    });
  } catch (error: any) {
    console.error('[services] GET error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to get services' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const { action, serviceName } = await req.json();
    
    const analysis: ProjectAnalysis | undefined = (global as any).projectAnalysis;
    const provider = (global as any).activeSandboxProvider;
    const sandboxData = (global as any).sandboxData;

    if (!analysis) {
      return NextResponse.json(
        { success: false, error: 'No project analysis available. Import a project first.' },
        { status: 400 }
      );
    }

    if (!provider) {
      return NextResponse.json(
        { success: false, error: 'No active sandbox' },
        { status: 400 }
      );
    }

    const runner = new MultiServiceRunner(provider, analysis, sandboxData?.url || '');

    switch (action) {
      case 'start-all': {
        const result = await runner.startAll();
        return NextResponse.json({
          success: result.success,
          errors: result.errors,
          message: result.success 
            ? `Started ${analysis.services.length} services`
            : `Some services failed to start: ${result.errors.join(', ')}`,
        });
      }

      case 'stop-all': {
        await runner.stopAll();
        return NextResponse.json({
          success: true,
          message: 'All services stopped',
        });
      }

      case 'install-all': {
        const result = await runner.installAll();
        return NextResponse.json({
          success: result.success,
          errors: result.errors,
          message: result.success
            ? 'All dependencies installed'
            : `Some installs failed: ${result.errors.join(', ')}`,
        });
      }

      case 'start': {
        if (!serviceName) {
          return NextResponse.json(
            { success: false, error: 'serviceName is required' },
            { status: 400 }
          );
        }
        const service = analysis.services.find(s => s.name === serviceName);
        if (!service) {
          return NextResponse.json(
            { success: false, error: `Service ${serviceName} not found` },
            { status: 404 }
          );
        }
        const error = await runner.startService(service);
        return NextResponse.json({
          success: !error,
          error,
          message: error || `Started ${serviceName}`,
        });
      }

      case 'stop': {
        if (!serviceName) {
          return NextResponse.json(
            { success: false, error: 'serviceName is required' },
            { status: 400 }
          );
        }
        await runner.stopService(serviceName);
        return NextResponse.json({
          success: true,
          message: `Stopped ${serviceName}`,
        });
      }

      case 'restart': {
        if (!serviceName) {
          return NextResponse.json(
            { success: false, error: 'serviceName is required' },
            { status: 400 }
          );
        }
        const error = await runner.restartService(serviceName);
        return NextResponse.json({
          success: !error,
          error,
          message: error || `Restarted ${serviceName}`,
        });
      }

      case 'logs': {
        if (!serviceName) {
          return NextResponse.json(
            { success: false, error: 'serviceName is required' },
            { status: 400 }
          );
        }
        const logs = await runner.getServiceLogs(serviceName);
        return NextResponse.json({
          success: true,
          logs,
        });
      }

      default:
        return NextResponse.json(
          { success: false, error: `Unknown action: ${action}` },
          { status: 400 }
        );
    }
  } catch (error: any) {
    console.error('[services] POST error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to perform action' },
      { status: 500 }
    );
  }
}
