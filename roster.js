/* Ảnh danh bạ thuyền viên: chụp gửi về, đọc tự động, đối chiếu cạnh danh sách và duyệt. */
(function () {
  'use strict';
  const { h, select, button, badge, toast, modal, confirmBox } = UI;
  const C = Core;
  const S = Store.state;
  const images = new Map(); // fileId -> {src, deg, shown, zoom, error, loading}
  const picks = new Map(); // lựa chọn đang sửa trong bảng duyệt
  const compare = new Map(); // id -> có hiện ảnh cạnh danh sách không

  const idOf = (date, boatId) => date + '|' + boatId;
  const find = (date, boatId) => (S.view.rosters || []).find((r) => r.id === idOf(date, boatId)) || null;
  const queued = (date, boatId) => S.outbox.find((o) => o.type === 'roster.upload' && o.date === date && o.boatId === boatId) || null;

  const STATE = { pending: ['Chờ duyệt', 'warn'], approved: ['Đã duyệt', 'ok'], rejected: ['Cần chụp lại', 'bad'] };
  function status(date, boatId) {
    const q = queued(date, boatId);
    if (q) return q.status === 'rejected' ? ['Gửi ảnh lỗi', 'bad'] : ['Đang gửi ảnh', 'warn'];
    const r = find(date, boatId);
    return r ? STATE[r.status] : null;
  }
  function statusBadge(date, boatId) {
    const s = status(date, boatId);
    return s ? badge('Ảnh: ' + s[0].toLowerCase(), s[1]) : null;
  }

  /* Nút chọn / chụp ảnh. */
  function uploadButton(date, boatId, label, cls) {
    return h('label.filebtn', { class: cls || '' }, label, h('input', {
      type: 'file', accept: UI.IMAGE_ACCEPT, 'data-roster': boatId, 'data-date': date,
      onchange: async (e) => {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file) return;
        try {
          const image = await UI.readImage(file, 2200);
          compare.set(idOf(date, boatId), true);
          await Store.change({ type: 'roster.upload', date, boatId, mimeType: image.mimeType, base64: image.base64 });
          toast(navigator.onLine ? 'Đang gửi ảnh danh bạ…' : 'Ảnh đã lưu trên máy, sẽ gửi khi có mạng.', 'ok');
        } catch (err) {
          toast(err.message, 'bad');
        }
      },
    }));
  }

  /* ---------- Ảnh ---------- */
  function turn(src, deg) {
    if (!deg) return Promise.resolve(src);
    return new Promise((ok, no) => {
      const img = new Image();
      img.onload = () => {
        const side = deg % 180 !== 0;
        const canvas = h('canvas', { width: side ? img.height : img.width, height: side ? img.width : img.height });
        const ctx = canvas.getContext('2d');
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate((deg * Math.PI) / 180);
        ctx.drawImage(img, -img.width / 2, -img.height / 2);
        ok(canvas.toDataURL('image/jpeg', 0.9));
      };
      img.onerror = () => no(new Error('Ảnh hỏng.'));
      img.src = src;
    });
  }
  async function show(item, deg) {
    item.deg = (deg + 360) % 360;
    item.shown = await turn(item.src, item.deg);
    App.render();
  }
  function load(r) {
    let item = images.get(r.fileId);
    // Lỗi thì chỉ tải lại khi người dùng bấm "Thử lại"; tự tải lại sẽ làm trang vẽ lại liên tục.
    if (item) return item;
    item = { loading: true };
    images.set(r.fileId, item);
    Store.call('roster.image', { id: r.id, fileId: r.fileId }).then((res) => {
      item.loading = false;
      item.src = `data:${res.mimeType};base64,${res.base64}`;
      return show(item, (r.read && r.read.rotate) || 0);
    }).catch((e) => {
      item.loading = false;
      item.error = e.message;
      App.render();
    });
    return item;
  }
  function photo(r, q) {
    if (q) return h('figure.roster-photo', null, h('img', { src: `data:${q.mimeType};base64,${q.base64}`, alt: 'Ảnh danh bạ đang chờ gửi' }), h('figcaption', null, 'Ảnh đang chờ gửi lên máy chủ.'));
    if (r.expired) return h('figure.roster-photo', null, h('p.note', null, 'Ảnh danh bạ này đã được xoá tự động sau 45 ngày để tiết kiệm bộ nhớ. Kết quả đối chiếu và duyệt vẫn được giữ.'));
    const item = load(r);
    if (item.error) {
      return h('figure.roster-photo', null, h('p.note.bad', null, 'Chưa xem được ảnh: ' + item.error),
        button('Thử lại', () => { images.delete(r.fileId); App.render(); }, 'primary', { id: 'photoRetry' }));
    }
    if (!item.shown) return h('figure.roster-photo', null, h('p.note', null, 'Đang tải ảnh…'));
    const scale = item.zoom || 1;
    const resize = (z) => { item.zoom = Math.min(4, Math.max(1, z)); App.render(); };
    const img = h('img', { src: item.shown, alt: 'Ảnh danh bạ', 'data-photo': r.id, onclick: () => zoom(item.shown) });
    img.style.width = scale * 100 + '%';
    return h('figure.roster-photo', null,
      h('div.photo-tools', null,
        button('⟲ Xoay trái', () => show(item, item.deg - 90)), button('⟳ Xoay phải', () => show(item, item.deg + 90)),
        button('−', () => resize(scale - 0.5), '', { id: 'zoomOut', 'aria-label': 'Thu nhỏ ảnh', disabled: scale <= 1 }),
        button('+', () => resize(scale + 0.5), '', { id: 'zoomIn', 'aria-label': 'Phóng to ảnh', disabled: scale >= 4 }),
        button('Toàn màn hình', () => zoom(item.shown))),
      h('div.photo-scroll', { 'data-scroll': r.id }, img));
  }
  const zoom = (src) => modal('Ảnh danh bạ', h('div.zoom', null, h('img', { src, alt: 'Ảnh danh bạ phóng to' })), null, { wide: true });

  /* ---------- Bảng duyệt ---------- */
  function review(b, ctx, date, r) {
    const { data, trip, crewById, save } = ctx;
    const key = `${r.id}|${r.read.at}`;
    if (!picks.has(key)) picks.set(key, C.matchRoster(r.read.rows, data.crew, b.id));
    const list = picks.get(key);
    const people = data.crew.filter((p) => (p.employmentStatus || 'working') !== 'left').sort(C.byName);
    const boatName = (id) => data.boats.find((x) => x.id === id)?.name || 'Chưa phân tàu';
    const away = (id) => C.leaveOn(data.leaves, id, date);
    const elsewhere = (id) => trip.selected.filter((x) => x !== b.id).find((x) => trip.boats[x].crew.some((m) => m.id === id));
    const times = {};
    list.forEach((m) => m.personId && (times[m.personId] = (times[m.personId] || 0) + 1));
    const chosen = list.filter((m) => m.personId && !away(m.personId));
    const unmatched = list.filter((m) => !m.personId).length;

    const regDigits = (s) => String(s || '').replace(/\D/g, '');
    const warnings = [];
    if (regDigits(r.read.boatReg) && regDigits(b.reg) && regDigits(r.read.boatReg) !== regDigits(b.reg)) warnings.push(`Ảnh ghi số đăng ký ${r.read.boatReg}, không phải ${b.reg} của ${b.name}.`);
    const written = String(r.read.writtenDate || '').match(/^\D*(\d{1,2})\D+(\d{1,2})/);
    if (written && (Number(written[1]) !== Number(date.slice(8)) || Number(written[2]) !== Number(date.slice(5, 7)))) warnings.push(`Ảnh ghi ngày ${r.read.writtenDate}, khác ngày đang lập ${C.viDate(date)}.`);

    const rows = list.map((m, i) => {
      const notes = [];
      if (m.numberOf) notes.push(`Số bằng ${m.row.number} trùng hồ sơ ${m.numberOf}, kiểm tra lại`);
      if (m.personId) {
        const year = String(m.row.birthYear || '').match(/(19|20)\d\d/), dob = String(crewById[m.personId]?.dob || '').match(/(19|20)\d\d/);
        if (year && dob && year[0] !== dob[0]) notes.push(`Năm sinh trên ảnh ${year[0]}, hồ sơ ghi ${dob[0]}`);
        const leave = away(m.personId);
        if (leave) notes.push(`Đang nghỉ (${leave.type}), sẽ không đưa vào danh sách`);
        const other = elsewhere(m.personId);
        if (other) notes.push(`Đang ở ${boatName(other)}, sẽ chuyển sang ${b.name}`);
        if (times[m.personId] > 1) notes.push('Chọn trùng ở hai dòng');
      }
      const mark = !m.personId ? ['✗ Chưa khớp', 'bad'] : m.level === 'sure' ? ['✓ Khớp', 'ok'] : ['⚠ Cần kiểm tra', 'warn'];
      return h('div.match', { 'data-row': i },
        h('div.seen', null, h('strong', null, m.row.name || '(không đọc được tên)'),
          h('small', null, [m.row.birthYear, m.row.birthplace, m.row.position, m.row.number].filter(Boolean).join(' · '))),
        select({ class: 'who', 'data-k': `match.${b.id}.${i}`, 'aria-label': 'Hồ sơ cho ' + m.row.name, disabled: !App.canEdit(), onchange: (e) => {
          const p = crewById[e.target.value];
          Object.assign(m, { personId: p ? p.id : '', level: p ? 'sure' : 'none', certId: '', numberOf: '' });
          if (p && !C.roleFromText(m.row.position)) m.role = C.primaryRole(p) || 'Phục vụ';
          App.render();
        } }, [['', '— Bỏ qua dòng này —'], ...people.map((p) => [p.id, `${p.name} · ${C.primaryRole(p)} · ${boatName(p.boatId)}`])], m.personId),
        select({ class: 'role', 'data-k': `matchrole.${b.id}.${i}`, 'aria-label': 'Chức danh của ' + m.row.name, disabled: !App.canEdit(), onchange: (e) => { m.role = e.target.value; m.certId = ''; } }, C.REPORT_ROLES.map((x) => [x, x]), m.role),
        h('div.mark', null, badge(mark[0], mark[1]), notes.map((n) => h('small.warn', null, n))));
    });

    const approve = async () => {
      if (trip.locked) return toast('Ngày này đã chốt. Mở khoá trước khi duyệt danh bạ.', 'bad');
      const final = list.filter((m) => m.personId && !away(m.personId));
      if (new Set(final.map((m) => m.personId)).size !== final.length) return toast('Có người được chọn ở hai dòng.', 'bad');
      const skipped = list.length - final.length;
      if (skipped && !(await confirmBox('Duyệt danh bạ', `${skipped} dòng sẽ không được đưa vào danh sách (chưa khớp hồ sơ hoặc đang nghỉ). Vẫn duyệt ${final.length} người?`, 'Duyệt'))) return;
      const ids = new Set(final.map((m) => m.personId));
      await save((t) => {
        for (const id in t.boats) t.boats[id].crew = t.boats[id].crew.filter((c) => !ids.has(c.id));
        t.boats[b.id].crew = final.map((m) => {
          const out = { id: m.personId, role: m.role };
          const cert = m.certId && (crewById[m.personId].certificates || []).find((c) => c.id === m.certId);
          if (cert) out.cert = { id: cert.id, number: cert.number, expiry: cert.expiry || '' };
          return out;
        });
        t.selected = data.boats.map((x) => x.id).filter((id) => t.selected.includes(id) || id === b.id);
      });
      compare.set(r.id, false);
      await Store.change({ type: 'roster.decide', id: r.id, decision: 'approved' });
      toast(`Đã đưa ${final.length} người vào danh sách ${b.name}.`, 'ok');
    };

    return h('section.card.review', { 'data-review': b.id },
      h('div.card-head', null, h('h2', null, `Đọc được ${list.length} người trong ảnh`), h('span.muted', null, `${list.length - unmatched} khớp hồ sơ${unmatched ? `, ${unmatched} chưa khớp` : ''}`)),
      warnings.length ? h('ul.issues.warn', null, warnings.map((w) => h('li', null, w))) : null,
      h('p.muted', null, 'Đối chiếu từng dòng với ảnh, sửa chỗ sai rồi bấm Duyệt. Danh sách của tàu sẽ được thay bằng danh sách này.'),
      rows,
      App.canEdit() && trip.locked ? h('p.note.warn', null, 'Ngày này đã chốt. Muốn lấy danh sách từ ảnh, bấm "Mở khoá để sửa" ở cuối trang. Nếu danh sách đã chốt là đúng, chỉ cần duyệt ảnh.') : null,
      App.canEdit() ? h('div.actions', null, trip.locked
        ? button('Duyệt ảnh, giữ danh sách đã chốt', () => Store.change({ type: 'roster.decide', id: r.id, decision: 'approved' }), '', { id: 'rosterKeep' })
        : button(`Duyệt và đưa ${chosen.length} người vào danh sách`, approve, 'primary', { id: 'rosterApprove', disabled: !chosen.length })) : null);
  }

  function askRetake(r) {
    const reason = h('input', { id: 'retakeNote', placeholder: 'Ví dụ: ảnh mờ, thiếu trang' });
    modal('Yêu cầu chụp lại', UI.field('Lý do (thuyền trưởng sẽ thấy)', reason), (close) => [button('Huỷ', close), button('Gửi yêu cầu', () => {
      close();
      Store.change({ type: 'roster.decide', id: r.id, decision: 'rejected', note: reason.value });
    }, 'primary', { id: 'retakeSend' })]);
  }

  /* Phần ảnh danh bạ của một tàu trong trang Danh bạ: {bar, photo, review}. */
  function section(b, ctx, date) {
    const r = find(date, b.id);
    const q = queued(date, b.id);
    const edit = App.canEdit();
    const id = idOf(date, b.id);
    const open = compare.has(id) ? compare.get(id) : !!q || (r && r.status === 'pending');
    const state = status(date, b.id);
    const time = r && r.uploadedAt ? new Date(r.uploadedAt).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : '';

    const bar = h('section.card.roster-bar', { 'data-roster-bar': b.id },
      h('div.info', null,
        h('strong', null, 'Ảnh danh bạ — ' + b.name), ' ', state ? badge(state[0], state[1]) : badge('Chưa có ảnh', ''),
        h('small', null, !r ? 'Thuyền trưởng gửi từ điện thoại, hoặc tải ảnh nhận được lên đây.'
          : [`Gửi lúc ${time} bởi ${r.uploadedBy}`, r.status === 'approved' ? 'đã duyệt bởi ' + r.decidedBy : '', r.status === 'rejected' && r.note ? 'lý do: ' + r.note : ''].filter(Boolean).join(' · '))),
      h('div.row-actions', null,
        r || q ? button(open ? 'Ẩn ảnh' : 'Xem ảnh đối chiếu', () => { compare.set(id, !open); App.render(); }, '', { id: 'rosterToggle' }) : null,
        edit ? uploadButton(date, b.id, r ? 'Tải ảnh khác' : 'Tải ảnh danh bạ', r ? '' : 'primary') : null,
        edit && r && !q && r.status !== 'rejected' ? button('Yêu cầu chụp lại', () => askRetake(r), '', { id: 'rosterRetake' }) : null));

    if (!r && !q) return { bar, photo: null, review: null };
    let panel = null;
    if (r && !q && r.status === 'pending') {
      if (r.read && r.read.rows.length) panel = review(b, ctx, date, r);
      else {
        panel = h('section.card.review', { 'data-review': b.id },
          h('p.note.warn', null, r.readError || 'Không đọc được người nào trong ảnh.'),
          h('p.muted', null, 'Đối chiếu ảnh với danh sách bên dưới, sửa nếu cần rồi bấm Duyệt.'),
          edit ? h('div.actions', null,
            button('Đọc lại ảnh', async (e) => {
              e.target.disabled = true;
              try {
                await Store.call('roster.read', { id: r.id });
                await Store.sync();
              } catch (err) {
                toast(err.message, 'bad');
                e.target.disabled = false;
              }
            }, '', { id: 'rosterRead' }),
            button('Duyệt danh sách đang nhập', async () => {
              if (!ctx.trip.locked) await ctx.save(() => {});
              compare.set(id, false);
              await Store.change({ type: 'roster.decide', id: r.id, decision: 'approved' });
            }, 'primary', { id: 'rosterAccept' })) : null);
      }
    }
    return { bar, photo: open ? photo(r, q) : null, review: panel };
  }

  /* Tab "Danh bạ thuyền viên" của tài khoản tàu: gửi ảnh và xem danh sách đã chốt. */
  Views.roster = function (root) {
    const data = S.view;
    const boat = data.boats.find((b) => b.id === S.user.boatId);
    if (!boat) return root.append(h('p.note.warn', null, S.syncing ? 'Đang tải dữ liệu…' : 'Tài khoản chưa được chỉ định tàu.'));
    const today = C.todayISO();
    const days = [[today, 'Hôm nay'], [C.addDays(today, 1), 'Ngày mai']];
    const short = (d) => C.viDate(d).slice(0, 5);
    const card = (title, sub, ...body) => h('section.card', null, h('div.card-head', null, h('h2', null, title), sub ? h('span.muted', null, sub) : null), body);

    root.append(h('h3.section', null, `Danh bạ thuyền viên — ${boat.name}`));
    root.append(card('Gửi ảnh danh bạ', 'chụp rõ cả trang, đủ sáng', days.map(([date, label]) => {
      const state = status(date, boat.id);
      const r = find(date, boat.id);
      if (C.isParked(data, date, boat.id)) {
        return h('div.roster-send', { 'data-send': date },
          h('div.grow', null, h('strong', null, `${label} ${short(date)}`), ' ', badge('Tàu đỗ', ''), h('small', null, 'Không cần gửi ảnh danh bạ.')));
      }
      return h('div.roster-send', { 'data-send': date },
        h('div.grow', null, h('strong', null, `${label} ${short(date)}`), ' ', state ? badge(state[0], state[1]) : badge('Chưa gửi', ''),
          r && r.status === 'rejected' && r.note ? h('small.bad', null, 'Điều hành: ' + r.note) : null),
        r && r.status === 'approved' ? null : uploadButton(date, boat.id, state ? 'Chụp lại' : '📷 Chụp danh bạ', label === 'Hôm nay' && (!state || r?.status === 'rejected') ? 'primary' : ''));
    })));

    const crewById = C.indexBy(data.crew);
    for (const [date, label] of days) {
      const trip = data.trips.find((t) => t.id === date && t.locked);
      const members = trip && trip.selected.includes(boat.id) ? C.sortMembers(trip.boats[boat.id].crew, crewById) : [];
      root.append(card(`Danh sách đã chốt ${label.toLowerCase()} ${short(date)}`, members.length ? members.length + ' người' : '',
        members.length
          ? h('ol.crew-list', { 'data-list': date }, members.map((m) => h('li', null, h('strong', null, crewById[m.id].name), ' — ' + m.role)))
          : h('p.muted', null, !trip ? 'Điều hành chưa chốt danh sách.' : trip.selected.includes(boat.id) ? 'Chưa có thuyền viên trong danh sách.' : 'Tàu đỗ.')));
    }

    const sent = (data.rosters || []).filter((r) => r.boatId === boat.id && r.date < today).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10);
    if (sent.length) root.append(card('Ảnh đã gửi trước đây', '', sent.map((r) => h('div.roster-send', null,
      h('div.grow', null, h('strong', null, C.viDate(r.date))), badge(STATE[r.status][0], STATE[r.status][1])))));
  };

  self.Roster = { section, uploadButton, status, statusBadge, find };
})();
