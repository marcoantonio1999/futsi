import { execFileSync } from 'node:child_process';

if (process.env.VITE_APP_BRAND !== 'soccerwa') {
  const run = (...args) => execFileSync(process.execPath, [process.env.npm_execpath, ...args], {
    cwd: 'erp', stdio: 'inherit',
    env: { ...process.env, VITE_API_BASE_URL: process.env.VITE_ERP_API_URL || 'https://futsi-erp-api.onrender.com' },
  });
  run('ci', '--include=dev', '--no-audit', '--no-fund');
  run('run', 'build', '--', '--outDir', '../dist/erp', '--emptyOutDir');
}
