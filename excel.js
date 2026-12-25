/* Xuất Excel – giữ nguyên cách điền mẫu của bản cũ (V70). Cần JSZip. */
(function () {
  'use strict';
  const C = self.Core;
  const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

  const parse = (s) => new DOMParser().parseFromString(s, 'application/xml');
  const serialize = (d) => new XMLSerializer().serializeToString(d);

  function colNumber(ref) {
    let n = 0;
    for (const ch of ref.match(/[A-Z]+/)[0]) n = n * 26 + ch.charCodeAt(0) - 64;
    return n;
  }
  function setCell(doc, ref, value) {
    const data = doc.getElementsByTagNameNS(NS, 'sheetData')[0];
    const rownum = Number(ref.match(/\d+/)[0]);
    let row = [...data.getElementsByTagNameNS(NS, 'row')].find((x) => Number(x.getAttribute('r')) === rownum);
    if (!row) {
      row = doc.createElementNS(NS, 'row');
      row.setAttribute('r', rownum);
      const before = [...data.children].find((x) => Number(x.getAttribute('r')) > rownum);
      data.insertBefore(row, before || null);
    }
    let cell = [...row.getElementsByTagNameNS(NS, 'c')].find((x) => x.getAttribute('r') === ref);
    if (!cell) {
      cell = doc.createElementNS(NS, 'c');
      cell.setAttribute('r', ref);
      const before = [...row.children].find((x) => colNumber(x.getAttribute('r')) > colNumber(ref));
      row.insertBefore(cell, before || null);
    }
    while (cell.firstChild) cell.removeChild(cell.firstChild);
    if (value === null || value === undefined || value === '') {
      cell.removeAttribute('t');
      return;
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      cell.removeAttribute('t');
      const v = doc.createElementNS(NS, 'v');
      v.textContent = String(value);
      cell.append(v);
    } else {
      cell.setAttribute('t', 'inlineStr');
      const is = doc.createElementNS(NS, 'is');
      const t = doc.createElementNS(NS, 't');
      t.setAttribute('xml:space', 'preserve');
      t.textContent = String(value);
      is.append(t);
      cell.append(is);
    }
  }

  const ddmmyyyy = C.viDate;
  const longDate = (d) => {
    const [y, m, day] = d.split('-');
    return `Ngày ${Number(day)} tháng ${Number(m)} năm ${y}`;
  };
  const timeText = (t) => {
    const [h, m] = t.split(':');
    return `${Number(h)}h${Number(m) ? m : ''}`;
  };
  const surname = (name) => {
    const a = name.trim().split(/\s+/);
    return [a.shift() || '', a.join(' ')];
  };

  /* Bỏ ẩn dòng và bộ lọc còn lưu trong mẫu. */
  function normalizeRows(doc) {
    for (const row of doc.getElementsByTagNameNS(NS, 'row')) {
      row.removeAttribute('hidden');
      row.removeAttribute('collapsed');
    }
    for (const f of [...doc.getElementsByTagNameNS(NS, 'autoFilter')]) f.parentNode.removeChild(f);
    for (const v of doc.getElementsByTagNameNS(NS, 'sheetView')) v.removeAttribute('topLeftCell');
  }

  /* Chèn thêm dòng thuyền viên khi số người vượt số dòng của mẫu. */
  function expandRows(doc, first, needed, boundary) {
    const data = doc.getElementsByTagNameNS(NS, 'sheetData')[0];
    const rows = [...data.getElementsByTagNameNS(NS, 'row')];
    const available = boundary - first;
    if (needed <= available) return;
    const extra = needed - available;
    const shiftRef = (ref) => String(ref).replace(/(\$?[A-Z]{1,3}\$?)(\d+)/g, (all, col, n) => col + (Number(n) >= boundary ? Number(n) + extra : n));
    for (const row of rows.filter((r) => Number(r.getAttribute('r')) >= boundary).reverse()) {
      row.setAttribute('r', Number(row.getAttribute('r')) + extra);
      for (const c of row.getElementsByTagNameNS(NS, 'c')) c.setAttribute('r', shiftRef(c.getAttribute('r')));
    }
    const template = rows.find((r) => Number(r.getAttribute('r')) === boundary - 1);
    // Ô gộp phía dưới phải dời trước khi thêm dòng mới.
    for (const m of doc.getElementsByTagNameNS(NS, 'mergeCell')) {
      const parts = m.getAttribute('ref').split(':');
      if (Number((parts[0].match(/\d+/) || [])[0]) >= boundary) m.setAttribute('ref', parts.map(shiftRef).join(':'));
    }
    for (let j = 0; j < extra; j++) {
      const target = boundary + j;
      const row = template ? template.cloneNode(true) : doc.createElementNS(NS, 'row');
      row.setAttribute('r', target);
      for (const c of [...row.getElementsByTagNameNS(NS, 'c')]) {
        c.setAttribute('r', c.getAttribute('r').replace(/\d+$/, String(target)));
        while (c.firstChild) c.removeChild(c.firstChild);
        c.removeAttribute('t');
      }
      const next = [...data.children].find((x) => Number(x.getAttribute('r')) > target);
      data.insertBefore(row, next || null);
    }
    const dim = doc.getElementsByTagNameNS(NS, 'dimension')[0];
    if (dim) dim.setAttribute('ref', shiftRef(dim.getAttribute('ref')));
    for (const pb of [...doc.getElementsByTagNameNS(NS, 'rowBreaks')]) {
      for (const br of pb.getElementsByTagNameNS(NS, 'brk')) {
        const id = Number(br.getAttribute('id'));
        if (id >= boundary) br.setAttribute('id', id + extra);
      }
    }
  }

  function members(ctx, boatId) {
    return C.sortMembers(ctx.trip.boats[boatId].crew, ctx.crewById).map((m) => ({ m, p: ctx.crewById[m.id], role: C.normRole(m.role) }));
  }

  function fillPort(doc, ctx, b, v) {
    normalizeRows(doc);
    const c = (r, x) => setCell(doc, r, x);
    c('G6', longDate(ctx.date));
    c('F13', longDate(ctx.date));
    c('C8', b.name);
    c('D8', b.reg);
    c('G8', Number(v.guests));
    c('H8', timeText(v.arrival));
    c('I8', timeText(v.departure));
    c('J8', v.route);
    const all = [...doc.getElementsByTagNameNS(NS, 'row')];
    let signature = Math.max(...all.map((r) => Number(r.getAttribute('r'))));
    const last = signature;
    for (let i = 15; i <= last; i++) {
      const row = all.find((r) => Number(r.getAttribute('r')) === i);
      if (row && ctx.rowText(row).includes('Đơn vị/ chủ phương tiện')) {
        signature = i;
        break;
      }
    }
    const list = members(ctx, b.id);
    let capacity = signature - 15;
    if (list.length > capacity) {
      expandRows(doc, 15, list.length, signature);
      capacity = list.length;
    }
    for (let j = 0; j < capacity; j++) {
      const r = 15 + j;
      for (const col of ['B', 'C', 'D', 'E', 'F', 'G']) c(col + r, '');
      const x = list[j];
      if (x) {
        c('B' + r, j + 1);
        c('C' + r, x.p.doc);
        c('D' + r, x.p.name);
        c('E' + r, x.p.dob);
        c('F' + r, x.role);
      }
    }
  }

  const FOOTER = { T18: 28, T20: 29, FE: 29, SC1: 30, SC2: 30 };
  function fillCrew(doc, ctx, b) {
    normalizeRows(doc);
    const c = (ref, value) => setCell(doc, ref, value);
    c('A10', '1.1 Tên tàu: ' + b.name);
    c('F12', '3.Ngày vào/rời: ' + ddmmyyyy(ctx.date));
    c('A14', '5.1 Số đăng kí hành chính: ' + b.reg.replace(/\s+/g, '-'));
    const list = members(ctx, b.id);
    const originalFooter = FOOTER[b.id];
    if (!originalFooter) throw Error('Mẫu Excel chưa hỗ trợ tàu ' + b.name);
    const capacity = originalFooter - 18;
    if (list.length > capacity) expandRows(doc, 18, list.length, originalFooter);
    const footer = originalFooter + Math.max(0, list.length - capacity);
    for (let j = 0; j < Math.max(capacity, list.length); j++) {
      const r = 18 + j;
      for (const col of 'ABCDEFGHIJKL') c(col + r, '');
      const x = list[j];
      if (!x) continue;
      const p = x.p;
      const [family, given] = surname(p.name);
      const cert = C.memberCert(p, x.m);
      const values = {
        A: j + 1, B: family, C: given, D: x.role, E: p.nationality || 'Việt Nam', F: p.dob || '', G: p.birthplace || 'Việt Nam',
        H: p.gender || '', I: p.doc || '', J: cert.number, K: p.issuingCountry || 'Việt Nam', L: cert.expiry,
      };
      for (const [col, value] of Object.entries(values)) c(col + r, value);
    }
    const [year, month, day] = ctx.date.split('-').map(Number);
    c('G' + footer, `(18) Quảng Ninh, ngày ${day} tháng ${month} năm ${year}`);
    for (const row of doc.getElementsByTagNameNS(NS, 'sheetData')[0].getElementsByTagNameNS(NS, 'row')) {
      for (const cell of [...row.getElementsByTagNameNS(NS, 'c')]) {
        const letters = (cell.getAttribute('r') || '').match(/^[A-Z]+/)?.[0] || '';
        if (letters && (letters.length > 1 || letters > 'L')) cell.parentNode.removeChild(cell);
      }
    }
  }

  const MONEY_LABEL = { T18: 'Tàu 18', T20: 'Tàu 20', FE: 'Tàu Fe', SC1: 'Tàu Sc1', SC2: 'Tàu Sc2' };
  const colName = (n) => String.fromCharCode(64 + n);
  /* Mẫu "Tiền vé" có 12 cột; chèn 3 cột vé trẻ em (F, G, H) và đẩy các cột sau sang phải. */
  function addChildColumns(doc) {
    const styleOf = (row, col) => [...row.getElementsByTagNameNS(NS, 'c')].find((x) => x.getAttribute('r') === col + row.getAttribute('r'))?.getAttribute('s');
    for (const row of doc.getElementsByTagNameNS(NS, 'sheetData')[0].getElementsByTagNameNS(NS, 'row')) {
      const r = row.getAttribute('r');
      row.removeAttribute('spans');
      for (const cell of [...row.getElementsByTagNameNS(NS, 'c')].reverse()) {
        const n = colNumber(cell.getAttribute('r'));
        if (n >= 6) cell.setAttribute('r', colName(n + 3) + r);
      }
      const before = [...row.getElementsByTagNameNS(NS, 'c')].find((x) => colNumber(x.getAttribute('r')) > 8);
      for (const [col, like] of [['F', 'C'], ['G', 'D'], ['H', 'E']]) {
        const cell = doc.createElementNS(NS, 'c');
        cell.setAttribute('r', col + r);
        const s = styleOf(row, like);
        if (s) cell.setAttribute('s', s);
        row.insertBefore(cell, before || null);
      }
    }
    const cols = doc.getElementsByTagNameNS(NS, 'cols')[0];
    if (cols) {
      for (const col of [...cols.getElementsByTagNameNS(NS, 'col')].reverse()) {
        const min = Number(col.getAttribute('min'));
        if (min < 6) continue;
        col.setAttribute('min', min + 3);
        col.setAttribute('max', Number(col.getAttribute('max')) + 3);
      }
      const after = [...cols.getElementsByTagNameNS(NS, 'col')].find((c) => Number(c.getAttribute('min')) >= 9);
      [11, 10, 15].forEach((width, i) => {
        const col = doc.createElementNS(NS, 'col');
        for (const [k, v] of Object.entries({ min: 6 + i, max: 6 + i, width, customWidth: 1 })) col.setAttribute(k, v);
        cols.insertBefore(col, after || null);
      });
    }
    for (const m of doc.getElementsByTagNameNS(NS, 'mergeCell')) if (m.getAttribute('ref') === 'A1:J1') m.setAttribute('ref', 'A1:M1');
    for (const d of doc.getElementsByTagNameNS(NS, 'dimension')) d.setAttribute('ref', 'A1:O9');
    // Trang rộng hơn: in ngang, vừa một trang theo chiều rộng.
    for (const p of doc.getElementsByTagNameNS(NS, 'pageSetup')) p.setAttribute('orientation', 'landscape');
  }

  /* In vừa một trang theo chiều rộng. */
  function fitToWidth(doc) {
    const sheet = doc.documentElement;
    let pr = doc.getElementsByTagNameNS(NS, 'sheetPr')[0];
    if (!pr) {
      pr = doc.createElementNS(NS, 'sheetPr');
      sheet.insertBefore(pr, sheet.firstElementChild);
    }
    let fit = pr.getElementsByTagNameNS(NS, 'pageSetUpPr')[0];
    if (!fit) {
      fit = doc.createElementNS(NS, 'pageSetUpPr');
      pr.append(fit);
    }
    fit.setAttribute('fitToPage', '1');
    for (const p of doc.getElementsByTagNameNS(NS, 'pageSetup')) {
      p.setAttribute('fitToWidth', '1');
      p.setAttribute('fitToHeight', '0');
    }
  }

  function fillMoney(doc, ctx) {
    // Mẫu đang lọc nên dòng Tàu 18 bị ẩn; bỏ lọc để không sót tàu nào.
    normalizeRows(doc);
    for (const p of doc.getElementsByTagNameNS(NS, 'sheetPr')) p.removeAttribute('filterMode');
    addChildColumns(doc);
    fitToWidth(doc);
    setCell(doc, 'A1', 'TIỀN VÉ NGÀY ' + ddmmyyyy(ctx.date));
    const head = ['Tàu', 'Tên Đoàn', 'Người lớn', 'ĐG vé', 'Tiền vé NL', 'Trẻ em', 'ĐG vé TE', 'Tiền vé TE', 'Số kayak', 'ĐG vé', 'Tổng tiền kayak', 'Bình nước', 'Tổng thành tiền', 'Tiền thừa', 'Thực ứng'];
    head.forEach((text, j) => setCell(doc, colName(j + 1) + '2', text));
    ctx.boats.slice(0, 5).forEach((b, i) => {
      const r = i + 3;
      for (const col of 'ABCDEFGHIJKLMNO') setCell(doc, col + r, '');
      if (!ctx.trip.selected.includes(b.id)) return;
      const v = ctx.trip.boats[b.id];
      const n = (x) => Number(x) || 0;
      const t = C.tickets(v);
      const kayak = n(v.kayaks) * n(v.kayakPrice);
      const total = t.adultMoney + t.childMoney + kayak + n(v.water);
      const vals = [MONEY_LABEL[b.id] || b.name, v.group, t.adults, t.price, t.adultMoney, t.children, t.childPrice, t.childMoney, n(v.kayaks), n(v.kayakPrice), kayak, n(v.water), total, n(v.change), total - n(v.change)];
      'ABCDEFGHIJKLMNO'.split('').forEach((col, j) => setCell(doc, col + r, vals[j]));
    });
    setCell(doc, 'O8', '');
    setCell(doc, 'O9', '');
  }

  async function build(kind, template, ctx) {
    const zip = await JSZip.loadAsync(template, { base64: true });
    const wb = parse(await zip.file('xl/workbook.xml').async('string'));
    const relPath = 'xl/_rels/workbook.xml.rels';
    const rel = parse(await zip.file(relPath).async('string'));
    const typesPath = '[Content_Types].xml';
    const types = parse(await zip.file(typesPath).async('string'));
    const ssFile = zip.file('xl/sharedStrings.xml');
    const shared = ssFile
      ? [...parse(await ssFile.async('string')).getElementsByTagNameNS(NS, 'si')].map((si) => [...si.getElementsByTagNameNS(NS, 't')].map((t) => t.textContent).join(''))
      : [];
    /* Chữ hiển thị của một dòng (mẫu lưu chữ trong sharedStrings). */
    ctx.rowText = (row) => [...row.getElementsByTagNameNS(NS, 'c')].map((c) => {
      const v = c.getElementsByTagNameNS(NS, 'v')[0];
      if (c.getAttribute('t') === 's') return shared[Number(v && v.textContent)] || '';
      return c.textContent;
    }).join(' ').normalize('NFC');

    const sheets = [...wb.getElementsByTagNameNS(NS, 'sheet')];
    const selected = ctx.trip.selected.filter((id) => ctx.boats.some((b) => b.id === id));
    if (!selected.length) throw Error('Chưa chọn tàu hoạt động.');
    const relations = [...rel.getElementsByTagName('*')].filter((x) => x.localName === 'Relationship');
    const relId = (s) => s.getAttribute('r:id') || s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    const toPath = (target) => {
      if (target.startsWith('/')) return target.replace(/^\/+/, '');
      const out = [];
      for (const part of ['xl', ...target.split('/')]) {
        if (part === '..') out.pop();
        else if (part !== '.') out.push(part);
      }
      return out.join('/');
    };
    const sheetName = (b) => (kind === 'crew' ? b.crewSheet : b.portSheet).trim();
    const expected = new Set(selected.map((id) => sheetName(ctx.boats.find((b) => b.id === id))));
    if (kind === 'crew') expected.add('Tiền vé');
    const found = new Set();
    for (const sheet of sheets) {
      const name = sheet.getAttribute('name').trim();
      const id = relId(sheet);
      const relationship = relations.find((x) => x.getAttribute('Id') === id);
      if (!relationship) throw Error('Thiếu quan hệ sheet: ' + name);
      const path = toPath(relationship.getAttribute('Target'));
      if (!expected.has(name)) {
        sheet.parentNode.removeChild(sheet);
        relationship.parentNode.removeChild(relationship);
        zip.remove(path);
        for (const ov of [...types.getElementsByTagName('*')].filter((x) => x.localName === 'Override')) {
          if (ov.getAttribute('PartName') === '/' + path) ov.parentNode.removeChild(ov);
        }
        continue;
      }
      sheet.setAttribute('state', 'visible');
      const boat = ctx.boats.find((b) => sheetName(b) === name);
      const file = zip.file(path);
      if (!file) throw Error('Không tìm thấy dữ liệu sheet ' + name);
      const doc = parse(await file.async('string'));
      if (boat) {
        if (kind === 'crew') fillCrew(doc, ctx, boat);
        else fillPort(doc, ctx, boat, ctx.trip.boats[boat.id]);
      } else if (kind === 'crew' && name === 'Tiền vé') fillMoney(doc, ctx);
      zip.file(path, serialize(doc));
      found.add(name);
    }
    const views = wb.getElementsByTagNameNS(NS, 'workbookView');
    if (views.length) views[0].setAttribute('activeTab', '0');
    const retained = [...wb.getElementsByTagNameNS(NS, 'sheet')];
    if (retained.length) retained[0].setAttribute('state', 'visible');
    // Vùng in trỏ theo thứ tự sheet cũ: bỏ để Excel không báo lỗi sau khi xoá sheet.
    for (const d of [...wb.getElementsByTagNameNS(NS, 'definedName')]) {
      const idx = d.getAttribute('localSheetId');
      if (idx === null) continue;
      const ref = d.textContent.match(/^'?(.*?)'?!/);
      const at = ref ? retained.findIndex((s) => s.getAttribute('name') === ref[1].replace(/''/g, "'")) : -1;
      if (at < 0) d.parentNode.removeChild(d);
      else d.setAttribute('localSheetId', String(at));
    }
    for (const list of [...wb.getElementsByTagNameNS(NS, 'definedNames')]) if (!list.children.length) list.parentNode.removeChild(list);
    const missing = [...expected].filter((n) => !found.has(n));
    if (missing.length) throw Error('Mẫu Excel thiếu sheet: ' + missing.join(', '));
    zip.file('xl/workbook.xml', serialize(wb));
    zip.file(relPath, serialize(rel));
    zip.file(typesPath, serialize(types));
    return zip.generateAsync({ type: 'blob', mimeType: XLSX, compression: 'DEFLATE', compressionOptions: { level: 6 } });
  }

  async function daily(templates, data, date, trip) {
    const ctx = () => ({ date, trip, boats: data.boats, crewById: C.indexBy(data.crew) });
    return { crew: await build('crew', templates.crew, ctx()), port: await build('port', templates.port, ctx()) };
  }

  /* ---------- Sổ Excel đơn giản (bảng công, danh mục) ---------- */
  const esc = (x) => String(x ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  const col = (i) => {
    let s = '';
    for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
    return s;
  };
  async function workbook(sheets) {
    const z = new JSZip();
    const prefix = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const relns = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const pkgns = 'http://schemas.openxmlformats.org/package/2006/relationships';
    z.file('[Content_Types].xml', prefix + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`);
    z.file('_rels/.rels', prefix + `<Relationships xmlns="${pkgns}"><Relationship Id="rId1" Type="${relns}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
    z.file('xl/workbook.xml', prefix + `<workbook xmlns="${NS}" xmlns:r="${relns}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`);
    z.file('xl/_rels/workbook.xml.rels', prefix + `<Relationships xmlns="${pkgns}">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${relns}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`);
    sheets.forEach((s, i) => {
      // Mọi ô ghi dạng chữ nên không thể thành công thức, và giữ được số 0 đầu của CCCD.
      const body = s.rows.map((row, r) => `<row r="${r + 1}">${row.map((v, c) => `<c r="${col(c)}${r + 1}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`).join('')}</row>`).join('');
      const width = s.rows[0].length;
      z.file(`xl/worksheets/sheet${i + 1}.xml`, prefix + `<worksheet xmlns="${NS}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${s.widths.map((w, k) => `<col min="${k === s.widths.length - 1 ? k + 1 : k + 1}" max="${k === s.widths.length - 1 ? Math.max(width, k + 1) : k + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${body}</sheetData><autoFilter ref="A1:${col(width - 1)}${s.rows.length}"/></worksheet>`);
    });
    return z.generateAsync({ type: 'blob', mimeType: XLSX, compression: 'DEFLATE' });
  }

  function attendance(data, keys, people) {
    const index = C.attendanceIndex(data);
    const boatName = (id) => data.boats.find((b) => b.id === id)?.name || '';
    const place = (p) => (C.isBoatCrew(p) ? boatName(p.boatId) : (C.areaOf(p) || {}).name || '');
    const header = ['Họ tên', 'Tàu / khu vực', 'Chức vụ', ...keys.map((k) => String(Number(k.slice(8)))), 'Tổng công', 'Tổng nghỉ', ...C.ATT_CODES.map((x) => 'Tổng ' + x[0]), 'Điều động (ngày: tàu thực tế)'];
    const rows = (list) => [header, ...list.map((p) => {
      const codes = keys.map((k) => C.attendanceCode(index, k, p));
      return [
        p.name, place(p), C.primaryRole(p), ...codes, C.attTotals(codes).work, C.attTotals(codes).leave,
        ...C.ATT_CODES.map(([c]) => codes.filter((x) => x === c).length),
        keys.map((k) => {
          const actual = index.assigned[k] && index.assigned[k][p.id];
          return actual && actual !== p.boatId && C.attendanceCode(index, k, p) === 'NĐ' ? `${k.slice(8)}: ${boatName(actual)}` : '';
        }).filter(Boolean).join('; '),
      ];
    })];
    const widths = [26, 23, 16, 7];
    return workbook([
      { name: 'Tong hop', rows: rows(people), widths },
      ...data.boats.map((b, i) => ({ name: `Tau ${i + 1}`, rows: rows(people.filter((p) => C.isBoatCrew(p) && p.boatId === b.id)), widths })),
      ...C.AREAS.filter((a) => !a.boats).map((a, i) => ({ name: `Khu vuc ${i + 1}`, rows: rows(people.filter((p) => !C.isBoatCrew(p) && (C.areaOf(p) || {}).id === a.id)), widths })),
    ]);
  }

  const DIRECTORY_HEADERS = ['Mã hồ sơ', 'Tàu mặc định', 'Họ và tên', 'Chức danh có thể đảm nhiệm', 'Ngày sinh', 'Số CCCD', 'Số bằng thuyền viên', 'Ngày hết hạn bằng', 'Giới tính', 'Quốc tịch', 'Nơi sinh', 'Quê quán', 'Địa chỉ thường trú', 'Điện thoại',
    'Mã nhân viên', 'Tình trạng hôn nhân', 'Dân tộc', 'Trình độ học vấn', 'Chuyên ngành', 'Số người phụ thuộc', 'Email', 'Nơi ở hiện tại', 'Ngày cấp CCCD', 'Nơi cấp CCCD', 'Mã số thuế', 'Số sổ BHXH', 'Số thẻ BHYT',
    'Hạn giấy khám sức khoẻ', 'Hết thử việc', 'Người liên hệ khẩn cấp', 'Quan hệ', 'Điện thoại khẩn cấp', 'Ngân hàng', 'Số tài khoản', 'Chủ tài khoản', 'Khu vực'];
  function directory(people) {
    const rows = [DIRECTORY_HEADERS, ...people.map((p) => {
      const cert = C.certFor(p, C.primaryRole(p));
      return [p.id, p.boatId, p.name, C.qualifications(p).join(', '), p.dob, p.doc, cert.number, cert.expiry, p.gender, p.nationality, p.birthplace, p.hometown, p.address, p.phone,
        p.employeeCode, p.maritalStatus, p.ethnicity, p.educationLevel, p.major, p.dependents, p.email, p.currentAddress, p.docIssueDate, p.docIssuePlace, p.taxCode, p.socialInsurance, p.healthInsurance,
        p.healthCheckExpiry, p.probationEnd, p.emergencyName, p.emergencyRelation, p.emergencyPhone, p.bankName, p.bankAccount, p.bankHolder, (C.areaOf(p) || {}).name || ''];
    })];
    return workbook([{ name: 'Danh sach thuyen vien', rows, widths: [23] }]);
  }

  function plan(data, month) {
    const days = C.monthDays(month);
    const header = ['Tàu', 'Họ tên', 'Chức vụ', ...days.map((k) => String(Number(k.slice(8)))), 'Tổng', 'Trạng thái'];
    const rowsOf = (boat) => {
      const p = (data.plans || []).find((x) => x.id === boat.id + '_' + month);
      return C.planPeople(data, boat.id, p).map((person) => {
        const mine = p?.days?.[person.id] || [];
        return [boat.name, person.name, C.primaryRole(person), ...days.map((k) => (mine.includes(Number(k.slice(8))) ? 'N' : '')), String(mine.length), C.PLAN_STATUS[p?.status || 'draft']];
      });
    };
    const widths = [24, 26, 16, 5];
    return workbook([
      { name: 'Tong hop', rows: [header, ...data.boats.flatMap(rowsOf)], widths },
      ...data.boats.map((b, i) => ({ name: `Tau ${i + 1}`, rows: [header, ...rowsOf(b)], widths })),
    ]);
  }

  function roles(rows) {
    return workbook([{ name: 'Thong ke vi tri', rows, widths: [6, 26, 24, 18, 22, 22, 22, 22, 22, 22, 22] }]);
  }

  function compare(rows) {
    return workbook([{ name: 'Doi chieu nghi', rows, widths: [6, 26, 18, 14, 16, 16, 24, 24, 24, 20] }]);
  }

  function deadlines(rows, noExpiry) {
    return workbook([
      { name: 'Han giay to', rows: [['Tàu', 'Thuyền viên', 'Chức vụ', 'Giấy tờ', 'Số', 'Hạn', 'Còn lại (ngày)', 'Tình trạng'], ...rows], widths: [18, 26, 18, 24, 14, 12, 14, 18] },
      { name: 'Chua co han', rows: [['Tàu', 'Thuyền viên', 'Chức vụ', 'Giấy tờ', 'Số bằng'], ...noExpiry], widths: [18, 26, 18, 30, 16] },
    ]);
  }

  /* Bảng tính đơn giản: sheets = [{ name, rows, widths }]. */
  const simple = (sheets) => workbook(sheets);


  /* ---------- Bảng tổng hợp nhân sự theo mẫu "NHAN_SU_2026 (Bảng tính thâm niên)" ---------- */
  const STY = { title: 1, sub: 2, head: 3, text: 4, date: 5, num: 6, wrap: 7, int: 8, bold: 9, note: 10 };
  const serial = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000 + 25569 : null; };
  const STYLES_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + `<styleSheet xmlns="${NS}">` +
    '<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>' +
    '<fonts count="5"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="15"/><name val="Calibri"/></font><font><i/><sz val="10"/><color rgb="FF595959"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><i/><sz val="10"/><name val="Calibri"/></font></fonts>' +
    '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDDEBF7"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF2CC"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FF999999"/></left><right style="thin"><color rgb="FF999999"/></right><top style="thin"><color rgb="FF999999"/></top><bottom style="thin"><color rgb="FF999999"/></bottom><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="11">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    '<xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>' +
    '<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
    '<xf numFmtId="2" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>' +
    '<xf numFmtId="1" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    '<xf numFmtId="0" fontId="4" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1"/>' +
    '</cellXfs></styleSheet>';

  /* sheets: [{ name, widths, rows: [[cell]], merges: ['A1:C1'], freeze: 'D5', filter: 'A4:Z9', heights: {rowIndex: pt} }]; cell = giá trị | { v, s, f }. */
  async function styledBook(sheets) {
    const z = new JSZip();
    const prefix = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const relns = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const pkgns = 'http://schemas.openxmlformats.org/package/2006/relationships';
    z.file('[Content_Types].xml', prefix + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`);
    z.file('_rels/.rels', prefix + `<Relationships xmlns="${pkgns}"><Relationship Id="rId1" Type="${relns}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
    const filters = sheets.map((s, i) => (s.filter ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${s.name.replace(/'/g, "''")}'!${s.filter.replace(/([A-Z]+)(\d+)/g, '$$$1$$$2')}</definedName>` : '')).join('');
    z.file('xl/workbook.xml', prefix + `<workbook xmlns="${NS}" xmlns:r="${relns}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${filters ? `<definedNames>${filters}</definedNames>` : ''}</workbook>`);
    z.file('xl/_rels/workbook.xml.rels', prefix + `<Relationships xmlns="${pkgns}">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${relns}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${relns}/styles" Target="styles.xml"/></Relationships>`);
    z.file('xl/styles.xml', STYLES_XML);
    sheets.forEach((s, i) => {
      const cellXml = (cell, r, c) => {
        if (cell === null || cell === undefined || cell === '') return '';
        const o = typeof cell === 'object' ? cell : { v: cell };
        const ref = col(c) + (r + 1);
        const st = o.s ? ` s="${o.s}"` : '';
        if (o.f) return `<c r="${ref}"${st}><f>${esc(o.f)}</f></c>`;
        if (typeof o.v === 'number') return `<c r="${ref}"${st}><v>${o.v}</v></c>`;
        return `<c r="${ref}"${st} t="inlineStr"><is><t xml:space="preserve">${esc(o.v)}</t></is></c>`;
      };
      const body = s.rows.map((row, r) => `<row r="${r + 1}"${(s.heights || {})[r] ? ` ht="${s.heights[r]}" customHeight="1"` : ''}>${row.map((cell, c) => cellXml(cell, r, c)).join('')}</row>`).join('');
      // Ô trống nằm trong vùng gộp/viền vẫn cần kiểu để đường viền liền nét.
      const freeze = s.freeze ? (() => { const m = /^([A-Z]+)(\d+)$/.exec(s.freeze); const x = [...m[1]].reduce((t, ch) => t * 26 + ch.charCodeAt(0) - 64, 0) - 1; const y = Number(m[2]) - 1; return `<sheetViews><sheetView workbookViewId="0"><pane xSplit="${x}" ySplit="${y}" topLeftCell="${s.freeze}" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>`; })() : '';
      z.file(`xl/worksheets/sheet${i + 1}.xml`, prefix + `<worksheet xmlns="${NS}">${freeze}<cols>${s.widths.map((w, k) => `<col min="${k + 1}" max="${k + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${body}</sheetData>${s.filter ? `<autoFilter ref="${s.filter}"/>` : ''}${s.merges && s.merges.length ? `<mergeCells count="${s.merges.length}">${s.merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}<pageMargins left="0.5" right="0.5" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup orientation="landscape" fitToHeight="0"/></worksheet>`);
    });
    return z.generateAsync({ type: 'blob', mimeType: XLSX, compression: 'DEFLATE' });
  }

  /* Gộp theo mẫu: thông tin chung, bằng cấp, thâm niên, người phụ thuộc, vợ/chồng, con 1–4, ghi chú. Chỉ gồm trường có trong hệ thống (không có lương và tình trạng đóng BHXH). */
  function overview(people, data, today) {
    today = today || C.todayISO();
    const boatOf = (p) => (data.boats.find((b) => b.id === p.boatId) || {}).name || '';
    const list = [...people].sort((a, b) => String(a.employeeCode || '~').localeCompare(String(b.employeeCode || '~'), 'vi', { numeric: true }) || C.byName(a, b));
    const D = (v) => { const iso = C.toISO(v); return iso ? { v: serial(iso), s: STY.date } : { v: v || '', s: STY.text }; };
    const T = (v, s) => ({ v: v == null ? '' : v, s: s || STY.text });
    const groups = [['STT', 1], ['MÃ NV', 1], ['HỌ VÀ TÊN', 1], ['BỘ PHẬN', 1], ['TÀU', 1], ['CHỨC DANH', 1], ['TÌNH TRẠNG', 1], ['NGÀY SINH', 1], ['SỐ CCCD', 1], ['NGÀY CẤP', 1], ['ĐỊA CHỈ NƠI Ở', 1], ['SỐ ĐIỆN THOẠI', 1],
      ['BẰNG CẤP / CHỨNG CHỈ', 4, ['BẰNG CẤP', 'SỐ BẰNG', 'HẠN BẰNG', 'CHỨNG CHỈ KHÁC']], [`THÂM NIÊN (tính đến ${C.viDate(today)})`, 6, ['NGÀY VÀO CTY', 'NGHỈ TỪ', 'ĐẾN', 'THÂM NIÊN ĐẾN (năm)', 'SỐ NĂM ĐÃ NGHỈ']],
      ['BẢO HIỂM, PHỤ THUỘC', 2, ['SỐ NGƯỜI PHỤ THUỘC', 'SỐ SỔ BHXH']],
      ['THÔNG TIN VỢ/CHỒNG', 2, ['HỌ VÀ TÊN', 'NGÀY SINH']], ...[1, 2, 3, 4].map((n) => [`CON THỨ ${n}`, 3, ['HỌ VÀ TÊN', 'NGÀY/THÁNG SINH', 'GIỚI TÍNH']]), ['GHI CHÚ / CẦN KIỂM TRA', 1]];
    const top = [], sub = [], merges = [];
    let c = 0;
    for (const [label, span, subs] of groups) {
      if (!subs) { top.push({ v: label, s: STY.head }); sub.push({ v: '', s: STY.head }); merges.push(`${col(c)}3:${col(c)}4`); c++; continue; }
      top.push({ v: label, s: STY.head }, ...Array(span - 1).fill({ v: '', s: STY.head }));
      sub.push(...subs.map((x) => ({ v: x, s: STY.head })));
      merges.push(`${col(c)}3:${col(c + span - 1)}3`);
      c += span;
    }
    const n = c;
    const rows = [[{ v: 'BẢNG TỔNG HỢP NHÂN SỰ TOÀN CÔNG TY', s: STY.title }], [{ v: `Xuất từ hệ thống ngày ${C.viDate(today)} · ${list.length} người`, s: STY.sub }], top, sub];
    merges.push('A1:L1', `A2:L2`);
    list.forEach((p, i) => {
      const cert = C.certFor(p, C.primaryRole(p)) || {};
      const others = (p.certificates || []).filter((x) => x !== cert && x.id !== cert.id).map((x) => [x.type, x.number, x.expiry ? 'hạn ' + C.viDate(x.expiry) : ''].filter(Boolean).join(' – ')).join('; ');
      const s = C.seniority(p, today);
      const gaps = (p.serviceGaps || []).filter((g) => C.toISO(g.from));
      const g0 = gaps[0];
      const yearsTo = s && !s.future ? Math.round(((s.days + s.gapDays) / 365.25) * 100) / 100 : '';
      const gapYears = s ? Math.round((s.gapDays / 365) * 100) / 100 : '';
      const counted = s && !s.future ? Math.round((s.days / 365.25) * 100) / 100 : '';
      const deps = p.dependentsList || [];
      const spouse = deps.find((d) => d.relation === 'Vợ / chồng');
      const kids = deps.filter((d) => d !== spouse && (!d.relation || d.relation === 'Con')).slice(0, 4);
      const rest = deps.filter((d) => d !== spouse && !kids.includes(d));
      const note = [p.employmentNotes, p.terminationDate ? 'Nghỉ việc ngày ' + C.viDate(C.toISO(p.terminationDate) || p.terminationDate) : '', gaps.length > 1 ? 'Còn ' + (gaps.length - 1) + ' giai đoạn nghỉ khác' : '',
        rest.length ? 'Người phụ thuộc khác: ' + rest.map((d) => [d.name, d.relation].filter(Boolean).join(' – ')).join('; ') : ''].filter(Boolean).join(' · ');
      const kid = (d) => (d ? [T(d.name), D(d.dob), T(d.gender)] : [T(''), T(''), T('')]);
      rows.push([{ v: i + 1, s: STY.int }, T(p.employeeCode), T(p.name), T((C.areaOf(p) || {}).name), T(boatOf(p)), T(p.department || C.primaryRole(p)), T(C.EMPLOYMENT[p.employmentStatus || 'working']),
        D(p.dob), T(p.doc), D(p.docIssueDate), T(p.currentAddress || p.address, STY.wrap), T(p.phone),
        T(cert.type), T(cert.number), D(cert.expiry), T(others, STY.wrap),
        D(p.hireDate), D(g0 && g0.from), D(g0 && g0.to), yearsTo === '' ? T('') : { v: yearsTo, s: STY.num }, gapYears === '' ? T('') : { v: gapYears, s: STY.num },
        counted === '' ? T('') : { v: counted, s: STY.num }, p.dependents !== '' && p.dependents != null && !isNaN(Number(p.dependents)) ? { v: Number(p.dependents), s: STY.int } : T(p.dependents || ''), T(p.socialInsurance),
        T(spouse && spouse.name), D(spouse && spouse.dob), ...[0, 1, 2, 3].flatMap((k) => kid(kids[k])), T(note, STY.wrap)]);
    });
    const first = 5, last = 4 + list.length;
    rows.push([]);
    rows.push([{ v: 'TỔNG CỘNG', s: STY.bold }, '', '', { f: `COUNTA(C${first}:C${last})&" người"`, s: STY.bold }]);
    rows.push([{ v: 'Cột thâm niên tính từ "Ngày bắt đầu làm" trừ các giai đoạn nghỉ dài ghi trong hồ sơ. Không có cột lương, tình trạng đóng BHXH và số điện thoại vợ/chồng vì hệ thống không lưu các thông tin này.', s: STY.note }]);
    const widths = [5, 9, 24, 12, 22, 20, 15, 11, 15, 11, 38, 14, 22, 14, 11, 30, 11, 11, 11, 11, 10, 12, 10, 13, 20, 11, ...[0, 1, 2, 3].flatMap(() => [20, 11, 8]), 50];
    return styledBook([{
      name: 'TỔNG HỢP NHÂN SỰ', widths: widths.slice(0, n), rows, merges, freeze: 'D5', filter: `A4:${col(n - 1)}${Math.max(5, last)}`, heights: { 0: 24, 2: 18, 3: 48 }
    }, {
      name: 'THỐNG KÊ', widths: [24, 16, 16, 16], heights: { 3: 30 },
      rows: [[{ v: 'THỐNG KÊ NHANH (tự tính từ sheet TỔNG HỢP NHÂN SỰ)', s: STY.title }], [], [], [{ v: 'BỘ PHẬN', s: STY.head }, { v: 'TỔNG SỐ NGƯỜI', s: STY.head }, { v: 'ĐANG LÀM VIỆC', s: STY.head }, { v: 'ĐÃ NGHỈ VIỆC', s: STY.head }],
        ...C.AREAS.map((a, k) => { const r = 5 + k; const ref = "'TỔNG HỢP NHÂN SỰ'!"; return [{ v: a.name, s: STY.text }, { f: `COUNTIF(${ref}$D$${first}:$D$${last},A${r})`, s: STY.int }, { f: `COUNTIFS(${ref}$D$${first}:$D$${last},A${r},${ref}$G$${first}:$G$${last},"Đang làm việc")`, s: STY.int }, { f: `B${r}-C${r}`, s: STY.int }]; }),
        [{ v: 'CỘNG', s: STY.bold }, { f: `SUM(B5:B${4 + C.AREAS.length})`, s: STY.int }, { f: `SUM(C5:C${4 + C.AREAS.length})`, s: STY.int }, { f: `SUM(D5:D${4 + C.AREAS.length})`, s: STY.int }]]
    }]);
  }

  self.Excel = { overview, styledBook, simple, daily, attendance, directory, plan, roles, compare, deadlines };
})();
