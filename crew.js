/* Trang "Thuyền viên": danh bạ, hồ sơ, bằng cấp và ảnh. */
(function () {
  'use strict';
  const { h, select, field, button, badge, toast, download, modal, confirmBox } = UI;
  const C = Core;
  const S = Store.state;
  const filter = { boat: '', q: '', status: 'working', alert: false, missing: '', area: '' };
  const stat = { page: 1, open: true, bucket: 'all' };
  const STAT_PAGE = 10;
  const has = (v) => String(v == null ? '' : v).trim() !== '';
  const MISSING = [
    ['doc', 'Số CCCD', (p) => !has(p.doc)], ['dob', 'Ngày sinh', (p) => !has(p.dob)], ['phone', 'Điện thoại', (p) => !has(p.phone)],
    ['hometown', 'Quê quán', (p) => !has(p.hometown)], ['address', 'Địa chỉ thường trú', (p) => !has(p.address)],
    ['boatId', 'Tàu mặc định', (p) => C.isBoatCrew(p) && !has(p.boatId)], ['employeeCode', 'Mã nhân viên', (p) => !has(p.employeeCode)], ['department', 'Vị trí theo hợp đồng', (p) => !has(p.department)],
    ['contractNumber', 'Số hợp đồng', (p) => !has(p.contractNumber)], ['contractStart', 'Ngày bắt đầu hợp đồng', (p) => !has(p.contractStart)],
    ['contractEnd', 'Hạn hợp đồng', (p) => has(p.contractType) && p.contractType !== 'indefinite' && !has(p.contractEnd)],
    ['taxCode', 'Mã số thuế', (p) => !has(p.taxCode)], ['socialInsurance', 'Số sổ BHXH', (p) => !has(p.socialInsurance)],
    ['emergencyPhone', 'Liên hệ khẩn cấp', (p) => !has(p.emergencyPhone)],
    ['certificates', 'Bằng cấp', (p) => !(p.certificates || []).length],
    ['certExpiry', 'Bằng chưa có ngày hết hạn', (p) => (p.certificates || []).some((c) => !has(c.expiry))],
  ];
  const missingOf = (p) => MISSING.filter(([, , f]) => f(p)).map(([k, label]) => [k, label]);

  /* Các giấy tờ có hạn của một người: hợp đồng có thời hạn và từng bằng. */
  /* Các mốc hạn bổ sung trong hồ sơ nhân sự. */
  const DATE_FIELDS = [['healthCheckExpiry', 'Khám sức khoẻ'], ['probationEnd', 'Hết thử việc']];

  function deadlines(p, today) {
    const out = [];
    for (const [k, what] of DATE_FIELDS) if (has(p[k])) out.push({ what, date: p[k], n: C.daysUntil(p[k], today) });
    if (p.contractType !== 'indefinite' && p.contractEnd) out.push({ what: 'Hợp đồng', date: p.contractEnd, n: C.daysUntil(p.contractEnd, today) });
    for (const c of p.certificates || []) if (has(c.expiry)) out.push({ what: c.type || 'Bằng', date: c.expiry, n: C.daysUntil(c.expiry, today) });
    return out.filter((x) => x.n !== null);
  }

  /* Các nhóm thông tin nhân sự bổ sung: [khoá, nhãn, loại nhập, gợi ý]. */
  /* Các nhóm thông tin trong hồ sơ. Loại ô: (trống) chữ, 'date', 'dob', 'numeric', 'tel', 'email', 'textarea', mảng chữ = danh sách chọn, hàm = danh sách chọn [[giá trị, nhãn]]. */
  const SECTIONS = [
    { title: 'Thông tin cá nhân', open: true, fields: [
      ['dob', 'Ngày sinh', 'dob'], ['gender', 'Giới tính', [['', '—'], ['Nam', 'Nam'], ['Nữ', 'Nữ']]], ['nationality', 'Quốc tịch'], ['ethnicity', 'Dân tộc'],
      ['maritalStatus', 'Tình trạng hôn nhân', ['', 'Độc thân', 'Đã kết hôn', 'Đã ly hôn', 'Khác']], ['birthplace', 'Nơi sinh'], ['hometown', 'Quê quán'],
      ['educationLevel', 'Trình độ học vấn', ['', 'THCS', 'THPT', 'Trung cấp', 'Cao đẳng', 'Đại học', 'Sau đại học']], ['major', 'Chuyên ngành']] },
    { title: 'Giấy tờ tuỳ thân và liên hệ', open: true, fields: [
      ['doc', 'Số CCCD', 'numeric'], ['docIssueDate', 'Ngày cấp CCCD', 'date'], ['docIssuePlace', 'Nơi cấp CCCD'],
      ['phone', 'Điện thoại', 'tel'], ['email', 'Email', 'email'], ['address', 'Địa chỉ thường trú'], ['currentAddress', 'Nơi ở hiện tại']] },
    { title: 'Việc làm và hợp đồng', fields: [
      ['employmentStatus', 'Trạng thái', () => Object.entries(C.EMPLOYMENT)], ['department', 'Vị trí theo hợp đồng', () => [['', '—'], ...C.DEPARTMENTS.map((r) => [r, r])]],
      ['hireDate', 'Ngày bắt đầu làm', 'date'], ['probationEnd', 'Hết thử việc', 'date'], ['terminationDate', 'Ngày nghỉ việc', 'date', 'Từ ngày này không còn tính công'],
      ['contractType', 'Loại hợp đồng', [['', 'Chưa xác định'], ['fixed', 'Có thời hạn'], ['indefinite', 'Không xác định thời hạn'], ['probation', 'Thử việc'], ['seasonal', 'Thời vụ']]],
      ['contractNumber', 'Số hợp đồng'], ['contractSigned', 'Ngày ký', 'date'], ['contractStart', 'Bắt đầu hợp đồng', 'date'], ['contractEnd', 'Hết hạn hợp đồng', 'date'],
      ['employmentNotes', 'Ghi chú', 'textarea']] },
    { title: 'Bảo hiểm, thuế và sức khoẻ', fields: [
      ['socialInsurance', 'Số sổ BHXH'], ['healthInsurance', 'Số thẻ BHYT'], ['taxCode', 'Mã số thuế cá nhân'], ['healthCheckExpiry', 'Hạn giấy khám sức khoẻ', 'date']] },
    { title: 'Liên hệ khẩn cấp', fields: [['emergencyName', 'Họ tên người liên hệ'], ['emergencyRelation', 'Quan hệ'], ['emergencyPhone', 'Điện thoại', 'tel']] },
    { title: 'Tài khoản ngân hàng (chỉ Quản trị và Điều hành thấy)', fields: [['bankName', 'Ngân hàng'], ['bankAccount', 'Số tài khoản', 'numeric'], ['bankHolder', 'Chủ tài khoản']] },
  ];
  const FIELD_ID = { dob: 'fDob', doc: 'fDoc', hometown: 'fHometown', address: 'fAddress' };
  const DEP_RELATIONS = ['Con', 'Vợ / chồng', 'Bố', 'Mẹ', 'Khác'];
  const openSections = new Set();
  const closedSections = new Set();

  const MAX_SIDE = 1800;

  function alerts(p, today) {
    const out = [];
    for (const [k, what] of DATE_FIELDS) {
      const n = has(p[k]) ? C.daysUntil(p[k], today) : null;
      if (n !== null && n < 0) out.push([`${what} hết hạn`, 'bad']);
      else if (n !== null && n <= 30) out.push([`${what} còn ${n} ngày`, 'warn']);
    }
    if (p.contractType !== 'indefinite' && p.contractEnd) {
      const n = C.daysUntil(p.contractEnd, today);
      if (n !== null && n < 0) out.push(['Hợp đồng hết hạn', 'bad']);
      else if (n !== null && n <= 30) out.push([`Hợp đồng còn ${n} ngày`, 'warn']);
    }
    for (const c of p.certificates || []) {
      const n = C.daysUntil(c.expiry, today);
      if (n !== null && n < 0) out.push([`${c.type || 'Bằng'} hết hạn`, 'bad']);
      else if (n !== null && n <= 90) out.push([`${c.type || 'Bằng'} còn ${n} ngày`, 'warn']);
    }
    return out;
  }


  /* ---------- Nhập hồ sơ từ Excel ---------- */
  function importDialog() {
    const result = h('div', { id: 'hrPlan' });
    const file = h('input', { type: 'file', id: 'hrFile', accept: '.xlsx' });
    let items = [];
    let filterKind = 'all';
    let applyBtn = null;
    const KIND = { add: ['Thêm mới', 'ok'], update: ['Cập nhật', 'warn'], same: ['Không đổi', ''], skip: ['Bỏ qua', 'bad'] };
    const shown = (v) => (v && v.number !== undefined ? `${v.number} ${v.expiry ? '· hạn ' + C.viDate(v.expiry) : ''}` : Array.isArray(v) ? v.join(', ') : /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? C.viDate(v) : String(v));
    const selected = (it) => new Set(it.changes.filter((c) => c.on).map((c) => c.key));
    const total = () => items.filter((it) => (it.kind === 'add' && it.on) || (it.kind === 'update' && it.on && it.changes.some((c) => c.on))).length;
    const refresh = () => { if (applyBtn) { applyBtn.textContent = `Áp dụng (${total()} hồ sơ)`; applyBtn.disabled = !total(); } };
    function drawPlan() {
      const count = (k) => items.filter((x) => x.kind === k).length;
      const conflicts = items.filter((x) => x.changes.some((c) => c.conflict)).length;
      const tile = (n, l, tone) => h('div.stat-tile', { class: tone || '' }, h('b', null, String(n)), h('span', null, l));
      const list = items.filter((x) => filterKind === 'all' ? x.kind !== 'same' : filterKind === 'conflict' ? x.changes.some((c) => c.conflict) : filterKind === 'warn' ? (x.warnings.length || (x.check || []).length) : x.kind === filterKind);
      result.replaceChildren(
        h('div.stat-tiles', null, tile(count('add'), 'Thêm mới', 'ok'), tile(count('update'), 'Cập nhật'), tile(conflicts, 'Có giá trị khác hồ sơ', conflicts ? 'warn' : ''), tile(count('same'), 'Không đổi'), tile(count('skip'), 'Bỏ qua', count('skip') ? 'bad' : '')),
        h('p.muted', null, 'Ô trống trong hồ sơ được điền sẵn. Giá trị KHÁC với hồ sơ hiện có (nhãn đỏ) mặc định KHÔNG ghi đè – tích chọn nếu muốn thay.'),
        select({ id: 'hrFilter', 'aria-label': 'Lọc', onchange: (e) => { filterKind = e.target.value; drawPlan(); } }, [['all', 'Cần xử lý (thêm, cập nhật)'], ['add', 'Chỉ thêm mới'], ['update', 'Chỉ cập nhật'], ['conflict', 'Có giá trị khác'], ['warn', 'Có cảnh báo'], ['skip', 'Bỏ qua'], ['same', 'Không đổi']], filterKind),
        h('ul.rows.hr-items', null, list.slice(0, 150).map((it) => h('li', { class: 'hr-item', 'data-kind': it.kind },
          h('label.check', null, it.kind === 'add' || it.kind === 'update' ? h('input', { type: 'checkbox', class: 'hr-on', checked: it.on, onchange: (e) => { it.on = e.target.checked; refresh(); } }) : null,
            h('strong', null, it.rec.fields.name), ' ', badge(KIND[it.kind][0], KIND[it.kind][1]), it.person ? null : h('span.muted', null, ` dòng ${it.rec.row}`)),
          it.note ? h('div.muted', null, it.note) : null,
          it.kind === 'add' ? h('div.muted', null, ['boatId', 'roles', 'doc', 'phone'].map((k) => it.rec.fields[k] ? `${HRImport.LABEL[k]}: ${shown(it.rec.fields[k])}` : null).filter(Boolean).join(' · ')) : null,
          it.kind === 'update' ? h('div.hr-changes', null, it.changes.map((c) => h('label.check.hr-change', null,
            h('input', { type: 'checkbox', class: 'hr-chg', 'data-key': c.key, checked: c.on, onchange: (e) => { c.on = e.target.checked; if (c.on) it.on = true; refresh(); } }),
            ` ${c.label}: `, c.old ? h('span.muted', null, shown(c.old) + ' → ') : null, h('b', null, shown(c.val)), c.conflict ? badge('khác hồ sơ', 'bad') : null))) : null,
          (it.warnings || []).concat((it.check || []).map((x) => x.msg)).map((w) => h('div.muted.hr-warn', null, '⚠ ' + w))))),
        list.length > 150 ? h('p.muted', null, `Đang hiện 150/${list.length} dòng đầu – dùng bộ lọc để xem tiếp.`) : document.createComment(''));
      refresh();
    }
    async function load(f) {
      result.replaceChildren(h('p.muted', null, 'Đang đọc tệp…'));
      try {
        const sheets = await HRImport.readXlsx(await f.arrayBuffer());
        const parsed = HRImport.parseSheets(sheets, S.view.boats);
        if (!parsed.records.length) throw Error('Tệp không có dòng nào có họ tên.');
        items = HRImport.plan(parsed.records, S.view.crew, S.view.boats, C.todayISO());
        for (const it of items) {
          it.on = it.kind === 'update' || (it.kind === 'add' && (!C.isBoatCrew(it.after) || !!it.after.boatId)); // thuyền viên chưa rõ tàu để bạn tự chọn
          for (const c of it.changes) c.on = !c.conflict;
          if (it.kind === 'update' && !it.changes.some((c) => c.on)) it.on = false;
        }
        filterKind = 'all';
        drawPlan();
        if (parsed.unknown.length) result.append(h('p.muted', null, 'Cột không dùng: ' + parsed.unknown.join(', ')));
      } catch (e) {
        result.replaceChildren(h('p.note.bad', null, e.message || String(e)));
      }
    }
    file.onchange = () => file.files[0] && load(file.files[0]);
    async function apply(close) {
      const todo = items.filter((it) => (it.kind === 'add' && it.on) || (it.kind === 'update' && it.on && it.changes.some((c) => c.on)));
      if (!todo.length) return;
      applyBtn.disabled = true;
      let done = 0;
      for (const it of todo) {
        const record = HRImport.merge(it, it.kind === 'add' ? null : selected(it), Store.newId('crew'));
        record.certificates = (record.certificates || []).map((c) => (c.id === 'cert_new' ? Object.assign({}, c, { id: Store.newId('cert') }) : c));
        record.role = record.primaryRole;
        record.roles = [record.primaryRole, ...(record.concurrentRoles || [])].filter(Boolean).join(', ');
        const cert = C.certFor(record, record.primaryRole);
        record.certificate = cert.number;
        record.expiry = cert.expiry;
        await Store.change({ type: 'crew.save', record });
        done++;
      }
      toast(`Đã nhập ${done} hồ sơ.`, 'ok');
      close();
      App.render();
    }
    modal('Nhập hồ sơ từ Excel', h('div.stack', null,
      h('p.muted', null, 'Chọn tệp .xlsx có cột "Họ và tên" (dùng tệp xuất từ nút "Xuất danh mục Excel" hoặc file Hồ sơ chuẩn). Hệ thống ghép theo mã hồ sơ, số CCCD, mã nhân viên, rồi họ tên; bạn xem trước từng thay đổi trước khi ghi. Tệp chỉ đọc trên máy này.'),
      file, result),
    (close) => [button('Đóng', close), (applyBtn = button('Áp dụng (0 hồ sơ)', () => apply(close), 'primary', { id: 'hrApply', disabled: true }))], { wide: true });
  }

  /* ---------- Báo cáo hạn giấy tờ theo tàu ---------- */
  function deadlineReport(data, today) {
    const working = data.crew.filter((p) => (p.employmentStatus || 'working') === 'working');
    const boat = (id) => (data.boats.find((b) => b.id === id) || {}).name || 'Chưa phân tàu';
    const rows = [];
    const noExpiry = [];
    for (const p of working) {
      for (const d of deadlines(p, today)) rows.push([boat(p.boatId), p.name, C.primaryRole(p), d.what, '', C.viDate(C.toISO(d.date)), String(d.n), d.n < 0 ? 'Đã hết hạn' : d.n <= 30 ? 'Còn ≤ 30 ngày' : d.n <= 90 ? 'Còn ≤ 90 ngày' : d.n <= 180 ? 'Còn ≤ 180 ngày' : 'Còn hạn']);
      const certs = p.certificates || [];
      if (!certs.length) noExpiry.push([boat(p.boatId), p.name, C.primaryRole(p), 'Chưa có bằng nào trong hồ sơ', '']);
      for (const c of certs) if (!has(c.expiry)) noExpiry.push([boat(p.boatId), p.name, C.primaryRole(p), c.type || 'Bằng', c.number || '']);
    }
    rows.sort((a, b) => a[0].localeCompare(b[0], 'vi') || Number(a[6]) - Number(b[6]));
    return { rows, noExpiry };
  }

  Views.crew = function (root) {
    const data = S.view;
    const edit = App.canEdit();
    const today = C.todayISO();
    const boatName = (id) => data.boats.find((b) => b.id === id)?.name || 'Chưa phân tàu';
    const q = filter.q.trim().toLocaleLowerCase('vi');
    const list = C.sortPeople(data.crew.filter((p) =>
      C.isBoatCrew(p) &&
      (!filter.boat || (filter.boat === '-' ? !p.boatId : p.boatId === filter.boat)) &&
      (!filter.area || (C.areaOf(p) || {}).id === filter.area || (filter.area === '-' && !C.areaOf(p))) &&
      (!filter.status || (p.employmentStatus || 'working') === filter.status) &&
      (!filter.alert || alerts(p, today).length) &&
      (!filter.missing || missingOf(p).some(([k]) => k === filter.missing)) &&
      (!q || [p.name, p.doc, p.phone, p.contractNumber, p.employeeCode].some((x) => String(x || '').toLocaleLowerCase('vi').includes(q)))), data.boats);

    root.append(statsPanel(data, today, boatName));
    root.append(h('div.toolbar', null,
      select({ 'data-k': 'crew.boat', 'aria-label': 'Tàu', onchange: (e) => { filter.boat = e.target.value; App.render(); } }, [['', 'Tất cả tàu'], ...data.boats.map((b) => [b.id, b.name]), ['-', 'Chưa phân tàu']], filter.boat),
      select({ 'data-k': 'crew.status', 'aria-label': 'Trạng thái', onchange: (e) => { filter.status = e.target.value; App.render(); } }, [['', 'Mọi trạng thái'], ...Object.entries(C.EMPLOYMENT)], filter.status),
      h('input', { type: 'search', 'data-k': 'crew.q', id: 'crewSearch', placeholder: 'Tên, mã NV, CCCD, điện thoại…', value: filter.q, onchange: (e) => { filter.q = e.target.value; App.render(); } }),
      h('label.check', null, h('input', { type: 'checkbox', checked: filter.alert, onchange: (e) => { filter.alert = e.target.checked; App.render(); } }), 'Sắp/đã hết hạn'),
      filter.missing ? button(`Đang lọc: thiếu ${(MISSING.find((m) => m[0] === filter.missing) || [])[1]} ✕`, () => { filter.missing = ''; App.render(); }, 'chip-on', { id: 'clearMissing' }) : null,
      h('span.grow.total-count', null, `${list.length} người`),
      button('Xuất Excel (chọn cột)', () => ExportCols.dialog(list, data, 'BienNgoc_ThuyenVien.xlsx'), '', { id: 'exportPick' }),
      button('Xuất theo mẫu tổng hợp', async () => download(await Excel.overview(list, data), 'BienNgoc_TongHopThuyenVien.xlsx'), '', { id: 'exportOverview' }),
      button('Xuất danh mục chuẩn', async () => download(await Excel.directory(list), 'BienNgoc_DanhMucThuyenVien.xlsx'), 'ghost', { title: 'Đủ cột theo mẫu chuẩn, dùng để lưu trữ hoặc nhập lại' }),
      edit ? button('+ Thêm thuyền viên', () => editor(null), 'primary', { id: 'addCrew' }) : null));

    root.append(h('div.scroll-x.cards-wrap', null, h('table.list.cards', null,
      h('thead', null, h('tr', null, ['STT', 'Mã NV', 'Họ và tên', 'Chức vụ theo hợp đồng', 'Tàu / khu vực', 'Ngày sinh', 'CCCD', 'Điện thoại', 'Trạng thái', 'Cần chú ý'].map((x) => h('th', null, x)))),
      h('tbody', null, list.map((p, i) => h('tr', { tabindex: 0, 'data-crew': p.id, onclick: () => editor(p.id), onkeydown: (e) => e.key === 'Enter' && editor(p.id) },
        h('td.stt', null, String(i + 1)), h('td', { 'data-label': 'Mã NV', class: 'code' }, p.employeeCode || '—'), h('td', null, h('strong', null, p.name)), h('td', { 'data-label': 'Chức vụ HĐ' }, p.department || '—'), h('td', { 'data-label': 'Tàu / khu vực' }, C.isBoatCrew(p) ? boatName(p.boatId) : (C.areaOf(p) || {}).name || '—'), h('td', { 'data-label': 'Ngày sinh' }, p.dob), h('td', { 'data-label': 'CCCD' }, p.doc), h('td', { 'data-label': 'Điện thoại' }, p.phone),
        h('td', { 'data-label': 'Trạng thái' }, C.EMPLOYMENT[p.employmentStatus || 'working']),
        h('td', null, alerts(p, today).map(([t, tone]) => badge(t, tone)))))))));
  };

  /* Thống kê hồ sơ: quân số, hạn giấy tờ, thông tin còn thiếu của người đang làm việc. */
  function boatDeadlineTable(data, working, items, boatName) {
    const ids = [...data.boats.map((b) => b.id), ''];
    const rows = ids.map((id) => {
      const people = working.filter((p) => (p.boatId || '') === id);
      const mine = items.filter((x) => (x.p.boatId || '') === id);
      return [id ? boatName(id) : 'Chưa phân tàu', people.length, mine.filter((x) => x.n < 0).length, mine.filter((x) => x.n >= 0 && x.n <= 30).length, mine.filter((x) => x.n > 30 && x.n <= 90).length,
        people.filter((p) => (p.certificates || []).some((c) => !has(c.expiry))).length];
    }).filter((r) => r[1]);
    return h('div.scroll-x', null, h('table.cmp', { id: 'deadlineBoats' },
      h('thead', null, h('tr', null, h('th.left', null, 'Tàu'), ['Đang làm', 'Đã hết hạn', 'Còn ≤ 30 ngày', '31–90 ngày', 'Bằng chưa có hạn'].map((x) => h('th.num', null, x)))),
      h('tbody', null, rows.map((r) => h('tr', null, h('th.name', null, r[0]), r.slice(1).map((n, i) => h('td.num', { class: n && i >= 1 && i <= 2 ? 'bad' : '' }, String(n))))))));
  }

  function statsPanel(data, today, boatName) {
    const all = data.crew.filter(C.isBoatCrew);
    const working = all.filter((p) => (p.employmentStatus || 'working') === 'working');
    const count = (st) => all.filter((p) => (p.employmentStatus || 'working') === st).length;
    const full = working.filter((p) => !missingOf(p).length).length;
    const items = [];
    for (const p of working) for (const d of deadlines(p, today)) items.push(Object.assign({ p }, d));
    const BUCKETS = [['expired', 'Đã hết hạn', (n) => n < 0, 'bad'], ['d30', 'Còn ≤ 30 ngày', (n) => n >= 0 && n <= 30, 'warn'], ['d60', '31–60 ngày', (n) => n > 30 && n <= 60, 'warn'], ['d90', '61–90 ngày', (n) => n > 60 && n <= 90, 'warn']];
    const inB = (b, x) => b[2](x.n);
    const shown = items.filter((x) => (stat.bucket === 'all' ? x.n <= 90 : inB(BUCKETS.find((b) => b[0] === stat.bucket), x))).sort((a, b) => a.n - b.n);
    const pages = Math.max(1, Math.ceil(shown.length / STAT_PAGE));
    stat.page = Math.min(Math.max(1, stat.page), pages);
    const slice = shown.slice((stat.page - 1) * STAT_PAGE, stat.page * STAT_PAGE);
    const tile = (num, label, tone, attrs) => h('div.stat-tile', Object.assign({ class: tone || '' }, attrs), h('b', null, String(num)), h('span', null, label));
    const missCounts = MISSING.map(([k, label, f]) => [k, label, working.filter(f).length]);
    const maxMiss = Math.max(1, ...missCounts.map((x) => x[2]));
    return h('details.card.crew-stats', { id: 'crewStats', open: stat.open, ontoggle: (e) => { stat.open = e.target.open; } },
      h('summary', null, h('h2', null, 'Thống kê hồ sơ'), h('span.muted', null, `${working.length} người đang làm việc · ${items.filter((x) => x.n < 0).length} giấy tờ hết hạn · ${working.length - full} hồ sơ còn thiếu`)),
      h('div.stat-tiles', null,
        tile(working.length, 'Đang làm việc'), tile(count('paused'), 'Tạm nghỉ'), tile(count('left'), 'Đã nghỉ việc'),
        tile(`${full}/${working.length}`, 'Hồ sơ đủ thông tin', full === working.length ? 'ok' : 'warn')),
      h('h3.stat-title', null, 'Hạn bằng cấp và hợp đồng'),
      h('div.stat-chips', null,
        h('button', { type: 'button', class: 'chip' + (stat.bucket === 'all' ? ' on' : ''), onclick: () => { stat.bucket = 'all'; stat.page = 1; App.render(); } }, `Tất cả ≤ 90 ngày (${items.filter((x) => x.n <= 90).length})`),
        BUCKETS.map((b) => h('button', { type: 'button', class: `chip ${b[3]}` + (stat.bucket === b[0] ? ' on' : ''), 'data-bucket': b[0], onclick: () => { stat.bucket = b[0]; stat.page = 1; App.render(); } }, `${b[1]} (${items.filter((x) => inB(b, x)).length})`))),
      h('div.actions', null, button('Xuất báo cáo hạn giấy tờ (Excel)', async () => { const r = deadlineReport(data, today); download(await Excel.deadlines(r.rows, r.noExpiry), 'BienNgoc_HanGiayTo.xlsx'); }, '', { id: 'exportDeadlines' })),
      boatDeadlineTable(data, working, items, boatName),
      shown.length ? h('div.scroll-x', null, h('table.list.stat-deadlines', null,
        h('thead', null, h('tr', null, ['Thuyền viên', 'Tàu', 'Giấy tờ', 'Hạn', 'Còn lại'].map((x) => h('th', null, x)))),
        h('tbody', null, slice.map((x) => h('tr', { tabindex: 0, 'data-deadline': x.p.id, onclick: () => editor(x.p.id), onkeydown: (e) => e.key === 'Enter' && editor(x.p.id) },
          h('td', null, h('strong', null, x.p.name)), h('td', null, boatName(x.p.boatId)), h('td', null, x.what), h('td', null, C.viDate(C.toISO(x.date))),
          h('td', null, badge(x.n < 0 ? `Quá ${-x.n} ngày` : x.n === 0 ? 'Hết hạn hôm nay' : `${x.n} ngày`, x.n <= 30 ? 'bad' : 'warn'))))))) : h('p.muted', null, 'Không có giấy tờ nào ở mức này.'),
      shown.length > STAT_PAGE ? h('div.pager', null, h('span.muted', null, `${(stat.page - 1) * STAT_PAGE + 1}–${Math.min(shown.length, stat.page * STAT_PAGE)} / ${shown.length}`),
        button('‹ Trước', () => { stat.page--; App.render(); }, '', { disabled: stat.page <= 1 }), h('span.pg-now', null, `Trang ${stat.page}/${pages}`), button('Sau ›', () => { stat.page++; App.render(); }, '', { disabled: stat.page >= pages })) : null,
      h('h3.stat-title', null, 'Thông tin còn thiếu (người đang làm việc)'),
      h('p.muted', null, 'Bấm một dòng để lọc danh sách bên dưới những người còn thiếu mục đó.'),
      h('div.miss-list', null, missCounts.map(([k, label, n]) => h('button', { type: 'button', class: 'miss-row' + (filter.missing === k ? ' on' : '') + (n ? '' : ' done'), 'data-miss': k, disabled: !n, onclick: () => { Object.assign(filter, { missing: k, status: 'working', boat: '', q: '', alert: false }); App.render(); } },
        h('span.miss-name', null, label), h('span.miss-bar', null, h('i', { class: 'bw' + Math.round((n / maxMiss) * 10) })), h('b', null, n ? `${n}/${working.length}` : '✓ đủ')))));
  }

  Views.crew.alerts = alerts;
  Views.crew.open = (id) => editor(id);
  Views.crew.add = (areaId) => editor(null, areaId);
  Views.crew.importDialog = () => importDialog();
  Views.crew.showAlerts = () => Object.assign(filter, { boat: '', q: '', status: 'working', alert: true, missing: '' });

  /* Mã nhân viên kế tiếp theo khu vực của hồ sơ (chỉ để gợi ý/ghi nhận; máy chủ cấp mã chính thức nếu trùng). */
  const codeSeq = () => (((S.view.settings || []).find((x) => x.id === 'codeseq') || {}).value) || {};
  function nextCodeFor(p) {
    const area = C.areaOf(p);
    return area && area.prefix ? C.nextEmployeeCode(S.view.crew, area.prefix, codeSeq()) : '';
  }

  function editor(id, areaId) {
    const data = S.view;
    const edit = App.canEdit();
    const existing = id ? data.crew.find((p) => p.id === id) : null;
    const p = existing ? C.clone(existing) : { id: Store.newId('crew'), name: '', area: areaId || '', boatId: areaId && !(C.AREAS.find((a) => a.id === areaId) || {}).boats ? '' : (filter.boat && filter.boat !== '-' ? filter.boat : ''), primaryRole: '', concurrentRoles: [], certificates: [], employmentStatus: 'working', nationality: 'Việt Nam', issuingCountry: 'Việt Nam', area: filter.area && filter.area !== '-' ? filter.area : (filter.boat && filter.boat !== '-' ? (C.AREAS.find((a) => a.boats) || {}).id || '' : '') };
    delete p.images;
    p.primaryRole = C.primaryRole(p);
    p.concurrentRoles = C.qualifications(p).filter((r) => r !== p.primaryRole);
    p.certificates = p.certificates || [];
    const codeLocked = !!(existing && has(existing.employeeCode));
    let dirty = false;
    let ocrTarget = null;
    let reading = false; // đang tải và đọc hợp đồng
    let openCerts = (p.certificates || []).length > 0; // mở sẵn nếu hồ sơ đã có bằng cấp

    const bind = (obj, key, attrs) => h('input', Object.assign({ value: obj[key] || '', disabled: !edit, oninput: (e) => { obj[key] = e.target.value; dirty = true; } }, attrs));
    const sel = (obj, key, options, label) => select({ disabled: !edit, 'aria-label': label, onchange: (e) => { obj[key] = e.target.value; dirty = true; } }, options, obj[key] || '');
    const body = h('div.stack');

    const draw = () => {
      const concurrent = h('div.chips', null, C.REPORT_ROLES.map((r) => h('label.check', null, h('input', {
        type: 'checkbox', checked: p.concurrentRoles.includes(r), disabled: !edit || r === p.primaryRole,
        onchange: (e) => {
          p.concurrentRoles = e.target.checked ? [...p.concurrentRoles, r] : p.concurrentRoles.filter((x) => x !== r);
          dirty = true;
        },
      }), r)));

      const certs = p.certificates.map((c, i) => certBlock(c, i));
      const problems = C.checkCrew(p);
      body.replaceChildren(
        contractBox(),
        problems.length ? h('div.note.warn', { id: 'validBox' }, h('strong', null, 'Cần kiểm tra lại: '), h('ul.notes-list', null, problems.map((x) => h('li', null, badge(x.label, x.level === 'bad' ? 'bad' : 'warn'), ' ' + x.msg, edit ? button('Đã xác minh, đúng', () => { p.checkedKeys = [...(p.checkedKeys || []), x.key]; dirty = true; draw(); }, 'ghost', { 'data-verify': x.key }) : null)))) : document.createComment(''),
        h('div.grid5', null,
          field('Mã nhân viên', h('div.inline', null, h('input', { id: 'f_employeeCode', value: p.employeeCode || '', disabled: !edit || codeLocked, readOnly: codeLocked, placeholder: 'Tự cấp ' + (nextCodeFor(p) || ''), oninput: (e) => { p.employeeCode = e.target.value; dirty = true; } }),
            edit && !has(p.employeeCode) && nextCodeFor(p) ? button('Cấp ' + nextCodeFor(p), () => { p.employeeCode = nextCodeFor(p); dirty = true; draw(); }, '', { id: 'giveCode' }) : null),
            codeLocked ? 'Đã lưu, không sửa được' : 'Dạng VP 16, TDL 49; không trùng'),
          field('Họ và tên *', bind(p, 'name', { id: 'fName' })),
          field('Khu vực', select({ id: 'fArea', disabled: !edit, onchange: (e) => { p.area = e.target.value; if (!C.isBoatCrew(p)) p.boatId = ''; dirty = true; draw(); } }, [['', 'Chưa chọn'], ...C.AREAS.map((a) => [a.id, a.name])], (C.areaOf(p) || {}).id || '')),
          C.isBoatCrew(p) ? field('Tàu mặc định *', select({ id: 'fBoat', disabled: !edit, onchange: (e) => { p.boatId = e.target.value; dirty = true; } }, [['', 'Chưa phân tàu'], ...data.boats.map((b) => [b.id, b.name])], p.boatId)) : null,
          field('Chức vụ *', select({ id: 'fRole', disabled: !edit, onchange: (e) => { p.primaryRole = e.target.value; p.concurrentRoles = p.concurrentRoles.filter((r) => r !== p.primaryRole); dirty = true; draw(); } }, [['', '— Chọn —'], ...C.REPORT_ROLES.map((r) => [r, r])], p.primaryRole))),
        h('fieldset', null, h('legend', null, 'Chức vụ kiêm nhiệm'), concurrent),
        ...SECTIONS.slice(0, 3).map(section),
        serviceBox(),
        offboardBox(),
        h('details', { open: openCerts, id: 'certsBox', ontoggle: (e) => (openCerts = e.target.open) },
          h('summary', null, 'Bằng cấp / chứng chỉ', (p.certificates || []).length ? h('span.badge.ok', null, ` ${p.certificates.length}`) : h('span.muted', null, ' chưa nhập')), certs,
          edit ? button('+ Thêm bằng cấp', () => {
            const roles = [p.primaryRole, ...p.concurrentRoles].filter(Boolean);
            p.certificates.push({ id: Store.newId('cert'), type: '', number: '', expiry: '', issued: '', issuer: '', firstIssued: '', roles, preferredRoles: [] });
            dirty = true;
            openCerts = true;
            draw();
          }, '', { id: 'addCert' }) : null,
          existing ? looseImages() : null),
        section(SECTIONS[3]),
        dependentsBox(),
        ...SECTIONS.slice(4).map(section));
    };

    /* Một nhóm thông tin: mở/đóng được, ghi nhớ trạng thái, hiện số ô đã nhập. */
    function section({ title, fields, open }) {
      const filled = fields.filter(([k]) => has(p[k])).length;
      const control = ([k, label, kind, hint]) => {
        const id = FIELD_ID[k] || 'f_' + k;
        let ctl;
        if (Array.isArray(kind) || typeof kind === 'function') {
          const opts = (typeof kind === 'function' ? kind() : kind).map((o) => (Array.isArray(o) ? o : [o, o || '—']));
          ctl = select({ id, disabled: !edit, 'aria-label': label, onchange: (e) => { p[k] = e.target.value; dirty = true; } }, opts, p[k] || '');
        } else if (kind === 'textarea') ctl = h('textarea', { id, rows: 2, disabled: !edit, value: p[k] || '', oninput: (e) => { p[k] = e.target.value; dirty = true; } });
        else if (kind === 'date' || kind === 'email') ctl = bind(p, k, { id, type: kind });
        else if (kind === 'dob') ctl = bind(p, k, { id, placeholder: 'dd/mm/yyyy' });
        else if (kind === 'numeric' || kind === 'tel') ctl = bind(p, k, { id, inputmode: kind });
        else ctl = bind(p, k, { id });
        return field(label, ctl, hint);
      };
      return h('details', { open: openSections.has(title) || (open && !closedSections.has(title)), ontoggle: (e) => { if (e.target.open) { openSections.add(title); closedSections.delete(title); } else { openSections.delete(title); closedSections.add(title); } } },
        h('summary', null, title, filled ? h('span.badge.ok', null, ` ${filled}/${fields.length}`) : h('span.muted', null, ' chưa nhập')),
        h('div.grid3', null, fields.map(control)));
    }

    /* Người phụ thuộc: số lượng và danh sách từng người (tên, ngày sinh, giới tính). */
    function dependentsBox() {
      const list = (p.dependentsList = p.dependentsList || []);
      const title = 'Người phụ thuộc';
      const count = Number(p.dependents) || 0;
      const row = (d, i) => h('div.dep-row', { 'data-dep': i },
        field('Họ và tên', h('input', { value: d.name || '', disabled: !edit, 'aria-label': 'Họ tên người phụ thuộc', 'data-dep-name': i, oninput: (e) => { d.name = e.target.value; dirty = true; } })),
        field('Ngày sinh', h('input', { value: d.dob || '', placeholder: 'dd/mm/yyyy', disabled: !edit, 'aria-label': 'Ngày sinh', 'data-dep-dob': i, oninput: (e) => { d.dob = e.target.value; dirty = true; } })),
        field('Giới tính', select({ disabled: !edit, 'aria-label': 'Giới tính', 'data-dep-gender': i, onchange: (e) => { d.gender = e.target.value; dirty = true; } }, [['', '—'], ['Nam', 'Nam'], ['Nữ', 'Nữ']], d.gender || '')),
        field('Quan hệ', select({ disabled: !edit, 'aria-label': 'Quan hệ', 'data-dep-rel': i, onchange: (e) => { d.relation = e.target.value; dirty = true; } }, [['', '—'], ...DEP_RELATIONS.map((r) => [r, r])], d.relation || '')),
        edit ? button('Xoá', () => { list.splice(i, 1); dirty = true; draw(); }, 'ghost danger', { 'aria-label': 'Xoá người phụ thuộc' }) : null);
      return h('details', { open: openSections.has(title) || list.length > 0 && !closedSections.has(title), id: 'depBox', ontoggle: (e) => { if (e.target.open) { openSections.add(title); closedSections.delete(title); } else { openSections.delete(title); closedSections.add(title); } } },
        h('summary', null, title, list.length || count ? h('span.badge.ok', null, ` ${list.length}/${count || list.length}`) : h('span.muted', null, ' chưa nhập')),
        h('div.grid3', null, field('Số người phụ thuộc', bind(p, 'dependents', { id: 'f_dependents', inputmode: 'numeric' }), list.length && count !== list.length ? `Đã nhập chi tiết ${list.length} người` : 'Tổng số người đã đăng ký phụ thuộc')),
        ...list.map(row),
        edit ? button('+ Thêm người phụ thuộc', () => { list.push({ id: Store.newId('dep'), name: '', dob: '', gender: '', relation: '' }); dirty = true; openSections.add(title); closedSections.delete(title); draw(); }, '', { id: 'addDep' }) : null);
    }


    /* Thâm niên tự tính từ ngày bắt đầu làm, trừ các giai đoạn nghỉ dài. */
    function serviceBox() {
      const title = 'Thâm niên và giai đoạn nghỉ dài';
      const gaps = (p.serviceGaps = p.serviceGaps || []);
      const s = C.seniority(p);
      const dateIn = (g, k, label) => h('input', { type: 'date', value: g[k] || '', disabled: !edit, 'aria-label': label, oninput: (e) => { g[k] = e.target.value; dirty = true; } });
      return h('details', { open: openSections.has(title) || (gaps.length > 0 && !closedSections.has(title)), id: 'serviceBox', ontoggle: (e) => { if (e.target.open) { openSections.add(title); closedSections.delete(title); } else { openSections.delete(title); closedSections.add(title); } } },
        h('summary', null, title, s && !s.future ? h('span.badge.ok', null, ' ' + C.seniorityText(s)) : h('span.muted', null, ' chưa có ngày bắt đầu làm')),
        s && !s.future ? h('p', { id: 'seniorityText' }, h('strong', null, C.seniorityText(s)), ` (từ ${C.viDate(s.start)}${s.gapDays ? `, đã trừ ${s.gapDays} ngày nghỉ dài` : ''}). `, s.next && !toEnd(p) ? `Mốc ${s.next.years} năm: ${C.viDate(s.next.date)}.` : '') : h('p.muted', null, 'Nhập "Ngày bắt đầu làm" để tính thâm niên.'),
        ...gaps.map((g, i) => h('div.gap-row', { 'data-gap': i },
          field('Nghỉ từ ngày', dateIn(g, 'from', 'Nghỉ từ ngày')), field('Đến ngày', dateIn(g, 'to', 'Đến ngày')),
          field('Lý do', h('input', { value: g.note || '', disabled: !edit, placeholder: 'Nghỉ không lương, ốm dài ngày…', oninput: (e) => { g.note = e.target.value; dirty = true; } })),
          edit ? button('Xoá', () => { gaps.splice(i, 1); dirty = true; draw(); }, 'ghost danger') : null)),
        edit ? button('+ Thêm giai đoạn nghỉ dài', () => { gaps.push({ from: '', to: '', note: '' }); dirty = true; openSections.add(title); closedSections.delete(title); draw(); }, '', { id: 'addGap' }) : null,
        h('p.muted', null, 'Chỉ nhập các đợt nghỉ dài không tính thâm niên (nghỉ không lương, nghỉ việc rồi quay lại…).'));
    }
    const toEnd = (x) => x.employmentStatus === 'left' || !!C.toISO(x.terminationDate);

    /* Các việc cần làm khi nghỉ việc. */
    function offboardBox() {
      const o = C.offboarding(p);
      if (!o) return document.createComment('');
      const done = (p.offboarding = p.offboarding || {});
      return h('fieldset', { id: 'offboardBox' }, h('legend', null, 'Việc cần làm khi nghỉ việc', o.complete ? h('span.badge.ok', null, ' đã xong') : h('span.badge.warn', null, ` còn ${o.open.length} việc`)),
        o.term ? h('p.muted', null, `Ngày nghỉ việc: ${C.viDate(o.term)}${o.upcoming ? ' (sắp tới)' : ''}`) : null,
        h('div.chips', null, C.OFFBOARD.map(([k, label]) => h('label.check', null, h('input', { type: 'checkbox', checked: !!done[k], disabled: !edit, 'data-off': k, onchange: (e) => { if (e.target.checked) done[k] = true; else delete done[k]; dirty = true; draw(); } }), label))));
    }

    /* ---------- Tệp hợp đồng lao động ---------- */
    function contractBox() {
      const list = (S.view.contracts || []).filter((x) => x.personId === p.id).sort((a, b) => String(b.uploadedAt).localeCompare(String(a.uploadedAt)));
      if (!edit && !list.length) return h('span');
      const file = h('input', { type: 'file', accept: '.pdf,.doc,.docx,application/pdf', hidden: true, id: 'contractFile', onchange: (e) => {
        const f = e.target.files[0];
        e.target.value = '';
        if (f) uploadContract(f);
      } });
      return h('fieldset.contracts', null, h('legend', null, 'Tệp hợp đồng lao động'),
        list.length ? h('ul', null, list.map((x) => h('li', { 'data-contract': x.id },
          h('span.grow', null, h('strong', null, x.fileName), h('small', null, `Tải lên ${new Date(x.uploadedAt).toLocaleDateString('vi-VN')} bởi ${x.by}`)),
          button('Tải về', () => getContract(x), 'ghost'),
          edit ? button('Xoá', () => deleteContract(x), 'ghost danger') : null))) : null,
        edit ? h('div.toolbar', null,
          button(reading ? 'Đang đọc hợp đồng…' : '📄 Tải hợp đồng lên và tự điền', () => file.click(), '', { id: 'contractUpload', disabled: reading }), file,
          h('small.muted', null, 'PDF hoặc Word, tối đa 10 MB. Cần có mạng.')) : null);
    }

    const oldServer = (e) => (e.code === 'BAD' ? 'Máy chủ Apps Script chưa được cập nhật lên bản 1.11 nên chưa nhận hợp đồng.' : e.message);
    /* Đọc tệp thành base64. Thử arrayBuffer trước, lỗi thì dùng FileReader; báo rõ lý do khi không đọc được. */
    const fromReader = (f) => new Promise((ok, no) => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result).slice(String(r.result).indexOf(',') + 1));
      r.onerror = () => no(r.error);
      r.readAsDataURL(f);
    });
    async function toBase64(f) {
      try {
        const bytes = new Uint8Array(await f.arrayBuffer());
        let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        return btoa(bin);
      } catch (first) {
        try {
          return await fromReader(f);
        } catch (second) {
          const why = (second && second.name) || (first && first.name) || '';
          throw new Error(`Điện thoại/trình duyệt không mở được tệp "${f.name}"${why ? ' (' + why + ')' : ''}. Thường do tệp chưa tải về máy (iCloud, Google Drive, Zalo) hoặc đã bị di chuyển. Hãy lưu tệp vào máy, bấm chọn lại; nếu vẫn lỗi, gửi tệp về máy tính rồi tải lên từ máy tính.`);
        }
      }
    }

    async function uploadContract(f) {
      if (!/\.(pdf|docx?)$/i.test(f.name)) return toast('Chỉ nhận tệp PDF hoặc Word (.pdf, .docx, .doc).', 'bad');
      if (f.size > 10 * 1024 * 1024) return toast('Tệp vượt quá 10 MB.', 'bad');
      if (!navigator.onLine) return toast('Cần có mạng để tải hợp đồng lên.', 'bad');
      reading = true;
      draw();
      try {
        const res = await Store.call('contract.upload', { personId: p.id, personName: p.name, fileName: f.name, base64: await toBase64(f) });
        await Store.sync();
        reading = false;
        if (!body.isConnected) return;
        draw();
        if (res.readError) toast(res.readError, 'bad');
        review(Contract.parseContract(res.text, data.boats), res.text);
      } catch (e) {
        reading = false;
        draw();
        toast(oldServer(e), 'bad');
      }
    }

    /* Cho xem lại trước khi điền, để không ghi đè nhầm thông tin đang đúng. */
    function review(found, text) {
      const boat = (v) => data.boats.find((b) => b.id === v)?.name || v;
      const date = (v) => (v ? C.viDate(v) : '');
      const types = { fixed: 'Có thời hạn', indefinite: 'Không xác định thời hạn', probation: 'Thử việc', seasonal: 'Thời vụ' };
      const FIELDS = [['name', 'Họ và tên'], ['dob', 'Ngày sinh'], ['doc', 'Số CCCD'], ['gender', 'Giới tính'], ['nationality', 'Quốc tịch'], ['birthplace', 'Nơi sinh'], ['hometown', 'Quê quán'], ['address', 'Địa chỉ thường trú'], ['phone', 'Điện thoại'],
        ['primaryRole', 'Chức vụ'], ['boatId', 'Tàu mặc định', boat], ['department', 'Vị trí theo hợp đồng'], ['hireDate', 'Ngày bắt đầu làm', date],
        ['contractType', 'Loại hợp đồng', (v) => types[v] || ''], ['contractNumber', 'Số hợp đồng'], ['contractSigned', 'Ngày ký', date], ['contractStart', 'Bắt đầu hợp đồng', date], ['contractEnd', 'Hết hạn hợp đồng', date]];
      const values = Object.assign({}, found);
      if (values.contractType === 'indefinite' && p.contractEnd) values.contractEnd = '';
      const rows = FIELDS.filter(([k]) => k in values && (values[k] || p[k])).map(([k, label, show]) => ({ k, label, show: show || ((v) => v), now: p[k] || '', same: values[k] === (p[k] || '') }));
      const changed = rows.filter((r) => !r.same);
      const KEY = [['doc', 'Số CCCD'], ['phone', 'Điện thoại'], ['address', 'Địa chỉ thường trú'], ['dob', 'Ngày sinh'], ['name', 'Họ và tên']];
      const missing = KEY.filter(([k]) => !values[k]).map(([, l]) => l);
      const read = text ? h('details', null, h('summary', null, 'Xem chữ máy đọc được'), h('pre.doc-text', null, text)) : null;
      const miss = missing.length ? h('p.note', { id: 'contractMissing' }, 'Chưa đọc được: ' + missing.join(', ') + '. Thường do phần này viết tay hoặc hợp đồng không ghi. Mở "Xem chữ máy đọc được" để kiểm tra, rồi nhập tay.') : null;
      if (!changed.length) {
        modal('Đọc hợp đồng', h('div.stack', null,
          h('p.note', null, rows.length ? 'Tệp đã lưu. Mọi thông tin đọc được đều khớp với hồ sơ: ' + rows.map((r) => r.label).join(', ') + '.' : 'Tệp đã lưu nhưng chưa đọc được thông tin nào. Hãy điền tay.'), miss, read),
        (close) => [button('Đóng', close, 'primary')], { wide: true });
        return;
      }
      // Ô đang trống và thông tin hợp đồng được chọn sẵn; thông tin cá nhân đã có thì để người dùng quyết định.
      for (const r of rows) r.on = !r.same && (!r.now || r.k.startsWith('contract'));
      modal('Thông tin đọc được từ hợp đồng', h('div.stack', null,
        h('p.note', null, 'Đối chiếu với hợp đồng, bỏ chọn dòng sai rồi bấm Điền vào hồ sơ. Sau đó bấm Lưu hồ sơ.'), miss,
        h('div.table-wrap', null, h('table.stat.review-doc', null,
          h('thead', null, h('tr', null, ['Điền', 'Ô thông tin', 'Đang có', 'Đọc được'].map((x) => h('th', null, x)))),
          h('tbody', null, rows.map((r) => h('tr', { 'data-field': r.k },
            h('td', null, r.same ? '' : h('input', { type: 'checkbox', checked: r.on, 'aria-label': 'Điền ' + r.label, onchange: (e) => (r.on = e.target.checked) })),
            h('td', null, r.label),
            h('td', null, r.now ? r.show(r.now) : '—'),
            h('td', null, h('strong', null, values[r.k] ? r.show(values[r.k]) : '(để trống)'), r.same ? ' (khớp)' : '')))))), read),
      (close) => [button('Bỏ qua', close), button('Điền vào hồ sơ', () => {
        for (const r of rows.filter((x) => x.on)) p[r.k] = values[r.k];
        p.concurrentRoles = p.concurrentRoles.filter((x) => x !== p.primaryRole);
        dirty = true;
        openSections.add('Việc làm và hợp đồng');
        closedSections.delete('Việc làm và hợp đồng');
        close();
        draw();
        toast('Đã điền. Kiểm tra lại rồi bấm Lưu hồ sơ.', 'ok');
      }, 'primary', { id: 'contractApply' })], { wide: true });
    }

    async function getContract(x) {
      try {
        const res = await Store.call('contract.get', { id: x.id });
        const bytes = Uint8Array.from(atob(res.base64), (c) => c.charCodeAt(0));
        // Tên không dấu để mọi máy đều giữ đúng tên tệp.
        const safe = res.fileName.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^A-Za-z0-9 ._-]/g, '_');
        download(new Blob([bytes], { type: res.mimeType }), safe);
      } catch (e) {
        toast(oldServer(e), 'bad');
      }
    }

    async function deleteContract(x) {
      if (!(await confirmBox('Xoá hợp đồng', `Xoá tệp "${x.fileName}"? Tệp chuyển vào thùng rác Drive. Thông tin đã điền trong hồ sơ không đổi.`, 'Xoá'))) return;
      try {
        await Store.call('contract.delete', { id: x.id });
        await Store.sync();
        draw();
      } catch (e) {
        toast(oldServer(e), 'bad');
      }
    }

    function certBlock(c, i) {
      const imgs = S.view.images.filter((x) => x.personId === p.id && x.certId === c.id);
      const left = C.daysUntil(c.expiry);
      const SIDES = [['MAT_TRUOC', 'Mặt trước'], ['MAT_SAU', 'Mặt sau']];
      const newest = (list) => list.slice().sort((x, y) => String(y.uploadedAt).localeCompare(String(x.uploadedAt)));
      const current = {};
      for (const [k] of SIDES) current[k] = newest(imgs.filter((x) => x.side === k))[0] || null;
      const ocr = h('input', { type: 'checkbox', checked: true });

      function slot(sideKey, label) {
        const cur = current[sideKey];
        const q = S.outbox.filter((o) => o.type === 'image.upload' && o.personId === p.id && o.certId === c.id && o.side === sideKey && o.status !== 'rejected').length;
        const file = h('input', { type: 'file', accept: UI.IMAGE_ACCEPT, hidden: true, 'data-upload': c.id, 'data-side': sideKey, onchange: async (e) => {
          const f = e.target.files[0];
          e.target.value = '';
          if (!f) return;
          try {
            const img = await UI.readImage(f, MAX_SIDE);
            if (cur && !(await confirmBox(`Thay ${label.toLowerCase()}`, `Thay ảnh ${label.toLowerCase()} hiện tại bằng ảnh mới? Ảnh cũ chuyển vào thùng rác Drive (khôi phục được trong 30 ngày).`, 'Thay ảnh'))) return;
            if (!(await save(false, { partial: true }))) return;
            ocrTarget = c.id;
            await Store.change({ type: 'image.upload', personId: p.id, certId: c.id, side: sideKey, mimeType: img.mimeType, base64: img.base64, readOCR: ocr.checked });
            toast(navigator.onLine ? 'Đang tải ảnh lên…' : 'Ảnh đã lưu trên máy, sẽ tải lên khi có mạng.', 'ok');
            draw();
          } catch (err) {
            toast(err.message, 'bad');
          }
        } });
        const thumb = h('div.thumb', { 'data-thumb': sideKey }, cur ? '🖼' : '—');
        if (cur) {
          thumb.classList.add('has');
          thumb.addEventListener('click', () => openImage(cur, label));
          loadThumb(cur, thumb);
        }
        return h('div.slot' + (cur ? '.filled' : ''), { 'data-side': sideKey },
          thumb,
          h('div.slot-main', null,
            h('strong', null, label),
            h('small', { class: 'muted' }, q ? 'Đang chờ gửi lên…' : cur ? `Đã có ảnh · ${new Date(cur.uploadedAt).toLocaleDateString('vi-VN')}` : edit ? 'Chưa có ảnh' : 'Chưa có ảnh'),
            h('div.slot-actions', null,
              cur ? button('Xem · đối chiếu', () => openImage(cur, label), 'ghost view') : null,
              edit ? button(cur ? 'Chụp lại' : '📷 Chụp / chọn ảnh', () => file.click(), cur ? 'ghost' : '') : null,
              edit && cur ? button('Xoá ảnh', () => deleteImage(cur, label), 'ghost danger') : null,
              file)));
      }

      /* Ảnh còn sót từ trước (trùng mặt, ảnh bổ sung...): chỉ để xem và xoá, không dùng làm ảnh chính. */
      function oldImages() {
        const keep = new Set(Object.values(current).filter(Boolean).map((x) => x.fileId));
        const rest = newest(imgs.filter((x) => !keep.has(x.fileId)));
        if (!rest.length) return null;
        return h('details.old-images', null, h('summary', null, `Ảnh cũ (${rest.length})`),
          h('div.images', null, rest.map((x) => h('span.old-item', null, imageLink(x), edit ? button('Xoá', () => deleteImage(x, 'ảnh này'), 'ghost danger') : null))));
      }

      const block = h('div.cert', { 'data-cert': c.id },
        h('div.grid3', null,
          field('Loại bằng *', bind(c, 'type', { 'data-f': 'type' })), field('Số bằng *', bind(c, 'number', { 'data-f': 'number' })),
          field('Ngày hết hạn', bind(c, 'expiry', { placeholder: 'dd/mm/yyyy', 'data-f': 'expiry' }), left === null ? '' : left < 0 ? 'Đã hết hạn' : `Còn ${left} ngày`),
          field('Ngày cấp', bind(c, 'issued', { placeholder: 'dd/mm/yyyy' })), field('Ngày cấp lần đầu', bind(c, 'firstIssued', { placeholder: 'dd/mm/yyyy' })), field('Cơ quan cấp', bind(c, 'issuer'))),
        h('div.chips', null, h('small', null, 'Dùng cho:'), [p.primaryRole, ...p.concurrentRoles].filter(Boolean).map((r) => h('label.check', null, h('input', {
          type: 'checkbox', checked: (c.roles || []).map(C.normRole).includes(r), disabled: !edit,
          onchange: (e) => {
            c.roles = e.target.checked ? [...(c.roles || []), r] : (c.roles || []).filter((x) => C.normRole(x) !== r);
            c.preferredRoles = (c.preferredRoles || []).filter((x) => c.roles.includes(x));
            dirty = true;
          },
        }), r))),
        h('div.images.slots', null, SIDES.map(([k, label]) => slot(k, label)), oldImages()));
      if (edit) {
        block.append(h('div.toolbar', null, h('label.check', null, ocr, 'Đọc chữ (OCR) khi tải ảnh lên'),
          button('Xoá bằng', async () => {
            if (!(await confirmBox('Xoá bằng cấp', 'Xoá bằng này khỏi hồ sơ? Ảnh trên Drive vẫn được giữ.', 'Xoá'))) return;
            p.certificates.splice(i, 1);
            dirty = true;
            draw();
          }, 'ghost danger')));
      }
      return block;
    }

    function looseImages() {
      const ids = new Set(p.certificates.map((c) => c.id));
      const loose = S.view.images.filter((x) => x.personId === p.id && !ids.has(x.certId));
      return loose.length ? h('div.images', null, h('small', null, 'Ảnh khác:'), loose.map(imageLink)) : null;
    }

    /* Ảnh thu nhỏ được nhớ trên máy (localStorage) để lần sau hiện ngay, không phải tải lại ảnh đầy đủ. */
    const fullCache = new Map();
    const TH_PREFIX = 'bn.th.';
    const thumbGet = (id) => { try { return localStorage.getItem(TH_PREFIX + id) || ''; } catch (e) { return ''; } };
    const thumbDrop = (id) => { try { localStorage.removeItem(TH_PREFIX + id); } catch (e) { /* bỏ qua */ } };
    function thumbPut(id, url) {
      try {
        const keys = Object.keys(localStorage).filter((k) => k.startsWith(TH_PREFIX));
        if (keys.length > 400) keys.slice(0, 100).forEach((k) => localStorage.removeItem(k));
        localStorage.setItem(TH_PREFIX + id, url);
      } catch (e) { /* đầy bộ nhớ: bỏ qua */ }
    }
    function smallUrl(res) {
      return new Promise((resolve) => {
        const im = new Image();
        im.onload = () => {
          const k = Math.min(1, 144 / Math.max(im.naturalWidth, im.naturalHeight));
          const cv = document.createElement('canvas');
          cv.width = Math.max(1, Math.round(im.naturalWidth * k));
          cv.height = Math.max(1, Math.round(im.naturalHeight * k));
          cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
          resolve(cv.toDataURL('image/jpeg', 0.7));
        };
        im.onerror = () => resolve('');
        im.src = `data:${res.mimeType};base64,${res.base64}`;
      });
    }
    async function fetchFull(x) {
      if (fullCache.has(x.fileId)) return fullCache.get(x.fileId);
      const res = await Store.call('image.get', { personId: p.id, fileId: x.fileId });
      fullCache.set(x.fileId, res);
      return res;
    }
    const thumbBusy = new Set();
    function loadThumb(x, el) {
      const set = (url) => { if (url) el.replaceChildren(h('img', { src: url, alt: '' })); };
      const saved = thumbGet(x.fileId);
      if (saved) { set(saved); return; }
      if (thumbBusy.has(x.fileId) || !navigator.onLine) return;
      thumbBusy.add(x.fileId);
      fetchFull(x).then(smallUrl).then((url) => {
        if (url) thumbPut(x.fileId, url);
        if (el.isConnected) set(url);
      }).catch(() => {}).then(() => thumbBusy.delete(x.fileId));
    }

    async function deleteImage(x, label) {
      if (!(await confirmBox('Xoá ảnh', `Xoá ${label.toLowerCase()}? Ảnh chuyển vào thùng rác Drive (khôi phục được trong 30 ngày). Thông tin đã điền trong hồ sơ không đổi.`, 'Xoá ảnh'))) return;
      try {
        await Store.call('image.delete', { personId: p.id, fileId: x.fileId });
        thumbDrop(x.fileId);
        fullCache.delete(x.fileId);
        await Store.sync();
        draw();
      } catch (e) {
        toast(oldServer(e), 'bad');
      }
    }

    async function openImage(x, label) {
      try {
        const res = await fetchFull(x);
        const cert = p.certificates.find((cc) => cc.id === x.certId);
        if (cert) {
          // Ảnh gắn với một bằng: mở màn hình đối chiếu (ảnh cạnh thông tin, sửa được, khoanh vùng đọc lại).
          Review.open({ person: p, cert, image: x, label, res, edit, onChange: () => { dirty = true; }, onClose: () => draw() });
          return;
        }
        modal(p.name + ' · ' + label, h('img.full', { src: `data:${res.mimeType};base64,${res.base64}`, alt: label }), null, { wide: true });
      } catch (e) {
        toast(e.message, 'bad');
      }
    }

    function imageLink(x) {
      const label = x.side === 'MAT_TRUOC' ? 'Mặt trước' : x.side === 'MAT_SAU' ? 'Mặt sau' : 'Ảnh';
      return button(`🖼 ${label}`, () => openImage(x, label), 'ghost', { title: x.fileName });
    }

    let close;
    async function save(andClose, opts) {
      if (!edit) return false;
      if (!p.name.trim() || !p.primaryRole) {
        toast('Cần nhập họ tên và chức vụ.', 'bad');
        return false;
      }
      if (!existing && C.isBoatCrew(p) && !p.boatId) {
        toast('Hãy chọn tàu mặc định.', 'bad');
        return false;
      }
      p.serviceGaps = (p.serviceGaps || []).filter((g) => has(g.from));
      p.dependentsList = (p.dependentsList || []).filter((d) => has(d.name) || has(d.dob));
      if (p.dependentsList.length && !has(p.dependents)) p.dependents = String(p.dependentsList.length);
      if (!has(p.employeeCode)) p.employeeCode = nextCodeFor(p);
      if (has(p.employeeCode)) {
        const same = S.view.crew.filter((x) => x.id !== p.id && String(x.employeeCode || '').trim().toUpperCase() === p.employeeCode.trim().toUpperCase());
        if (same.length) {
          toast(`Mã nhân viên ${p.employeeCode} đang dùng cho ${same[0].name}.`, 'bad');
          return false;
        }
      }
      // Khi tải ảnh lên trước (để máy đọc chữ điền loại bằng, số bằng) thì chưa bắt buộc hai ô này.
      const incomplete = p.certificates.findIndex((c) => !c.type || !c.number);
      if (incomplete >= 0 && !(opts && opts.partial)) {
        toast(`Bằng cấp thứ ${incomplete + 1} cần có loại bằng và số bằng (hoặc bấm "Xoá bằng" nếu không cần).`, 'bad');
        openCerts = true;
        draw();
        return false;
      }
      if (p.contractStart && p.contractEnd && p.contractEnd < p.contractStart) {
        toast('Ngày hết hạn hợp đồng không được trước ngày bắt đầu.', 'bad');
        return false;
      }
      if (p.employmentStatus === 'left') {
        const prev = S.view.crew.find((x) => x.id === p.id);
        const was = prev && prev.employmentStatus === 'left';
        const end = C.toISO(p.terminationDate);
        if (!was && !end) {
          toast('Hãy ghi "Ngày nghỉ việc" (mục Việc làm và hợp đồng) để giữ đúng công đã làm.', 'bad');
          return false;
        }
        if (end && (!was || C.toISO(prev.terminationDate) !== end)
          && !(await confirmBox('Xác nhận nghỉ việc', `${p.name} nghỉ việc từ ngày ${C.viDate(end)}. Công, lịch nghỉ và tên trong danh sách chạy tàu từ ngày này trở đi sẽ bị xoá; công trước ngày đó được giữ.`, 'Xác nhận'))) return false;
      }
      if (andClose && p.doc) {
        const same = data.crew.filter((x) => x.id !== p.id && x.doc === p.doc);
        if (same.length && !(await confirmBox('Trùng số CCCD', `Số CCCD này đang có ở hồ sơ: ${same.map((x) => x.name).join(', ')}. Vẫn lưu?`, 'Vẫn lưu'))) return false;
      }
      if (dirty || (!existing && !S.view.crew.some((x) => x.id === p.id))) {
        const record = C.clone(p);
        delete record.v;
        record.role = record.primaryRole;
        record.roles = [record.primaryRole, ...record.concurrentRoles].join(', ');
        const cert = C.certFor(record, record.primaryRole);
        record.certificate = cert.number;
        record.expiry = cert.expiry;
        dirty = false;
        await Store.change({ type: 'crew.save', record });
        if (andClose) toast('Đã lưu hồ sơ.', 'ok');
      }
      if (andClose) close();
      return true;
    }

    /* Điền thông tin đọc được từ ảnh vào các ô còn trống. */
    Views.onImage = (op, res) => {
      if (op.personId !== p.id || !body.isConnected) return;
      const c = p.certificates.find((x) => x.id === (op.certId || ocrTarget));
      if (c && res.ocr) {
        const map = { type: res.ocr.certificateType, number: res.ocr.certificateNumber, expiry: res.ocr.expiryDate, issued: res.ocr.issueDate, firstIssued: res.ocr.firstIssueDate };
        for (const [k, v] of Object.entries(map)) {
          if (v && !c[k]) {
            c[k] = v;
            dirty = true;
          }
        }
      }
      draw();
    };

    draw();
    close = modal(existing ? p.name : 'Thêm thuyền viên', body,
      (done) => [button(edit ? 'Huỷ' : 'Đóng', done), edit ? button('Lưu hồ sơ', () => save(true), 'primary', { id: 'saveCrew' }) : null],
      { wide: true, onClose: () => (Views.onImage = null) });
  }
  Views.crew.prefs = { state: filter, keys: ['boat', 'status'] };
})();
