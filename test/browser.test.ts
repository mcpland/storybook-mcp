import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { ChromiumInstaller } from '../src/browser.js';

class MockHandle extends EventEmitter {
  readonly unref = vi.fn();
}

class MockChildProcess extends EventEmitter {
  readonly unref = vi.fn();
  stdout?: MockHandle;
  stderr?: MockHandle;

  constructor(withOutput = true) {
    super();
    if (withOutput) {
      this.stdout = new MockHandle();
      this.stderr = new MockHandle();
    }
  }
}

describe('ChromiumInstaller', () => {
  it('does not spawn Playwright when Chromium is already installed', async () => {
    const spawn = vi.fn();
    const installer = new ChromiumInstaller({
      chromium: {
        executablePath: () => '/mock/chromium',
      },
      existsSync: () => true,
      spawn: spawn as any,
      execPath: process.execPath,
      env: process.env,
      resolvePlaywrightCliPath: () => '/mock/playwright/cli.js',
    });

    await installer.ensureInstalled();

    expect(spawn).not.toHaveBeenCalled();
  });

  it('spawns the local Playwright CLI to install Chromium', async () => {
    const child = new MockChildProcess();
    const spawn = vi.fn(() => {
      queueMicrotask(() => child.emit('close', 0, null));
      return child as any;
    });
    const installer = new ChromiumInstaller({
      chromium: {
        executablePath: () => '/mock/chromium',
      },
      existsSync: () => false,
      spawn: spawn as any,
      execPath: '/mock/node',
      env: process.env,
      resolvePlaywrightCliPath: () => '/mock/playwright/cli.js',
    });

    await installer.ensureInstalled();

    expect(spawn).toHaveBeenCalledWith(
      '/mock/node',
      ['/mock/playwright/cli.js', 'install', 'chromium'],
      expect.objectContaining({
        env: process.env,
        stdio: ['ignore', 'pipe', 'pipe'],
      }),
    );
    expect(child.unref).not.toHaveBeenCalled();
    expect(child.stdout?.unref).not.toHaveBeenCalled();
    expect(child.stderr?.unref).not.toHaveBeenCalled();
  });

  it('unrefs silent background installs so they do not pin the process', async () => {
    const child = new MockChildProcess();
    const spawn = vi.fn(() => {
      queueMicrotask(() => child.emit('close', 0, null));
      return child as any;
    });
    const installer = new ChromiumInstaller({
      chromium: {
        executablePath: () => '/mock/chromium',
      },
      existsSync: () => false,
      spawn: spawn as any,
      execPath: '/mock/node',
      env: process.env,
      resolvePlaywrightCliPath: () => '/mock/playwright/cli.js',
    });

    await installer.ensureInstalled({ keepProcessAlive: false });

    expect(child.unref).toHaveBeenCalledTimes(1);
    expect(child.stdout?.unref).toHaveBeenCalledTimes(1);
    expect(child.stderr?.unref).toHaveBeenCalledTimes(1);
  });

  it('reuses the same install promise for concurrent calls', async () => {
    const child = new MockChildProcess();
    const spawn = vi.fn(() => child as any);
    const installer = new ChromiumInstaller({
      chromium: {
        executablePath: () => '/mock/chromium',
      },
      existsSync: () => false,
      spawn: spawn as any,
      execPath: '/mock/node',
      env: process.env,
      resolvePlaywrightCliPath: () => '/mock/playwright/cli.js',
    });

    const first = installer.ensureInstalled();
    const second = installer.ensureInstalled();
    queueMicrotask(() => child.emit('close', 0, null));

    await Promise.all([first, second]);

    expect(spawn).toHaveBeenCalledTimes(1);
  });

  it('allows retry after a failed install', async () => {
    const firstChild = new MockChildProcess();
    const secondChild = new MockChildProcess();
    const spawn = vi
      .fn()
      .mockImplementationOnce(() => {
        queueMicrotask(() => {
          firstChild.stderr?.emit('data', 'download failed');
          firstChild.emit('close', 1, null);
        });
        return firstChild as any;
      })
      .mockImplementationOnce(() => {
        queueMicrotask(() => secondChild.emit('close', 0, null));
        return secondChild as any;
      });
    const installer = new ChromiumInstaller({
      chromium: {
        executablePath: () => '/mock/chromium',
      },
      existsSync: () => false,
      spawn: spawn as any,
      execPath: '/mock/node',
      env: process.env,
      resolvePlaywrightCliPath: () => '/mock/playwright/cli.js',
    });

    await expect(installer.ensureInstalled()).rejects.toThrow(/download failed/);
    await expect(installer.ensureInstalled()).resolves.toBeUndefined();

    expect(spawn).toHaveBeenCalledTimes(2);
  });
});
