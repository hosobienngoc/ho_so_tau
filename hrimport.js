/* Nhập hồ sơ nhân sự từ Excel: đọc tệp, ghép với hồ sơ đang có, cho xem trước rồi mới ghi. Chạy hoàn toàn trên máy. */
(function (root) {
  'use strict';
  const C = root.Core || require('./core.js');
  const strip = (s) => String(s == null ? '' : s).normalize('NFC').toLocaleLowerCase('vi').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, ' ').trim();
  const clean = (s) => String(s == null ? '' : s).normalize('NFC').replace(/\s+/g, ' ').trim();
  const digits = (s) => String(s == null ? '' : s).replace(/\D/g, '');

  /* ---------- Đọc tệp .xlsx ---------- */
  const colNo = (ref) => ref.replace(/\d+/g, '').split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
  async function readXlsx(buffer) {
    const zip = await JSZip.loadAsync(buffer);
    const parse = (t) => new DOMParser().parseFromString(t, 'application/xml');
    const text = async (p) => (zip.file(p) ? zip.file(p).async('string') : '');
    const shared = [];
    const ss = await text('xl/sharedStrings.xml');
    if (ss) for (const si of parse(ss).getElementsByTagName('si')) shared.push([...si.getElementsByTagName('t')].map((t) => t.textContent).join(''));
    const wb = parse(await text('xl/workbook.xml'));
    const rels = parse(await text('xl/_rels/workbook.xml.rels'));
    const target = {};
    for (const r of rels.getElementsByTagName('Relationship')) target[r.getAttribute('Id')] = r.getAttribute('Target');
    const sheets = [];
    for (const s of wb.getElementsByTagName('sheet')) {
      const rid = s.getAttribute('r:id') || s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
      let path = target[rid] || '';
      path = path.startsWith('/') ? path.slice(1) : 'xl/' + path.replace(/^\.\//, '');
      const xml = await text(path);
      if (!xml) continue;
      const rows = [];
      for (const row of parse(xml).getElementsByTagName('row')) {
        const r = Number(row.getAttribute('r')) - 1;
        const out = (rows[r] = []);
        for (const c of row.getElementsByTagName('c')) {
          const t = c.getAttribute('t');
          const v = c.getElementsByTagName('v')[0];
          let val = null;
          if (t === 'inlineStr') val = [...c.getElementsByTagName('t')].map((x) => x.textContent).join('');
          else if (v) val = t === 's' ? shared[Number(v.textContent)] : t === 'str' || t === 'b' || t === 'e' ? v.textContent : Number(v.textContent);
          out[colNo(c.getAttribute('r'))] = val;
        }
      }
      sheets.push({ name: s.getAttribute('name'), rows: Array.from(rows, (r) => r || []) });
    }
    return sheets;
  }

  /* ---------- Cột -> trường hồ sơ ---------- */
  // [tên cột (không dấu), trường, loại]
  const COLS = [
    ['ma ho so', 'id', 'id'], ['ma ho so he thong', 'id', 'id'], ['ma nv', 'employeeCode', 'text'], ['ma nhan vien', 'employeeCode', 'text'], ['ho va ten', 'name', 'name'], ['ho ten', 'name', 'name'],
    ['tau', 'boat', 'boat'], ['tau mac dinh', 'boat', 'boat'], ['chuc danh co the dam nhiem', 'roles', 'roles'], ['chuc danh co the dam nhiem he thong', 'roles', 'roles'],
    ['gioi tinh', 'gender', 'gender'], ['ngay sinh', 'dob', 'dob'], ['so cccd', 'doc', 'doc'], ['so cccd cmnd', 'doc', 'doc'],
    ['ngay cap cccd', 'docIssueDate', 'date'], ['noi cap cccd', 'docIssuePlace', 'text'],
    ['so dien thoai', 'phone', 'phone'], ['dien thoai', 'phone', 'phone'], ['sdt', 'phone', 'phone'],
    ['quoc tich', 'nationality', 'text'], ['noi sinh', 'birthplace', 'text'], ['que quan', 'hometown', 'text'],
    ['dia chi thuong tru', 'address', 'text'], ['noi o hien tai', 'currentAddress', 'text'], ['noi o khac file tham nien', 'currentAddress', 'text'],
    ['tinh trang hon nhan', 'maritalStatus', 'text'], ['dan toc', 'ethnicity', 'text'], ['trinh do hoc van', 'educationLevel', 'text'], ['chuyen nganh', 'major', 'text'],
    ['so nguoi phu thuoc', 'dependents', 'number'], ['email', 'email', 'text'], ['ma so thue', 'taxCode', 'digits'], ['so so bhxh', 'socialInsurance', 'text'], ['so the bhyt', 'healthInsurance', 'text'],
    ['han giay kham suc khoe', 'healthCheckExpiry', 'date'], ['het thu viec', 'probationEnd', 'date'],
    ['nguoi lien he khan cap', 'emergencyName', 'text'], ['quan he', 'emergencyRelation', 'text'], ['dien thoai khan cap', 'emergencyPhone', 'phone'], ['sdt khan cap', 'emergencyPhone', 'phone'],
    ['ngan hang', 'bankName', 'text'], ['so tai khoan', 'bankAccount', 'digits'], ['chu tai khoan', 'bankHolder', 'text'],
    ['ngay vao cong ty', 'hireDate', 'date'],
    ['so bang thuyen vien', 'certNumber', 'text'], ['ngay het han bang', 'certExpiry', 'date'], ['han bang thuyen vien', 'certExpiry', 'date'],
    ['tinh trang', 'status', 'status'], ['bo phan', 'area', 'area'], ['khu vuc', 'area', 'area'],
  ];
  const LABEL = { name: 'Họ và tên', employeeCode: 'Mã nhân viên', boatId: 'Tàu', roles: 'Chức vụ', gender: 'Giới tính', dob: 'Ngày sinh', doc: 'Số CCCD', docIssueDate: 'Ngày cấp CCCD', docIssuePlace: 'Nơi cấp CCCD', phone: 'Điện thoại',
    nationality: 'Quốc tịch', birthplace: 'Nơi sinh', hometown: 'Quê quán', address: 'Địa chỉ thường trú', currentAddress: 'Nơi ở hiện tại', maritalStatus: 'Hôn nhân', ethnicity: 'Dân tộc', educationLevel: 'Trình độ', major: 'Chuyên ngành',
    dependents: 'Người phụ thuộc', area: 'Khu vực', email: 'Email', taxCode: 'Mã số thuế', socialInsurance: 'Số sổ BHXH', healthInsurance: 'Số thẻ BHYT', healthCheckExpiry: 'Hạn khám sức khoẻ',
    probationEnd: 'Hết thử việc', emergencyName: 'Liên hệ khẩn cấp', emergencyRelation: 'Quan hệ', emergencyPhone: 'SĐT khẩn cấp', bankName: 'Ngân hàng', bankAccount: 'Số tài khoản', bankHolder: 'Chủ tài khoản', hireDate: 'Ngày vào công ty',
    certNumber: 'Số bằng thuyền viên', certExpiry: 'Hạn bằng thuyền viên' };

  function excelDate(n) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  function dateISO(v) {
    if (v == null || v === '') return '';
    if (typeof v === 'number') return v > 20000 && v < 80000 ? excelDate(v) : '';
    return C.toISO(clean(v));
  }
  function boatOf(v, boats) {
    const k = strip(v).replace(/^tau /, '');
    if (!k) return '';
    const kk = k.replace(/^t(?=\d)/, '');
    const b = boats.find((x) => [x.id, x.name].some((y) => { const s = strip(y).replace(/^tau /, '').replace(/^t(?=\d)/, ''); return s === kk; }));
    return b ? b.id : '';
  }
  function convert(type, v, ctx) {
    if (v == null || v === '') return '';
    switch (type) {
      case 'name': return clean(v);
      case 'dob': { const iso = dateISO(v); return iso ? C.viDate(iso) : clean(v); }
      case 'date': return dateISO(v);
      case 'doc': { let d = digits(v); if (typeof v === 'number' && d.length === 11) d = '0' + d; return d.length >= 9 ? d : clean(v); }
      case 'phone': { let d = digits(v); if (typeof v === 'number' && d.length === 9) d = '0' + d; return d; }
      case 'digits': return digits(v);
      case 'number': return String(Number(v) >= 0 ? Math.round(Number(v)) : '');
      case 'gender': { const k = strip(v); return k === 'nam' ? 'Nam' : k === 'nu' ? 'Nữ' : clean(v); }
      case 'boat': return boatOf(v, ctx.boats);
      case 'area': { const k = strip(v); const a = C.AREAS.find((x) => strip(x.name) === k || x.id === k); return a ? a.id : ''; }
      case 'roles': return clean(v).split(/[,;\/]/).map((x) => C.normRole(x)).filter(Boolean).filter((x, i, a) => a.indexOf(x) === i);
      case 'status': { const k = strip(v); return /nghi viec|da nghi/.test(k) ? 'left' : /tam nghi/.test(k) ? 'paused' : 'working'; }
      default: return clean(v);
    }
  }

  /* Chọn trang tính và đọc từng dòng thành bản ghi { fields, raw }. */
  function parseSheets(sheets, boats) {
    const ctx = { boats };
    const best = sheets.map((s) => {
      const hi = s.rows.findIndex((r) => r && r.some((c) => strip(c) === 'ho va ten' || strip(c) === 'ho ten'));
      return { s, hi };
    }).filter((x) => x.hi >= 0).sort((a, b) => (/ho so chuan|danh sach|thuyen vien/.test(strip(b.s.name)) ? 1 : 0) - (/ho so chuan|danh sach|thuyen vien/.test(strip(a.s.name)) ? 1 : 0) || a.hi - b.hi)[0];
    if (!best) throw Error('Không tìm thấy cột "Họ và tên" trong tệp. Hãy dùng tệp xuất từ mục Thuyền viên hoặc file hồ sơ chuẩn.');
    const head = best.s.rows[best.hi];
    const map = [];
    const unknown = [];
    head.forEach((h, i) => {
      const k = strip(h);
      const hit = COLS.find((c) => c[0] === k);
      if (hit) map[i] = hit;
      else if (k) unknown.push(clean(h));
    });
    const records = [];
    for (let r = best.hi + 1; r < best.s.rows.length; r++) {
      const row = best.s.rows[r];
      if (!row || !row.length) continue;
      const fields = {};
      map.forEach((m, i) => {
        if (!m) return;
        const v = convert(m[2], row[i], ctx);
        if (v !== '' && !(Array.isArray(v) && !v.length)) fields[m[1]] = v;
      });
      if (!fields.name) continue;
      const ai = head.findIndex((h) => ['bo phan', 'khu vuc'].includes(strip(h)));
      if (fields.area === undefined && ai >= 0 && row[ai]) fields.areaText = clean(row[ai]);
      if (fields.boat !== undefined) { fields.boatId = fields.boat; delete fields.boat; }
      else { const colBoat = head.findIndex((h) => ['tau', 'tau mac dinh'].includes(strip(h))); if (colBoat >= 0 && row[colBoat]) fields.boatText = clean(row[colBoat]); }
      records.push({ row: r + 1, sheet: best.s.name, fields });
    }
    return { records, unknown, sheet: best.s.name };
  }

  /* ---------- Ghép với hồ sơ đang có và lập danh sách thay đổi ---------- */
  const same = (a, b) => strip(a) === strip(b) && clean(a) !== '' && clean(b) !== '';
  const eq = (key, a, b) => (['doc', 'phone', 'taxCode', 'emergencyPhone', 'bankAccount'].includes(key) ? digits(a) === digits(b) : same(a, b) || clean(a) === clean(b));
  function plan(records, crew, boats, today) {
    const items = [];
    const byId = new Map(crew.map((p) => [p.id, p]));
    const used = new Set();
    for (const rec of records) {
      const f = rec.fields;
      const item = { rec, kind: 'add', person: null, changes: [], warnings: [], note: '' };
      let cands = [];
      if (f.id && byId.has(f.id)) cands = [byId.get(f.id)];
      if (!cands.length && f.doc && digits(f.doc).length >= 9) cands = crew.filter((p) => digits(p.doc) === digits(f.doc));
      if (!cands.length && f.employeeCode) cands = crew.filter((p) => clean(p.employeeCode) && clean(p.employeeCode) === clean(f.employeeCode));
      if (!cands.length) cands = crew.filter((p) => strip(p.name) === strip(f.name));
      if (cands.length > 1) { item.kind = 'skip'; item.note = `Khớp ${cands.length} hồ sơ (${cands.map((p) => p.name).join(', ')}) – bỏ qua, hãy xử lý tay.`; items.push(item); continue; }
      if (cands.length && used.has(cands[0].id)) { item.kind = 'skip'; item.note = 'Trùng một dòng khác trong tệp – bỏ qua.'; items.push(item); continue; }
      if (f.boatText) item.warnings.push(`Không nhận ra tàu "${f.boatText}".`);
      if (f.areaText) item.warnings.push(`Không nhận ra khu vực "${f.areaText}" – hãy tạo trong Quản trị > Khu vực làm việc rồi nhập lại.`);
      if (f.status === 'left') item.warnings.push('Tệp ghi đã nghỉ việc – không đổi trạng thái tự động; hãy mở hồ sơ và ghi ngày nghỉ.');
      if (cands.length) {
        const p = cands[0];
        used.add(p.id);
        item.person = p;
        item.kind = 'same';
        for (const [key, val] of Object.entries(f)) {
          if (['id', 'boatText', 'areaText', 'status', 'name', 'certNumber', 'certExpiry'].includes(key)) continue;
          if (key === 'roles') {
            if (!p.primaryRole && val.length) item.changes.push({ key, label: LABEL.roles, old: '', val, conflict: false });
            continue;
          }
          const old = p[key];
          if (!clean(old)) item.changes.push({ key, label: LABEL[key] || key, old: '', val, conflict: false });
          else if (!eq(key, old, val)) item.changes.push({ key, label: LABEL[key] || key, old, val, conflict: true });
        }
        if (f.certNumber || f.certExpiry) {
          const certs = p.certificates || [];
          const c = certs.find((x) => f.certNumber && clean(x.number) === clean(f.certNumber)) || certs.find((x) => /thuyen vien/.test(strip(x.type)));
          if (!c) item.changes.push({ key: 'cert', label: 'Bằng thuyền viên', old: '', val: { number: f.certNumber || '', expiry: f.certExpiry || '' }, conflict: false });
          else {
            if (f.certNumber) { if (!clean(c.number)) item.changes.push({ key: 'cert.number', label: 'Số bằng', old: '', val: f.certNumber, conflict: false, certId: c.id }); else if (clean(c.number) !== clean(f.certNumber)) item.changes.push({ key: 'cert.number', label: 'Số bằng', old: c.number, val: f.certNumber, conflict: true, certId: c.id }); }
            if (f.certExpiry) { if (!clean(c.expiry)) item.changes.push({ key: 'cert.expiry', label: 'Hạn bằng', old: '', val: f.certExpiry, conflict: false, certId: c.id }); else if (c.expiry !== f.certExpiry) item.changes.push({ key: 'cert.expiry', label: 'Hạn bằng', old: c.expiry, val: f.certExpiry, conflict: true, certId: c.id }); }
          }
        }
        if (item.changes.length) item.kind = 'update';
        item.after = merge(item, new Set(item.changes.map((c) => c.key)));
      } else {
        item.after = merge(item, null);
        if (!item.after.area && !item.after.boatId) item.warnings.push('Chưa có khu vực và tàu – mặc định KHÔNG tích; hãy thêm cột Bộ phận/Khu vực hoặc tích nếu muốn thêm.');
        else if (C.isBoatCrew(item.after) && !item.after.boatId) item.warnings.push('Thuyền viên chưa có tàu mặc định – mặc định KHÔNG tích.');
        if (!item.after.primaryRole) item.warnings.push('Chưa có chức vụ.');
      }
      item.check = C.checkCrew(item.after, today);
      const code = item.after.employeeCode;
      if (code) {
        const c = C.parseCode(code);
        if (!c || !C.AREAS.some((x) => x.prefix === c.prefix)) item.warnings.push(`Mã nhân viên "${code}" không đúng quy tắc (tiền tố + số, ví dụ ${C.AREAS[0].prefix} 01).`);
        const clash = crew.find((p) => p.id !== (item.person && item.person.id) && C.parseCode(p.employeeCode) && c && C.parseCode(p.employeeCode).prefix === c.prefix && C.parseCode(p.employeeCode).n === c.n);
        if (clash) item.warnings.push(`Mã ${code} đang dùng cho ${clash.name}.`);
        const other = items.find((x) => x !== item && x.after && x.after.employeeCode && C.parseCode(x.after.employeeCode) && c && C.parseCode(x.after.employeeCode).prefix === c.prefix && C.parseCode(x.after.employeeCode).n === c.n);
        if (other) item.warnings.push(`Mã ${code} trùng với dòng ${other.rec.row} trong tệp.`);
      }
      items.push(item);
    }
    return items;
  }

  /* Bản ghi sau khi áp dụng các thay đổi được chọn (null = tất cả, dùng cho thêm mới). */
  function merge(item, keys, newId) {
    const f = item.rec.fields;
    const base = item.person ? C.clone(item.person) : { id: newId || 'new', name: f.name, boatId: '', primaryRole: '', concurrentRoles: [], certificates: [], employmentStatus: 'working', nationality: 'Việt Nam', issuingCountry: 'Việt Nam' };
    delete base.v;
    const take = (k) => !keys || keys.has(k);
    if (!item.person) {
      for (const [k, v] of Object.entries(f)) {
        if (['boatText', 'areaText', 'status', 'certNumber', 'certExpiry', 'id', 'roles'].includes(k)) continue;
        base[k] = v;
      }
      if (f.roles && f.roles.length) { base.primaryRole = f.roles[0]; base.concurrentRoles = f.roles.slice(1); }
      if (f.certNumber || f.certExpiry) base.certificates = [{ id: 'cert_new', type: 'Bằng thuyền viên', number: f.certNumber || '', expiry: f.certExpiry || '', issued: '', issuer: '', firstIssued: '', roles: f.roles || [], preferredRoles: [] }];
      return base;
    }
    for (const c of item.changes) {
      if (!take(c.key)) continue;
      if (c.key === 'roles') { base.primaryRole = c.val[0]; base.concurrentRoles = c.val.slice(1); }
      else if (c.key === 'cert') base.certificates = (base.certificates || []).concat([{ id: 'cert_new', type: 'Bằng thuyền viên', number: c.val.number, expiry: c.val.expiry, issued: '', issuer: '', firstIssued: '', roles: base.primaryRole ? [base.primaryRole] : [], preferredRoles: [] }]);
      else if (c.key.startsWith('cert.')) { const cert = (base.certificates || []).find((x) => x.id === c.certId); if (cert) cert[c.key.slice(5)] = c.val; }
      else base[c.key] = c.val;
    }
    return base;
  }

  root.HRImport = { readXlsx, parseSheets, plan, merge, LABEL, strip };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.HRImport;
})(typeof self !== 'undefined' ? self : globalThis);
