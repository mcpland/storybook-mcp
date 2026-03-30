import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockStartStdio = vi.fn();
const mockWarmupBrowser = vi.fn();
const mockEnsureInstalled = vi.fn();
const StorybookMCPServerMock = vi.fn().mockImplementation(() => ({
  startStdio: mockStartStdio,
  warmupBrowser: mockWarmupBrowser,
}));

vi.mock('../src/server.js', () => ({
  StorybookMCPServer: StorybookMCPServerMock,
}));

vi.mock('../src/browser.js', () => ({
  chromiumInstaller: {
    ensureInstalled: mockEnsureInstalled,
  },
}));

describe('CLI entrypoint', () => {
  let exitSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;
  const originalArgv = process.argv;

  beforeEach(() => {
    vi.resetModules();
    mockStartStdio.mockReset();
    mockWarmupBrowser.mockReset();
    mockEnsureInstalled.mockReset();
    StorybookMCPServerMock.mockClear();
    process.argv = [...originalArgv.slice(0, 2)];
    exitSpy = vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
      return undefined as never;
    }) as never);
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    process.argv = originalArgv;
    exitSpy.mockRestore();
    errorSpy.mockRestore();
  });

  it('starts the MCP server successfully', async () => {
    mockStartStdio.mockResolvedValueOnce(undefined);
    await import('../src/index.js');
    expect(StorybookMCPServerMock).toHaveBeenCalledTimes(1);
    expect(mockWarmupBrowser).toHaveBeenCalledTimes(1);
    expect(mockStartStdio).toHaveBeenCalledTimes(1);
    expect(exitSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('logs and exits when startup fails', async () => {
    const failure = new Error('boom');
    mockStartStdio.mockRejectedValueOnce(failure);
    await import('../src/index.js');
    expect(errorSpy).toHaveBeenCalledWith('Failed to start Storybook MCP Server:', failure);
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('installs Chromium when invoked with install-browser', async () => {
    process.argv = [...originalArgv.slice(0, 2), 'install-browser'];
    mockEnsureInstalled.mockResolvedValueOnce(undefined);

    await import('../src/index.js');

    expect(mockEnsureInstalled).toHaveBeenCalledWith({ inheritOutput: true });
    expect(StorybookMCPServerMock).not.toHaveBeenCalled();
    expect(exitSpy).not.toHaveBeenCalled();
  });
});
