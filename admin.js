/* Trang "Quản trị": tài khoản, nạp dữ liệu cũ, thông tin tàu, nhật ký. */
(function () {
  'use strict';
  const { h, select, field, button, badge, toast, modal, confirmBox } = UI;
  const C = Core;
  const S = Store.state;
  let users = null;
  let logs = null;
  let loading = false;
  let loadedFor = '';

  async function load() {
    loading = true;
    try {
      users = (await Store.call('users.list')).users;
      loadedFor = S.user.username;
    } catch (e) {
      users = [];
      toast(e.message, 'bad');
    }
    loading = false;
    App.render();
  }

  function showPassword(name, pw) {
    modal('Mật khẩu tạm của ' + name, h('div.stack', null, h('p.big-code', { id: 'tempPw' }, pw), h('p', null, 'Gửi cho người dùng. Mật khẩu này chỉ hiện một lần và phải đổi khi đăng nhập.')),
      (close) => [button('Đã ghi lại', close, 'primary')]);
  }

  function editUser(u) {
    const d = u ? Object.assign({}, u) : { username: '', name: '', role: 'staff', boatId: '', active: true };
    const username = h('input', { value: d.username, disabled: !!u, autocapitalize: 'none', id: 'uName', oninput: (e) => (d.username = e.target.value) });
    const boat = select({ id: 'uBoat', onchange: (e) => (d.boatId = e.target.value) }, [['', '— Chọn tàu —'], ...S.view.boats.map((b) => [b.id, b.name])], d.boatId);
    const boatField = field('Tàu được chỉ định', boat);
    boatField.hidden = d.role !== 'staff';
    modal(u ? 'Sửa tài khoản' : 'Tạo tài khoản', h('div.stack', null,
      field('Tên đăng nhập', username, 'Không dấu, không khoảng trắng. Ví dụ: Tau_18'),
      field('Tên hiển thị', h('input', { value: d.name, id: 'uFull', oninput: (e) => (d.name = e.target.value) })),
      field('Nhóm quyền', select({ id: 'uRole', onchange: (e) => { d.role = e.target.value; boatField.hidden = d.role !== 'staff'; } }, Object.entries(C.ROLE_NAMES), d.role)),
      boatField,
      h('label.check', null, h('input', { type: 'checkbox', checked: d.active, onchange: (e) => (d.active = e.target.checked) }), 'Đang hoạt động')),
    (close) => [button('Huỷ', close), button('Lưu', async () => {
      try {
        const res = await Store.call('users.save', { user: d, isNew: !u });
        close();
        users = null;
        App.render();
        if (res.tempPassword) showPassword(res.user.username, res.tempPassword);
        else toast('Đã lưu tài khoản.', 'ok');
      } catch (e) {
        toast(e.message, 'bad');
      }
    }, 'primary', { id: 'saveUser' })]);
  }

  function usersCard() {
    const card = h('section.card', null, h('div.toolbar', null, h('h2.grow', null, 'Tài khoản'), button('+ Tạo tài khoản', () => editUser(null), 'primary', { id: 'addUser' })));
    if (loadedFor !== S.user.username) users = null;
    if (!users) {
      if (!loading) load();
      card.append(h('p.muted', null, 'Đang tải…'));
      return card;
    }
    card.append(h('div.scroll-x.cards-wrap', null, h('table.list.cards', null,
      h('thead', null, h('tr', null, ['Tên đăng nhập', 'Tên hiển thị', 'Quyền', 'Tàu', 'Trạng thái', ''].map((x) => h('th', null, x)))),
      h('tbody', null, users.map((u) => h('tr', { 'data-user': u.username },
        h('td', null, h('strong', null, u.username)), h('td', { 'data-label': 'Tên hiển thị' }, u.name), h('td', { 'data-label': 'Quyền' }, C.ROLE_NAMES[u.role]), h('td', { 'data-label': 'Tàu' }, S.view.boats.find((b) => b.id === u.boatId)?.name || ''),
        h('td', { 'data-label': 'Trạng thái' }, !u.active ? badge('Đã khoá', 'bad') : u.locked ? badge('Tạm khoá', 'warn') : u.mustChange ? badge('Chưa đổi mật khẩu', 'warn') : badge('Hoạt động', 'ok')),
        h('td.row-actions', null, button('Sửa', () => editUser(u), 'ghost'),
          button('Cấp lại mật khẩu', async () => {
            if (!(await confirmBox('Cấp lại mật khẩu', `Tài khoản ${u.username} sẽ bị đăng xuất trên mọi thiết bị.`, 'Cấp lại'))) return;
            try {
              const res = await Store.call('users.reset', { username: u.username });
              users = null;
              App.render();
              showPassword(u.username, res.tempPassword);
            } catch (e) {
              toast(e.message, 'bad');
            }
          }, 'ghost'))))))));
    return card;
  }

  function importCard() {
    const state = { html: null, json: null };
    const out = h('div.stack', { id: 'importPreview' });
    const lockPast = h('input', { type: 'checkbox', checked: true, onchange: () => preview() });
    const overwrite = h('input', { type: 'checkbox' });

    function convert() {
      const source = state.json || state.html?.state;
      return source ? Importer.convert(source, { lockPast: lockPast.checked }) : null;
    }
    function preview() {
      try {
        const result = convert();
        const templates = state.html?.templates;
        const parts = [];
        if (result) {
          const d = result.data;
          parts.push(h('p', null, `Sẽ nạp: ${d.boats.length} tàu, ${d.crew.length} thuyền viên, ${d.trips.length} ngày, ${d.leaves.length} lịch nghỉ, ${d.adjust.length} ô công sửa tay.`));
          if (result.warnings.length) parts.push(h('ul.issues.warn', null, result.warnings.slice(0, 30).map((w) => h('li', null, w))));
        }
        if (templates) parts.push(h('p', null, 'Có 2 mẫu Excel trong tệp.'));
        if (result || templates) parts.push(button('Nạp lên máy chủ', run, 'primary', { id: 'runImport' }));
        out.replaceChildren(...parts);
      } catch (e) {
        out.replaceChildren(h('p.note.bad', null, e.message));
      }
    }
    async function run(e) {
      const btn = e.target;
      btn.disabled = true;
      btn.textContent = 'Đang nạp…';
      try {
        const result = convert();
        const templates = state.html?.templates;
        const total = { boats: 0, crew: 0, trips: 0, leaves: 0, adjust: 0, settings: 0, skipped: 0 };
        const errors = [];
        if (templates) {
          await Store.call('templates.save', { templates });
          await Store.clearTemplates();
        }
        if (result) {
          const d = result.data;
          const batches = [{ boats: d.boats, crew: d.crew }];
          for (let i = 0; i < d.trips.length; i += 100) batches.push({ trips: d.trips.slice(i, i + 100) });
          batches.push({ leaves: d.leaves, settings: d.settings });
          for (let i = 0; i < d.adjust.length; i += 2000) batches.push({ adjust: d.adjust.slice(i, i + 2000) });
          for (const data of batches) {
            const res = await Store.call('import', { data, overwrite: overwrite.checked });
            for (const k in res.count) total[k] += res.count[k];
            errors.push(...res.errors);
          }
        }
        await Store.sync();
        await Store.preloadTemplates();
        out.replaceChildren(...[h('p.note.ok', { id: 'importDone' }, `Đã nạp: ${total.crew} thuyền viên, ${total.trips} ngày, ${total.leaves} lịch nghỉ${total.skipped ? `; bỏ qua ${total.skipped} mục đã có` : ''}${templates ? '; đã lưu mẫu Excel' : ''}.`),
          errors.length ? h('ul.issues.bad', null, errors.map((x) => h('li', null, x))) : null].filter(Boolean));
      } catch (err) {
        btn.disabled = false;
        btn.textContent = 'Nạp lên máy chủ';
        toast(err.message, 'bad');
      }
    }
    const pick = (label, accept, id, handle) => field(label, h('input', { type: 'file', accept, id, onchange: async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        handle(await file.text());
        preview();
      } catch (err) {
        out.replaceChildren(h('p.note.bad', null, err.message));
      }
    } }));
    return h('details.card', { id: 'importCard' }, h('summary', null, 'Nạp dữ liệu từ bản cũ (HTML V70 / sao lưu JSON)'), h('div.stack', null,
      h('p.muted', null, 'Tệp được đọc ngay trên máy này. Chọn tệp HTML V70 để lấy mẫu Excel; nếu đã nhập liệu trên bản cũ, chọn thêm tệp sao lưu JSON mới nhất (dữ liệu JSON được ưu tiên).'),
      pick('Tệp HTML V70', '.html,.htm', 'importHtml', (text) => (state.html = Importer.readHtml(text))),
      pick('Tệp sao lưu JSON (nếu có)', '.json', 'importJson', (text) => (state.json = JSON.parse(text))),
      h('label.check', null, lockPast, 'Chốt các ngày trước hôm nay (để tính công)'),
      h('label.check', null, overwrite, 'Ghi đè mục đã có trên máy chủ'), out));
  }

  let importNode = null;

  function boatsCard() {
    return h('details.card', null, h('summary', null, 'Thông tin tàu'), h('div.stack', null, S.view.boats.map((b) => {
      const d = Object.assign({}, b);
      const input = (key, label) => field(label, h('input', { value: d[key] || '', oninput: (e) => (d[key] = e.target.value) }));
      return h('div.grid3', null, input('name', 'Tên tàu'), input('reg', 'Số đăng ký'), h('div.end', null, button('Lưu ' + b.id, () => {
        delete d.v;
        Store.change({ type: 'boat.save', record: d });
        toast('Đã lưu.', 'ok');
      })));
    })));
  }

  /* Thông báo email: báo cáo tháng và cảnh báo giấy tờ hết hạn. */
  let notify = null;
  async function notifyLoad() {
    notify = { loading: true };
    try { notify = await Store.call('notify.get'); } catch (e) { notify = { error: e.message }; }
    App.render();
  }
  function notifyCard() {
    if (!notify) notifyLoad();
    if (!notify || notify.loading) return h('section.card', { id: 'notifyCard' }, h('h2', null, 'Thông báo qua email'), h('p.muted', null, 'Đang đọc…'));
    if (notify.error) return h('section.card', { id: 'notifyCard' }, h('h2', null, 'Thông báo qua email'), h('p.note.bad', null, notify.error));
    const emails = h('textarea', { id: 'notifyEmails', rows: 2, placeholder: 'ten@congty.vn, ten2@congty.vn', value: (notify.config.emails || []).join(', ') });
    const monthly = h('input', { type: 'checkbox', id: 'notifyMonthly', checked: notify.config.monthly });
    const expiry = h('input', { type: 'checkbox', id: 'notifyExpiry', checked: notify.config.expiry });
    const current = () => ({ emails: emails.value, monthly: monthly.checked, expiry: expiry.checked });
    return h('section.card', { id: 'notifyCard' }, h('h2', null, 'Thông báo qua email'),
      h('p.muted', null, 'Hệ thống tự gửi báo cáo công và nghỉ của tháng trước vào đầu tháng, và nhắc khi hợp đồng, bằng cấp, sổ thuyền viên, giấy khám sức khoẻ còn 30, 14, 7 ngày hoặc hết hạn. Địa chỉ nhận chỉ lưu trên máy chủ, tài khoản khác không xem được.'),
      field('Địa chỉ email nhận (tối đa 10, cách nhau bằng dấu phẩy)', emails),
      h('div.chips', null, h('label.check', null, monthly, ' Báo cáo công và nghỉ hằng tháng'), h('label.check', null, expiry, ' Cảnh báo giấy tờ sắp hết hạn')),
      notify.lastMonthly ? h('p.muted', null, `Báo cáo gần nhất đã gửi: tháng ${notify.lastMonthly.slice(5)}/${notify.lastMonthly.slice(0, 4)}.`) : null,
      h('div.actions', null,
        button('Lưu', async () => {
          try { notify = Object.assign(await Store.call('notify.save', current()), { lastMonthly: notify.lastMonthly }); toast('Đã lưu cài đặt thông báo.', 'ok'); App.render(); } catch (e) { toast(e.message, 'bad'); }
        }, 'primary', { id: 'notifySave' }),
        button('Gửi thử', async () => {
          try {
            notify = Object.assign(await Store.call('notify.save', current()), { lastMonthly: notify.lastMonthly });
            const r = await Store.call('notify.test');
            toast(`Đã gửi thử tới ${r.sent} địa chỉ. Kiểm tra hộp thư (cả thư rác).`, 'ok');
          } catch (e) { toast(e.message, 'bad'); }
        }, '', { id: 'notifyTest' })));
  }

  /* Sức khoẻ dữ liệu: dung lượng, bản ghi thừa và các điểm cần rà soát trong hồ sơ. */
  let health = null;
  let healthOpen = false;
  const size = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
  const TABLE_NAMES = { boats: 'Tàu', crew: 'Thuyền viên', trips: 'Danh sách chạy tàu theo ngày', leaves: 'Báo nghỉ', adjust: 'Sửa công', settings: 'Cài đặt', users: 'Tài khoản', sessions: 'Phiên đăng nhập', ops: 'Thao tác đã nhận', rosters: 'Ảnh danh bạ', plans: 'Lịch nghỉ dự kiến', contracts: 'Hợp đồng' };
  async function healthLoad() {
    health = { loading: true };
    try { health = await Store.call('health.get'); } catch (e) { health = { error: e.message }; }
    App.render();
  }
  /* Các điểm cần rà soát, tính ngay trên máy từ hồ sơ đã tải. */
  function dataChecks() {
    const crew = (S.view && S.view.crew) || [];
    const active = crew.filter((p) => p.employmentStatus !== 'left');
    const norm = (v) => String(v || '').replace(/\s+/g, '').toUpperCase();
    const dupBy = (keyFn) => {
      const m = new Map();
      active.forEach((p) => { const k = keyFn(p); if (k) m.set(k, (m.get(k) || []).concat(p)); });
      return [...m.values()].filter((l) => l.length > 1).flat();
    };
    const known = new Set(crew.map((p) => p.id));
    const ghost = new Set();
    ((S.view && S.view.trips) || []).forEach((t) => Object.values(t.boats || {}).forEach((b) => (b.crew || []).forEach((c) => { if (!known.has(c.id)) ghost.add(c.id); })));
    const phoneBad = (p) => { const d = String(p.phone || '').replace(/\D/g, ''); return d && (d.length < 9 || d.length > 11); };
    const docBad = (p) => /^\d+$/.test(norm(p.doc)) && norm(p.doc).length !== 12;
    const logic = (key) => active.filter((p) => C.checkCrew(p).some((x) => x.key === key));
    return [
      ['Trùng số CCCD / hộ chiếu', dupBy((p) => norm(p.doc)), 'Một số giấy tờ gắn cho nhiều người.'],
      ['Trùng họ tên và ngày sinh', dupBy((p) => (p.name && p.dob ? p.name.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi') + '|' + p.dob : '')), 'Có thể là hồ sơ nhập hai lần.'],
      ['Số CCCD không đủ 12 số', active.filter(docBad), 'CCCD gồm đúng 12 chữ số.'],
      ['Số điện thoại bất thường', active.filter(phoneBad), 'Thường là thiếu hoặc thừa số.'],
      ['Năm sinh khác số CCCD', logic('docYear'), 'Số CCCD cho biết năm sinh; hồ sơ ghi năm khác.'],
      ['Giới tính khác số CCCD', logic('docGender'), ''],
      ['Hạn bằng quá xa (hơn 10 năm)', logic('certFar'), 'Thường là gõ nhầm năm.'],
      ['Ngày cấp CCCD bất thường', active.filter((p) => C.checkCrew(p).some((x) => x.key === 'issueOld' || x.key === 'issueFuture')), 'Trước 2016 hoặc sau hôm nay.'],
      ['Trùng mã nhân viên', dupBy((p) => norm(p.employeeCode)), 'Mỗi người một mã riêng.'],
      ['Mã nhân viên không đúng quy tắc', active.filter((p) => { const c = C.parseCode(p.employeeCode); return String(p.employeeCode || '').trim() && (!c || !C.AREAS.some((x) => x.prefix === c.prefix)); }), 'Dạng đúng: tiền tố của một khu vực + số, ví dụ VP 16.'],
      ['Đang làm nhưng chưa có tàu mặc định', active.filter((p) => C.isBoatCrew(p) && !p.boatId), ''],
      ['Mã người trong danh sách chạy tàu không còn hồ sơ', [...ghost].map((id) => ({ id, name: id })), 'Hồ sơ đã bị xoá nhưng vẫn nằm trong danh sách ngày cũ.']
    ];
  }
  function healthCard() {
    if (!health) healthLoad();
    const checks = dataChecks();
    const bad = checks.reduce((n, c) => n + (c[1].length ? 1 : 0), 0);
    const body = !health || health.loading ? h('p.muted', null, 'Đang đọc…') : health.error ? h('p.note.bad', null, health.error) : (() => {
      const rows = health.tables.reduce((n, t) => n + t.rows, 0);
      const dead = health.tables.reduce((n, t) => n + t.deleted, 0);
      const drive = health.storage ? health.storage.folders.reduce((n, f) => n + f.bytes, 0) : 0;
      const tile = (n, l) => h('div.stat-tile', null, h('b', null, n), h('span', null, l));
      return h('div', null,
        h('div.stat-tiles', null, tile(String(rows), 'Bản ghi đang dùng'), tile(String(dead), 'Dòng đã xoá chờ dọn'), tile(String(health.auditRows), 'Dòng nhật ký'), tile(health.storage ? size(drive) : '–', 'Ảnh và tệp trên Drive')),
        h('div.scroll-x', null, h('table.cmp', { id: 'healthTables' },
          h('thead', null, h('tr', null, h('th.left', null, 'Bảng'), h('th.num', null, 'Bản ghi'), h('th.num', null, 'Đã xoá'), h('th.num', null, 'Dung lượng chữ'), h('th.left', null, 'Bản ghi lớn nhất (giới hạn 49.000 ký tự)'))),
          h('tbody', null, health.tables.filter((t) => t.rows || t.deleted).map((t) => h('tr', null,
            h('th.name', null, TABLE_NAMES[t.key] || t.key), h('td.num', null, String(t.rows)), h('td.num', null, String(t.deleted)), h('td.num', null, size(t.chars)),
            h('td', null, `${t.biggest.toLocaleString('vi-VN')} ký tự`, t.biggest > 35000 ? h('span.badge.bad', null, ' Gần đầy') : null)))))),
        health.storage ? h('div.scroll-x', null, h('table.cmp', { id: 'healthDrive' },
          h('thead', null, h('tr', null, h('th.left', null, 'Thư mục Drive'), h('th.num', null, 'Số tệp'), h('th.num', null, 'Dung lượng'))),
          h('tbody', null, health.storage.folders.sort((a, b) => b.bytes - a.bytes).map((f) => h('tr', null, h('th.name', null, f.name), h('td.num', null, String(f.files)), h('td.num', null, size(f.bytes))))))) : h('p.muted', null, 'Dung lượng Drive sẽ hiện sau lần dọn đầu tiên (hằng đêm hoặc bấm nút bên dưới).'),
        h('p.muted', null, `Tự dọn mỗi đêm: ảnh danh bạ tàu quá ${health.policy.photoDays} ngày (xoá ảnh, giữ kết quả đối chiếu), nhật ký quá ${health.policy.auditDays} ngày, dòng xoá quá ${health.policy.tombDays} ngày, sao lưu cũ (giữ ${health.policy.keepDaily} bản gần nhất và 1 bản đầu mỗi tháng trong ${health.policy.keepMonths} tháng). Ảnh bằng cấp và hợp đồng không bị xoá tự động.`),
        button('Dọn dữ liệu ngay', async () => {
          if (!(await confirmBox('Dọn dữ liệu ngay', 'Hệ thống sẽ sao lưu rồi xoá các dòng và nhật ký đã quá hạn. Dữ liệu đang dùng không bị ảnh hưởng.', 'Dọn'))) return;
          try {
            const r = await Store.call('maintenance.run');
            toast(`Đã dọn: ${r.tombstones || 0} dòng xoá, ${r.audit || 0} dòng nhật ký, ${r.backupsRemoved || 0} bản sao lưu.`, 'ok');
            healthLoad();
          } catch (e) { toast(e.message, 'bad'); }
        }, '', { id: 'healthRun' }));
    })();
    return h('details.card', { id: 'healthCard', open: healthOpen, ontoggle: (e) => { healthOpen = e.target.open; } },
      h('summary', null, 'Sức khoẻ dữ liệu', bad ? h('span.badge.bad', null, ` ${bad} mục cần rà soát`) : h('span.badge.ok', null, ' Ổn')),
      body,
      h('h3.cmp-sub', null, 'Rà soát hồ sơ'),
      h('ul.rows', { id: 'healthChecks' }, checks.map(([label, list, hint]) => h('li', { class: list.length ? 'has' : '' },
        h('div', null, h('strong', null, label), hint ? h('div.muted', null, hint) : null, list.length ? h('div.muted', null, list.slice(0, 8).map((p) => p.name).join(', ') + (list.length > 8 ? ` … và ${list.length - 8} người khác` : '')) : null),
        h('span.badge', { class: list.length ? 'bad' : 'ok' }, list.length ? String(list.length) : 'Ổn')))));
  }

  function logCard() {
    const list = h('div.scroll-x');
    return h('details.card', { ontoggle: async (e) => {
      if (!e.target.open || logs) return;
      try {
        logs = (await Store.call('audit.list')).rows;
        list.replaceChildren(h('table.list', null, h('tbody', null, logs.map((r) => h('tr', null, h('td', null, new Date(r.at).toLocaleString('vi-VN')), h('td', null, r.user), h('td', null, r.action), h('td', null, r.detail))))));
        logs = null;
      } catch (err) {
        list.replaceChildren(h('p.note.bad', null, err.message));
      }
    } }, h('summary', null, 'Nhật ký thao tác (300 dòng gần nhất)'), list);
  }

  /* Đọc ảnh danh bạ bằng Gemini: lưu mã khoá trên máy chủ. */
  let ai = null;
  async function aiLoad() {
    ai = { loading: true };
    try {
      ai = await Store.call('ai.status');
    } catch (e) {
      ai = { error: e.message };
    }
    App.render();
  }
  function aiCard() {
    if (!ai) aiLoad();
    const key = h('input', { type: 'password', id: 'aiKey', 'data-k': 'ai.key', autocomplete: 'off', placeholder: 'Dán mã khoá (API key)' });
    const send = async (value) => {
      try {
        ai = await Store.call('ai.save', { key: value });
        toast(ai.configured ? 'Đã bật đọc ảnh danh bạ.' : 'Đã tắt đọc ảnh.', 'ok');
        App.render();
      } catch (e) {
        toast(e.message, 'bad');
      }
    };
    return h('section.card', { id: 'aiCard' },
      h('div.card-head', null, h('h2', null, 'Đọc ảnh danh bạ tự động'),
        !ai || ai.loading ? badge('Đang kiểm tra…', '') : ai.error ? badge(ai.error, 'bad') : ai.configured ? badge('Đang bật', 'ok') : badge('Chưa bật', 'warn')),
      h('p.muted', null, 'Dùng Google Gemini. Lấy mã khoá tại aistudio.google.com bằng tài khoản hệ thống, rồi dán vào đây. Mã khoá chỉ lưu trên máy chủ.'),
      h('p.note.warn', null, 'Ảnh danh bạ có thông tin cá nhân. Nên bật thanh toán (billing) cho mã khoá: theo điều khoản của Google, ở gói miễn phí nội dung gửi lên có thể được dùng để cải thiện sản phẩm và có người xem lại.'),
      h('div.toolbar', null, key, button('Lưu mã khoá', () => key.value.trim() && send(key.value.trim()), 'primary', { id: 'aiSave' }),
        ai && ai.configured ? button('Tắt đọc ảnh', () => send(''), '', { id: 'aiOff' }) : null));
  }

  /* Chức vụ thuyền viên: chỉ quản trị thấy và sửa. Chức vụ mặc định giữ tên, chức vụ thêm đổi tên và xoá được. */
  let roleDraft = null;
  function rolesCard() {
    const used = {};
    for (const p of S.view.crew) for (const r of new Set([C.normRole(p.primaryRole || p.role), ...C.qualifications(p)].filter(Boolean))) used[r] = (used[r] || 0) + 1;
    if (!roleDraft) roleDraft = C.REPORT_ROLES.map((name) => ({ name, from: name }));
    const dirty = () => roleDraft.map((x) => x.name + '|' + x.from).join(';') !== C.REPORT_ROLES.map((n) => n + '|' + n).join(';');
    const move = (i, d) => { const j = i + d; if (j < 0 || j >= roleDraft.length) return; [roleDraft[i], roleDraft[j]] = [roleDraft[j], roleDraft[i]]; App.render(); };
    const rows = roleDraft.map((r, i) => {
      const builtin = C.BUILTIN_ROLES.includes(r.from);
      const n = used[r.from] || 0;
      return h('tr', { 'data-role-row': r.from || '(mới)' },
        h('td.stt', null, String(i + 1)),
        h('td', null, builtin ? h('span', null, h('strong', null, r.name), ' ', badge('mặc định', '')) : h('input', { value: r.name, 'data-k': `roles.name.${i}`, 'aria-label': 'Tên chức vụ', maxlength: 40, oninput: (e) => (r.name = e.target.value), onchange: () => App.render() })),
        h('td', { 'data-label': 'Đang dùng' }, r.from ? `${n} người` : '—'),
        h('td.row-actions', null,
          button('▲', () => move(i, -1), '', { 'aria-label': 'Lên', disabled: i === 0 }), button('▼', () => move(i, 1), '', { 'aria-label': 'Xuống', disabled: i === roleDraft.length - 1 }),
          builtin ? null : button('Xoá', () => {
            if (r.from && n) return toast(`Chức vụ "${r.from}" đang có ${n} người dùng. Hãy đổi chức vụ của họ trước.`, 'bad');
            roleDraft.splice(i, 1);
            App.render();
          }, 'danger', { 'data-del-role': i })));
    });
    const add = h('input', { id: 'newRole', placeholder: 'Tên chức vụ mới, ví dụ: Bếp trưởng', maxlength: 40, 'data-k': 'roles.new' });
    const addNow = () => {
      const name = add.value.trim();
      if (!name) return;
      if (roleDraft.some((x) => x.name.trim().toLocaleLowerCase('vi') === name.toLocaleLowerCase('vi'))) return toast('Chức vụ này đã có.', 'bad');
      roleDraft.push({ name, from: '' });
      add.value = '';
      App.render();
    };
    add.onkeydown = (e) => e.key === 'Enter' && (e.preventDefault(), addNow());
    return h('section.card', { id: 'rolesCard' },
      h('div.card-head', null, h('h2', null, 'Chức vụ thuyền viên'), h('span.muted', null, `${roleDraft.length} chức vụ`)),
      h('p.muted', null, 'Danh sách này hiện ở ô chọn chức vụ của hồ sơ, danh sách chạy tàu và thống kê. 7 chức vụ mặc định giữ nguyên tên vì hệ thống dựa vào chúng để kiểm tra thuyền trưởng, máy trưởng, bếp. Chức vụ thêm vào đổi tên được; khi đổi tên, hồ sơ và danh sách chạy tàu cũ đổi theo.'),
      h('div.scroll-x', null, h('table.list.cards', null, h('thead', null, h('tr', null, ['STT', 'Chức vụ', 'Đang dùng', ''].map((x) => h('th', null, x)))), h('tbody', null, rows))),
      h('div.toolbar', null, add, button('+ Thêm', addNow, '', { id: 'addRole' }),
        h('span.grow'),
        button('Bỏ thay đổi', () => { roleDraft = null; App.render(); }, '', { id: 'roleReset', disabled: !dirty() }),
        button('Lưu danh sách chức vụ', async () => {
          if (roleDraft.some((x) => !x.name.trim())) return toast('Tên chức vụ không được để trống.', 'bad');
          try {
            const res = await Store.call('roles.save', { roles: roleDraft.map((x) => ({ name: x.name.trim(), from: x.from })) });
            toast(res.changedCrew || res.changedTrips ? `Đã lưu. Đã đổi tên trong ${res.changedCrew} hồ sơ và ${res.changedTrips} ngày chạy tàu.` : 'Đã lưu danh sách chức vụ.', 'ok');
            roleDraft = null;
            await Store.sync();
            App.render();
          } catch (e) {
            toast(e.message, 'bad');
          }
        }, 'primary', { id: 'roleSave', disabled: !dirty() })));
  }


  /* Khu vực làm việc và quy tắc mã nhân viên. */
  let areaDraft = null;
  function areasCard() {
    const seq = (((S.view.settings || []).find((x) => x.id === 'codeseq') || {}).value) || {};
    if (!areaDraft) areaDraft = C.AREAS.map((a) => ({ id: a.id, name: a.name, prefix: a.prefix, boats: !!a.boats }));
    const key = (l) => l.map((a) => [a.id, a.name, a.prefix].join('|')).join(';');
    const dirty = () => key(areaDraft) !== key(C.AREAS);
    const used = (id) => S.view.crew.filter((p) => (C.areaOf(p) || {}).id === id).length;
    const noCode = S.view.crew.filter((p) => !String(p.employeeCode || '').trim() && C.areaOf(p) && C.areaOf(p).prefix);
    const move = (i, d) => { const j = i + d; if (j < 0 || j >= areaDraft.length) return; [areaDraft[i], areaDraft[j]] = [areaDraft[j], areaDraft[i]]; App.render(); };
    const rows = areaDraft.map((a, i) => h('tr', { 'data-area-row': a.id || '(mới)' },
      h('td.stt', null, String(i + 1)),
      h('td', null, h('input', { value: a.name, 'aria-label': 'Tên khu vực', maxlength: 40, 'data-k': `areas.name.${i}`, oninput: (e) => (a.name = e.target.value) })),
      h('td', null, h('input', { value: a.prefix, 'aria-label': 'Tiền tố mã', maxlength: 6, size: 6, 'data-k': `areas.prefix.${i}`, oninput: (e) => (a.prefix = e.target.value.toUpperCase().replace(/[^A-ZĐ]/g, '')), onchange: () => App.render() })),
      h('td', { 'data-label': 'Loại' }, a.boats ? badge('có tàu', 'ok') : badge('không có tàu', '')),
      h('td', { 'data-label': 'Đang có' }, a.id ? `${used(a.id)} người` : '—'),
      h('td', { 'data-label': 'Mã kế tiếp' }, a.prefix ? C.nextEmployeeCode(S.view.crew, a.prefix, seq) : '—'),
      h('td.row-actions', null,
        button('▲', () => move(i, -1), '', { 'aria-label': 'Lên', disabled: i === 0 }), button('▼', () => move(i, 1), '', { 'aria-label': 'Xuống', disabled: i === areaDraft.length - 1 }),
        a.boats ? null : button('Xoá', () => {
          if (a.id && used(a.id)) return toast(`Khu vực "${a.name}" đang có ${used(a.id)} người. Hãy chuyển họ sang khu vực khác trước.`, 'bad');
          areaDraft.splice(i, 1);
          App.render();
        }, 'danger', { 'data-del-area': i }))));
    const name = h('input', { id: 'newAreaName', placeholder: 'Tên khu vực mới, ví dụ: Kho bãi', maxlength: 40 });
    const prefix = h('input', { id: 'newAreaPrefix', placeholder: 'Tiền tố mã, VD: KB', maxlength: 6, size: 8 });
    const addNow = () => {
      const n = name.value.trim();
      const pf = prefix.value.trim().toUpperCase();
      if (!n || !/^[A-ZĐ]{1,6}$/.test(pf)) return toast('Cần tên khu vực và tiền tố mã gồm 1–6 chữ cái.', 'bad');
      if (areaDraft.some((a) => a.name.trim().toLocaleLowerCase('vi') === n.toLocaleLowerCase('vi'))) return toast('Khu vực này đã có.', 'bad');
      areaDraft.push({ id: '', name: n, prefix: pf, boats: false });
      name.value = '';
      prefix.value = '';
      App.render();
    };
    return h('section.card', { id: 'areasCard' },
      h('div.card-head', null, h('h2', null, 'Khu vực làm việc và mã nhân viên'), h('span.muted', null, `${areaDraft.length} khu vực`)),
      h('p.muted', null, 'Khu vực là nơi nhân viên làm việc: "Trên tàu" (tính công theo tàu), "Văn phòng", "Tổ Dịch vụ"… Nhân viên ngoài tàu không cần chọn tàu. Mã nhân viên gồm tiền tố khu vực và số thứ tự, ví dụ VP 16, TDL 49. Hai khu vực có thể dùng chung một tiền tố (số vẫn tăng liên tục). Người mới được cấp mã kế tiếp khi lưu; mã đã cấp không bao giờ dùng lại, kể cả khi người đó nghỉ. Đổi tiền tố chỉ áp dụng cho người thêm sau, mã cũ giữ nguyên.'),
      h('div.scroll-x', null, h('table.list.cards', null, h('thead', null, h('tr', null, ['STT', 'Khu vực', 'Tiền tố mã', 'Loại', 'Đang có', 'Mã kế tiếp', ''].map((x) => h('th', null, x)))), h('tbody', null, rows))),
      h('div.toolbar', null, name, prefix, button('+ Thêm', addNow, '', { id: 'addArea' }), h('span.grow'),
        button('Bỏ thay đổi', () => { areaDraft = null; App.render(); }, '', { id: 'areaReset', disabled: !dirty() }),
        button('Lưu khu vực', async () => {
          if (areaDraft.some((a) => !a.name.trim() || !/^[A-ZĐ]{1,6}$/.test(a.prefix))) return toast('Mỗi khu vực cần tên và tiền tố mã gồm 1–6 chữ cái.', 'bad');
          try {
            await Store.call('areas.save', { areas: areaDraft.map((a) => ({ id: a.id, name: a.name.trim(), prefix: a.prefix, boats: a.boats })) });
            toast('Đã lưu khu vực.', 'ok');
            areaDraft = null;
            await Store.sync();
            App.render();
          } catch (e) { toast(e.message, 'bad'); }
        }, 'primary', { id: 'areaSave', disabled: !dirty() })),
      h('div.actions', null, h('span.muted', null, `${noCode.length} hồ sơ chưa có mã nhân viên.`),
        button('Cấp mã cho hồ sơ chưa có mã', async () => {
          if (!noCode.length) return toast('Mọi hồ sơ đã có mã.', 'ok');
          if (!(await confirmBox('Cấp mã nhân viên', `Cấp mã kế tiếp theo khu vực cho ${noCode.length} hồ sơ chưa có mã (theo thứ tự họ tên). Nên nhập danh sách Excel có sẵn mã trước, để các mã trong file là mã chính thức.`, 'Cấp mã'))) return;
          const crew = S.view.crew.map((p) => ({ employeeCode: p.employeeCode }));
          let n = 0;
          for (const p of noCode.slice().sort(C.byName)) {
            const prefixOf = C.areaOf(p).prefix;
            const code = C.nextEmployeeCode(crew, prefixOf, seq);
            crew.push({ employeeCode: code });
            const record = C.clone(p);
            delete record.v;
            record.employeeCode = code;
            await Store.change({ type: 'crew.save', record });
            n++;
          }
          toast(`Đã cấp mã cho ${n} hồ sơ.`, 'ok');
          App.render();
        }, '', { id: 'assignCodes', disabled: !noCode.length })));
  }

  Views.admin = function (root) {
    if (!S.online || !S.token) {
      root.append(h('p.note.warn', null, 'Trang Quản trị cần có mạng.'));
      return;
    }
    // Giữ nguyên khung nạp dữ liệu khi trang vẽ lại để không mất tệp đã chọn.
    importNode = importNode || importCard();
    root.append(usersCard(), rolesCard(), areasCard(), aiCard(), importNode, boatsCard(), notifyCard(), healthCard(), logCard());
  };
  Store.on((reason) => {
    if (reason === 'logout') {
      users = null;
      ai = null;
      importNode = null;
      roleDraft = null;
      health = null;
      notify = null;
      healthOpen = false;
    }
  });
})();
