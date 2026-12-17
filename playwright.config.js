const { defineConfig } = require('@playwright/test');
module.exports = defineConfig({ testDir: './tests/browser', use: { channel: 'chrome', baseURL: 'http://127.0.0.1:4173', viewport: { width: 480, height: 1000 } }, webServer: { command: 'node scripts/preview.js', url: 'http://127.0.0.1:4173', reuseExistingServer: true }, outputDir: 'artifacts/browser-results', reporter: 'list' });
