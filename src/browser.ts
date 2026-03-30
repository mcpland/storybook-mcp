import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);

export interface ChromiumInstallerOptions {
  inheritOutput?: boolean;
  keepProcessAlive?: boolean;
}

export interface ChromiumInstallerDeps {
  chromium: Pick<typeof chromium, 'executablePath'>;
  existsSync: (path: string) => boolean;
  spawn: typeof spawn;
  execPath: string;
  env: NodeJS.ProcessEnv;
  resolvePlaywrightCliPath: () => string;
}

export function resolvePlaywrightCliPath() {
  const playwrightPackageJsonPath = require.resolve('playwright/package.json');
  return path.join(path.dirname(playwrightPackageJsonPath), 'cli.js');
}

const defaultDeps: ChromiumInstallerDeps = {
  chromium,
  existsSync,
  spawn,
  execPath: process.execPath,
  env: process.env,
  resolvePlaywrightCliPath,
};

export class ChromiumInstaller {
  private installationPromise: Promise<void> | null = null;

  constructor(private readonly deps: ChromiumInstallerDeps = defaultDeps) {}

  isInstalled() {
    return this.deps.existsSync(this.deps.chromium.executablePath());
  }

  async ensureInstalled(options: ChromiumInstallerOptions = {}) {
    if (this.isInstalled()) {
      return;
    }

    if (!this.installationPromise) {
      this.installationPromise = this.install(options).finally(() => {
        this.installationPromise = null;
      });
    }

    await this.installationPromise;
  }

  async install(options: ChromiumInstallerOptions = {}) {
    if (this.isInstalled()) {
      return;
    }

    await this.runPlaywrightInstall(options);
  }

  private async runPlaywrightInstall({
    inheritOutput = false,
    keepProcessAlive = true,
  }: ChromiumInstallerOptions) {
    const cliPath = this.deps.resolvePlaywrightCliPath();

    await new Promise<void>((resolve, reject) => {
      const child = inheritOutput
        ? this.deps.spawn(this.deps.execPath, [cliPath, 'install', 'chromium'], {
            env: this.deps.env,
            stdio: 'inherit',
          })
        : this.deps.spawn(this.deps.execPath, [cliPath, 'install', 'chromium'], {
            env: this.deps.env,
            stdio: ['ignore', 'pipe', 'pipe'],
          });
      const maybeUnref = (handle: { unref?: () => void } | null | undefined) => {
        handle?.unref?.();
      };

      let output = '';
      const appendOutput = (chunk: Buffer | string) => {
        output += chunk.toString();
      };
      const maybeUnrefStream = (handle: unknown) => {
        maybeUnref(handle as { unref?: () => void } | null | undefined);
      };

      if (!inheritOutput) {
        child.stdout?.on('data', appendOutput);
        child.stderr?.on('data', appendOutput);
      }

      if (!keepProcessAlive) {
        maybeUnref(child);
        maybeUnrefStream(child.stdout);
        maybeUnrefStream(child.stderr);
      }

      child.once('error', (error) => {
        reject(new Error(`Failed to install Chromium: ${error.message}`));
      });

      child.once('close', (code, signal) => {
        if (code === 0) {
          resolve();
          return;
        }

        const details = output.trim();
        const reason = signal ? `signal ${signal}` : `exit code ${code ?? 'unknown'}`;
        const suffix = details ? `\n${details}` : '';

        reject(new Error(`Failed to install Chromium with Playwright (${reason}).${suffix}`));
      });
    });
  }
}

export const chromiumInstaller = new ChromiumInstaller();
