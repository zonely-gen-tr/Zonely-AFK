const path = require('path');
const fs = require('fs');

function loadDotEnv() {
  const envFile = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(envFile)) return;
  const lines = fs.readFileSync(envFile, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const raw = line.trim();
    if (!raw || raw.startsWith('#') || !raw.includes('=')) continue;
    const index = raw.indexOf('=');
    const key = raw.slice(0, index).trim();
    let value = raw.slice(index + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadDotEnv();

function intEnv(name, fallback, min, max) {
  const raw = Number.parseInt(process.env[name] || '', 10);
  if (Number.isNaN(raw)) return fallback;
  return Math.min(max, Math.max(min, raw));
}

const dataDir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');

if (!process.env.API_TOKEN || process.env.API_TOKEN.trim().length < 32) {
  throw new Error('Set API_TOKEN to at least 32 characters.');
}
if (
  process.env.PANEL_ENABLED === '1' &&
  (!(process.env.PANEL_PASSWORD?.length >= 16) || !(process.env.PANEL_SESSION_SECRET?.length >= 32))
) {
  throw new Error('Set different values for PANEL_PASSWORD and PANEL_SESSION_SECRET.');
}

module.exports = {
  port: intEnv('PORT', 8787, 1, 65535),
  apiToken: String(process.env.API_TOKEN),
  corsOrigin: String(process.env.CORS_ORIGIN || '*'),
  dataDir,
  botsFile: path.join(dataDir, 'bots.json'),
  panelAuthFile: path.join(dataDir, 'panel-auth.json'),
  logLimit: intEnv('LOG_LIMIT', 200, 25, 2000),
  maxBots: intEnv('MAX_BOTS', 250, 1, 5000),
  autoStartStored: String(process.env.AUTO_START_STORED || '0') === '1',
  defaultVersion: String(process.env.DEFAULT_VERSION || 'auto'),
  defaultAuth: String(process.env.DEFAULT_AUTH || 'offline'),
  panelEnabled: String(process.env.PANEL_ENABLED || '0') === '1',
  panelUsername: String(process.env.PANEL_USERNAME || 'admin'),
  panelPassword: String(process.env.PANEL_PASSWORD || ''),
  panelSessionSecret: String(process.env.PANEL_SESSION_SECRET || ''),
  viewerEnabled: String(process.env.VIEWER_ENABLED || '0') === '1',
  viewerPortStart: intEnv('VIEWER_PORT_START', 31000, 1024, 65000),
  viewerPublicHost: String(process.env.VIEWER_PUBLIC_HOST || ''),
};
