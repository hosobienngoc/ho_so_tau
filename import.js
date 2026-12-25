/* Chuyển dữ liệu của bản cũ (tệp HTML V70 hoặc bản sao lưu JSON) sang định dạng mới. Chạy hoàn toàn trên máy. */
(function (root) {
  'use strict';
  const C = root.Core || require('./core.js');

  /* Cắt đúng khối JSON bắt đầu tại vị trí dấu { */
  function jsonBlock(text, start) {
    let depth = 0;
    let inString = false;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inString) {
        if (ch === '\\') i++;
        else if (ch === '"') inString = false;
      } else if (ch === '"') inString = true;
      else if (ch === '{') depth++;
      else if (ch === '}' && !--depth) return text.slice(start, i + 1);
    }
    throw Error('Không đọc được khối dữ liệu trong tệp.');
  }

  function readHtml(text) {
    const out = { state: null, templates: null };
    const at = text.search(/\bINITIAL\s*=\s*\{/);
    if (at >= 0) out.state = JSON.parse(jsonBlock(text, text.indexOf('{', at)));
    const crew = text.match(/\bcrew\s*:\s*['"](UEsDB[A-Za-z0-9+/=]+)['"]/);
    const port = text.match(/\bport\s*:\s*['"](UEsDB[A-Za-z0-9+/=]+)['"]/);
    if (crew && port) out.templates = { crew: crew[1], port: port[1] };
    if (!out.state && !out.templates) throw Error('Đây không phải tệp HTML của bản V70.');
    return out;
  }

  function leaveCode(type) {
    const t = String(type || '').trim();
    if (['PN', 'Ô', 'RO', 'RC', 'TS', 'BU', 'P'].includes(t)) return t;
    const n = t.toLocaleLowerCase('vi').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
    if (n.includes('viec rieng')) return 'RO';
    if (n.includes('nghi phep')) return 'PN';
    if (n.includes('nghi om')) return 'Ô';
    if (n.includes('thai san')) return 'TS';
    if (n.includes('nghi bu')) return 'BU';
    return 'P';
  }

  const cleanId = (id) => String(id || '').replace(/[^A-Za-z0-9_\-:.]/g, '_').replace(/^[^A-Za-z0-9]+/, 'x').slice(0, 100);

  function images(certId, receipt) {
    try {
      const list = JSON.parse(receipt || '[]');
      return (Array.isArray(list) ? list : []).filter((x) => x && x.fileId).map((x) => ({ certId, fileId: x.fileId, fileName: x.fileName || '', side: x.side || '', uploadedAt: x.uploadedAt || '' }));
    } catch (e) {
      return [];
    }
  }

  function convert(state, options) {
    const today = (options && options.today) || C.todayISO();
    const lockPast = !options || options.lockPast !== false;
    if (!state || !Array.isArray(state.roster) || !Array.isArray(state.boats)) throw Error('Không đúng cấu trúc dữ liệu (thiếu danh sách tàu hoặc thuyền viên).');
    const warnings = [];
    const boats = state.boats.map((b, i) => ({ id: cleanId(b.id), name: b.name, reg: b.reg, portSheet: b.portSheet, crewSheet: b.crewSheet, capacity: b.capacity || '', class: b.class || '', order: i + 1 }));
    const boatOf = {};
    const orderOf = {};
    for (const [bid, ids] of Object.entries(state.assignments || {})) {
      (ids || []).forEach((id, i) => {
        boatOf[id] = bid;
        orderOf[id] = i + 1;
      });
    }
    const byDoc = {};
    const crew = state.roster.map((p) => {
      const id = cleanId(p.id);
      const roles = C.qualifications(p);
      let dob = String(p.dob || '').trim();
      if (/^\d{5}$/.test(dob)) {
        const fixed = C.viDate(new Date(Date.UTC(1899, 11, 30) + Number(dob) * 86400000).toISOString().slice(0, 10));
        warnings.push(`${p.name}: ngày sinh "${dob}" được đổi thành ${fixed}, hãy kiểm tra lại.`);
        dob = fixed;
      }
      const doc = String(p.doc || '').trim();
      if (doc) (byDoc[doc] = byDoc[doc] || []).push(p.name);
      if (/^\d+$/.test(doc) && doc.length !== 12 && doc.length !== 9) warnings.push(`${p.name}: số CCCD có ${doc.length} chữ số, hãy kiểm tra lại.`);
      let certificates = Array.isArray(p.certificates) ? p.certificates : [];
      if (!certificates.length && (p.certificate || p.expiry)) {
        certificates = [{ id: 'legacy-' + id, type: 'Bằng thuyền viên', number: p.certificate || '', expiry: p.expiry || '', issued: '', issuer: '', roles, preferredRoles: roles }];
      }
      const out = {
        id, name: String(p.name || '').trim(), boatId: cleanId(boatOf[p.id] || ''), order: String(orderOf[p.id] || ''),
        primaryRole: roles[0] || '', concurrentRoles: roles.slice(1), dob, doc,
        department: C.DEPARTMENTS.includes(p.department) ? p.department : '',
        certificates: certificates.map((c) => Object.assign({}, c, { roles: C.splitRoles(c.roles), preferredRoles: C.splitRoles(c.preferredRoles) })),
        images: certificates.reduce((all, c) => all.concat(images(c.id, c.driveReceipt)), []),
        birthplace: p.birthplace || p.placeOfBirth || '',
      };
      for (const k of ['gender', 'nationality', 'hometown', 'address', 'issuingCountry', 'certificate', 'expiry', 'employmentStatus', 'hireDate', 'terminationDate', 'contractType', 'contractNumber', 'contractSigned', 'contractStart', 'contractEnd', 'employmentNotes']) out[k] = p[k] || '';
      out.employmentStatus = out.employmentStatus || 'working';
      return out;
    });
    for (const [doc, names] of Object.entries(byDoc)) if (names.length > 1) warnings.push(`Trùng số CCCD ${doc}: ${names.join(', ')}.`);
    const crewById = C.indexBy(crew);

    const trips = [];
    const adjust = {};
    const addAdjust = (date, personId, code, reason) => {
      code = code === 'O' ? 'P' : code;
      const id = date + '|' + cleanId(personId);
      if (!crewById[cleanId(personId)] || !C.ATT_CODES.some((x) => x[0] === code)) return;
      adjust[id] = { id, date, personId: cleanId(personId), code, reason: reason || '' };
    };
    for (const [date, d] of Object.entries(state.days || {})) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      const out = { id: date, selected: (d.selected || []).map(cleanId), boats: {}, locked: lockPast && date < today };
      for (const [bid, v] of Object.entries(d.data || {})) {
        const boat = {};
        for (const k of Object.keys(C.TRIP_DEFAULTS)) boat[k] = String(v[k] ?? '');
        for (const k of ['guests', 'children', 'ticketGuests', 'ticketPrice', 'kayaks', 'kayakPrice', 'water', 'change']) {
          if (boat[k] !== '' && !(Number(boat[k]) >= 0)) boat[k] = '';
        }
        boat.crew = (v.crew || []).filter((id) => crewById[cleanId(id)]).map((id) => {
          const p = crewById[cleanId(id)];
          const role = C.normRole((v.dailyRoles || {})[id]) || p.primaryRole || 'Phục vụ';
          const m = { id: p.id, role };
          const cert = (v.dailyCertificates || {})[id];
          if (cert && C.normRole(cert.role) === role) m.cert = { id: cert.id, number: cert.number, expiry: cert.expiry || '' };
          return m;
        });
        out.boats[cleanId(bid)] = boat;
      }
      trips.push(out);
      for (const [pid, code] of Object.entries(d.attendance || {})) if (['NĐ', 'X', 'HD'].includes(code)) addAdjust(date, pid, code);
    }
    for (const [date, map] of Object.entries(state.attendanceAdjustments || {})) {
      for (const [pid, code] of Object.entries(map || {})) addAdjust(date, pid, code, state.attendanceNotes?.[date]?.[pid]?.reason);
    }
    const leaves = (state.leaves || []).filter((l) => crewById[cleanId(l.personId)]).map((l, i) => ({
      id: cleanId(l.id || 'leave_import_' + i), personId: cleanId(l.personId), from: l.from, to: l.to, type: leaveCode(l.type), note: l.note || '', status: 'approved',
    }));
    const settings = Object.entries(state.pMonthlyLimits || {}).map(([m, v]) => ({ id: 'quota:' + m, value: Number(v) }));
    return { data: { boats, crew, trips, leaves, adjust: Object.values(adjust), settings }, warnings };
  }

  const api = { readHtml, convert, leaveCode };
  root.Importer = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
