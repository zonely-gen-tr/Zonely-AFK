const http = require('http');
const path = require('path');
const express = require('express');
const WebSocket = require('ws');
const config = require('./config');
const JsonStore = require('./store');
const BotManager = require('./bot-manager');
const PanelAuth = require('./auth');
const { panelHtml, loginHtml } = require('./panel');

const store = new JsonStore(config.botsFile);
const manager = new BotManager({ config, store });
const panelAuth = config.panelEnabled ? new PanelAuth(config) : null;
const app = express();

function isAuthorized(req, url) {
  if (!config.apiToken) return false;
  const headerToken = req.headers['x-afk-token'] || req.headers.authorization;
  const raw = Array.isArray(headerToken) ? headerToken[0] : headerToken;
  const token = raw && String(raw).startsWith('Bearer ') ? String(raw).slice(7) : raw;
  return token === config.apiToken || (url && url.searchParams.get('token') === config.apiToken);
}

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false }));
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', config.corsOrigin);
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-afk-token');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.use(
  '/viewer-textures',
  express.static(
    path.join(__dirname, '..', 'node_modules', 'prismarine-viewer', 'public', 'textures'),
    {
      maxAge: '7d',
    },
  ),
);

app.use('/api', (req, res, next) => {
  if (!isAuthorized(req)) {
    return res.status(401).json({ status: 'error', message: 'Yetkisiz istek' });
  }
  next();
});

app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'minecraft-afk-service',
    bots: manager.list().length,
    online: manager.list().filter((bot) => bot.online).length,
    memory: process.memoryUsage(),
  });
});

function parseCookies(req) {
  const header = String(req.headers.cookie || '');
  const out = {};
  header.split(';').forEach((part) => {
    const index = part.indexOf('=');
    if (index > -1) {
      out[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
    }
  });
  return out;
}

function isPanelAuthorized(req) {
  return !!panelAuth && panelAuth.verifySession(parseCookies(req).afk_panel_session);
}

function panelEnabled(req, res, next) {
  if (!config.panelEnabled) {
    return res.status(404).json({ status: 'error', message: 'The service panel is disabled.' });
  }
  next();
}

function requirePanel(req, res, next) {
  if (!config.panelEnabled) {
    return res.status(404).json({ status: 'error', message: 'The service panel is disabled.' });
  }
  if (!isPanelAuthorized(req)) {
    return res.status(401).json({ status: 'error', message: 'Panel oturumu gerekli' });
  }
  next();
}

app.get('/panel', panelEnabled, (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=UTF-8');
  res.send(isPanelAuthorized(req) ? panelHtml() : loginHtml());
});

app.post('/panel/login', panelEnabled, (req, res) => {
  if (!panelAuth.verify(req.body.username, req.body.password)) {
    res.setHeader('Content-Type', 'text/html; charset=UTF-8');
    res.status(401).send(loginHtml('Invalid username or password.'));
    return;
  }
  const secure =
    req.headers['x-forwarded-proto'] === 'https' || req.socket.encrypted ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `afk_panel_session=${encodeURIComponent(panelAuth.sessionValue(req.body.username))}; Path=/panel; HttpOnly; SameSite=Lax${secure}`,
  );
  res.redirect('/panel');
});

app.post('/panel/logout', panelEnabled, (req, res) => {
  res.setHeader('Set-Cookie', 'afk_panel_session=; Path=/panel; Max-Age=0; HttpOnly; SameSite=Lax');
  res.json({ status: 'success' });
});

app.get('/panel/api/bots', requirePanel, (req, res) => {
  res.json({ status: 'success', data: manager.list() });
});

app.post(
  '/panel/api/bots/:id/start',
  requirePanel,
  asyncRoute(async (req, res) => {
    res.json({ status: 'success', data: await manager.start(req.params.id) });
  }),
);

app.post(
  '/panel/api/bots/:id/stop',
  requirePanel,
  asyncRoute(async (req, res) => {
    res.json({ status: 'success', data: await manager.stop(req.params.id) });
  }),
);

app.post(
  '/panel/api/bots/:id/restart',
  requirePanel,
  asyncRoute(async (req, res) => {
    res.json({ status: 'success', data: await manager.restart(req.params.id) });
  }),
);

app.post(
  '/panel/api/bots/:id/chat',
  requirePanel,
  asyncRoute(async (req, res) => {
    res.json({ status: 'success', data: await manager.sendChat(req.params.id, req.body.message) });
  }),
);

app.post(
  '/panel/api/bots/:id/action/:action',
  requirePanel,
  asyncRoute(async (req, res) => {
    res.json({
      status: 'success',
      data: await manager.quickAction(req.params.id, req.params.action, req.body || {}),
    });
  }),
);

app.get('/panel/api/bots/:id/inventory', requirePanel, (req, res) => {
  res.json({ status: 'success', data: manager.inventory(req.params.id) });
});

app.post('/panel/api/bots/:id/viewer/start', requirePanel, (req, res) => {
  res.json({ status: 'success', data: manager.startViewer(req.params.id) });
});

app.get('/api/bots', (req, res) => {
  res.json({ status: 'success', data: manager.list() });
});

