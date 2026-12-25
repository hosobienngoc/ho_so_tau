/* Trang "Bảng công": bảng tháng (máy tính), lịch từng người (điện thoại), sửa công, xuất Excel. */
(function () {
  'use strict';
  const { h, select, field, button, toast, download, modal } = UI;
  const C = Core;
  const S = Store.state;
  const filter = { month: '', boat: '', q: '', person: '', one: '', mode: 'cells', diffOnly: true };
  let openRole = '';
  let selected = new Set();
  let anchor = null;

  const extLabel = (boatId) => { const b = S.view.boats.find((x) => x.id === boatId); const n = b ? (b.name.match(/\d+\s*$/) || [b.name.slice(0, 3)])[0].trim() : '?'; return '→' + n; };
  const tone = (code) => (code === 'NĐ' ? 'nd' : code === 'X' ? 'x' : code === 'P' ? 'p' : code ? 'leave' : '');
  /* Điện thoại: tên ngắn và màu của từng ký hiệu. */
  const SHORT = {
    NĐ: 'Ngủ đêm', HD: 'Hướng dẫn viên', '/': 'Nửa ngày', TV: 'Thăm vịnh', TN: 'Đi tàu ngoài', H: 'Học, họp', X: 'Tàu đỗ / Đi làm', Sc: 'Sửa chữa', LĐ: 'Lên đà', BA: 'Tránh bão',
    P: 'Nghỉ có phép', PN: 'Phép năm', BU: 'Nghỉ bù', RC: 'Việc riêng có lương', TS: 'Thai sản', Ô: 'Nghỉ ốm', RO: 'Việc riêng không lương', KP: 'Không phép',
  };
  const GROUPS = { night: ['NĐ'], work: ['HD', '/', 'TV', 'TN', 'H'], idle: ['X', 'LĐ', 'BA'], repair: ['Sc'], rest: ['P'], leave: ['PN', 'BU', 'RC', 'TS'], sick: ['Ô'], bad: ['RO', 'KP'] };
  const kind = (code) => (code ? 'k-' + (Object.keys(GROUPS).find((g) => GROUPS[g].includes(code)) || 'idle') : '');
  /* Nơi làm việc của một người: tên tàu (thuyền viên) hoặc tên khu vực (văn phòng, tổ dịch vụ). */
  const place = (p) => (C.isBoatCrew(p) ? S.view.boats.find((b) => b.id === p.boatId)?.name || '' : (C.areaOf(p) || {}).name || '');
  const inFilter = (p, f) => !f || (f.startsWith('area:') ? (C.areaOf(p) || {}).id === f.slice(5) && !C.isBoatCrew(p) : C.isBoatCrew(p) && p.boatId === f);
  const mark = (code) => h('b.code', { class: kind(code) }, code);
  const usedCodes = (rows) => C.ATT_CODES.filter(([c]) => rows.some((r) => r.tally[c]));

  /* Tô nhẹ cột cuối tuần và cột hôm nay để dò theo hàng, theo cột dễ hơn. */
  const dayClass = (k) => {
    const w = C.weekday(k);
    return (w === 'Chủ nhật' || w === 'Thứ bảy' ? ' we' : '') + (k === C.todayISO() ? ' tday' : '');
  };

  /* Thay đổi nhân sự của bảng công một tàu trong một tháng (dùng cho cả bảng công và bảng nhập từ giấy). */
  function sheetDialog(month, boatId, done) {
    const boatName = (id) => (S.view.boats.find((b) => b.id === id) || {}).name || 'chưa phân tàu';
    const body = h('div.stack', { id: 'sheetBody' });
    const save = (add, remove) => Store.change({ type: 'sheet.set', month, boatId, add, remove });
    function draw() {
      const keys = C.monthDays(month);
      const index = C.attendanceIndex(S.view);
      const { rows, removed, override } = C.sheetPeople(S.view, month, boatId, keys, index);
      const taken = new Set([...rows, ...removed].map((p) => p.id));
      const others = C.sortPeople(S.view.crew.filter((p) => C.isBoatCrew(p) && C.isWorking(p) && !taken.has(p.id)), S.view.boats);
      const pick = select({ id: 'sheetPick', 'aria-label': 'Thêm người vào bảng' }, [['', 'Chọn người từ tàu khác…'], ...others.map((p) => [p.id, `${p.name} (${boatName(p.boatId)})`])], '');
      const drop = (p) => save(override.add.filter((x) => x !== p.id), override.add.includes(p.id) ? override.remove : [...override.remove, p.id]);
      const back = (p) => save(override.add, override.remove.filter((x) => x !== p.id));
      body.replaceChildren(
        h('p.muted', null, `Bảng công ${boatName(boatId)} tháng ${month.slice(5)}/${month.slice(0, 4)}. Chỉ đổi người hiện trong bảng của tháng này, không đổi tàu của thuyền viên và không xoá công đã chấm.`),
        h('h3', null, `Đang trong bảng (${rows.length})`),
        h('ul.sheet-list', null, rows.map((p) => h('li', { 'data-sheet-row': p.id },
          h('span', null, h('strong', null, p.name), ' ', h('small', { class: 'muted' }, C.primaryRole(p) + (p.boatId !== boatId ? ' · hiện ở ' + boatName(p.boatId) : '') + (override.add.includes(p.id) ? ' · thêm tay' : ''))),
          button('Bỏ khỏi bảng', () => drop(p).then(draw), 'ghost', { 'data-drop': p.id })))),
        removed.length ? h('h3', null, `Đã bỏ khỏi bảng (${removed.length})`) : null,
        removed.length ? h('ul.sheet-list', null, removed.map((p) => h('li', { 'data-sheet-removed': p.id },
          h('span', null, p.name), button('Đưa lại', () => back(p).then(draw), '', { 'data-back': p.id })))) : null,
        h('h3', null, 'Thêm người từ tàu khác'),
        h('div.toolbar', null, pick, button('+ Thêm', () => {
          if (!pick.value) return toast('Chọn người cần thêm.', 'warn');
          const p = S.view.crew.find((x) => x.id === pick.value);
          save(override.remove.includes(p.id) ? override.add : [...override.add, p.id], override.remove.filter((x) => x !== p.id)).then(draw);
        }, '', { id: 'sheetAdd' })));
    }
    draw();
    UI.modal('Nhân sự của bảng công', body, (close) => [button('Xong', () => { close(); if (done) done(); App.render(); }, 'primary', { id: 'sheetDone' })]);
  }

  Views.attendance = function (root) {
    const data = S.view;
    const today = C.todayISO();
    filter.month = filter.month || today.slice(0, 7);
    const keys = C.monthDays(filter.month);
    const index = C.attendanceIndex(data);
    const edit = App.canEdit();
    const staff = S.user.role === 'staff';
    const q = filter.q.trim().toLocaleLowerCase('vi');
    const oneBoat = filter.boat && !filter.boat.startsWith('area:') && data.boats.some((b) => b.id === filter.boat);
    const sheet = oneBoat ? C.sheetPeople(data, filter.month, filter.boat, keys, index) : null;
    const scope = C.sortPeople(sheet ? sheet.rows : data.crew.filter((p) =>
      inFilter(p, filter.boat) && (C.isWorking(p) || keys.some((k) => C.attendanceCode(index, k, p)))), data.boats);
    if (filter.one && !scope.some((p) => p.id === filter.one)) filter.one = '';
    const exportRoles = async () => {
      try {
        download(await Excel.roles(rolesView.rows || []), `Thong_ke_vi_tri_${filter.month.replace('-', '_')}.xlsx`);
      } catch (e) {
        toast('Không xuất được: ' + e.message, 'bad');
      }
    };
    const people = scope.filter((p) => (filter.one ? p.id === filter.one : !q || p.name.toLocaleLowerCase('vi').includes(q)));
    const boatName = (id) => data.boats.find((b) => b.id === id)?.name || '';
    const limit = data.settings.find((s) => s.id === 'quota:' + filter.month)?.value ?? C.P_LIMIT_DEFAULT;

    const setMonth = (m) => {
      filter.month = m;
      selected.clear();
      if (S.from && m + '-01' < S.from && S.online) Store.sync(m + '-01');
      App.render();
    };
    const shift = (n) => {
      const d = new Date(filter.month + '-01T00:00:00Z');
      d.setUTCMonth(d.getUTCMonth() + n);
      setMonth(d.toISOString().slice(0, 7));
    };
    const view = (id) => {
      filter.one = id;
      selected.clear();
      App.render();
    };
    const modeBar = h('div.seg.att-mode', { role: 'tablist' },
      button('Bảng công', () => { filter.mode = 'cells'; App.render(); }, filter.mode === 'cells' ? 'primary' : '', { id: 'attModeCells' }),
      button('Thống kê vị trí', () => { filter.mode = 'roles'; filter.one = ''; selected.clear(); App.render(); }, filter.mode === 'roles' ? 'primary' : '', { id: 'attModeRoles' }));
    const toolbar = h('div.toolbar.att-tools', null,
      button('‹', () => shift(-1), '', { 'aria-label': 'Tháng trước' }),
      h('input', { type: 'month', 'data-k': 'att.month', id: 'attMonth', 'aria-label': 'Tháng', value: filter.month, onchange: (e) => e.target.value && setMonth(e.target.value) }),
      button('›', () => shift(1), '', { 'aria-label': 'Tháng sau' }),
      staff ? null : select({ 'data-k': 'att.boat', 'aria-label': 'Tàu', onchange: (e) => { filter.boat = e.target.value; selected.clear(); App.render(); } }, [['', 'Tất cả tàu và khu vực'], ...data.boats.map((b) => [b.id, b.name]), ...C.AREAS.filter((a) => !a.boats).map((a) => ['area:' + a.id, a.name])], filter.boat),
      select({ 'data-k': 'att.one', id: 'attPerson', 'aria-label': 'Xem theo cá nhân', onchange: (e) => view(e.target.value) }, [['', 'Tất cả nhân viên'], ...scope.map((p) => [p.id, `${p.name} · ${place(p) || 'Chưa phân tàu'}`])], filter.one),
      filter.one ? button('← Xem tất cả', () => view(''), '', { id: 'attAll' }) : h('input', { type: 'search', 'data-k': 'att.q', placeholder: 'Tìm tên…', value: filter.q, onchange: (e) => { filter.q = e.target.value; App.render(); } }),
      edit && oneBoat && filter.mode === 'cells' ? button('👥 Nhân sự bảng công', () => sheetDialog(filter.month, filter.boat), '', { id: 'attSheet' }) : null,
      S.user.role === 'admin' && filter.mode === 'cells' ? button('Nhập từ bảng giấy', () => PaperEntry.open({ month: filter.month, boat: filter.boat }), '', { id: 'attPaper' }) : null,
      staff ? null : button('Xuất Excel', async () => {
        if (filter.mode === 'roles') return exportRoles();
        try {
          const name = filter.one && people[0] ? '_' + people[0].name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^A-Za-z0-9]+/g, '_') : '';
          download(await Excel.attendance(data, keys, people), `Bang_cong_${filter.month.replace('-', '_')}${name}.xlsx`);
        } catch (e) {
          toast('Không xuất được: ' + e.message, 'bad');
        }
      }, 'primary', { id: 'attExport' }));
    root.append(modeBar, toolbar);
    if (filter.mode === 'roles') { rolesView(root, data, keys, people, boatName); return; }
    root.append(UI.kindNote('real', 'Bảng công: ngày đã chốt, báo nghỉ đã duyệt và công sửa tay. Không lấy từ lịch nghỉ dự kiến. Tổng công = mọi ngày đã có công mà không phải nghỉ (kể cả tàu đỗ X); Tổng nghỉ = P, PN, BU, RC, RO, Ô, TS, KP. Ngày chưa chốt công chưa được tính.'));

    if (S.from && filter.month + '-01' < S.from) root.append(h('p.note.warn', null, 'Tháng này chưa được tải đủ. Kết nối mạng rồi chọn lại.'));
    const drafts = data.trips.filter((t) => t.id.startsWith(filter.month) && !t.locked && t.id <= today).map((t) => Number(t.id.slice(8))).sort((a, b) => a - b);
    if (drafts.length) root.append(h('p.note.warn', null, `Ngày ${drafts.join(', ')} chưa chốt nên chưa được tính công.`));

    const noDate = staff ? [] : data.crew.filter((p) => p.employmentStatus === 'left' && !C.toISO(p.terminationDate) && inFilter(p, filter.boat));
    if (noDate.length) {
      root.append(h('p.note.warn', { id: 'attNoEnd' }, `${noDate.length} hồ sơ "Đã nghỉ việc" chưa ghi ngày nghỉ việc nên không hiện công ngày nào: ${noDate.map((p) => p.name).join(', ')}. Nếu cần giữ công đã làm, vào Hồ sơ ghi ngày nghỉ việc.`));
    }

    const rows = people.map((p) => {
      // Ngày thuộc tàu khác: hiện là "tàu ngoài" và không tính vào bảng của tàu đang chọn.
      const ext = keys.map((k) => (sheet && C.employedOn(p, k) && sheet.boatOf(p, k) !== filter.boat ? sheet.boatOf(p, k) : ''));
      const codes = keys.map((k, j) => (ext[j] ? '' : C.attendanceCode(index, k, p)));
      const tally = {};
      codes.forEach((c) => c && (tally[c] = (tally[c] || 0) + 1));
      return { p, codes, ext, tally, ...C.attTotals(codes) };
    });

    if (filter.one && rows.length) {
      single(root, rows[0], keys, index, boatName, limit, edit);
      compareCard(root, data, index, rows, today, boatName, staff);
      footer(root, rows, limit, boatName, edit);
      return;
    }
    if (isPhone()) {
      phone(root, rows, keys, index, boatName, limit, edit);
      compareCard(root, data, index, rows, today, boatName, staff);
      return;
    }

    const used = C.ATT_CODES.map((c) => c[0]).filter((c) => rows.some((r) => r.tally[c]));
    const allKeys = [];
    rows.forEach((r, i) => keys.forEach((k, j) => allKeys.push([`${k}|${r.p.id}`, i, j])));
    const click = (i, j, e) => {
      const id = `${keys[j]}|${rows[i].p.id}`;
      if (!C.employedOn(rows[i].p, keys[j])) return;
      if (e.shiftKey && anchor) {
        const [a, b] = anchor;
        for (let x = Math.min(a, i); x <= Math.max(a, i); x++) for (let y = Math.min(b, j); y <= Math.max(b, j); y++) if (C.employedOn(rows[x].p, keys[y])) selected.add(`${keys[y]}|${rows[x].p.id}`);
      } else if (e.ctrlKey || e.metaKey) {
        if (selected.has(id)) selected.delete(id);
        else selected.add(id);
        anchor = [i, j];
      } else {
        selected = new Set([id]);
        anchor = [i, j];
      }
      last = [i, j];
      paint();
    };
    let bar;
    let last = null;
    const detail = h('section.card.cell-detail', { id: 'attDetail', hidden: true });
    const showDetail = (i, j) => {
      last = [i, j];
      detail.hidden = false;
      detail.replaceChildren(h('div.card-head', null, h('h3', null, `${rows[i].p.name} · ${C.viDate(keys[j])}`), button('Đóng', () => { detail.hidden = true; }, 'ghost')), cellDetail(rows[i].p, keys[j], rows[i].codes[j], index, boatName));
    };
    const paint = () => {
      if (last && selected.size === 1) showDetail(last[0], last[1]);
      else if (selected.size > 1) { detail.hidden = false; detail.replaceChildren(h('p.muted', null, `Đã chọn ${selected.size} ô. Chọn một ô để xem chi tiết.`)); } else detail.hidden = true;
      table.querySelectorAll('td[data-cell]').forEach((td) => td.classList.toggle('sel', selected.has(td.dataset.cell)));
      bar.hidden = !selected.size;
      bar.querySelector('b').textContent = selected.size;
    };

    const table = h('table.att', null,
      h('thead', null, h('tr', null, h('th.name', null, 'Thuyền viên'), keys.map((k) => h('th', { class: (C.weekday(k) === 'Chủ nhật' ? 'sun' : '') + dayClass(k), title: C.weekday(k) }, Number(k.slice(8)))), h('th.total.sum', { title: 'Số ngày đã có công không phải nghỉ (gồm tàu đỗ X)' }, 'Tổng công'), h('th.total.sum', { title: 'Số ngày nghỉ: P, PN, BU, RC, RO, Ô, TS, KP' }, 'Tổng nghỉ'), used.map((c) => h('th.total', null, c)))),
      h('tbody', null, rows.map((r, i) => h('tr', null,
        h('th.name', null, h('button.link', { type: 'button', 'data-view': r.p.id, title: 'Xem riêng người này', onclick: () => { filter.one = r.p.id; selected.clear(); App.render(); } }, r.p.name), h('small', null, `${C.primaryRole(r.p)} · ${place(r.p)}`)),
        keys.map((k, j) => {
          const assigned = index.assigned[k]?.[r.p.id];
          const moved = assigned && assigned !== r.p.boatId && r.codes[j] === 'NĐ';
          const on = C.employedOn(r.p, k);
          if (r.ext[j]) return h('td', { class: 'ext' + dayClass(k), title: 'Tàu ngoài: ' + boatName(r.ext[j]) + ' (công tính ở bảng tàu đó)' }, extLabel(r.ext[j]));
          const adj = on ? index.adjust[k + '|' + r.p.id] : null;
          return h('td', {
            class: tone(r.codes[j]) + (adj ? ' adj' : '') + (moved ? ' moved' : '') + (on ? '' : ' gone') + dayClass(k),
            'data-cell': edit && on ? `${k}|${r.p.id}` : null,
            title: [moved ? 'Điều động sang ' + boatName(assigned) : '', adj ? 'Sửa tay' + (adj.reason ? ': ' + adj.reason : '') : ''].filter(Boolean).join(' · ') || null,
            onclick: on ? (e) => (edit ? click(i, j, e) : showDetail(i, j)) : null,
          }, r.codes[j]);
        }),
        h('td.total.sum', { 'data-work': r.p.id }, C.fmtCong(r.work)), h('td.total.sum', { 'data-leave': r.p.id }, String(r.leave)),
        used.map((c) => h('td.total', { class: c === 'P' && (r.tally.P || 0) > limit ? 'over' : '' }, r.tally[c] || ''))))));

    if (edit) {
      const code = select({ id: 'attCode', 'aria-label': 'Mã công' }, C.ATT_CODES.map(([c, n]) => [c, `${c} – ${n}`]), 'NĐ');
      const reason = h('input', { placeholder: 'Lý do (không bắt buộc)', id: 'attReason' });
      bar = h('div.actions.sticky.editbar', { hidden: !selected.size }, h('span', null, 'Đã chọn ', h('b', null, selected.size), ' ô'), code, reason,
        button('Áp dụng', () => apply(code.value, reason.value), 'primary', { id: 'attApply' }),
        button('Tự tính lại', () => apply('', ''), '', { id: 'attClear' }),
        button('Bỏ chọn', () => { selected.clear(); paint(); }, 'ghost'));
      root.append(h('p.muted', null, 'Bấm một ô để chọn; Shift + bấm để chọn cả vùng; Ctrl + bấm để chọn thêm.'));
    }

    root.append(detail);
    root.append(people.length ? h('div.scroll-x.att-scroll', null, table) : h('p.note', null, 'Không có nhân viên phù hợp.'));
    if (bar) {
      root.append(bar);
      paint();
    }
    compareCard(root, data, index, rows, today, boatName, staff);
    footer(root, rows, limit, boatName, edit);

    function apply(code, reason) {
      const ops = [];
      let blocked = 0;
      for (const id of selected) {
        const [date, personId] = id.split('|');
        if (C.LEAVE_ATT_CODES.includes(code) && index.assigned[date]?.[personId]) {
          blocked++;
          continue;
        }
        if (!code && !index.adjust[id]) continue;
        ops.push({ type: 'adjust.set', date, personId, code, reason });
      }
      if (blocked) toast(`${blocked} ô bị bỏ qua vì người đó đang có tên trong danh sách chạy tàu. Hãy báo nghỉ hoặc bỏ tên trước.`, 'bad');
      selected.clear();
      if (ops.length) Store.change(ops);
      else App.render();
    }
  };

  const isPhone = () => S.user.role === 'staff' || matchMedia('(max-width: 700px)').matches;

  /* Chú thích ký hiệu: các ký hiệu đang có trong tháng, mở ra xem toàn bộ. */
  /* Thống kê vị trí: mỗi người đã đảm nhiệm vị trí nào, bao nhiêu ngày (chỉ ngày đã chốt). */
  function roleStats(data, keys, people) {
    const first = keys[0];
    const last = keys[keys.length - 1];
    const trips = data.trips.filter((t) => t.locked && t.id >= first && t.id <= last);
    const byId = Object.fromEntries(people.map((p) => [p.id, { p, days: {}, total: 0 }]));
    for (const t of trips) {
      for (const bid of t.selected) {
        for (const m of (t.boats[bid] || { crew: [] }).crew) {
          const r = byId[m.id];
          if (!r) continue;
          const role = C.normRole ? C.normRole(m.role) : m.role;
          (r.days[role || 'Khác'] = r.days[role || 'Khác'] || []).push({ k: t.id, boat: bid });
          r.total++;
        }
      }
    }
    return Object.values(byId);
  }

  const dayList = (d) => d.map((x) => Number(x.k.slice(8))).sort((a, b) => a - b).join(', ');

  function rolesView(root, data, keys, people, boatName) {
    const stats = roleStats(data, keys, people);
    const roles = [...C.REPORT_ROLES];
    for (const r of stats) for (const k of Object.keys(r.days)) if (!roles.includes(k)) roles.push(k);
    const shown = roles.filter((role) => stats.some((r) => r.days[role]));
    const main = (p) => C.primaryRole(p) || '—';
    const other = (r) => Object.entries(r.days).filter(([role]) => role !== main(r.p)).reduce((n, [, d]) => n + d.length, 0);
    root.append(UI.kindNote('real', 'Thống kê vị trí: số ngày mỗi người thực tế đứng ở từng vị trí trong danh sách chạy tàu đã chốt của tháng. Bấm một người để xem từng ngày.'));
    if (!stats.length) { root.append(h('p.note', null, 'Không có nhân viên phù hợp.')); return; }
    const sum = (role) => stats.reduce((n, r) => n + (r.days[role] ? r.days[role].length : 0), 0);
    const head = ['STT', 'Thuyền viên', 'Tàu', 'Chức vụ chính', ...shown, 'Tổng ngày', 'Khác chức vụ chính'];
    const body = [];
    stats.forEach((r, i) => {
      const odd = other(r);
      body.push(h('tr', { 'data-role-person': r.p.id, tabindex: 0, class: openRole === r.p.id ? 'open' : '', onclick: () => { openRole = openRole === r.p.id ? '' : r.p.id; App.render(); } },
        h('td.stt', null, String(i + 1)), h('td', null, h('strong', null, r.p.name)), h('td', null, place(r.p) || '—'), h('td', null, main(r.p)),
        shown.map((role) => h('td.num', { class: role === main(r.p) ? 'mainrole' : '' }, r.days[role] ? [h('b', null, String(r.days[role].length)), h('small.daylist', null, dayList(r.days[role]))] : '')),
        h('td.num', null, h('b', null, r.total || '')), h('td.num', { class: odd ? 'warnnum' : '' }, odd ? String(odd) : '')));
      if (openRole === r.p.id) {
        const lines = Object.entries(r.days).sort((a, b) => b[1].length - a[1].length).map(([role, d]) => h('div', null, h('b', null, role + ': '), d.slice().sort((a, b) => a.k.localeCompare(b.k)).map((x) => Number(x.k.slice(8)) + (x.boat !== r.p.boatId ? ' (' + boatName(x.boat) + ')' : '')).join(', ')));
        body.push(h('tr.role-detail', null, h('td', { colspan: head.length }, lines.length ? lines : h('span.muted', null, 'Chưa đi tàu ngày nào trong tháng.'))));
      }
    });
    body.push(h('tr.totals', null, h('td', { colspan: 4 }, h('b', null, 'Cộng')), shown.map((role) => h('td.num', null, h('b', null, sum(role)))), h('td.num', null, h('b', null, stats.reduce((n, r) => n + r.total, 0))), h('td.num', null, h('b', null, stats.reduce((n, r) => n + other(r), 0)))));
    root.append(h('div.scroll-x', null, h('table.list.role-stats', { id: 'roleStats' }, h('thead', null, h('tr', null, head.map((x) => h('th', null, x)))), h('tbody', null, body))));
    rolesView.rows = [head, ...stats.map((r, i) => [i + 1, r.p.name, place(r.p), main(r.p), ...shown.map((role) => (r.days[role] ? `${r.days[role].length} (ngày ${dayList(r.days[role])})` : '')), r.total, other(r) || ''])];
  }

  /* Chi tiết một ô công: chỉ hiện khi bấm vào ô, để không phải đọc cả danh sách. */
  function cellDetail(p, k, code, index, boatName) {
    const names = Object.fromEntries(C.ATT_CODES);
    const adj = index.adjust[k + '|' + p.id];
    const assigned = index.assigned[k]?.[p.id];
    const leave = (index.leaves[p.id] || []).find((l) => C.covers(l, k));
    const rows = [['Công', code ? `${code} – ${names[code] || ''}` : 'Chưa có công']];
    if (adj) {
      rows.push(['Cách tính', 'Sửa tay' + (adj.code ? '' : ' (tự tính lại)')]);
      rows.push(['Lý do', adj.reason || 'Chưa ghi lý do']);
    } else rows.push(['Cách tính', 'Tự tính từ danh sách chạy tàu và báo nghỉ']);
    if (assigned && assigned !== p.boatId) rows.push(['Điều động', 'Đi tàu ' + boatName(assigned)]);
    else if (assigned) rows.push(['Tàu chạy', boatName(assigned)]);
    if (leave) rows.push(['Báo nghỉ', `${leave.type || ''}${leave.note ? ': ' + leave.note : ''}`.trim() || 'Đã duyệt']);
    return h('dl.cell-info', null, rows.map(([t, v]) => h('div', null, h('dt', null, t), h('dd', null, v))));
  }

  function legend(rows) {
    const line = ([c, n]) => h('li', null, mark(c), h('span', null, n));
    const used = usedCodes(rows);
    return h('section.card.att-legend', null,
      h('h2', null, 'Chú thích ký hiệu'),
      used.length ? h('ul', null, used.map(line)) : h('p.muted', null, 'Tháng này chưa có công.'),
      h('details', { open: filter.allCodes, ontoggle: (e) => { filter.allCodes = e.target.open; } }, h('summary', null, 'Xem tất cả ký hiệu'),
        h('ul', null, C.ATT_CODES.filter(([c]) => !used.some((u) => u[0] === c)).map(line))));
  }

  /* Đối chiếu nghỉ dự kiến và thực tế: chỉ Quản lý, Điều hành, Quản trị. */
  function compareCard(root, data, index, rows, today, boatName, staff) {
    if (staff) return;
    const month = filter.month;
    const list = rows.map((r) => C.planCompare(data, index, month, r.p, today));
    const sum = (k, l) => l.reduce((n, x) => n + x[k].length, 0);
    const diff = (x) => x.extra.length + x.missed.length;
    const shown = list.filter((x) => x.planned.length || x.extra.length).filter((x) => !filter.diffOnly || diff(x) || x.pending.length)
      .sort((a, b) => diff(b) - diff(a));
    const days = (a) => (a.length ? a.join(', ') : '–');
    const settled = sum('match', list) + sum('missed', list);
    const rate = settled ? Math.round((sum('match', list) / settled) * 100) + '%' : '–';
    const tile = (n, label, cls, hint) => h('div.stat-tile', { class: cls || '' }, h('b', null, String(n)), h('span', null, label), hint ? h('small', null, hint) : null);
    const pct = (a, b2) => (b2 ? Math.round((a / b2) * 100) : null);
    const rateTone = (v) => (v === null ? '' : v >= 80 ? 'ok' : v >= 60 ? 'warn' : 'bad');
    const boats = data.boats.filter((b) => list.some((x) => x.p.boatId === b.id));
    const perBoat = boats.map((b) => {
      const l = list.filter((x) => x.p.boatId === b.id);
      const st = (data.plans || []).find((x) => x.id === b.id + '_' + month)?.status;
      const m = sum('match', l), e = sum('extra', l), ms = sum('missed', l);
      return { b, st, plan: sum('planned', l), m, e, ms, rate: pct(m, m + ms) };
    });
    const stTone = { approved: 'ok', submitted: 'warn', returned: 'bad' };
    const num = (n, tone) => h('td.num', null, n ? h('span.pill', { class: tone }, String(n)) : h('span.zero', null, '0'));
    const chips = (a, tone) => (a.length ? h('div.dchips', null, a.map((d) => h('span.dchip', { class: tone }, String(d)))) : h('span.zero', null, '–'));
    const head = ['STT', 'Thuyền viên', 'Tàu', 'Dự kiến (ngày)', 'Đúng dự kiến', 'Nghỉ ngoài dự kiến', 'Dự kiến nhưng không nghỉ', 'Chưa chốt / chưa đến'];
    const xrows = [head, ...shown.map((x, i) => [i + 1, x.p.name, place(x.p), x.planned.length, x.match.length, days(x.extra), days(x.missed), days([...x.pending, ...x.upcoming])])];
    const rateAll = pct(sum('match', list), settled);
    root.append(h('section.card.compare-card', { id: 'planCompare' },
      h('h2', null, `Đối chiếu nghỉ dự kiến và thực tế · tháng ${Number(month.slice(5))}/${month.slice(0, 4)}`),
      UI.kindNote('plan', 'So lịch nghỉ dự kiến tàu đăng ký đầu tháng với ngày nghỉ thực tế trong bảng công. Chỉ để theo dõi, không làm đổi công.'),
      h('div.stat-tiles.cmp-tiles', null, tile(sum('planned', list), 'Ngày nghỉ dự kiến'), tile(sum('match', list), 'Nghỉ đúng dự kiến', 'ok'),
        tile(sum('extra', list), 'Nghỉ ngoài dự kiến', sum('extra', list) ? 'bad' : 'ok'), tile(sum('missed', list), 'Dự kiến nhưng không nghỉ', sum('missed', list) ? 'warn' : 'ok'),
        tile(rate, 'Đúng kế hoạch', rateTone(rateAll), 'Đúng ÷ (đúng + không nghỉ)')),
      h('h3.cmp-sub', null, 'Theo tàu'),
      h('div.scroll-x', null, h('table.cmp', { id: 'cmpBoats' },
        h('thead', null, h('tr', null, h('th.left', null, 'Tàu'), h('th.left', null, 'Lịch dự kiến'), ['Dự kiến', 'Đúng', 'Ngoài dự kiến', 'Không nghỉ'].map((t) => h('th.num', null, t)), h('th.left', null, 'Đúng kế hoạch'))),
        h('tbody', null, perBoat.map((r) => h('tr', { 'data-cmp-boat': r.b.name },
          h('th.name', null, r.b.name),
          h('td', null, h('span.badge', { class: r.st ? stTone[r.st] || '' : 'none' }, r.st ? C.PLAN_STATUS[r.st] : 'Chưa đăng ký')),
          h('td.num', null, String(r.plan)), h('td.num', null, String(r.m)), num(r.e, 'bad'), num(r.ms, 'warn'),
          h('td.rate', null, r.rate === null ? h('span.zero', null, '–') : h('div.rate-cell', null, h('div.rate-bar', null, h('i', { class: 'bw' + Math.round(r.rate / 10) + ' ' + rateTone(r.rate) })), h('b', null, r.rate + '%')))))))),
      h('div.cmp-head', null,
        h('h3.cmp-sub', null, 'Theo thuyền viên'),
        h('div.cmp-actions', null,
          h('label.check', null, h('input', { type: 'checkbox', id: 'cmpDiffOnly', checked: filter.diffOnly, onchange: (e) => { filter.diffOnly = e.target.checked; App.render(); } }), ' Chỉ hiện người có chênh lệch'),
          button('Xuất Excel', async () => {
            try { download(await Excel.compare(xrows), `Doi_chieu_nghi_${month.replace('-', '_')}.xlsx`); } catch (e) { toast('Không xuất được: ' + e.message, 'bad'); }
          }, '', { id: 'cmpExport' }))),
      shown.length ? h('div.scroll-x', null, h('table.cmp.cmp-people', { id: 'cmpPeople' },
        h('thead', null, h('tr', null, h('th.left', null, 'Thuyền viên'), h('th.num', null, 'Dự kiến'), h('th.num', null, 'Đúng'), h('th.left', null, 'Nghỉ ngoài dự kiến'), h('th.left', null, 'Dự kiến nhưng không nghỉ'), h('th.left', null, 'Chưa chốt / chưa đến'))),
        h('tbody', null, shown.map((x) => h('tr', { 'data-cmp': x.p.id },
          h('th.name', null, x.p.name, h('small', null, place(x.p) || 'Chưa phân tàu')),
          h('td.num', { title: x.planned.length ? 'Ngày: ' + days(x.planned) : '' }, String(x.planned.length)),
          h('td.num', null, String(x.match.length)),
          h('td', null, chips(x.extra, 'bad')),
          h('td', null, chips(x.missed, 'warn')),
          h('td', null, chips([...x.pending, ...x.upcoming], 'gray')))))))
        : h('p.muted', null, filter.diffOnly ? 'Không có chênh lệch nào trong tháng này.' : 'Chưa có lịch nghỉ dự kiến hoặc ngày nghỉ nào.'),
      h('p.muted.cmp-note', null, 'Ngày đã đến nhưng chưa chốt công, hoặc chưa đến, chưa tính là chênh lệch.')));
  }

  function footer(root, rows, limit, boatName, edit) {
    const over = rows.filter((r) => (r.tally.P || 0) > limit);
    // h() bỏ qua null; root.append thì không, nên gom vào một khung.
    root.append(h('div', null, h('section.card', null,
      h('h2', null, 'Ngày nghỉ theo quy định (P)'),
      h('div.toolbar', null, h('span', null, 'Hạn mức trong tháng:'),
        edit ? h('input.num', { type: 'number', min: 0, max: 31, 'data-k': 'att.quota', 'aria-label': 'Hạn mức ngày P', value: limit, onchange: (e) => {
          const n = Number(e.target.value);
          if (e.target.value === '' || !Number.isInteger(n) || n < 0 || n > 31) return toast('Nhập số từ 0 đến 31.', 'bad');
          Store.change({ type: 'quota.set', month: filter.month, value: n });
        } }) : h('b', null, limit), h('span', null, 'ngày/người')),
      over.length ? h('ul', null, over.map((r) => h('li', null, `${r.p.name} (${place(r.p)}): ${r.tally.P} ngày, vượt ${r.tally.P - limit}`)))
        : h('p.muted', null, 'Không ai vượt hạn mức.')),
    isPhone() ? null : h('details.card', null, h('summary', null, 'Ý nghĩa các mã công'), h('dl.legend', null, C.ATT_CODES.map(([c, n]) => [h('dt', null, c), h('dd', null, `${n} — ${C.congText(c)}`)])))));
  }

  const WEEK = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
  const leadOf = (keys) => (new Date(keys[0] + 'T00:00:00Z').getUTCDay() + 6) % 7;

  function calendar(r, keys, edit, index) {
    const today = C.todayISO();
    return h('div.calendar.colored', null,
      WEEK.map((d) => h('b', null, d)),
      Array.from({ length: leadOf(keys) }, () => h('span')),
      keys.map((k, j) => h('button.day', { type: 'button', class: [kind(r.codes[j]), k === today ? 'today' : ''].filter(Boolean).join(' '), disabled: !edit || !C.employedOn(r.p, k) || !!(r.ext && r.ext[j]), 'aria-label': `${C.viDate(k)}: ${r.ext && r.ext[j] ? 'tàu ngoài' : SHORT[r.codes[j]] || 'chưa có công'}`, onclick: () => editOne(r.p, k, index) },
        h('small', null, Number(k.slice(8))), h('strong', null, r.ext && r.ext[j] ? extLabel(r.ext[j]) : r.codes[j] || ''))));
  }

  /* Điện thoại: mỗi người một thẻ có thanh tỷ lệ và số ngày theo ký hiệu; bấm để xem lịch tháng. */
  function phone(root, rows, keys, index, boatName, limit, edit) {
    if (!rows.length) {
      root.append(h('p.note', null, S.syncing ? 'Đang tải…' : 'Không có dữ liệu.'));
      return;
    }
    root.append(legend(rows));
    const todayAt = keys.indexOf(C.todayISO());
    root.append(h('div.people', null, rows.map((r) => {
      const isOpen = filter.person === r.p.id;
      const used = usedCodes([r]).map((c) => c[0]);
      const now = todayAt < 0 ? '' : r.codes[todayAt];
      const bar = h('div.att-bar', { 'aria-hidden': 'true' }, used.map((c) => {
        const part = h('i', { class: kind(c) });
        part.style.flexGrow = r.tally[c];
        return part;
      }));
      const card = h('section.card.person', { 'data-person': r.p.id },
        h('button.head', { type: 'button', 'aria-expanded': String(isOpen), onclick: () => { filter.person = isOpen ? '' : r.p.id; App.render(); } },
          h('span.who-line', null,
            h('span.grow', null, h('strong', null, r.p.name), h('small', null, `${C.primaryRole(r.p)} · ${place(r.p)}`)),
            now ? h('span.today-code', null, h('small', null, 'Hôm nay'), mark(now)) : null),
          used.length ? bar : null,
          h('span.sum-line', { 'data-sum': r.p.id }, h('b', null, `Công ${C.fmtCong(r.work)}`), h('b', null, `Nghỉ ${r.leave}`)),
          h('span.chips', null, used.length
            ? used.map((c) => h('span.chip', { class: c === 'P' && r.tally.P > limit ? 'over' : '' }, mark(c), h('span', null, SHORT[c] || c), h('em', null, r.tally[c])))
            : h('small', null, 'Chưa có công')),
          h('span.more', null, isOpen ? 'Thu gọn lịch ▲' : 'Xem lịch từng ngày ▼')));
      if (isOpen) card.append(calendar(r, keys, edit, index));
      return card;
    })));
  }

  /* Bảng công của một người: tổng hợp theo mã và lịch cả tháng. */
  function single(root, r, keys, index, boatName, limit, edit) {
    const p = r.p;
    const names = Object.fromEntries(C.ATT_CODES);
    const lead = (new Date(keys[0] + 'T00:00:00Z').getUTCDay() + 6) % 7;
    const used = C.ATT_CODES.map((c) => c[0]).filter((c) => r.tally[c]);
    root.append(h('section.card.one', { 'data-one': p.id },
      h('div.card-head', null, h('h2', null, p.name), h('span.muted', null, `${C.primaryRole(p)} · ${place(p) || 'Chưa phân tàu'}`)),
      h('div.sum-line.big', { 'data-sum': p.id }, h('b', null, `Tổng công: ${C.fmtCong(r.work)} ngày`), h('b', null, `Tổng nghỉ: ${r.leave} ngày`)),
      h('div.tallies', null,
        used.length ? used.map((c) => h('span.tally', { class: c === 'P' && r.tally.P > limit ? 'leave over' : tone(c) }, h('b', null, r.tally[c]), h('span', null, `${c} – ${names[c] || c}`)))
          : h('p.muted', null, 'Chưa có công trong tháng này.')),
      edit ? h('p.muted', null, 'Bấm vào một ngày để sửa công.') : null,
      h('div.calendar.big', null,
        ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d) => h('b', null, d)),
        Array.from({ length: lead }, () => h('span')),
        keys.map((k, j) => {
          const code = r.codes[j];
          const extB = r.ext && r.ext[j];
          const on = C.employedOn(p, k) && !extB;
          const boat = index.assigned[k]?.[p.id];
          const adj = on ? index.adjust[k + '|' + p.id] : null;
          const leave = on ? (index.leaves[p.id] || []).find((l) => C.covers(l, k)) : null;
          const info = [
            code === 'NĐ' && boat ? (boat === p.boatId ? boatName(boat) : 'Điều động: ' + boatName(boat)) : names[code] || '',
            adj ? 'Sửa tay' + (adj.reason ? ': ' + adj.reason : '') : '',
            !adj && leave ? leave.note || '' : '',
          ].filter(Boolean).join(' · ');
          return h('button.day', { type: 'button', class: tone(code) + (adj ? ' adj' : ''), disabled: !edit || !on, title: info || null, 'data-day': k, onclick: () => editOne(p, k, index) },
            h('small', null, Number(k.slice(8))), h('strong', null, extB ? extLabel(extB) : code || '·'), h('span.info', null, extB ? 'Tàu ngoài: ' + boatName(extB) : info));
        }))));
    if (isPhone()) {
      // Cùng bảng màu với danh sách.
      root.querySelectorAll('.one .calendar.big .day').forEach((el, j) => r.codes[j] && el.classList.add(kind(r.codes[j])));
      root.querySelector('.one .calendar.big').classList.add('colored');
      root.querySelector('.one .tallies').replaceChildren(...usedCodes([r]).map(([c]) => h('span.chip', null, mark(c), h('span', null, SHORT[c] || c), h('em', null, r.tally[c]))));
      root.append(legend([r]));
    }
  }

  function editOne(p, date, index) {
    const code = select({}, [['', 'Tự tính'], ...C.ATT_CODES.map(([c, n]) => [c, `${c} – ${n}`])], index.adjust[date + '|' + p.id]?.code || '');
    const reason = h('input', { value: index.adjust[date + '|' + p.id]?.reason || '' });
    modal(`${p.name} · ${C.viDate(date)}`, h('div.stack', null, cellDetail(p, date, C.attendanceCode(index, date, p), index, (id) => (S.view.boats.find((b) => b.id === id) || {}).name || ''), field('Mã công', code), field('Lý do', reason)), (close) => [button('Huỷ', close), button('Lưu', () => {
      if (C.LEAVE_ATT_CODES.includes(code.value) && index.assigned[date]?.[p.id]) return toast('Đang có tên trong danh sách chạy tàu, không chấm mã nghỉ.', 'bad');
      close();
      Store.change({ type: 'adjust.set', date, personId: p.id, code: code.value, reason: reason.value });
    }, 'primary')]);
  }
  Views.attendance.kind = kind;
  Views.attendance.sheetDialog = sheetDialog;
  Views.attendance.prefs = { state: filter, keys: ['boat', 'mode', 'diffOnly'] };
})();
