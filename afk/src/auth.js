const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password || ''), salt, 64).toString('hex');
  return { salt, hash };
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ''), 'hex');
  const right = Buffer.from(String(b || ''), 'hex');
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

class PanelAuth {
  constructor(config) {
    this.config = config;
    this.ensure();
  }

  ensure() {
    fs.mkdirSync(path.dirname(this.config.panelAuthFile), { recursive: true });
    if (fs.existsSync(this.config.panelAuthFile)) return;
    const password = this.config.panelPassword;
    const hashed = hashPassword(password);
    fs.writeFileSync(
      this.config.panelAuthFile,
      JSON.stringify(
        {
          username: this.config.panelUsername || 'admin',
          password: hashed,
          createdAt: new Date().toISOString(),
        },
        null,
        2,
      ),
    );
  }

  read() {
    this.ensure();
    return JSON.parse(fs.readFileSync(this.config.panelAuthFile, 'utf8'));
  }

  verify(username, password) {
    const auth = this.read();
    if (String(username || '') !== String(auth.username || '')) return false;
    const hashed = auth.password || {};
    const attempt = hashPassword(password, hashed.salt || '');
    return safeEqual(attempt.hash, hashed.hash || '');
  }

  sign(value) {
    return crypto
      .createHmac('sha256', this.config.panelSessionSecret)
      .update(String(value))
      .digest('hex');
  }

  sessionValue(username) {
    const issued = Date.now();
    const body = Buffer.from(JSON.stringify({ username, issued })).toString('base64url');
    return body + '.' + this.sign(body);
  }

  verifySession(cookieValue) {
    const raw = String(cookieValue || '');
    const parts = raw.split('.');
    if (parts.length !== 2) return false;
    if (this.sign(parts[0]) !== parts[1]) return false;
    try {
      const payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
      if (!payload.username) return false;
      const maxAge = 1000 * 60 * 60 * 24 * 7;
      return Date.now() - Number(payload.issued || 0) <= maxAge;
    } catch (error) {
      return false;
    }
  }
}

module.exports = PanelAuth;
