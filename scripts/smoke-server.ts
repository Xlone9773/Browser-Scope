import { ChildProcess, spawn } from 'child_process';
import fs from 'fs';
import net from 'net';
import path from 'path';

interface SmokeReport {
  passed: boolean;
  port: number;
  healthStatus?: number;
  rootStatus?: number;
  latencyMs: number;
  checks: {
    healthOk: boolean;
    htmlServed: boolean;
    securityHeadersOk: boolean;
  };
  error?: string;
}

const getFreePort = (): Promise<number> =>
  new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const address = srv.address();
      if (!address || typeof address === 'string') {
        srv.close(() => reject(new Error('Failed to allocate ephemeral port')));
        return;
      }
      const { port } = address;
      srv.close((closeErr) => {
        if (closeErr) reject(closeErr);
        else resolve(port);
      });
    });
  });

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const stopChildProcess = async (child: ChildProcess | null): Promise<void> => {
  if (!child || child.killed || child.exitCode !== null) return;
  child.kill('SIGTERM');
  const deadline = Date.now() + 3000;
  while (child.exitCode === null && Date.now() < deadline) {
    await sleep(50);
  }
  if (child.exitCode === null) {
    child.kill('SIGKILL');
  }
};

async function runSmokeCheck(): Promise<void> {
  const cwd = process.cwd();
  const serverBundlePath = path.join(cwd, 'dist', 'server.cjs');
  const reportPath = path.join(cwd, 'smoke-report.json');
  const startedAt = Date.now();

  if (!fs.existsSync(serverBundlePath)) {
    const missingReport: SmokeReport = {
      passed: false,
      port: 0,
      latencyMs: Date.now() - startedAt,
      checks: { healthOk: false, htmlServed: false, securityHeadersOk: false },
      error: 'dist/server.cjs does not exist. Run npm run build first.',
    };
    fs.writeFileSync(reportPath, JSON.stringify(missingReport, null, 2));
    console.error(`❌ ${missingReport.error}`);
    process.exitCode = 1;
    return;
  }

  const port = await getFreePort();
  let child: ChildProcess | null = null;
  let stderrBuffer = '';

  try {
    child = spawn(process.execPath, [serverBundlePath], {
      cwd,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        PORT: String(port),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      stderrBuffer += chunk.toString('utf8');
    });

    const healthUrl = `http://127.0.0.1:${port}/api/health`;
    const rootUrl = `http://127.0.0.1:${port}/`;

    let healthRes: Response | null = null;
    const timeoutAt = Date.now() + 10_000;

    while (Date.now() < timeoutAt) {
      if (child.exitCode !== null) {
        throw new Error(
          `Server exited prematurely with code ${child.exitCode}: ${stderrBuffer.trim() || 'no stderr'}`
        );
      }
      try {
        const res = await fetch(healthUrl);
        if (res.ok) {
          healthRes = res;
          break;
        }
      } catch {
        // Server still binding socket
      }
      await sleep(150);
    }

    if (!healthRes) {
      throw new Error(`Timed out waiting for ${healthUrl} to respond HTTP 200`);
    }

    const healthBody = (await healthRes.json()) as { status?: string };
    const healthOk = healthRes.status === 200 && healthBody.status === 'ok';

    const rootRes = await fetch(rootUrl);
    const rootHtml = await rootRes.text();
    const htmlServed =
      rootRes.status === 200 &&
      rootHtml.toLowerCase().includes('<!doctype html') &&
      rootHtml.includes('<div id="root">');

    const hasNoSniff = rootRes.headers.get('x-content-type-options') === 'nosniff';
    const hasNoPoweredBy = !rootRes.headers.has('x-powered-by');
    const securityHeadersOk = hasNoSniff && hasNoPoweredBy;

    const passed = healthOk && htmlServed && securityHeadersOk;
    const report: SmokeReport = {
      passed,
      port,
      healthStatus: healthRes.status,
      rootStatus: rootRes.status,
      latencyMs: Date.now() - startedAt,
      checks: {
        healthOk,
        htmlServed,
        securityHeadersOk,
      },
      error: passed
        ? undefined
        : `Smoke assertions failed (healthOk=${healthOk}, htmlServed=${htmlServed}, securityHeadersOk=${securityHeadersOk})`,
    };

    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));

    if (!passed) {
      console.error(`❌ ${report.error}`);
      process.exitCode = 1;
      return;
    }

    console.log(
      `✅ Server smoke check passed on port ${port} in ${report.latencyMs} ms (/api/health=200, /=200, Helmet headers OK)`
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const failReport: SmokeReport = {
      passed: false,
      port,
      latencyMs: Date.now() - startedAt,
      checks: { healthOk: false, htmlServed: false, securityHeadersOk: false },
      error: message,
    };
    fs.writeFileSync(reportPath, JSON.stringify(failReport, null, 2));
    console.error(`❌ Server smoke check failed: ${message}`);
    process.exitCode = 1;
  } finally {
    await stopChildProcess(child);
  }
}

runSmokeCheck();
