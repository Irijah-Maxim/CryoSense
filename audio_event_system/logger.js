const fs = require('fs');
const path = require('path');

class EventLogger {
  constructor({ outDir = 'events', jsonLog = 'events_log.json', csvLog = 'events_log.csv', mongoClient = null } = {}) {
    this.outDir = outDir;
    this.jsonLog = jsonLog;
    this.csvLog = csvLog;
    this.mongoClient = mongoClient;
    if (!fs.existsSync(this.outDir)) fs.mkdirSync(this.outDir, { recursive: true });
    this._ensureCsv();
  }

  _ensureCsv() {
    if (!fs.existsSync(this.csvLog)) {
      fs.writeFileSync(this.csvLog, 'timestamp,label,confidence,duration,file,features\n', 'utf8');
    }
  }

  log(label, confidence, duration, filename, features = {}, metadata = {}) {
    const entry = {
      timestamp: new Date().toISOString(),
      label,
      confidence: Number(confidence),
      duration: Number(duration),
      file: filename,
      features,
      metadata,
    };
    // append json
    try {
      const arr = fs.existsSync(this.jsonLog) ? JSON.parse(fs.readFileSync(this.jsonLog, 'utf8')) : [];
      arr.push(entry);
      fs.writeFileSync(this.jsonLog, JSON.stringify(arr, null, 2), 'utf8');
    } catch (e) {
      console.error('Error writing JSON log', e);
    }
    // append csv
    try {
      const vals = [entry.timestamp, entry.label, entry.confidence, entry.duration, entry.file, JSON.stringify(entry.features)].map(v => String(v).replace(/\n/g, ' '));
      fs.appendFileSync(this.csvLog, vals.join(',') + '\n', 'utf8');
    } catch (e) {
      console.error('Error writing CSV log', e);
    }
    // optional: write to mongo (if mongoClient provided)
    if (this.mongoClient && typeof this.mongoClient.insertOne === 'function') {
      try {
        this.mongoClient.insertOne(entry).catch(err => console.error('Mongo insert error', err));
      } catch (e) {
        console.error('Mongo write error', e);
      }
    }
    return entry;
  }
}

module.exports = EventLogger;
