#!/usr/bin/env node

import { chromiumInstaller } from './browser.js';
import { StorybookMCPServer } from './server.js';

// main function
async function main() {
  try {
    const command = process.argv[2];

    if (command === 'install-browser') {
      await chromiumInstaller.ensureInstalled({ inheritOutput: true });
      return;
    }

    const server = new StorybookMCPServer();
    void server.warmupBrowser();
    await server.startStdio();
  } catch (error) {
    console.error('Failed to start Storybook MCP Server:', error);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
