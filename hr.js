/* Trang "Nhân sự": hợp đồng, thâm niên, nghỉ việc và các thông tin cần đối chiếu. */
(function () {
  'use strict';
  const { h, button, badge, toast } = UI;
  const C = Core;
  const S = Store.state;
  const st = { sec: 'list', filter: 'all', q: '', page: 1, area: '', status: 'working' };
  const PAGE = 15;
  const SECTIONS = [['list', 'Danh sách'], ['contract', 'Hợp đồng'], ['seniority', 'Thâm niên'], ['leaving', 'Nghỉ việc'], ['verify', 'Cần đối chiếu']];

  const active = (data) => data.crew.filter((p) => (p.employmentStatus || 'working') === 'working');
  const boatName = (data, p) => ((C.areaOf(p) || {}).boats === false ? (C.areaOf(p) || {}).name : (data.boats.find((b) => b.id === p.boatId) || {}).name) || '—';
  const typeName = (t) => C.CONTRACT_TYPES[t] || 'Chưa xác định';
  const matches = (p) => !st.q.trim() || [p.name, p.employeeCode, p.contractNumber].some((x) => String(x || '').toLocaleLowerCase('vi').includes(st.q.trim().toLocaleLowerCase('vi')));
  const open = (id) => { App.go('crew'); setTimeout(() => Views.crew.open && Views.crew.open(id), 0); };

  function paged(list) {
    const pages = Math.max(1, Math.ceil(list.length / PAGE));
    st.page = Math.min(Math.max(1, st.page), pages);
    const from = (st.page - 1) * PAGE;
    const bar = list.length <= PAGE ? null : h('div.pager', null, h('span.muted', null, `${from + 1}–${Math.min(list.length, from + PAGE)} / ${list.length}`),
      button('‹ Trước', () => { st.page--; App.render(); }, '', { disabled: st.page <= 1 }), h('span.pg-now', null, `Trang ${st.page}/${pages}`),
      button('Sau ›', () => { st.page++; App.render(); }, '', { disabled: st.page >= pages }));
    return { items: list.slice(from, from + PAGE), bar };
  }
  const tile = (n, label, tone, attrs) => h('div.stat-tile', Object.assign({ class: tone || '' }, attrs), h('b', null, String(n)), h('span', null, label));
  const chips = (list, key) => h('div.stat-chips', null, list.map(([id, label, n, tone]) => h('button', { type: 'button', class: `chip ${tone || ''}` + (st[key] === id ? ' on' : ''), 'data-f': id, onclick: () => { st[key] = id; st.page = 1; App.render(); } }, `${label} (${n})`)));
  const save = async (p, change) => {
    const record = C.clone(p);
    delete record.v;
    delete record.images;
    change(record);
    await Store.change({ type: 'crew.save', record });
  };
  const exportBtn = (label, name, build) => button(label, async () => { UI.download(await build(), name); }, '', { id: 'hrExport' });


  /* ---------- Danh sách toàn công ty ---------- */
  function listSection(data, today, edit) {
    const q = st.q.trim().toLocaleLowerCase('vi');
    const all = data.crew.filter((p) => (!st.area || (C.areaOf(p) || {}).id === st.area || (st.area === '-' && !C.areaOf(p))) && (!st.status || (p.employmentStatus || 'working') === st.status));
    const list = all.filter((p) => !q || [p.name, p.employeeCode, p.phone, p.doc, p.department].some((x) => String(x || '').toLocaleLowerCase('vi').includes(q))).sort((a, b) => String(a.employeeCode || '~').localeCompare(String(b.employeeCode || '~'), 'vi', { numeric: true }) || C.byName(a, b));
    const pg = paged(list);
    const byArea = C.AREAS.map((a) => [a.name, data.crew.filter((p) => (p.employmentStatus || 'working') === 'working' && (C.areaOf(p) || {}).id === a.id).length]);
    const staffArea = (C.AREAS.find((a) => a.id === st.area && !a.boats) || C.AREAS.find((a) => !a.boats) || {}).id;
    return h('div.stack', null,
      h('div.stat-tiles', null, tile(data.crew.filter((p) => (p.employmentStatus || 'working') === 'working').length, 'Đang làm việc (toàn công ty)'), ...byArea.map(([n, v]) => tile(v, n))),
      h('p.muted', null, 'Đây là danh sách toàn công ty (trên tàu, văn phòng, tổ dịch vụ). Tab "Hồ sơ thuyền viên" chỉ gồm nhân sự trên tàu.'),
      h('div.toolbar', null,
        UI.select({ id: 'hrArea', 'aria-label': 'Khu vực', onchange: (e) => { st.area = e.target.value; st.page = 1; App.render(); } }, [['', 'Mọi khu vực'], ...C.AREAS.map((a) => [a.id, a.name])], st.area),
        UI.select({ id: 'hrStatus', 'aria-label': 'Trạng thái', onchange: (e) => { st.status = e.target.value; st.page = 1; App.render(); } }, [['', 'Mọi trạng thái'], ...Object.entries(C.EMPLOYMENT)], st.status),
        h('span.grow.total-count', null, `${list.length} người`),
        button('Xuất Excel (chọn cột)', () => ExportCols.dialog(list, data, 'BienNgoc_NhanSu.xlsx'), '', { id: 'hrListExport' }),
        button('Xuất theo mẫu tổng hợp', async () => UI.download(await Excel.overview(list, data), 'BienNgoc_TongHopNhanSu.xlsx'), '', { id: 'hrOverview', title: 'Bảng tổng hợp nhân sự theo mẫu NHAN_SU_2026' }),
        edit ? button('Nhập từ Excel', () => Views.crew.importDialog(), '', { id: 'hrImport' }) : null,
        edit ? button('+ Thêm nhân viên', () => Views.crew.add(staffArea), 'primary', { id: 'addStaff' }) : null),
      pg.items.length ? h('div.scroll-x', null, h('table.list', { id: 'staffTable' }, h('thead', null, h('tr', null, ['Mã', 'Họ tên', 'Khu vực / tàu', 'Chức vụ', 'Điện thoại', 'Bắt đầu làm', 'Thâm niên', 'Hợp đồng', 'Trạng thái'].map((x) => h('th', null, x)))),
        h('tbody', null, pg.items.map((p) => {
          const s = C.seniority(p, today);
          const is = (p.employmentStatus || 'working') === 'working' ? C.contractIssues(p, today) : [];
          const worst = is.find((x) => x.level === 'bad') || is[0];
          return h('tr', { tabindex: 0, 'data-person': p.id, onclick: () => open(p.id), onkeydown: (e) => e.key === 'Enter' && open(p.id) },
            h('td', null, p.employeeCode || '—'), h('td', null, h('strong', null, p.name)), h('td', null, ((C.areaOf(p) || {}).boats === false ? (C.areaOf(p) || {}).name : boatName(data, p)) || '—'),
            h('td', null, p.department || p.primaryRole || '—'), h('td', null, p.phone || '—'), h('td', null, s ? C.viDate(s.start) : '—'), h('td', null, s && !s.future ? C.seniorityText(s) : '—'),
            h('td', null, worst ? badge(worst.label, worst.level) : (p.employmentStatus || 'working') === 'working' ? badge('Bình thường', 'ok') : ''), h('td', null, C.EMPLOYMENT[p.employmentStatus || 'working']));
        })))) : h('p.muted', null, 'Không có ai phù hợp.'),
      pg.bar);
  }

  /* ---------- Hợp đồng ---------- */
  function contractRows(data, today) {
    const rows = [];
    for (const p of active(data)) {
      const is = C.contractIssues(p, today);
      if (!is.length) rows.push({ p, i: { key: 'ok', label: 'Bình thường', level: 'ok', n: null, date: C.toISO(p.contractEnd) } });
      for (const i of is) rows.push({ p, i });
    }
    return rows;
  }
  function contractSection(data, today, edit) {
    const all = contractRows(data, today);
    const groups = [['all', 'Tất cả', () => true], ['expired', 'Đã hết hạn', (r) => r.i.key === 'expired', 'bad'], ['d30', 'Còn ≤ 30 ngày', (r) => r.i.key === 'd30', 'bad'], ['d60', '31–60 ngày', (r) => r.i.key === 'd60', 'warn'],
      ['probation', 'Hết thử việc', (r) => r.i.key === 'probation', 'warn'], ['over36', 'Trên 36 tháng', (r) => r.i.key === 'over36', 'warn'], ['info', 'Thiếu thông tin', (r) => r.i.key === 'none' || r.i.key === 'noEnd', 'warn'], ['ok', 'Bình thường', (r) => r.i.key === 'ok']];
    const cnt = (f) => all.filter(f).length;
    const g = groups.find((x) => x[0] === st.filter) || groups[0];
    const shown = all.filter((r) => g[2](r) && matches(r.p)).sort((a, b) => (a.i.n == null ? 9999 : a.i.n) - (b.i.n == null ? 9999 : b.i.n));
    const pg = paged(shown);
    const types = {};
    for (const p of active(data)) types[p.contractType || ''] = (types[p.contractType || ''] || 0) + 1;
    return h('div.stack', null,
      h('div.stat-tiles', null, tile(cnt((r) => r.i.key === 'expired'), 'Hợp đồng đã hết hạn', 'bad'), tile(cnt((r) => r.i.key === 'd30'), 'Còn ≤ 30 ngày', 'bad'), tile(cnt((r) => r.i.key === 'd60'), 'Còn 31–60 ngày', 'warn'),
        tile(cnt((r) => r.i.key === 'over36'), 'Xem xét không thời hạn', 'warn')),
      h('p.muted', { id: 'contractTypes' }, 'Cơ cấu: ' + Object.entries(types).map(([t, n]) => `${typeName(t)} ${n}`).join(' · ')),
      chips(groups.map((x) => [x[0], x[1], cnt(x[2]), x[3]]), 'filter'),
      pg.items.length ? h('div.scroll-x', null, h('table.list', { id: 'contractTable' }, h('thead', null, h('tr', null, ['Mã', 'Họ tên', 'Tàu / khu vực', 'Loại HĐ', 'Hết hạn', 'Vấn đề'].map((x) => h('th', null, x)))),
        h('tbody', null, pg.items.map(({ p, i }) => h('tr', { tabindex: 0, 'data-person': p.id, onclick: () => open(p.id), onkeydown: (e) => e.key === 'Enter' && open(p.id) },
          h('td', null, p.employeeCode || '—'), h('td', null, h('strong', null, p.name)), h('td', null, boatName(data, p)), h('td', null, typeName(p.contractType)),
          h('td', null, i.date ? C.viDate(i.date) : '—'), h('td', null, badge(i.label, i.level))))))) : h('p.muted', null, 'Không có hợp đồng nào ở mục này.'),
      pg.bar,
      exportBtn('Xuất báo cáo hợp đồng (Excel)', 'BienNgoc_HopDong.xlsx', () => Excel.simple([{ name: 'Hop dong', widths: [10, 26, 22, 22, 14, 14, 50],
        rows: [['Mã NV', 'Họ tên', 'Tàu / khu vực', 'Loại hợp đồng', 'Số hợp đồng', 'Hết hạn', 'Vấn đề'], ...all.map(({ p, i }) => [p.employeeCode || '', p.name, boatName(data, p), typeName(p.contractType), p.contractNumber || '', i.date ? C.viDate(i.date) : '', i.label])] }])));
  }

  /* ---------- Thâm niên ---------- */
  function senioritySection(data, today) {
    const people = active(data).map((p) => ({ p, s: C.seniority(p, today), m: C.milestone(p, today) }));
    const withS = people.filter((x) => x.s && !x.s.future);
    const noStart = people.filter((x) => !x.s);
    const ms = people.filter((x) => x.m);
    const groups = [['all', 'Tất cả', withS.length], ['mile', 'Mốc 5 năm (sắp / vừa qua)', ms.length, 'warn'], ['none', 'Chưa có ngày bắt đầu làm', noStart.length, 'warn']];
    const list = (st.filter === 'mile' ? ms : st.filter === 'none' ? noStart : withS).filter((x) => matches(x.p)).sort((a, b) => st.filter === 'mile' ? a.m.n - b.m.n : ((b.s || {}).days || 0) - ((a.s || {}).days || 0));
    const pg = paged(list);
    const avg = withS.length ? withS.reduce((t, x) => t + x.s.days, 0) / withS.length / 365.25 : 0;
    return h('div.stack', null,
      h('div.stat-tiles', null, tile(withS.length, 'Có tính được thâm niên'), tile(avg.toFixed(1), 'Thâm niên trung bình (năm)'), tile(withS.filter((x) => x.s.years >= 5).length, 'Từ 5 năm trở lên'), tile(ms.length, 'Mốc tròn 5 năm trong -30…+90 ngày', ms.length ? 'warn' : '')),
      h('p.muted', null, 'Thâm niên tính từ "Ngày bắt đầu làm", trừ các giai đoạn nghỉ dài ghi trong hồ sơ.'),
      chips(groups, 'filter'),
      pg.items.length ? h('div.scroll-x', null, h('table.list', { id: 'seniorityTable' }, h('thead', null, h('tr', null, ['Mã', 'Họ tên', 'Tàu / khu vực', 'Bắt đầu làm', 'Thâm niên', 'Mốc'].map((x) => h('th', null, x)))),
        h('tbody', null, pg.items.map(({ p, s, m }) => h('tr', { tabindex: 0, 'data-person': p.id, onclick: () => open(p.id), onkeydown: (e) => e.key === 'Enter' && open(p.id) },
          h('td', null, p.employeeCode || '—'), h('td', null, h('strong', null, p.name)), h('td', null, boatName(data, p)), h('td', null, s ? C.viDate(s.start) : '—'),
          h('td', null, s && !s.future ? C.seniorityText(s) : '—'), h('td', null, m ? badge(m.n < 0 ? `${m.years} năm: đã qua ${-m.n} ngày` : `${m.years} năm: còn ${m.n} ngày (${C.viDate(m.date)})`, 'warn') : ''))))))
        : h('p.muted', null, 'Không có ai ở mục này.'),
      pg.bar,
      exportBtn('Xuất báo cáo thâm niên (Excel)', 'BienNgoc_ThamNien.xlsx', () => Excel.simple([{ name: 'Tham nien', widths: [10, 26, 22, 14, 16, 12, 22],
        rows: [['Mã NV', 'Họ tên', 'Tàu / khu vực', 'Bắt đầu làm', 'Thâm niên', 'Ngày nghỉ dài đã trừ', 'Mốc 5 năm'], ...withS.sort((a, b) => b.s.days - a.s.days).map(({ p, s, m }) => [p.employeeCode || '', p.name, boatName(data, p), C.viDate(s.start), C.seniorityText(s), s.gapDays, m ? `${m.years} năm – ${C.viDate(m.date)}` : ''])] }])));
  }

  /* ---------- Nghỉ việc ---------- */
  function leavingSection(data, today, edit) {
    const all = data.crew.map((p) => ({ p, o: C.offboarding(p, today) })).filter((x) => x.o);
    const pending = all.filter((x) => !x.o.complete);
    const groups = [['all', 'Tất cả', all.length], ['pending', 'Chưa xong việc', pending.length, 'warn'], ['upcoming', 'Sắp nghỉ', all.filter((x) => x.o.upcoming).length, 'warn'], ['done', 'Đã xong', all.length - pending.length]];
    const pick = { all: () => true, pending: (x) => !x.o.complete, upcoming: (x) => x.o.upcoming, done: (x) => x.o.complete }[st.filter] || (() => true);
    const list = all.filter(pick).filter((x) => matches(x.p)).sort((a, b) => String(b.o.term || '').localeCompare(String(a.o.term || '')));
    const pg = paged(list);
    return h('div.stack', null,
      h('div.stat-tiles', null, tile(all.length, 'Có ngày nghỉ / đã nghỉ'), tile(pending.length, 'Chưa xong việc', pending.length ? 'warn' : 'ok'), tile(all.filter((x) => x.o.upcoming).length, 'Sắp nghỉ')),
      h('p.muted', null, 'Đặt "Ngày nghỉ việc" hoặc trạng thái "Đã nghỉ việc" trong hồ sơ để người đó xuất hiện ở đây. Tích từng việc khi đã làm xong.'),
      chips(groups, 'filter'),
      pg.items.length ? h('div.scroll-x', null, h('table.list', { id: 'leavingTable' }, h('thead', null, h('tr', null, ['Họ tên', 'Ngày nghỉ', ...C.OFFBOARD.map((x) => x[1])].map((x) => h('th', null, x)))),
        h('tbody', null, pg.items.map(({ p, o }) => h('tr', { 'data-person': p.id },
          h('td', null, h('a', { href: '#crew', onclick: (e) => { e.preventDefault(); open(p.id); } }, h('strong', null, p.name)), o.complete ? '' : h('div', null, badge(o.upcoming ? 'Sắp nghỉ' : `Đã nghỉ ${o.days == null ? '' : o.days + ' ngày'}`, o.upcoming ? 'warn' : 'bad'))),
          h('td', null, o.term ? C.viDate(o.term) : '—'),
          ...C.OFFBOARD.map(([k]) => h('td', null, h('input', { type: 'checkbox', checked: !!(p.offboarding || {})[k], disabled: !edit, 'aria-label': k, 'data-off': k,
            onchange: async (e) => { const on = e.target.checked; await save(p, (r) => { r.offboarding = Object.assign({}, r.offboarding); if (on) r.offboarding[k] = true; else delete r.offboarding[k]; }); toast('Đã lưu.', 'ok'); } }))))))))
        : h('p.muted', null, 'Không có ai ở mục này.'),
      pg.bar);
  }

  /* ---------- Cần đối chiếu ---------- */
  function verifySection(data, today, edit) {
    const items = [];
    for (const p of data.crew.filter((x) => (x.employmentStatus || 'working') !== 'left')) for (const x of C.checkCrew(p, today)) items.push({ p, x });
    const checked = data.crew.reduce((t, p) => t + (p.checkedKeys || []).length, 0);
    const keys = {};
    for (const { x } of items) keys[x.key] = x.label;
    const groups = [['all', 'Tất cả', items.length], ...Object.entries(keys).map(([k, label]) => [k, label, items.filter((i) => i.x.key === k).length, 'warn'])];
    const list = items.filter((i) => (st.filter === 'all' || i.x.key === st.filter) && matches(i.p)).sort((a, b) => (a.x.level === 'bad' ? 0 : 1) - (b.x.level === 'bad' ? 0 : 1) || C.byName(a.p, b.p));
    const pg = paged(list);
    return h('div.stack', null,
      h('div.stat-tiles', null, tile(items.length, 'Mục cần đối chiếu', items.length ? 'warn' : 'ok'), tile(items.filter((i) => i.x.level === 'bad').length, 'Mức nghiêm trọng', 'bad'), tile(checked, 'Đã xác minh')),
      h('p.muted', null, 'Đối chiếu với giấy tờ gốc rồi bấm "Đúng, đã xác minh" để ẩn mục đó; nếu sai thì mở hồ sơ để sửa.'),
      chips(groups, 'filter'),
      pg.items.length ? h('div.scroll-x', null, h('table.list', { id: 'verifyTable' }, h('thead', null, h('tr', null, ['Họ tên', 'Vấn đề', 'Chi tiết', ''].map((x) => h('th', null, x)))),
        h('tbody', null, pg.items.map(({ p, x }) => h('tr', { 'data-person': p.id, 'data-key': x.key },
          h('td', null, h('a', { href: '#crew', onclick: (e) => { e.preventDefault(); open(p.id); } }, h('strong', null, p.name)), h('div.muted', null, p.employeeCode || '')),
          h('td', null, badge(x.label, x.level === 'bad' ? 'bad' : 'warn')), h('td', null, x.msg),
          h('td', null, edit ? button('Đúng, đã xác minh', () => save(p, (r) => { r.checkedKeys = [...(r.checkedKeys || []), x.key]; }), 'ghost', { 'data-verify': x.key }) : null)))))) : h('p.muted', { id: 'verifyEmpty' }, 'Không còn mục nào cần đối chiếu.'),
      pg.bar);
  }

  Views.hr = function (root) {
    const data = S.view;
    const today = C.todayISO();
    const edit = App.canEdit();
    const body = { list: listSection, contract: contractSection, seniority: senioritySection, leaving: leavingSection, verify: verifySection }[st.sec];
    root.append(h('div.card', null,
      h('div.toolbar', null, h('h2', null, 'Nhân sự'),
        h('div.stat-chips', { id: 'hrTabs' }, SECTIONS.map(([id, label]) => h('button', { type: 'button', class: 'chip' + (st.sec === id ? ' on' : ''), 'data-sec': id, onclick: () => { st.sec = id; st.filter = 'all'; st.page = 1; st.q = ''; App.render(); } }, label))),
        h('input', { type: 'search', id: 'hrQ', placeholder: 'Tìm tên, mã…', value: st.q, 'aria-label': 'Tìm', oninput: (e) => { st.q = e.target.value; st.page = 1; App.render(); } })),
      body(data, today, edit)));
  };
})();
