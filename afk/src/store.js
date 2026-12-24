const fs = require('fs');
const path = require('path');

class JsonStore {
  constructor(file) {
    this.file = file;
    this.ensure();
  }

  ensure() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    if (!fs.existsSync(this.file)) {
      fs.writeFileSync(this.file, JSON.stringify({ bots: [] }, null, 2));
    }
  }

  read() {
    this.ensure();
    try {
      const parsed = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      return Array.isArray(parsed.bots) ? parsed.bots : [];
    } catch (error) {
      return [];
    }
  }

  write(bots) {
    this.ensure();
    const cleanBots = Array.isArray(bots) ? bots : [];
    fs.writeFileSync(this.file, JSON.stringify({ bots: cleanBots }, null, 2));
  }
}

module.exports = JsonStore;
