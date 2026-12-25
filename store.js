/* Dữ liệu trên máy (IndexedDB), hàng đợi thay đổi và đồng bộ với máy chủ. */
(function () {
  'use strict';
  const C = self.Core;
  const OFFLINE_DAYS = 7;

  /* ---------- IndexedDB ---------- */
  let dbp;
  function db() {
    dbp = dbp || new Promise((ok, no) => {
      const r = indexedDB.open('bienngoc', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    });
    return dbp;
  }
  async function idb(mode, fn) {
    const d = await db();
    return new Promise((ok, no) => {
      const tx = d.transaction('kv', mode);
      const req = fn(tx.objectStore('kv'));
      tx.oncomplete = () => ok(req.result);
      tx.onerror = () => no(tx.error);
      tx.onabort = () => no(tx.error);
    });
  }
  const kv = {
    get: (k) => idb('readonly', (s) => s.get(k)),
    set: (k, v) => idb('readwrite', (s) => s.put(v, k)),
    del: (k) => idb('readwrite', (s) => s.delete(k)),
    keys: () => idb('readonly', (s) => s.getAllKeys()),
  };

  /* ---------- Trạng thái ---------- */
  const emptyData = () => ({ boats: [], crew: [], trips: [], leaves: [], adjust: [], settings: [], images: [], rosters: [], plans: [], contracts: [], notices: [] });
  const isUpload = (o) => o.type === 'image.upload' || o.type === 'roster.upload';
  const state = {
    user: null, token: '', base: emptyData(), view: emptyData(), rev: -1, stamp: '', from: '',
    outbox: [], online: navigator.onLine, syncing: false, lastSync: 0, error: '', version: 0,
  };
  const listeners = [];
  function emit(reason) {
    state.version++;
    listeners.forEach((f) => f(reason));
  }

  function apiUrl() {
    return (self.BN_CONFIG && self.BN_CONFIG.API_URL) || localStorage.getItem('bn_api') || '';
  }

  class ApiError extends Error {
    constructor(code, message) {
      super(message);
      this.code = code;
    }
  }

  async function call(action, payload) {
    const url = apiUrl();
    if (!url) throw new ApiError('SETUP', 'Chưa cấu hình địa chỉ máy chủ.');
    let res;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 120000);
    try {
      // Gửi dạng text/plain để trình duyệt không chặn (Apps Script không xử lý preflight).
      res = await fetch(url, { method: 'POST', body: JSON.stringify(Object.assign({ action, token: state.token }, payload)), redirect: 'follow', signal: ctl.signal });
      res = await res.json();
    } catch (e) {
      state.online = false;
      throw new ApiError('OFFLINE', 'Không kết nối được máy chủ.');
    } finally {
      clearTimeout(timer);
    }
    state.online = true;
    if (!res.ok) throw new ApiError(res.code, res.message);
    return res;
  }

  /* ---------- Đăng nhập ---------- */
  const enc = new TextEncoder();
  const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  async function verifier(password, salt) {
    const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 150000 }, key, 256));
  }
  const ukey = (name) => String(name || '').trim().toLowerCase();

  async function saveProfile(extra) {
    if (!state.user) return;
    const key = ukey(state.user.username);
    const old = (await kv.get('profile:' + key)) || {};
    await kv.set('profile:' + key, Object.assign(old, { user: state.user, token: state.token, lastSync: state.lastSync }, extra));
  }
  async function saveData() {
    const key = ukey(state.user.username);
    await kv.set('data:' + key, { base: state.base, rev: state.rev, stamp: state.stamp, from: state.from });
  }
  async function saveOutbox() {
    await kv.set('outbox:' + ukey(state.user.username), state.outbox);
  }

  async function open(profile) {
    const key = ukey(profile.user.username);
    state.user = profile.user;
    state.token = profile.token || '';
    state.lastSync = profile.lastSync || 0;
    const d = await kv.get('data:' + key);
    state.base = d ? d.base : emptyData();
    state.rev = d ? d.rev : -1;
    state.stamp = d ? d.stamp : '';
    state.from = d ? d.from : '';
    state.outbox = (await kv.get('outbox:' + key)) || [];
    state.outbox.forEach((o) => o.status === 'sending' && (o.status = 'queued'));
    state.error = '';
    rebuild();
    await kv.set('current', key);
  }

  async function login(username, password) {
    const key = ukey(username);
    try {
      state.token = '';
      const res = await call('login', { username, password, device: navigator.userAgent.slice(0, 120) });
      const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
      await open({ user: res.user, token: res.token, lastSync: Date.now() });
      await saveProfile({ salt, verifier: await verifier(password, salt), locked: false, fails: 0 });
      // Mẫu Excel có thông tin cá nhân: không giữ lại trên máy của tài khoản nhân viên.
      if (res.user.role === 'staff') await kv.del('templates');
      return { offline: false };
    } catch (e) {
      if (e.code !== 'OFFLINE') throw e;
      // Mất mạng: cho mở dữ liệu đã lưu nếu máy này từng đăng nhập và đồng bộ trong 7 ngày.
      const p = await kv.get('profile:' + key);
      if (!p || !p.verifier) throw new ApiError('OFFLINE', 'Không có mạng. Máy này chưa từng đăng nhập tài khoản đó.');
      if (p.fails >= 5) throw new ApiError('LOCKED', 'Sai mật khẩu quá nhiều lần. Cần có mạng để đăng nhập.');
      if ((await verifier(password, p.salt)) !== p.verifier) {
        p.fails = (p.fails || 0) + 1;
        await kv.set('profile:' + key, p);
        throw new ApiError('LOGIN', 'Sai mật khẩu.');
      }
      if (Date.now() - (p.lastSync || 0) > OFFLINE_DAYS * 86400000) {
        throw new ApiError('OFFLINE', 'Đã quá ' + OFFLINE_DAYS + ' ngày chưa đồng bộ. Cần có mạng để đăng nhập.');
      }
      p.fails = 0;
      p.locked = false;
      await kv.set('profile:' + key, p);
      await open(p);
      return { offline: true };
    }
  }

  /* Mở lại phiên đang đăng nhập khi khởi động ứng dụng. */
  async function resume() {
    const key = await kv.get('current');
    if (!key) return false;
    const p = await kv.get('profile:' + key);
    if (!p || p.locked || !p.token) return false;
    if (!navigator.onLine && Date.now() - (p.lastSync || 0) > OFFLINE_DAYS * 86400000) return false;
    await open(p);
    return true;
  }

  async function logout() {
    if (state.user) {
      if (state.token) call('logout').catch(() => {});
      await saveProfile({ token: '', locked: true });
    }
    await kv.del('current');
    Object.assign(state, { user: null, token: '', base: emptyData(), view: emptyData(), outbox: [], rev: -1, stamp: '', from: '' });
    emit('logout');
  }

  async function wipeDevice() {
    for (const k of await kv.keys()) await kv.del(k);
    localStorage.removeItem('bn_api');
    location.reload();
  }

  /* Máy chủ từ chối phiên: xoá dữ liệu đã tải, giữ các thay đổi chưa gửi. */
  async function expire(message) {
    const key = ukey(state.user.username);
    await kv.del('profile:' + key);
    await kv.del('data:' + key);
    await kv.del('templates');
    await kv.del('current');
    Object.assign(state, { user: null, token: '', base: emptyData(), view: emptyData(), outbox: [], error: message });
    emit('logout');
  }

  async function changePassword(oldPassword, newPassword) {
    const res = await call('changePassword', { oldPassword, newPassword });
    state.user = res.user;
    const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
    await saveProfile({ salt, verifier: await verifier(newPassword, salt) });
    emit('user');
    sync();
  }

  /* ---------- Thay đổi và đồng bộ ---------- */
  function rebuild() {
    const view = C.clone(state.base);
    view.rosters = view.rosters || [];
    view.plans = view.plans || [];
    view.contracts = view.contracts || [];
    view.notices = view.notices || [];
    for (const op of state.outbox) {
      // Bản đang chờ bạn chọn (xung đột) vẫn hiện trên màn hình, để không bị "quay về dữ liệu cũ".
      if (op.status !== 'rejected' && !isUpload(op)) C.applyOp(view, op, state.user);
    }
    state.view = view;
  }

  const newId = (prefix) => prefix + '_' + Date.now().toString(36) + '_' + b64(crypto.getRandomValues(new Uint8Array(6))).replace(/[^A-Za-z0-9]/g, 'x');

  /* Phiên bản của bản ghi theo dữ liệu máy chủ mà máy này đang có. */
  function versionOf(op) {
    const [table, id] = C.opTarget(op);
    const rec = (state.view[table] || []).find((x) => x.id === id);
    return rec ? rec.v || 0 : 0;
  }
  const MERGEABLE = ['trip.save', 'crew.save', 'boat.save', 'adjust.set', 'sheet.set', 'quota.set', 'leave.save', 'plan.save', 'plan.max'];

  /* Ghi một hay nhiều thay đổi: thấy ngay trên máy, gửi đi khi có mạng. */
  async function change(ops) {
    for (const input of [].concat(ops)) {
      const op = Object.assign({ opId: newId('op'), status: 'queued', at: Date.now() }, input);
      if (isUpload(op)) {
        // Ảnh danh bạ mới thay ảnh cũ còn chưa gửi của cùng ngày, cùng tàu.
        if (op.type === 'roster.upload') state.outbox = state.outbox.filter((o) => !(o.type === 'roster.upload' && o.date === op.date && o.boatId === op.boatId && o.status !== 'sending'));
        state.outbox.push(op);
        continue;
      }
      const target = C.opTarget(op).join('/');
      const sameKey = state.outbox.filter((o) => o.status === 'queued' && !isUpload(o) && C.opTarget(o).join('/') === target);
      const last = sameKey[sameKey.length - 1];
      const held = state.outbox.find((o) => o.status === 'conflict' && C.opTarget(o).join('/') === target);
      if (held && held.type === op.type && MERGEABLE.includes(op.type)) {
        // Sửa tiếp bản đang xung đột: gộp vào đó để lựa chọn luôn là nội dung mới nhất.
        Object.assign(held, op, { opId: op.opId, base: held.base, status: 'conflict', current: held.current });
        api.onNote('Thay đổi này chưa lên máy chủ. Hãy chọn bản muốn giữ ở khung phía trên.', 'warn');
        rebuild();
        continue;
      }
      if (held && op.type === 'leave.delete') state.outbox = state.outbox.filter((o) => o !== held);
      if (op.type === 'leave.delete' && sameKey.length && sameKey[0].type === 'leave.save' && sameKey[0].base === 0) {
        state.outbox = state.outbox.filter((o) => !sameKey.includes(o));
      } else if (last && !last.sent && last.type === op.type && MERGEABLE.includes(op.type)) {
        // Chỉ gộp vào thay đổi chưa từng gửi: thay đổi đã gửi có thể máy chủ đã ghi rồi.
        const keep = { opId: last.opId, base: last.base, status: 'queued' };
        Object.assign(last, op, keep);
      } else {
        op.base = last ? last.base : versionOf(op);
        state.outbox.push(op);
      }
      rebuild();
    }
    rebuild();
    await saveOutbox();
    emit('change');
    schedule(800);
  }

  function setBaseVersion(table, id, v) {
    const rec = (state.base[table] || []).find((x) => x.id === id);
    if (rec) rec.v = v;
  }
  function rebase(table, id, from, to) {
    for (const o of state.outbox) {
      if ((o.status !== 'queued' && o.status !== 'sending') || isUpload(o)) continue;
      const [t, i] = C.opTarget(o);
      if (t === table && i === id && o.base === from) o.base = to;
    }
  }

  async function pushOps() {
    for (let round = 0; round < 10; round++) {
      const batch = state.outbox.filter((o) => o.status === 'queued' && !isUpload(o)).slice(0, 100);
      if (!batch.length) return;
      batch.forEach((o) => Object.assign(o, { status: 'sending', sent: true }));
      await saveOutbox();
      const sentBase = new Map(batch.map((o) => [o, o.base]));
      let res;
      try {
        res = await call('push', { ops: batch.map((o) => { const x = Object.assign({}, o); delete x.status; delete x.label; delete x.sent; return x; }) });
      } catch (e) {
        batch.forEach((o) => (o.status = 'queued'));
        throw e;
      }
      const byId = C.indexBy(res.results, 'opId');
      for (const op of batch) {
        const r = byId[op.opId];
        if (!r) {
          op.status = 'queued';
          continue;
        }
        if (r.status === 'ok') {
          state.outbox.splice(state.outbox.indexOf(op), 1);
          C.applyOp(state.base, op, state.user);
          setBaseVersion(r.entity, r.id, r.v);
          rebase(r.entity, r.id, op.base, r.v);
          (r.bumped || []).forEach((b) => {
            setBaseVersion(b.entity, b.id, b.to);
            rebase(b.entity, b.id, b.from, b.to);
          });
          if (r.note) api.onNote(r.note);
        } else if (r.status === 'conflict' && op.base !== sentBase.get(op)) {
          // Phiên bản chỉ lệch do chính thay đổi trước của máy này: gửi lại, không hỏi người dùng.
          op.status = 'queued';
        } else if (r.status === 'conflict') {
          op.status = 'conflict';
          op.current = r.current;
        } else {
          op.status = 'rejected';
          op.message = r.message;
        }
      }
      // Cập nhật ngay, để thao tác tiếp theo dùng đúng phiên bản trong khi còn đang tải dữ liệu về.
      rebuild();
      await saveOutbox();
    }
  }

  async function pushImages() {
    for (const op of state.outbox.filter((o) => o.type === 'image.upload' && o.status === 'queued')) {
      // Chờ hồ sơ được lưu xong rồi mới gửi ảnh.
      if (state.outbox.some((o) => (o.type === 'crew.save' && o.record.id === op.personId) || (o.type === 'cert.save' && o.personId === op.personId))) continue;
      try {
        const res = await call('image.upload', {
          opId: op.opId, personId: op.personId, certId: op.certId, side: op.side, mimeType: op.mimeType, base64: op.base64, readOCR: false,
        });
        state.outbox.splice(state.outbox.indexOf(op), 1);
        // Máy chủ giữ một ảnh cho mỗi mặt của bằng: bỏ ảnh cũ cùng mặt khỏi bản đang hiển thị.
        if (op.side !== 'BO_SUNG') state.base.images = state.base.images.filter((x) => !(x.personId === op.personId && x.certId === op.certId && x.side === op.side));
        state.base.images.push(Object.assign({ personId: op.personId }, res.image));
        rebuild();
        // Tải ảnh xong là báo ngay; việc đọc chữ (chậm nhất) chạy riêng để không giữ người dùng chờ.
        api.onImage(Object.assign({}, op, { readOCR: false }), { image: res.image, ocr: null, warnings: [], reading: !!op.readOCR });
        if (op.readOCR) {
          call('image.reread', { personId: op.personId, fileId: res.image.fileId })
            .then((r) => api.onImage(op, { image: res.image, ocr: r.ocr, warnings: r.warnings || [] }))
            .catch(() => api.onImage(op, { image: res.image, ocr: null, warnings: ['Ảnh đã lưu nhưng chưa đọc được chữ (OCR).'] }));
        }
      } catch (e) {
        if (e.code !== 'REJECT') throw e;
        op.status = 'rejected';
        op.message = e.message;
      }
      await saveOutbox();
    }
  }

  async function pushRosters() {
    for (const op of state.outbox.filter((o) => o.type === 'roster.upload' && o.status === 'queued')) {
      op.status = 'sending';
      try {
        const res = await call('roster.upload', { opId: op.opId, date: op.date, boatId: op.boatId, mimeType: op.mimeType, base64: op.base64 });
        const i = state.outbox.indexOf(op);
        if (i >= 0) state.outbox.splice(i, 1);
        state.base.rosters = (state.base.rosters || []).filter((r) => r.id !== res.roster.id).concat([res.roster]);
        rebuild();
        api.onNote('Đã gửi ảnh danh bạ.', 'ok');
      } catch (e) {
        if (e.code !== 'REJECT' && e.code !== 'BAD') {
          op.status = 'queued';
          throw e;
        }
        op.status = 'rejected';
        op.message = e.code === 'BAD' ? 'Máy chủ chưa được cập nhật để nhận ảnh danh bạ.' : e.message;
      }
      await saveOutbox();
    }
  }

  async function pull(from) {
    const res = await call('pull', { rev: from ? -1 : state.rev, stamp: state.stamp, from: from || state.from || undefined });
    state.user = res.user;
    state.rev = res.rev;
    state.stamp = res.stamp;
    if (!res.unchanged) {
      state.base = res.data;
      state.from = res.from;
      rebuild();
      return true;
    }
    return false;
  }

  let running = null;
  let again = false;
  function sync(from) {
    if (!state.user) return Promise.resolve();
    if (running) {
      again = true;
      return from ? running.then(() => sync(from)) : running;
    }
    running = (async () => {
      // Nhường một nhịp để biến running được gán trước khi khối finally có thể chạy.
      await null;
      state.syncing = true;
      emit('status');
      let changed = false;
      try {
        if (!state.token) throw new ApiError('NOTOKEN', 'Đăng nhập lại để đồng bộ.');
        if (state.user.mustChange) return;
        const before = state.outbox.length;
        await pushOps();
        await pushImages();
        await pushRosters();
        changed = before !== state.outbox.length || state.outbox.some((o) => o.status !== 'queued');
        changed = (await pull(from)) || changed;
        state.lastSync = Date.now();
        state.error = '';
        await saveData();
        await saveProfile();
      } catch (e) {
        if (e.code === 'AUTH') {
          await expire(e.message);
          return;
        }
        if (e.code === 'MUST_CHANGE') state.user.mustChange = true;
        state.error = e.code === 'OFFLINE' ? '' : e.message;
      } finally {
        state.syncing = false;
        if (state.user) {
          rebuild();
          emit(changed ? 'data' : 'status');
        }
        running = null;
        if (again) {
          again = false;
          schedule(500);
        }
      }
    })();
    return running;
  }

  let timer;
  function schedule(ms) {
    clearTimeout(timer);
    timer = setTimeout(() => sync(), ms);
  }

  /* Người dùng xử lý thay đổi bị xung đột hoặc bị từ chối. */
  async function keepMine(opId) {
    const op = state.outbox.find((o) => o.opId === opId);
    if (!op) return;
    op.base = op.current ? op.current.v : 0;
    op.status = 'queued';
    delete op.current;
    rebuild();
    await saveOutbox();
    emit('data');
    return sync();
  }
  async function discard(opId) {
    state.outbox = state.outbox.filter((o) => o.opId !== opId);
    rebuild();
    await saveOutbox();
    emit('data');
    return sync();
  }

  async function templates() {
    const cached = await kv.get('templates');
    if (state.online && state.token) {
      try {
        const res = await call('templates.get');
        await kv.set('templates', res.templates);
        return res.templates;
      } catch (e) {
        if (!cached || e.code !== 'OFFLINE') throw e;
      }
    }
    if (!cached) throw new ApiError('OFFLINE', 'Máy này chưa tải mẫu Excel. Hãy kết nối mạng một lần.');
    return cached;
  }
  /* Tải sẵn mẫu Excel để xuất được khi mất mạng. */
  async function preloadTemplates() {
    if (!state.user || state.user.role === 'staff' || state.user.mustChange) return;
    if (!(await kv.get('templates'))) await templates().catch(() => {});
  }

  addEventListener('online', () => {
    state.online = true;
    sync();
  });
  addEventListener('offline', () => {
    state.online = false;
    emit('status');
  });
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && schedule(300));
  setInterval(() => document.visibilityState === 'visible' && sync(), 90000);

  const api = {
    state, call, login, logout, resume, changePassword, change, sync, keepMine, discard, templates, preloadTemplates, wipeDevice,
    newId, apiUrl, ApiError, clearTemplates: () => kv.del('templates'),
    on: (f) => listeners.push(f),
    onNote: () => {},
    onImage: () => {},
  };
  self.Store = api;
})();