app.get('/api/settings', (req, res) => {
  res.json({
    status: 'success',
    data: {
      service: 'minecraft-afk-service',
      port: config.port,
      maxBots: config.maxBots,
      bots: manager.list().length,
      online: manager.list().filter((bot) => bot.online).length,
      autoStartStored: config.autoStartStored,
      defaultVersion: config.defaultVersion,
      defaultAuth: config.defaultAuth,
      panelEnabled: config.panelEnabled,
      viewerEnabled: config.viewerEnabled,
      viewerPortStart: config.viewerPortStart,
      viewerPublicHost: config.viewerPublicHost || '',
      logLimit: config.logLimit,
    },
  });
});

app.get('/api/bots/:id', (req, res) => {
  const record = manager.publicRecord(manager.get(req.params.id));
  res.json({ status: 'success', data: record });
});

app.post(
  '/api/bots',
  asyncRoute(async (req, res) => {
    const record = manager.create(req.body || {});
    if (req.body && req.body.start) {
      await manager.start(record.id);
    }
    res.json({
      status: 'success',
      message: 'Bot created.',
      data: manager.publicRecord(manager.get(record.id)),
    });
  }),
);

app.put('/api/bots/:id', (req, res) => {
  const record = manager.update(req.params.id, req.body || {});
  res.json({ status: 'success', message: 'Bot updated.', data: record });
});

app.delete('/api/bots/:id', (req, res) => {
  manager.remove(req.params.id);
  res.json({ status: 'success', message: 'Bot silindi' });
});

app.post(
  '/api/bots/:id/start',
  asyncRoute(async (req, res) => {
    const record = await manager.start(req.params.id, req.body || {});
    res.json({ status: 'success', message: 'Bot started.', data: record });
  }),
);

app.post(
  '/api/bots/:id/stop',
  asyncRoute(async (req, res) => {
    const record = await manager.stop(req.params.id);
    res.json({ status: 'success', message: 'Bot stopped.', data: record });
  }),
);

app.post(
  '/api/bots/:id/restart',
  asyncRoute(async (req, res) => {
    const record = await manager.restart(req.params.id, req.body || {});
    res.json({ status: 'success', message: 'Bot restarted.', data: record });
  }),
);

app.post('/api/bots/:id/heartbeat', (req, res) => {
  const record = manager.touchBrowserSession(req.params.id, req.body || {});
  res.json({ status: 'success', message: 'Bot oturumu yenilendi', data: record });
});

app.post(
  '/api/bots/:id/chat',
  asyncRoute(async (req, res) => {
    const record = await manager.sendChat(req.params.id, req.body && req.body.message);
    res.json({ status: 'success', message: 'Message sent.', data: record });
  }),
);

app.post(
  '/api/bots/:id/action/:action',
  asyncRoute(async (req, res) => {
    const record = await manager.quickAction(req.params.id, req.params.action, req.body || {});
    res.json({ status: 'success', message: 'Command sent.', data: record });
  }),
);

app.get('/api/bots/:id/inventory', (req, res) => {
  res.json({ status: 'success', data: manager.inventory(req.params.id) });
});

app.get('/api/bots/:id/state', (req, res) => {
  res.json({ status: 'success', data: manager.state(req.params.id) });
});

app.post('/api/bots/:id/viewer/start', (req, res) => {
  res.json({ status: 'success', data: manager.startViewer(req.params.id) });
});

app.use((error, req, res, next) => {
  res.status(422).json({
    status: 'error',
    message: error && error.message ? error.message : 'Operation failed.',
  });
});

const server = http.createServer(app);
const wss = new WebSocket.Server({ noServer: true });

function send(ws, payload) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcast(payload) {
  for (const client of wss.clients) {
    send(client, payload);
  }
}

wss.on('connection', (ws) => {
  send(ws, { event: 'snapshot', data: manager.list() });
  ws.on('message', async (raw) => {
    try {
      const payload = JSON.parse(String(raw || '{}'));
      if (payload.action === 'sendChat') {
        await manager.sendChat(payload.id, payload.message);
      } else if (payload.action === 'quickAction') {
        await manager.quickAction(payload.id, payload.command, payload);
      } else if (payload.action === 'start') {
        await manager.start(payload.id);
      } else if (payload.action === 'stop') {
        await manager.stop(payload.id);
      } else if (payload.action === 'restart') {
        await manager.restart(payload.id);
      }
    } catch (error) {
      send(ws, {
        event: 'error',
        message: error && error.message ? error.message : 'WebSocket operation failed.',
      });
    }
  });
});

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const apiSocketAllowed = url.pathname === '/ws' && isAuthorized(req, url);
  const panelSocketAllowed =
    config.panelEnabled && url.pathname === '/panel/ws' && isPanelAuthorized(req);
  if (!apiSocketAllowed && !panelSocketAllowed) {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit('connection', ws, req);
  });
});

[
  'bot:created',
  'bot:updated',
  'bot:deleted',
  'bot:status',
  'bot:error',
  'bot:chat',
  'bot:outgoing',
  'bot:metrics',
].forEach((event) => {
  manager.on(event, (data) => broadcast({ event, data }));
});

server.listen(config.port, () => {
  console.log(`[AFK] Minecraft AFK service listening on port ${config.port}`);
});
