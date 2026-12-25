/* Trang "Danh bạ thuyền viên": tàu chạy trong ngày, phân công theo chức danh, vận hành và tiền vé, chốt ngày, xuất 2 tệp Excel. */
(function () {
  'use strict';
  const { h, select, field, button, badge, toast, confirmBox, download } = UI;
  const C = Core;
  const S = Store.state;
  let date = '';
  let active = '';
  const addRole = {};

  /* Phần chung của chuyến; phần tính vé nằm ở opsPanel theo đúng thứ tự nhập. */
  const OPS = [
    ['group', 'Tên đoàn', 'text', 'wide'],
    ['arrival', 'Giờ vào cảng', 'time'], ['departure', 'Giờ rời cảng', 'time'],
    ['route', 'Tuyến hành trình', 'text', 'wide'],
  ];
  const num = (x) => Number(x) || 0;
  const money = (x) => x.toLocaleString('vi-VN');
  const total = C.tripTotal;
  const leaveName = (code) => (C.LEAVE_TYPES.find((t) => t[0] === code) || [code, code])[1];
  const missingRoles = (v) => ['Thuyền trưởng', 'Máy trưởng'].filter((r) => !v.crew.some((m) => C.normRole(m.role) === r));

  Views.today = function (root) {
    const today = C.todayISO();
    date = date || today;
    const data = S.view;
    if (!data.boats.length) {
      root.append(h('p.note', null, S.syncing ? 'Đang tải dữ liệu…' : 'Chưa có dữ liệu. Hãy đồng bộ khi có mạng.'));
      return;
    }
    const saved = data.trips.find((t) => t.id === date);
    const trip = saved ? C.clone(saved) : C.newTrip(date, data);
    for (const b of data.boats) trip.boats[b.id] = trip.boats[b.id] || Object.assign({}, C.TRIP_DEFAULTS, { crew: [] });
    const editable = App.canEdit() && !trip.locked && (!S.from || date >= S.from);
    const crewById = C.indexBy(data.crew);
    const running = data.boats.filter((b) => trip.selected.includes(b.id));
    const shown = running; // tàu đỗ: ẩn cả phần ảnh danh bạ
    if (active !== 'all' && !shown.some((b) => b.id === active)) active = running[0]?.id || shown[0]?.id || '';

    const save = (change) => {
      change(trip);
      const rec = C.clone(trip);
      delete rec.v;
      return Store.change({ type: 'trip.save', record: rec });
    };
    const assigned = new Map();
    for (const b of running) for (const m of trip.boats[b.id].crew) if (crewById[m.id]) assigned.set(m.id, b);
    const onLeave = data.leaves.filter((l) => l.status === 'approved' && C.covers(l, date) && crewById[l.personId]);
    const away = new Set(onLeave.map((l) => l.personId));
    const idle = data.crew.filter((p) => C.employedOn(p, date) && !assigned.has(p.id) && !away.has(p.id) && trip.selected.includes(p.boatId)).sort(C.byName);
    const ctx = { trip, data, crewById, editable, save, running, assigned, onLeave, away, idle };

    const go = (d) => {
      if (!d) return;
      date = d;
      if (S.from && d < S.from && S.online) Store.sync(d.slice(0, 8) + '01');
      App.render();
    };
    root.append(h('div.toolbar.datebar', null,
      h('span.label', null, 'Ngày báo cáo'),
      button('‹', () => go(C.addDays(date, -1)), '', { 'aria-label': 'Ngày trước' }),
      h('input', { type: 'date', 'data-k': 'date', 'aria-label': 'Ngày báo cáo', value: date, onchange: (e) => go(e.target.value) }),
      button('›', () => go(C.addDays(date, 1)), '', { 'aria-label': 'Ngày sau' }),
      button('Hôm nay', () => go(today), date === today ? 'on' : ''), button('Ngày mai', () => go(C.addDays(today, 1)), date === C.addDays(today, 1) ? 'on' : ''),
      h('span.grow', null, C.weekday(date) + ', ' + C.viDate(date)),
      trip.locked ? badge('Đã chốt', 'ok') : saved ? badge('Bản nháp', 'warn') : badge('Chưa lập', '')));

    if (S.from && date < S.from) root.append(h('p.note.warn', null, 'Ngày này nằm ngoài dữ liệu đã tải. Kết nối mạng để xem.'));

    /* 1. Tàu chạy trong ngày */
    root.append(h('section.card', null,
      h('div.card-head', null, h('h2', null, '1. Tàu chạy trong ngày'), h('span.muted', null, `${running.length} / ${data.boats.length} tàu được chọn`)),
      h('div.boats', null, data.boats.map((b) => boatCard(b, ctx)))));

    /* 2 + 3. Danh bạ và thông tin vận hành */
    if (shown.length) {
      const tab = (id, label) => button(label, () => { active = id; App.render(); }, 'tab' + (active === id ? ' active' : ''), { 'data-tab': id, 'aria-pressed': String(active === id) });
      root.append(h('div.boat-tabs', null, shown.map((b) => tab(b.id, b.name)), shown.length > 1 ? tab('all', 'Xem tất cả tàu') : null));
      for (const b of shown) {
        if (active !== 'all' && active !== b.id) continue;
        const roster = Roster.section(b, ctx, date);
        root.append(roster.bar);
        const on = trip.selected.includes(b.id);
        const crew = on ? crewPanel(b, ctx) : null;
        const ops = on ? opsPanel(b, ctx) : null;
        root.append(roster.photo
          // Ảnh chỉ dính theo trong khối đối chiếu, không trôi đè lên phần vận hành bên dưới.
          ? h('div.boat-detail.compare', { 'data-detail': b.id }, h('div.compare-top', null, roster.photo, h('div.beside', null, roster.review, crew)), ops)
          : h('div.boat-detail', { 'data-detail': b.id }, roster.review ? h('div.full', null, roster.review) : null, crew, ops));
      }
    } else root.append(h('p.note.warn', null, 'Chưa chọn tàu nào chạy trong ngày.'));

    /* 4. Kiểm tra và xuất tệp */
    const issues = C.tripIssues(trip, data);
    const pendingLeaves = data.leaves.filter((l) => l.status === 'pending');
    const guests = running.reduce((n, b) => n + num(trip.boats[b.id].guests), 0);
    const sum = running.reduce((n, b) => n + total(trip.boats[b.id]), 0);
    const children = running.reduce((n, b) => n + num(trip.boats[b.id].children), 0);
    const stat = (value, label) => h('span', null, h('b', null, value), ' ' + label);
    root.append(h('section.card.summary', null,
      h('div.card-head', null, h('h2', null, '4. Tổng hợp, kiểm tra và xuất tệp'),
        pendingLeaves.length && App.canEdit() ? button(`${pendingLeaves.length} đơn nghỉ chờ duyệt →`, () => App.go('leave'), 'warn') : null),
      h('div.stats', null, stat(running.length, 'tàu chạy'), stat(assigned.size, 'người đi tàu'), stat(idle.length, 'chưa bố trí'), stat(onLeave.length, 'người nghỉ'), stat(money(guests), 'khách đăng ký'), stat(money(children), 'trẻ em'), stat(money(sum), 'tổng dự kiến')),
      issues.errors.length ? h('ul.issues.bad', null, issues.errors.map((x) => h('li', null, x))) : null,
      issues.warnings.length ? h('ul.issues.warn', null, issues.warnings.map((x) => h('li', null, x))) : null,
      !issues.errors.length && !issues.warnings.length ? h('p.note.ok', null, 'Dữ liệu đầy đủ, sẵn sàng chốt và xuất tệp.') : null));

    const actions = h('div.actions.sticky', null);
    if (App.canEdit()) {
      if (trip.locked) {
        actions.append(button('Mở khoá để sửa', async () => {
          if (await confirmBox('Mở khoá ngày ' + C.viDate(date), 'Trong lúc mở khoá, ngày này chưa được tính công. Sửa xong nhớ chốt lại.', 'Mở khoá')) save((t) => (t.locked = false));
        }, '', { id: 'unlock' }));
      } else {
        if (!saved) actions.append(button('Lưu nháp', () => save(() => {}), '', { id: 'saveDraft', disabled: !editable }));
        actions.append(
          button('Chốt ngày', async () => {
            const now = C.tripIssues(trip, data);
            if (now.errors.length) return toast('Còn thiếu: ' + now.errors.slice(0, 4).join('; '), 'bad');
            if (await confirmBox('Chốt ngày ' + C.viDate(date), preview(trip, data, crewById, now.warnings), 'Chốt ngày')) save((t) => (t.locked = true));
          }, 'primary', { id: 'lock', disabled: !editable }));
      }
    }
    actions.append(button('Xuất 2 tệp Excel', () => exportFiles(trip, data, crewById), trip.locked || !App.canEdit() ? 'primary' : '', { id: 'export' }));
    root.append(actions);
  };

  /* Trang Tổng quan mở thẳng một ngày. */
  Views.today.show = (d, boatId) => {
    date = d;
    if (boatId) active = boatId;
  };

  function preview(trip, data, crewById, warnings) {
    return h('div', null,
      warnings.length ? h('ul.issues.warn', null, warnings.map((x) => h('li', null, x))) : null,
      data.boats.filter((b) => trip.selected.includes(b.id)).map((b) => h('div', null,
        h('h3', null, `${b.name} · ${trip.boats[b.id].guests} khách${num(trip.boats[b.id].children) ? ` (${trip.boats[b.id].children} trẻ em)` : ''} · ${trip.boats[b.id].crew.length} thuyền viên`),
        h('ol', null, C.sortMembers(trip.boats[b.id].crew, crewById).map((m) => h('li', null, `${crewById[m.id].name} — ${m.role}`))))));
  }

  async function exportFiles(trip, data, crewById) {
    const issues = C.tripIssues(trip, data);
    if (issues.errors.length) return toast('Cần sửa trước khi xuất: ' + issues.errors.slice(0, 4).join('; '), 'bad');
    if (!(await confirmBox(trip.locked ? 'Xuất danh sách ngày ' + C.viDate(date) : 'Ngày này CHƯA CHỐT. Vẫn xuất?', preview(trip, data, crewById, issues.warnings), 'Xuất Excel'))) return;
    try {
      const templates = await Store.templates();
      const out = await Excel.daily(templates, data, date, trip);
      const suffix = date.split('-').reverse().join('');
      download(out.crew, `Danh_sach_thuyen_vien_${suffix}.xlsx`);
      setTimeout(() => download(out.port, `Bao_khach_vao_roi_cang_${suffix}.xlsx`), 400);
      toast('Đã tạo 2 tệp Excel trong thư mục tải xuống.', 'ok');
    } catch (e) {
      console.error(e);
      toast('Không xuất được: ' + e.message, 'bad');
    }
  }

  function textInput(b, ctx, name, type, key, cls, label) {
    return h('input', {
      type, value: ctx.trip.boats[b.id][name] ?? '', 'data-k': key, disabled: !ctx.editable, class: cls || null,
      min: type === 'number' ? 0 : null, inputmode: type === 'number' ? 'numeric' : null, 'aria-label': label || null,
      onchange: (e) => ctx.save((t) => (t.boats[b.id][name] = e.target.value)),
    });
  }

  /* Thẻ chọn tàu: bật/tắt, nhập nhanh số khách. */
  function boatCard(b, ctx) {
    const { trip, data, editable, save } = ctx;
    const v = trip.boats[b.id];
    const on = trip.selected.includes(b.id);
    const toggle = h('label.switch', null,
      h('input', {
        type: 'checkbox', checked: on, disabled: !editable, 'data-k': b.id + '.on', 'data-boat': b.id,
        onchange: (e) => save((t) => {
          const set = new Set(t.selected);
          if (e.target.checked) set.add(b.id);
          else set.delete(b.id);
          t.selected = data.boats.map((x) => x.id).filter((id) => set.has(id));
        }),
      }), h('span', null, h('strong', null, b.name), h('small', null, b.reg)));
    const card = h('div.boat', { class: on ? '' : 'off', 'data-card': b.id }, toggle);
    if (!on) {
      card.append(h('p.muted', null, 'Tàu đỗ'));
      return card;
    }
    const missing = missingRoles(v);
    card.append(
      h('small', null, v.guests === '' ? 'Chưa nhập tổng số người (ở mục Vận hành và tính vé)' : `${num(v.guests)} người`),
      h('small', null, `${v.crew.filter((m) => ctx.crewById[m.id]).length} thuyền viên`),
      h('small.bad', null, missing.length ? 'Thiếu ' + missing.join(', ').toLowerCase() : ''),
      Roster.statusBadge(date, b.id) || '');
    return card;
  }

  const boatNameOf = (ctx, id) => ctx.data.boats.find((x) => x.id === id)?.name || 'Chưa phân tàu';
  const personLabel = (ctx, b, p) => `${p.name} · ${C.primaryRole(p)}${p.boatId === b.id ? '' : ' · ' + boatNameOf(ctx, p.boatId)}`;
  const opt = (ctx, b, p, label) => h('option', { value: p.id }, label || personLabel(ctx, b, p));
  const group = (label, people, make) => (people.length ? h('optgroup', { label }, people.map(make)) : null);
  const freeGroups = (ctx, b) => {
    const free = ctx.data.crew.filter((p) => C.employedOn(p, ctx.trip.id) && !ctx.assigned.has(p.id) && !ctx.away.has(p.id)).sort(C.byName);
    return [
      group('Của tàu này', free.filter((p) => p.boatId === b.id), (p) => opt(ctx, b, p)),
      group('Tàu khác / điều động', free.filter((p) => p.boatId !== b.id), (p) => opt(ctx, b, p)),
    ];
  };

  /* Một dòng chức danh đã có người hoặc còn trống. */
  function slotRow(b, ctx, role, m) {
    const { editable, save } = ctx;
    const k = (name) => `${b.id}.${name}`;
    if (!m) {
      return h('div.slot.empty', { 'data-slot': role, class: editable ? '' : 'ro' },
        h('span.role', null, role),
        editable
          ? h('select.person', {
              'data-k': k('slot.' + role), 'aria-label': `Chọn ${role} cho ${b.name}`,
              onchange: (e) => e.target.value && save((t) => t.boats[b.id].crew.push({ id: e.target.value, role })),
            }, h('option', { value: '' }, '— Chưa phân công —'), freeGroups(ctx, b))
          : h('span.person.muted', null, '— Chưa phân công —'));
    }
    const p = ctx.crewById[m.id];
    const update = (fn) => save((t) => {
      const x = t.boats[b.id].crew.find((c) => c.id === m.id);
      if (x) fn(x, t.boats[b.id]);
    });
    const hasDoc = p.doc !== undefined;
    const cert = hasDoc ? C.memberCert(p, m) : null;
    const certs = (p.certificates || []).filter((c) => c.number && (c.roles || []).map(C.normRole).includes(C.normRole(m.role)));
    let status = null;
    if (cert) {
      const left = C.daysUntil(cert.expiry, date);
      if (!cert.number) status = h('small.expiry.bad', null, 'Chưa có bằng phù hợp với vị trí');
      else if (left === null) status = h('small.expiry.warn', null, 'Chưa xác định hạn bằng');
      else if (left < 0) status = h('small.expiry.bad', null, `Đã hết hạn ${C.viDate(cert.expiry)}`);
      else if (left <= 30) status = h('small.expiry.warn', null, `Còn ${left} ngày (${C.viDate(cert.expiry)})`);
      else status = h('small.expiry', null, `Hạn đến ${C.viDate(cert.expiry)}`);
    }
    const roles = [...new Set([m.role, ...C.qualifications(p), ...C.REPORT_ROLES])];
    const defaultCert = hasDoc ? C.certFor(p, m.role).number : '';
    return h('div.slot', { 'data-member': m.id, class: editable ? '' : 'ro' },
      editable
        ? select({ class: 'role', 'data-k': k('role.' + m.id), 'aria-label': 'Chức danh của ' + p.name, onchange: (e) => update((x) => { x.role = e.target.value; delete x.cert; }) }, roles.map((r) => [r, r]), m.role)
        : h('span.role', null, m.role),
      editable
        ? h('select.person', {
            value: p.id, 'data-k': k('who.' + m.id), 'aria-label': 'Thay ' + p.name,
            onchange: (e) => update((x, boat) => {
              const i = boat.crew.indexOf(x);
              if (e.target.value) boat.crew[i] = { id: e.target.value, role: x.role };
              else boat.crew.splice(i, 1);
            }),
          }, opt(ctx, b, p), h('option', { value: '' }, '— Chưa phân công —'), freeGroups(ctx, b))
        : h('span.person', null, p.name),
      !hasDoc ? h('span.cert-pick') : editable
        ? select({ class: 'cert-pick', 'data-k': k('cert.' + m.id), 'aria-label': 'Bằng cấp sử dụng của ' + p.name, onchange: (e) => update((x) => {
            const c = certs.find((y) => y.id === e.target.value);
            if (c) x.cert = { id: c.id, number: c.number, expiry: c.expiry || '' };
            else delete x.cert;
          }) }, [['', defaultCert ? defaultCert + ' (mặc định)' : '— Chưa có bằng —'], ...certs.map((c) => [c.id, `${c.type} · ${c.number}`])], m.cert?.id || '')
        : h('span.cert-pick', null, cert.number || '—'),
      status || h('small.expiry'),
      editable ? button('✕', () => update((x, boat) => boat.crew.splice(boat.crew.indexOf(x), 1)), 'ghost remove', { 'aria-label': 'Bỏ ' + p.name }) : h('span.remove'));
  }

  /* "+ Thêm vị trí khác / điều chuyển": thêm người thứ hai cùng chức danh hoặc chuyển từ tàu khác sang. */
  function addRow(b, ctx) {
    const elsewhere = [...ctx.assigned].filter(([, boat]) => boat.id !== b.id).map(([id]) => ctx.crewById[id]).sort(C.byName);
    return h('div.add-row', null,
      h('strong', null, '+ Thêm vị trí khác / điều chuyển'),
      select({ 'data-k': b.id + '.addRole', 'aria-label': 'Chức danh cần thêm', onchange: (e) => (addRole[b.id] = e.target.value) },
        [['', 'Theo chức danh của người chọn'], ...C.REPORT_ROLES.map((r) => [r, r])], addRole[b.id] || ''),
      h('select.add', {
        'data-k': b.id + '.add', 'aria-label': 'Thêm thuyền viên lên ' + b.name,
        onchange: (e) => {
          const p = ctx.crewById[e.target.value];
          if (!p) return;
          const has = (r) => ctx.trip.boats[b.id].crew.some((m) => C.normRole(m.role) === r);
          const q = C.qualifications(p);
          const role = addRole[b.id] || q.find((r) => !((r === 'Thuyền trưởng' || r === 'Máy trưởng') && has(r))) || q[0] || 'Phục vụ';
          delete addRole[b.id];
          ctx.save((t) => {
            for (const id in t.boats) t.boats[id].crew = t.boats[id].crew.filter((c) => c.id !== p.id);
            t.boats[b.id].crew.push({ id: p.id, role });
          });
        },
      }, h('option', { value: '' }, '— Chọn người —'), freeGroups(ctx, b),
      group('Chuyển từ tàu đang chạy khác', elsewhere, (p) => opt(ctx, b, p, `${p.name} · ${C.primaryRole(p)} · đang ở ${ctx.assigned.get(p.id).name}`))));
  }

  function crewPanel(b, ctx) {
    const v = ctx.trip.boats[b.id];
    const members = C.sortMembers(v.crew, ctx.crewById);
    const rows = [];
    for (const role of C.REPORT_ROLES) {
      const list = members.filter((m) => C.normRole(m.role) === role);
      if (list.length) list.forEach((m) => rows.push(slotRow(b, ctx, role, m)));
      else rows.push(slotRow(b, ctx, role, null));
    }
    members.filter((m) => !C.REPORT_ROLES.includes(C.normRole(m.role))).forEach((m) => rows.push(slotRow(b, ctx, m.role, m)));

    const idle = ctx.idle.filter((p) => p.boatId === b.id);
    const leaves = ctx.onLeave.filter((l) => ctx.crewById[l.personId].boatId === b.id);
    return h('section.card.crew-panel', null,
      h('div.card-head', null, h('h2', null, `2. Danh bạ thuyền viên — ${b.name}`), h('span.muted', null, b.reg)),
      h('div.slot.head', null, ['Chức danh', 'Thuyền viên', 'Bằng cấp sử dụng', 'Hạn bằng', ''].map((t) => h('b', null, t))),
      rows,
      ctx.editable ? addRow(b, ctx) : null,
      h('div.crew-summary', null,
        h('div.stats', null,
          h('span.ok', null, 'Đã bố trí: ', h('b', null, members.length), ' người'),
          h('span', null, 'Chưa bố trí: ', h('b', null, idle.length), ' người'),
          h('span.bad', null, 'Báo nghỉ: ', h('b', null, leaves.length), ' người')),
        idle.length
          ? h('p', null, h('strong', null, 'Chưa bố trí: '), idle.map((p) => `${p.name} (${C.primaryRole(p)})`).join(', '))
          : h('p.muted', null, 'Không còn thuyền viên mặc định nào chưa được bố trí.'),
        leaves.length
          ? h('ul', null, leaves.map((l) => h('li', null, [ctx.crewById[l.personId].name, `${leaveName(l.type)} (${l.type})`, `${C.viDate(l.from)} – ${C.viDate(l.to)}`, l.note].filter(Boolean).join(' · '))))
          : h('p.muted', null, 'Không có thuyền viên báo nghỉ.')));
  }

  function ticketLine(v) {
    const t = C.tickets(v);
    const line = (label, count, price, sum) => h('span', null, `${label}: ${money(count)} × ${money(price)} = `, h('b', null, money(sum)));
    return h('div.ticket-lines', null, line('Vé người lớn', t.adults, t.price, t.adultMoney), line('Vé trẻ em', t.children, t.childPrice, t.childMoney));
  }

  function opsPanel(b, ctx) {
    const v = ctx.trip.boats[b.id];
    const t = C.tickets(v);
    const input = (name, type, cls) => textInput(b, ctx, name, type, `${b.id}.ops.${name}`, cls || '');
    const lf = (label, el, hint, cls) => h('label.field', { class: cls || '' }, h('span', null, label), el, hint ? h('small', null, hint) : null);
    const adults = input('ticketGuests', 'number');
    if (v.ticketGuests === '' || v.ticketGuests == null) adults.placeholder = v.guests === '' ? '' : String(t.adults);
    return h('section.card.ops-panel', null,
      h('div.card-head', null, h('h2', null, `3. Vận hành và tính vé — ${b.name}`)),
      h('div.ops', null, OPS.map(([name, label, type, cls]) => lf(label, input(name, type), null, cls))),
      h('h3.ops-title', null, 'Tính vé'),
      h('div.ops.tickets', null,
        lf('Tổng số người (gồm người lớn, trẻ em và hướng dẫn)', input('guests', 'number', v.guests === '' ? 'missing' : ''), null, 'wide'),
        lf('Số người lớn tính vé', adults),
        lf('Giá vé người lớn', input('ticketPrice', 'number')),
        lf('Số trẻ em tính vé', input('children', 'number')),
        h('div.field', null, h('span', null, 'Giá vé trẻ em (80%)'), h('output', { 'data-child-price': b.id }, money(t.childPrice))),
        lf('Số kayak', input('kayaks', 'number')),
        lf('Giá kayak', input('kayakPrice', 'number')),
        lf('Bình nước', input('water', 'number')),
        lf('Tiền thừa', input('change', 'number')),
        h('div.field.total.wide', null, h('span', null, 'Tổng tiền'), h('output', { 'data-total': b.id }, money(total(v))))),
      ticketLine(v));
  }
})();
