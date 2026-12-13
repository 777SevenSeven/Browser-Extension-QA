// Installs Playwright browsers needed by the framework.
import { spawnSync } from 'node:child_process';

const args = ['playwright', 'install', 'chromium', 'firefox'];
const result = spawnSync('npx', args, { stdio: 'inherit', shell: true });

// Edge uses the locally installed Microsoft Edge via channel 'msedge' —
// no separate download, but verify it exists on CI/dev machines.
if (process.platform === 'win32') {
  const edge = spawnSync('powershell', ['-NoProfile', '-Command',
    "(Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\msedge.exe' -ErrorAction SilentlyContinue).'(default)'"],
    { encoding: 'utf8' });
  if (!edge.stdout?.trim()) {
    console.warn('[setup] Microsoft Edge not found — edge-channel tests will be BLOCKED.');
  }
}

process.exit(result.status ?? 1);
