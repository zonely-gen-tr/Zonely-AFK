const { EventEmitter } = require('events');
const crypto = require('crypto');
const mineflayer = require('mineflayer');
let mineflayerViewer = null;
try {
  const viewerModule = require('prismarine-viewer');
  mineflayerViewer = viewerModule.mineflayer || viewerModule.default || null;
} catch (error) {
  mineflayerViewer = null;
}

function cleanText(value, max = 255) {
  return String(value || '')
    .trim()
    .slice(0, max);
}

function cleanUsername(value) {
  return cleanText(value, 16)
    .replace(/[^A-Za-z0-9_]/g, '')
    .slice(0, 16);
}

function cleanHost(value) {
  return cleanText(value, 190)
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '');
}

function cleanPort(value) {
  const port = Number.parseInt(value || 25565, 10);
  return Number.isNaN(port) ? 25565 : Math.min(65535, Math.max(1, port));
}

function makeId() {
  return crypto.randomBytes(8).toString('hex');
}

function cleanPassword(value) {
  return cleanText(value, 80)
    .replace(/\s+/g, '')
    .replace(/[^A-Za-z0-9_@#.-]/g, '');
}

function cleanChatHtml(value) {
  const html = String(value || '').slice(0, 4000);
  if (!html) return '';
  return html
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(['"]).*?\1/gi, '')
    .replace(/\s(href|src)\s*=\s*(['"])\s*javascript:[\s\S]*?\2/gi, '');
}

function textureVersion(version) {
  const value = cleanText(version, 32);
  if (!value || value === 'auto') return '1.21.4';
  if (value === '1.16.5') return '1.16.4';
  if (value === '1.18.2') return '1.18.1';
  if (value === '1.19.4') return '1.19';
  if (value === '1.20.4') return '1.20.1';
  if (
    value === '1.21.11' ||
    value === '1.21.9' ||
    value === '1.21.8' ||
    value === '1.21.6' ||
    value === '1.21.5' ||
    value === '1.21.3'
  )
    return '1.21.4';
  if (value === '1.8.9') return '1.8.8';
  return value;
}

function itemPayload(item, index, version) {
  if (!item) return null;
  return {
    index,
    name: item.name,
    displayName: item.displayName,
    count: item.count,
    slot: item.slot,
    type: item.type,
    icon: `/viewer-textures/${textureVersion(version)}/items/${item.name}.png`,
  };
}

class BotManager extends EventEmitter {
  constructor(options) {
    super();
    this.config = options.config;
    this.store = options.store;
    this.records = new Map();
    this.bots = new Map();
    this.timers = new Map();
    this.viewers = new Map();
    this.browserSessions = new Map();
    this.loadStored();
  }

  loadStored() {
    for (const item of this.store.read()) {
      const record = this.normalizeRecord(item, false);
      this.records.set(record.id, record);
      if (this.config.autoStartStored && record.autoStart) {
        this.start(record.id).catch(() => {});
      }
    }
  }

  save() {
    this.store.write(
      [...this.records.values()].map((record) => ({
        ...record,
        status: record.status === 'online' ? 'stopped' : record.status,
        connectedAt: null,
        lastError: record.lastError || '',
      })),
    );
  }

  normalizeRecord(input, isNew = true) {
    const now = new Date().toISOString();
    const username = cleanUsername(input.username || input.nick || input.name);
    const host = cleanHost(input.host || input.server || input.ip);
    if (!username) throw new Error('Enter a bot username.');
    if (!host) throw new Error('Enter a server address.');

    const record = {
      id: cleanText(input.id, 64) || makeId(),
      username,
      password: cleanPassword(input.password || input.botPassword || input.bot_password),
      host,
      port: cleanPort(input.port),
      version: cleanText(input.version || this.config.defaultVersion, 32) || 'auto',
      auth: cleanText(input.auth || this.config.defaultAuth, 32) || 'offline',
      status: cleanText(input.status, 32) || 'stopped',
      autoStart: Boolean(input.autoStart),
      browserSession: input.browserSession
        ? {
            id: cleanText(input.browserSession.id, 120),
            stopOnClose: Boolean(input.browserSession.stopOnClose),
            expiresAt: Number(input.browserSession.expiresAt) || 0,
          }
        : null,
      antiAfk: {
        jump: Boolean(input.antiAfk && input.antiAfk.jump),
        rotate: Boolean(input.antiAfk && input.antiAfk.rotate),
        walk: Boolean(input.antiAfk && input.antiAfk.walk),
        intervalMs: Math.min(
          300000,
          Math.max(5000, Number(input.antiAfk && input.antiAfk.intervalMs) || 30000),
        ),
      },
      autoCommands: Array.isArray(input.autoCommands)
        ? input.autoCommands
            .map((item) => ({
              command: cleanText(item.command, 120),
              intervalMs: Math.min(3600000, Math.max(10000, Number(item.intervalMs) || 300000)),
            }))
            .filter((item) => item.command)
        : [],
      chatReply: {
        enabled: Boolean(input.chatReply && input.chatReply.enabled),
        message: cleanText(input.chatReply && input.chatReply.message, 180),
      },
      logs: Array.isArray(input.logs) ? input.logs.slice(-this.config.logLimit) : [],
      createdAt: input.createdAt || now,
      updatedAt: now,
      connectedAt: input.connectedAt || null,
      lastError: cleanText(input.lastError, 500),
    };

    if (isNew && this.records.has(record.id)) {
      throw new Error('Bu bot zaten var');
    }

    return record;
  }

  list() {
    return [...this.records.values()].map((record) => this.publicRecord(record));
  }

  get(id) {
    const record = this.records.get(String(id));
    if (!record) throw new Error('Bot not found.');
    return record;
  }

  publicRecord(record) {
    const bot = this.bots.get(record.id);
    const viewer = this.viewers.get(record.id);
    return {
      ...record,
      online: this.bots.has(record.id),
      viewer: viewer ? { port: viewer.port, url: viewer.url } : null,
      browserSession: record.browserSession
        ? {
            stopOnClose: Boolean(record.browserSession.stopOnClose),
            expiresAt: record.browserSession.expiresAt || 0,
          }
        : null,
      state: bot ? this.botState(bot) : null,
      logs: record.logs.slice(-this.config.logLimit),
    };
  }

  botState(bot) {
    const pos = bot.entity && bot.entity.position ? bot.entity.position : null;
    return {
      health: typeof bot.health === 'number' ? bot.health : null,
      food: typeof bot.food === 'number' ? bot.food : null,
      game: bot.game || null,
      players: bot.players ? Object.keys(bot.players).length : 0,
      position: pos
        ? {
            x: Number(pos.x.toFixed(2)),
            y: Number(pos.y.toFixed(2)),
            z: Number(pos.z.toFixed(2)),
          }
        : null,
    };
  }

  create(input) {
    if (this.records.size >= this.config.maxBots) {
      throw new Error('Bot limiti dolu');
    }
    const record = this.normalizeRecord(input, true);
    this.records.set(record.id, record);
    this.save();
    this.emitSnapshot('bot:created', record);
    return this.publicRecord(record);
  }

  update(id, input) {
    const old = this.get(id);
    const record = this.normalizeRecord(
      { ...old, ...input, id: old.id, createdAt: old.createdAt },
      false,
    );
    this.records.set(record.id, record);
    this.save();
    this.emitSnapshot('bot:updated', record);
    return this.publicRecord(record);
  }

  browserSessionPayload(input = {}) {
    const sessionId = cleanText(
      input.pageSessionId || input.page_session_id || input.sessionId || input.session_id,
      120,
    );
    const ttl = Math.min(
      300000,
      Math.max(15000, Number(input.heartbeatTtl || input.heartbeat_ttl) || 65000),
    );
    return {
      id: sessionId,
      stopOnClose:
        input.stopOnClose === true ||
        input.stop_on_close === true ||
        input.stopOnClose === 1 ||
        input.stop_on_close === 1 ||
        input.stopOnClose === '1' ||
        input.stop_on_close === '1',
      expiresAt: Date.now() + ttl,
    };
  }

  touchBrowserSession(id, input = {}) {
    const record = this.get(id);
    const session = this.browserSessionPayload(input);
    if (!session.id) return this.publicRecord(record);
    record.browserSession = session;
    record.updatedAt = new Date().toISOString();
    if (session.stopOnClose) {
      this.scheduleBrowserSession(record);
    } else {
      this.clearBrowserSession(record.id);
    }
    this.save();
    this.emitSnapshot('bot:status', record);
    return this.publicRecord(record);
  }

  scheduleBrowserSession(record) {
    this.clearBrowserSession(record.id);
    if (!record.browserSession || !record.browserSession.stopOnClose) return;
    const delay = Math.max(1000, Number(record.browserSession.expiresAt || 0) - Date.now());
    const timer = setTimeout(() => {
      const current = this.records.get(record.id);
      if (!current || !current.browserSession || !current.browserSession.stopOnClose) return;
      if (Number(current.browserSession.expiresAt || 0) > Date.now()) {
        this.scheduleBrowserSession(current);
        return;
      }
      this.stop(record.id, 'browser-session-timeout').catch(() => {});
    }, delay + 1000);
    this.browserSessions.set(record.id, timer);
  }

  clearBrowserSession(id) {
    const key = String(id);
    const timer = this.browserSessions.get(key);
    if (timer) clearTimeout(timer);
    this.browserSessions.delete(key);
  }

  remove(id) {
    const record = this.get(id);
    this.stop(id, 'deleted');
    this.clearBrowserSession(record.id);
    this.records.delete(record.id);
    this.save();
    this.emit('bot:deleted', { id: record.id });
  }

  async start(id, sessionOptions = {}) {
    const record = this.get(id);
    this.touchBrowserSession(record.id, sessionOptions);
    if (this.bots.has(record.id)) {
      return this.publicRecord(record);
    }

    record.status = 'connecting';
    record.lastError = '';
    record.updatedAt = new Date().toISOString();
    this.addLog(record, 'system', `Connecting: ${record.host}:${record.port}`);
    this.emitSnapshot('bot:status', record);

    const botOptions = {
      host: record.host,
      port: record.port,
      username: record.username,
      auth: record.auth === 'microsoft' ? 'microsoft' : 'offline',
      hideErrors: true,
    };
    if (record.version && record.version !== 'auto') {
      botOptions.version = record.version;
    }

    const bot = mineflayer.createBot(botOptions);
    this.bots.set(record.id, bot);
    this.bindBot(record, bot);
    return this.publicRecord(record);
  }

  bindBot(record, bot) {
    const markOffline = (status, reason) => {
      this.clearTimers(record.id);
      this.stopViewer(record.id);
      if (this.bots.get(record.id) === bot) {
        this.bots.delete(record.id);
      }
      record.status = status;
      record.connectedAt = null;
      record.updatedAt = new Date().toISOString();
      if (reason) record.lastError = cleanText(reason, 500);
      this.addLog(record, 'system', reason ? `${status}: ${reason}` : status);
      this.save();
      this.emitSnapshot('bot:status', record);
    };

    bot.once('login', () => {
      record.status = 'online';
      record.connectedAt = new Date().toISOString();
      record.updatedAt = record.connectedAt;
      this.addLog(record, 'system', 'Signed in to the server.');
      this.save();
      this.emitSnapshot('bot:status', record);
    });

    bot.once('spawn', () => {
      this.addLog(record, 'system', 'The bot joined the world.');
      this.startAuthCommands(record);
      this.startTimers(record);
      this.emitSnapshot('bot:status', record);
    });

    bot.on('message', (message) => {
      const text = message.toString();
      const html = typeof message.toHTML === 'function' ? message.toHTML() : '';
      this.addLog(record, 'chat', text, html);
      this.handleAuthPrompt(record, text);
      this.emit('bot:chat', {
        id: record.id,
        username: record.username,
        message: text,
        at: new Date().toISOString(),
      });
      if (
        record.chatReply.enabled &&
        record.chatReply.message &&
        text.toLowerCase().includes(record.username.toLowerCase())
      ) {
        this.sendChat(record.id, record.chatReply.message).catch(() => {});
      }
    });

    bot.on('health', () => {
      this.emit('bot:metrics', {
        id: record.id,
        health: bot.health,
        food: bot.food,
        at: new Date().toISOString(),
      });
    });

    bot.on('kicked', (reason) =>
      markOffline('kicked', typeof reason === 'string' ? reason : JSON.stringify(reason)),
    );
    bot.on('end', (reason) =>
      markOffline('stopped', cleanText(reason || 'Connection closed', 500)),
    );
    bot.on('error', (error) => {
      record.lastError = cleanText(error && error.message ? error.message : error, 500);
      this.addLog(record, 'error', record.lastError);
      this.emitSnapshot('bot:error', record);
    });
  }

  startTimers(record) {
    this.clearTimers(record.id);
    const bot = this.bots.get(record.id);
    if (!bot) return;

    const timers = [];
    if (record.antiAfk.jump || record.antiAfk.rotate || record.antiAfk.walk) {
      timers.push(
        setInterval(() => {
          const activeBot = this.bots.get(record.id);
          if (!activeBot || !activeBot.entity) return;
          if (record.antiAfk.jump) {
            activeBot.setControlState('jump', true);
            setTimeout(() => activeBot.setControlState('jump', false), 600);
          }
          if (record.antiAfk.walk) {
            activeBot.setControlState('forward', true);
            setTimeout(() => activeBot.setControlState('forward', false), 1200);
          }
          if (record.antiAfk.rotate) {
            activeBot
              .look(activeBot.entity.yaw + 0.8, activeBot.entity.pitch, true)
              .catch(() => {});
          }
        }, record.antiAfk.intervalMs),
      );
    }

    for (const item of record.autoCommands) {
      timers.push(
        setInterval(() => {
          this.sendChat(record.id, item.command).catch(() => {});
        }, item.intervalMs),
      );
    }

    this.timers.set(record.id, timers);
  }

  startAuthCommands(record) {
    const password = cleanPassword(record.password);
    if (!password) return;
    const commands = [`/register ${password} ${password}`, `/login ${password}`];
    commands.forEach((command, index) => {
      setTimeout(
        () => {
          const activeBot = this.bots.get(record.id);
          if (!activeBot) return;
          try {
            activeBot.chat(command);
            this.addLog(record, 'outgoing', command.split(password).join('******'));
            this.emit('bot:outgoing', {
              id: record.id,
              message: command,
              at: new Date().toISOString(),
            });
            this.emitSnapshot('bot:status', record);
          } catch (error) {
            this.addLog(record, 'error', error && error.message ? error.message : error);
          }
        },
        1800 + index * 2200,
      );
    });
  }

  sendAuthCommand(record, command) {
    const password = cleanPassword(record.password);
    const activeBot = this.bots.get(record.id);
    if (!activeBot || !password || !command) return;
    const now = Date.now();
    if (record.lastAuthCommandAt && now - record.lastAuthCommandAt < 3500) return;
    record.lastAuthCommandAt = now;
    try {
      activeBot.chat(command);
      this.addLog(record, 'outgoing', command.split(password).join('******'));
      this.emit('bot:outgoing', { id: record.id, message: command, at: new Date().toISOString() });
      this.emitSnapshot('bot:status', record);
    } catch (error) {
      this.addLog(record, 'error', error && error.message ? error.message : error);
    }
  }

  handleAuthPrompt(record, text) {
    const password = cleanPassword(record.password);
    if (!password) return;
    const normalized = cleanText(text, 1000)
      .toLowerCase()
      .replace(/[ıİ]/g, 'i')
      .replace(/[şŞ]/g, 's')
      .replace(/[ğĞ]/g, 'g')
      .replace(/[üÜ]/g, 'u')
      .replace(/[öÖ]/g, 'o')
      .replace(/[çÇ]/g, 'c');
    if (!normalized) return;
    const needsRegister =
      normalized.includes('/register') ||
      normalized.includes('kayit olun') ||
      normalized.includes('kayit ol') ||
      normalized.includes('register');
    const needsLogin =
      normalized.includes('/login') ||
      normalized.includes('giris yap') ||
      normalized.includes('giris') ||
      normalized.includes('login');
    if (needsRegister) {
      this.sendAuthCommand(record, `/register ${password} ${password}`);
    } else if (needsLogin) {
      this.sendAuthCommand(record, `/login ${password}`);
    }
  }

  clearTimers(id) {
    for (const timer of this.timers.get(String(id)) || []) {
      clearInterval(timer);
    }
    this.timers.delete(String(id));
  }

  async stop(id, reason = 'stopped') {
    const record = this.get(id);
    const bot = this.bots.get(record.id);
    this.clearTimers(record.id);
    this.clearBrowserSession(record.id);
    this.stopViewer(record.id);
    if (bot) {
      this.bots.delete(record.id);
      try {
        bot.quit(reason);
      } catch (error) {
        try {
          bot.end(reason);
        } catch (ignored) {}
      }
    }
    record.status = 'stopped';
    record.browserSession = null;
    record.connectedAt = null;
    record.updatedAt = new Date().toISOString();
    this.addLog(record, 'system', 'Bot stopped.');
    this.save();
    this.emitSnapshot('bot:status', record);
    return this.publicRecord(record);
  }

  async restart(id, options = {}) {
    await this.stop(id, 'restart');
    return this.start(id, options);
  }

  async sendChat(id, message) {
    const record = this.get(id);
    const text = cleanText(message, 256);
    if (!text) throw new Error('Enter a message.');
    const bot = this.bots.get(record.id);
    if (!bot) throw new Error('The bot is offline.');
    bot.chat(text);
    this.addLog(record, 'outgoing', text);
    this.emit('bot:outgoing', { id: record.id, message: text, at: new Date().toISOString() });
    return this.publicRecord(record);
  }

  async quickAction(id, action, payload = {}) {
    const target = cleanText(payload.target || payload.player || '', 32);
    const map = {
      home: '/home',
      sethome: '/sethome',
      spawn: '/spawn',
      tpa: target ? `/tpa ${target}` : '',
    };
    const command = map[String(action || '').toLowerCase()];
    if (!command) throw new Error('Unknown quick command.');
    return this.sendChat(id, command);
  }

  inventory(id) {
    const record = this.get(id);
    const bot = this.bots.get(record.id);
    if (!bot) throw new Error('The bot is offline.');
    const items = (bot.inventory && bot.inventory.items ? bot.inventory.items() : []).map(
      (item, index) => itemPayload(item, index, record.version),
    );
    const slots =
      bot.inventory && bot.inventory.slots
        ? bot.inventory.slots.map((item, index) => itemPayload(item, index, record.version))
        : [];
    return { items, slots, textureVersion: textureVersion(record.version) };
  }

  state(id) {
    const record = this.get(id);
    const bot = this.bots.get(record.id);
    if (!bot) throw new Error('The bot is offline.');
    return this.botState(bot);
  }

  startViewer(id) {
    if (!this.config.viewerEnabled) {
      throw new Error('The 3D viewer is disabled.');
    }
    if (typeof mineflayerViewer !== 'function') {
      throw new Error('Could not load the 3D viewer.');
    }
    const record = this.get(id);
    const bot = this.bots.get(record.id);
    if (!bot) throw new Error('The bot is offline.');
    const current = this.viewers.get(record.id);
    if (current) return current;

    const usedPorts = new Set([...this.viewers.values()].map((viewer) => viewer.port));
    let port = this.config.viewerPortStart;
    while (usedPorts.has(port)) port++;
    mineflayerViewer(bot, { port, firstPerson: true, viewDistance: 4 });
    const publicHost = this.config.viewerPublicHost || 'localhost';
    const viewer = { port, url: `http://${publicHost}:${port}` };
    this.viewers.set(record.id, viewer);
    this.addLog(record, 'system', `3D viewer ready: ${viewer.url}`);
    this.emitSnapshot('bot:status', record);
    return viewer;
  }

  stopViewer(id) {
    const recordId = String(id);
    const bot = this.bots.get(recordId);
    if (bot && bot.viewer && typeof bot.viewer.close === 'function') {
      try {
        bot.viewer.close();
      } catch (error) {}
    }
    this.viewers.delete(recordId);
  }

  addLog(record, type, message, html = '') {
    record.logs.push({
      type,
      message: cleanText(message, 1000),
      html: cleanChatHtml(html),
      at: new Date().toISOString(),
    });
    record.logs = record.logs.slice(-this.config.logLimit);
  }

  emitSnapshot(event, record) {
    this.emit(event, this.publicRecord(record));
  }
}

module.exports = BotManager;
