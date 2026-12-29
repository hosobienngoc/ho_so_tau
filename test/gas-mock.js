// Giả lập các dịch vụ Google Apps Script đủ để chạy Code.gs trong Node.
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function toSigned(buf) { return Array.from(buf, (b) => (b > 127 ? b - 256 : b)); }
function toBuf(arr) { return Buffer.from(arr.map((b) => (b < 0 ? b + 256 : b))); }

function createEnv(opts = {}) {
  const FAKE = { now: opts.now || Date.parse('2026-12-12T02:00:00Z') };
  const state = { props: {}, cache: {}, sent: [], triggers: [], fetches: [], fetchResponder: null, ids: 0 };
  const nid = (p) => p + (++state.ids).toString(36).padStart(6, '0') + 'x';

  class FakeDate extends Date {
    constructor(...a) { if (a.length === 0) super(FAKE.now); else super(...a); }
    static now() { return FAKE.now; }
  }

  // ---------- Drive ----------
  const files = {}, folders = {};
  function mkFolder(name, parent) {
    const f = {
      id: nid('fo'), name, parent, trashed: false,
      getId() { return this.id; }, getName() { return this.name; },
      getUrl() { return 'https://drive.google.com/drive/folders/' + this.id; },
      createFolder(n) { return mkFolder(n, this.id); },
      moveTo(folder) { this.parent = folder.getId(); return this; },
      getFoldersByName(n) { const list = Object.values(folders).filter((x) => x.parent === this.id && x.name === n && !x.trashed); return iter(list); },
      getFiles() { return iter(Object.values(files).filter((x) => x.parent === this.id && !x.trashed)); },
      createFile(blob) { return mkFile(blob.getName(), blob.getContentType(), blob.getBytes(), this.id); }
    };
    folders[f.id] = f; return f;
  }
  function mkFile(name, mime, bytes, parent, id) {
    const f = {
      id: id || nid('fi'), name, mime, bytes, parent, trashed: false,
      getId() { return this.id; }, getName() { return this.name; },
      getBlob() { const s = this; return blob(s.bytes, s.mime, s.name); },
      moveTo(folder) { this.parent = folder.getId(); return this; },
      makeCopy(n, folder) { return mkFile(n, this.mime, this.bytes.slice(), folder.getId()); },
      setTrashed(v) { this.trashed = v; },
      setSharing(access, perm) { this.sharing = access + ':' + perm; return this; }
    };
    files[f.id] = f; return f;
  }
  function iter(list) { let i = 0; return { hasNext: () => i < list.length, next: () => list[i++] }; }
  function blob(bytes, mime, name) { return { getBytes: () => bytes.slice(), getContentType: () => mime, getName: () => name }; }
  const DriveApp = {
    Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK' }, Permission: { VIEW: 'VIEW' },
    createFolder: (n) => mkFolder(n, 'ROOT'),
    getFolderById: (id) => { if (!folders[id] || folders[id].trashed) throw new Error('No folder ' + id); return folders[id]; },
    getFileById: (id) => { if (!files[id]) throw new Error('No file ' + id); return files[id]; }
  };

  // ---------- Sheets ----------
  const spreadsheets = {};
  function mkSheet(name) {
    const sh = {
      name, data: [], maxRows: 1000, maxCols: 26, frozen: 0, fmtCalls: 0,
      getName() { return this.name; },
      getLastRow() { for (let r = this.data.length - 1; r >= 0; r--) if ((this.data[r] || []).some((v) => v !== '' && v !== undefined)) return r + 1; return 0; },
      getLastColumn() { let m = 0; this.data.forEach((row) => { for (let c = row.length - 1; c >= 0; c--) if (row[c] !== '' && row[c] !== undefined) { m = Math.max(m, c + 1); break; } }); return m; },
      getMaxRows() { return Math.max(this.maxRows, this.data.length); },
      getMaxColumns() { return this.maxCols; },
      insertColumnsAfter(_, n) { this.maxCols += n; },
      setFrozenRows(n) { this.frozen = n; },
      deleteRow(r) { this.data.splice(r - 1, 1); },
      getDataRange() { const lr = Math.max(1, this.getLastRow()), lc = Math.max(1, this.getLastColumn()); return this.getRange(1, 1, lr, lc); },
      getRange(row, col, nr = 1, nc = 1) {
        const sheet = this;
        if (typeof row === 'string') throw new Error('A1 not supported in mock');
        const range = {
          setNumberFormat() { sheet.fmtCalls++; return range; }, setFontWeight() { return range; }, setBackground() { return range; }, setFontColor() { return range; },
          setValues(vals) {
            if (vals.length !== nr || vals.some((r) => r.length !== nc)) throw new Error(`setValues size mismatch ${vals.length}x${vals[0].length} vs ${nr}x${nc}`);
            vals.forEach((r, i) => { const ri = row - 1 + i; while (sheet.data.length <= ri) sheet.data.push([]); r.forEach((v, j) => { sheet.data[ri][col - 1 + j] = v; }); });
            if (col - 1 + nc > sheet.maxCols) throw new Error('Column out of range');
            return range;
          },
          getValues() { const out = []; for (let i = 0; i < nr; i++) { const src = sheet.data[row - 1 + i] || []; const r = []; for (let j = 0; j < nc; j++) { const v = src[col - 1 + j]; r.push(v === undefined ? '' : v); } out.push(r); } return out; }
        };
        return range;
      }
    };
    return sh;
  }
  function mkSpreadsheet(name) {
    const id = nid('ss');
    const ss = {
      id, name, sheets: [mkSheet('Sheet1')],
      getId() { return id; }, getUrl() { return 'https://docs.google.com/spreadsheets/d/' + id; },
      getSheetByName(n) { return this.sheets.find((s) => s.name === n) || null; },
      insertSheet(n) { const s = mkSheet(n); this.sheets.push(s); return s; },
      getSheets() { return this.sheets.slice(); },
      deleteSheet(s) { this.sheets = this.sheets.filter((x) => x !== s); }
    };
    spreadsheets[id] = ss;
    mkFile(name, 'application/vnd.google-apps.spreadsheet', [], 'ROOT', id);
    return ss;
  }
  const SpreadsheetApp = {
    create: mkSpreadsheet,
    openById: (id) => { if (!spreadsheets[id]) throw new Error('No spreadsheet ' + id); return spreadsheets[id]; }
  };

  // ---------- Utilities ----------
  function formatDate(date, tz, pattern) {
    const parts = {};
    new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(date.getTime())).forEach((p) => { parts[p.type] = p.value; });
    let out = '', i = 0;
    while (i < pattern.length) {
      if (pattern[i] === "'") { const j = pattern.indexOf("'", i + 1); out += pattern.slice(i + 1, j); i = j + 1; continue; }
      const m = /^(yyyy|yy|MM|dd|HH|mm|ss)/.exec(pattern.slice(i));
      if (m) { const k = m[1]; out += k === 'yyyy' ? parts.year : k === 'yy' ? parts.year.slice(2) : k === 'MM' ? parts.month : k === 'dd' ? parts.day : k === 'HH' ? parts.hour : k === 'mm' ? parts.minute : parts.second; i += k.length; }
      else { out += pattern[i]; i++; }
    }
    return out;
  }
  const Utilities = {
    DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
    computeDigest: (alg, text) => toSigned(crypto.createHash(alg).update(String(text), 'utf8').digest()),
    getUuid: () => crypto.randomUUID(),
    formatDate,
    base64Decode: (s) => { if (!/^[A-Za-z0-9+/=\s]*$/.test(s)) throw new Error('Invalid base64'); return toSigned(Buffer.from(s, 'base64')); },
    base64Encode: (bytes) => toBuf(bytes).toString('base64'),
    newBlob: (data, mime, name) => blob(typeof data === 'string' ? toSigned(Buffer.from(data, 'utf8')) : data, mime, name),
    // ZIP kiểu "store" (không nén) — đủ để kiểm tra nội dung như Utilities.zip thật
    zip: (blobs, name) => {
      const zlib = require('zlib'); const locals = [], central = []; let off = 0;
      for (const b of blobs) {
        const data = toBuf(b.getBytes()); const fn = Buffer.from(b.getName(), 'utf8'); const crc = zlib.crc32(data) >>> 0;
        const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x800, 6);
        lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(fn.length, 26);
        const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x800, 8);
        ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(fn.length, 28); ch.writeUInt32LE(off, 42);
        locals.push(lh, fn, data); central.push(ch, fn); off += 30 + fn.length + data.length;
      }
      const cd = Buffer.concat(central); const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0);
      end.writeUInt16LE(blobs.length, 8); end.writeUInt16LE(blobs.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
      return blob(toSigned(Buffer.concat([...locals, cd, end])), 'application/zip', name);
    },
    sleep: () => {}
  };

  // ---------- khác ----------
  const PropertiesService = { getScriptProperties: () => ({ getProperty: (k) => (k in state.props ? state.props[k] : null), setProperty: (k, v) => { state.props[k] = String(v); }, deleteProperty: (k) => { delete state.props[k]; } }) };
  const CacheService = { getScriptCache: () => ({ get: (k) => { const e = state.cache[k]; return e && e.exp > FAKE.now ? e.v : null; }, put: (k, v, s) => { state.cache[k] = { v, exp: FAKE.now + (s || 600) * 1000 }; }, remove: (k) => { delete state.cache[k]; } }) };
  const LockService = { getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, releaseLock: () => {} }) };
  const MailApp = {
    sendEmail: (o) => { if (state.mailFail) throw new Error('mail fail'); state.sent.push(o); },
    getRemainingDailyQuota: () => 100 - state.sent.length
  };
  function trigBuilder(fn) {
    const t = { fn, spec: {} };
    const b = {
      timeBased: () => b, everyHours: (n) => { t.spec.everyHours = n; return b; }, everyDays: (n) => { t.spec.everyDays = n; return b; }, atHour: (h) => { t.spec.hour = h; return b; },
      onWeekDay: (d) => { t.spec.weekday = d; return b; }, inTimezone: (z) => { t.spec.tz = z; return b; },
      create: () => { const tr = { getHandlerFunction: () => fn, spec: t.spec }; state.triggers.push(tr); return tr; }
    };
    return b;
  }
  const ScriptApp = {
    WeekDay: { SUNDAY: 'SUNDAY' },
    getService: () => ({ getUrl: () => opts.appUrl || 'https://script.google.com/macros/s/TESTDEPLOY/exec' }),
    getProjectTriggers: () => state.triggers.slice(),
    deleteTrigger: (t) => { state.triggers = state.triggers.filter((x) => x !== t); },
    newTrigger: trigBuilder,
    getOAuthToken: () => 'test-oauth-token'
  };
  const Session = { getEffectiveUser: () => ({ getEmail: () => 'owner@example.com' }) };
  const srcDir = opts.srcDir || path.join(__dirname, '..', 'dist', 'apps-script');
  const HtmlService = {
    XFrameOptionsMode: { ALLOWALL: 'ALLOWALL' },
    createHtmlOutputFromFile: (name) => {
      const f = path.join(opts.assetDir || srcDir, name + '.html');
      if (!fs.existsSync(f)) throw new Error('Không tìm thấy tệp HTML có tên ' + name + '.');
      const html = fs.readFileSync(f, 'utf8');
      // Như Apps Script: nội dung ngoài <script> có "</..." lạc chỗ thì báo lỗi HTML hỏng
      if (/<\//.test(html.replace(/<script>[\s\S]*?<\/script>/g, ''))) throw new Error('Malformed HTML content: ' + name);
      return { getContent: () => html };
    },
    createTemplateFromFile: (name) => {
      const tpl = {
        evaluate() {
          const file = opts.htmlFile || path.join(srcDir, name + '.html');
          let html = fs.readFileSync(file, 'utf8');
          const scriptlets = html.match(/<\?[\s\S]*?\?>/g) || [];
          if (scriptlets.length !== 1 || scriptlets[0] !== '<?!= boot ?>') throw new Error('Unexpected scriptlets: ' + scriptlets.join(' | ').slice(0, 200));
          html = html.replace('<?!= boot ?>', () => tpl.boot);
          const out = { content: html, title: '', meta: {}, setTitle(t) { this.title = t; return out; }, addMetaTag(k, v) { this.meta[k] = v; return out; }, setXFrameOptionsMode() { return out; }, setFaviconUrl(u) { this.favicon = u; return out; }, getContent() { return this.content; } };
          return out;
        }
      };
      return tpl;
    }
  };
  const UrlFetchApp = {
    fetch: (url, o) => {
      state.fetches.push({ url, o });
      const r = state.fetchResponder ? state.fetchResponder(url, o) : { code: 200, body: '{}' };
      return { getContentText: () => r.body, getResponseCode: () => r.code };
    }
  };

  const ContentService = {
    MimeType: { JSON: 'application/json', TEXT: 'text/plain' },
    createTextOutput: (text) => { const o = { text: String(text), mime: 'text/plain', setMimeType(m) { this.mime = m; return o; }, getContent() { return this.text; }, getMimeType() { return this.mime; } }; return o; }
  };

  const ctx = {
    Date: FakeDate, console: opts.quiet === false ? console : { log() {}, error() {}, warn() {} },
    SpreadsheetApp, DriveApp, Utilities, PropertiesService, CacheService, LockService, MailApp, ScriptApp, Session, HtmlService, UrlFetchApp, ContentService,
    JSON, Math, Object, Array, String, Number, Error, RegExp, parseInt, isNaN, encodeURIComponent
  };
  vm.createContext(ctx);
  const code = fs.readFileSync(opts.codeFile || path.join(srcDir, 'Code.gs'), 'utf8');
  vm.runInContext(code, ctx, { filename: 'Code.gs' });

  const env = {
    ctx, state, files, folders, spreadsheets, FAKE,
    advance(ms) { FAKE.now += ms; },
    setNow(iso) { FAKE.now = Date.parse(iso); },
    api(token, action, payload) { return JSON.parse(ctx.api(token, action, JSON.stringify(payload || {}))); },
    post(body) { const out = ctx.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body), type: 'text/plain' } }); return { mime: out.getMimeType(), json: JSON.parse(out.getContent()) }; },
    ok(token, action, payload) { const r = env.api(token, action, payload); if (!r.ok) throw new Error(action + ' failed: ' + r.error); return r.data; },
    sheet(name) { const ss = spreadsheets[state.props.DB_ID]; return ss.getSheetByName(name); }
  };
  return env;
}

module.exports = { createEnv };
