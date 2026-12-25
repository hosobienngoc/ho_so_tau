/* Trang "Báo nghỉ": đăng ký, duyệt, danh sách. */
(function () {
  'use strict';
  const { h, select, field, button, badge, toast, confirmBox, modal } = UI;
  const C = Core;
  const S = Store.state;
  const form = { personId: '', from: '', to: '', type: 'PN', note: '', search: '', editing: '' };
  const filter = { month: '', q: '', view: '', day: '' };
  const PAGE = 10;
  const page = { pending: 1, month: 1 };

  /* Cắt danh sách theo trang và dựng thanh chuyển trang. */
  function paged(list, key) {
    const pages = Math.max(1, Math.ceil(list.length / PAGE));
    page[key] = Math.min(Math.max(1, page[key]), pages);
    const from = (page[key] - 1) * PAGE;
    const go = (n) => () => { page[key] = n; App.render(); };
    const bar = list.length <= PAGE ? null : h('div.pager', { 'data-pager': key },
      h('span.muted', null, `${from + 1}–${Math.min(list.length, from + PAGE)} / ${list.length}`),
      button('‹ Trước', go(page[key] - 1), '', { disabled: page[key] <= 1, 'data-pg': 'prev' }),
      h('span.pg-now', null, `Trang ${page[key]}/${pages}`),
      button('Sau ›', go(page[key] + 1), '', { disabled: page[key] >= pages, 'data-pg': 'next' }));
    return { items: list.slice(from, from + PAGE), bar };
  }

  let chosen = new Set();

  const reset = () => Object.assign(form, { personId: '', from: '', to: '', note: '', search: '', editing: '', type: 'PN' });

  Views.leave = function (root) {
    root.append(UI.kindNote('real', 'Báo nghỉ là ngày nghỉ thật. Được duyệt thì tính vào bảng công.'));
    const data = S.view;
    const role = S.user.role;
    const today = C.todayISO();
    const crewById = C.indexBy(data.crew);
    const boatName = (id) => data.boats.find((b) => b.id === id)?.name || '';
    const mine = (p) => C.isBoatCrew(p) && (role !== 'staff' || p.boatId === S.user.boatId);
    const canWrite = role !== 'manager';
    form.from = form.from || today;
    form.to = form.to || form.from;
    filter.month = filter.month || today.slice(0, 7);

    const layout = h('div.leave-layout');
    root.append(layout);

    if (canWrite) {
      const person = crewById[form.personId];
      const q = form.search.trim().toLocaleLowerCase('vi');
      const matches = data.crew.filter((p) => mine(p) && C.isWorking(p) && (!q || p.name.toLocaleLowerCase('vi').includes(q))).sort(C.byName);
      const results = h('div.picklist', { id: 'people' });
      const fill = () => {
        const s = form.search.trim().toLocaleLowerCase('vi');
        const list = data.crew.filter((p) => mine(p) && C.isWorking(p) && (!s || p.name.toLocaleLowerCase('vi').includes(s))).sort(C.byName);
        const show = role === 'staff' ? list : s ? list.slice(0, 8) : [];
        results.replaceChildren(...show.map((p) => button(h('span', null, p.name, h('small', null, `${C.primaryRole(p)} · ${boatName(p.boatId)}`)), () => {
          form.personId = p.id;
          form.search = '';
          App.render();
        }, 'pick', { 'data-person': p.id })));
        if (s && !show.length) results.replaceChildren(h('p.muted', null, 'Không tìm thấy.'));
      };
      const quick = (label, from, to) => button(label, () => {
        form.from = from;
        form.to = to;
        App.render();
      }, form.from === from && form.to === to ? 'on' : '');

      const card = h('section.card.leave-form', null, h('h2', null, form.editing ? 'Sửa lịch nghỉ' : 'Báo nghỉ'));
      if (person) {
        card.append(h('div.chosen', null, h('div', null, h('strong', null, person.name), h('small', null, `${C.primaryRole(person)} · ${boatName(person.boatId)}`)),
          button('Đổi người', () => { form.personId = ''; App.render(); }, 'ghost')));
      } else {
        fill();
        card.append(field(role === 'staff' ? 'Chọn thuyền viên tàu bạn' : 'Gõ tên thuyền viên', h('input', {
          type: 'search', 'data-k': 'leave.search', id: 'leaveSearch', value: form.search, placeholder: matches.length ? 'Tên…' : '', autocomplete: 'off',
          oninput: (e) => { form.search = e.target.value; fill(); },
          onkeydown: (e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              results.querySelector('button')?.click();
            }
          },
        })), results);
      }
      card.append(
        h('div.toolbar', null, quick('Hôm nay', today, today), quick('Ngày mai', C.addDays(today, 1), C.addDays(today, 1))),
        h('div.grid2.dates', null,
          field('Từ ngày', h('input', { type: 'date', id: 'leaveFrom', 'data-k': 'leave.from', value: form.from, onchange: (e) => { form.from = e.target.value; if (form.to < form.from) form.to = form.from; App.render(); } })),
          field('Đến ngày', h('input', { type: 'date', id: 'leaveTo', 'data-k': 'leave.to', value: form.to, min: form.from, onchange: (e) => { form.to = e.target.value; App.render(); } }))),
        field('Loại nghỉ', select({ id: 'leaveType', 'data-k': 'leave.type', onchange: (e) => (form.type = e.target.value) }, C.LEAVE_TYPES.map(([c, n]) => [c, `${n} (${c})`]), form.type)),
        field('Ghi chú', h('input', { 'data-k': 'leave.note', id: 'leaveNote', value: form.note, placeholder: 'Không bắt buộc', oninput: (e) => (form.note = e.target.value) })),
        button(role === 'staff' ? 'Gửi đăng ký nghỉ' : 'Lưu', () => submit(data, crewById), 'primary big', { id: 'leaveSave' }));
      if (form.editing) card.append(button('Huỷ sửa', () => { reset(); App.render(); }, 'ghost'));
      layout.append(card);
    }

    const right = h('div.leave-list');
    layout.append(right);
    const visible = data.leaves.filter((l) => crewById[l.personId] && mine(crewById[l.personId]));

    const pending = visible.filter((l) => l.status === 'pending').sort((a, b) => a.from.localeCompare(b.from));
    if (pending.length) {
      chosen = new Set([...chosen].filter((id) => pending.some((l) => l.id === id)));
      const box = h('section.card.pending', null, h('h2', null, `Chờ duyệt (${pending.length})`));
      if (App.canEdit()) {
        box.append(h('div.toolbar', null,
          button(pending.length > PAGE ? `Chọn tất cả ${pending.length}` : 'Chọn tất cả', () => { pending.forEach((l) => chosen.add(l.id)); App.render(); }),
          button(`Duyệt ${chosen.size || ''} đã chọn`, () => {
            const ids = [...chosen];
            chosen.clear();
            Store.change(ids.map((id) => ({ type: 'leave.decide', id, decision: 'approved' })));
          }, 'primary', { disabled: !chosen.size, id: 'approveMany' })));
      }
      const pp = paged(pending, 'pending');
      box.append(h('ul.rows', null, pp.items.map((l) => row(l, crewById, boatName, true))));
      if (pp.bar) box.append(pp.bar);
      right.append(box);
    }

    const [y, m] = filter.month.split('-').map(Number);
    const first = filter.month + '-01';
    const last = C.monthDays(filter.month).pop();
    const fq = filter.q.trim().toLocaleLowerCase('vi');
    const view = filter.view || (role === 'manager' ? 'cal' : 'list');
    const matchQ = (l) => !fq || crewById[l.personId].name.toLocaleLowerCase('vi').includes(fq);
    const setMonth = (ym) => {
      filter.month = ym || today.slice(0, 7);
      filter.day = '';
      page.month = 1;
      if (S.from && filter.month + '-01' < S.from && S.online) Store.sync(filter.month + '-01');
      App.render();
    };
    const toolbar = h('div.toolbar', null,
      h('div.seg', null, button('Lịch', () => { filter.view = 'cal'; App.render(); }, view === 'cal' ? 'primary' : '', { id: 'viewCal' }), button('Danh sách', () => { filter.view = 'list'; App.render(); }, view === 'list' ? 'primary' : '', { id: 'viewList' })),
      button('‹', () => setMonth(C.addDays(first, -1).slice(0, 7)), '', { 'aria-label': 'Tháng trước', id: 'monthPrev' }),
      h('input', { type: 'month', 'data-k': 'leave.month', 'aria-label': 'Tháng', value: filter.month, onchange: (e) => setMonth(e.target.value) }),
      button('›', () => setMonth(C.addDays(last, 1).slice(0, 7)), '', { 'aria-label': 'Tháng sau', id: 'monthNext' }),
      button('Hôm nay', () => { filter.month = today.slice(0, 7); filter.day = today; page.month = 1; App.render(); }, '', { id: 'goToday' }),
      h('input', { type: 'search', 'data-k': 'leave.q', placeholder: 'Tìm tên…', value: filter.q, onchange: (e) => { filter.q = e.target.value; page.month = 1; App.render(); } }));

    if (view === 'cal') {
      const approved = visible.filter((l) => l.status === 'approved' && matchQ(l));
      const onDay = (d) => approved.filter((l) => l.from <= d && d <= l.to);
      const day = filter.day && filter.day.slice(0, 7) === filter.month ? filter.day : (today.slice(0, 7) === filter.month ? today : first);
      const days = C.monthDays(filter.month);
      const lead = (new Date(first + 'T00:00:00Z').getUTCDay() + 6) % 7;
      const cells = [...Array(lead).fill(null), ...days];
      const grid = h('div.leave-cal', { role: 'grid' },
        ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((x, i) => h('div.cal-h', { class: i === 6 ? 'sun' : '' }, x)),
        cells.map((d) => {
          if (!d) return h('div.cal-empty');
          const n = new Set(onDay(d).map((l) => l.personId)).size;
          const cls = ['cal-day', n ? 'has' : '', d === today ? 'today' : '', d === day ? 'sel' : '', new Date(d + 'T00:00:00Z').getUTCDay() === 0 ? 'sun' : ''].filter(Boolean).join(' ');
          return h('button', { type: 'button', class: cls, 'data-day': d, 'aria-label': `${C.viDate(d)}: ${n} người nghỉ`, onclick: () => { filter.day = d; App.render(); } },
            h('span.cal-num', null, String(Number(d.slice(8)))), n ? h('span.cal-count', null, `${n} nghỉ`) : null);
        }));
      const people = new Map();
      for (const l of onDay(day)) (people.get(crewById[l.personId].boatId) || people.set(crewById[l.personId].boatId, []).get(crewById[l.personId].boatId)).push(l);
      const total = [...people.values()].reduce((n, a) => n + new Set(a.map((l) => l.personId)).size, 0);
      const pend = visible.filter((l) => l.status === 'pending' && matchQ(l) && l.from <= day && day <= l.to).length;
      const boats = data.boats.filter((b) => role !== 'staff' || b.id === S.user.boatId);
      const byBoat = boats.map((b) => {
        const list = people.get(b.id) || [];
        const names = [...new Map(list.map((l) => [l.personId, l])).values()].sort((a, b2) => C.byName(crewById[a.personId], crewById[b2.personId]));
        return h('li', { 'data-boat-leave': b.id, class: names.length ? 'has' : '' },
          h('div.bl-head', null, h('strong', null, b.name), h('span.bl-count', null, names.length ? `${names.length} người nghỉ` : 'Không có ai nghỉ')),
          names.length ? h('div.bl-names', null, names.map((l) => h('span.bl-chip', null, crewById[l.personId].name, h('small', null, `${l.type}${l.to !== l.from ? ' · đến ' + C.viDate(l.to).slice(0, 5) : ''}`)))) : null);
      });
      const orphan = [...people.keys()].filter((id) => !boats.some((b) => b.id === id));
      right.append(h('section.card.leave-calendar', null,
        h('h2', null, `Lịch nghỉ tháng ${m}/${y}`), toolbar,
        h('div.cal-banner', { id: 'calBanner' }, h('strong', null, `${C.weekday(day)}, ${C.viDate(day)}`), ': ', total ? `${total} nhân viên đang nghỉ` : 'không có ai nghỉ', fq ? h('span.muted', null, ` (lọc theo "${filter.q.trim()}")`) : null),
        grid,
        h('h3.cal-sub', null, `Theo tàu · ${C.viDate(day)}`),
        h('ul.boat-leave', { id: 'boatLeave' }, byBoat, orphan.length ? h('li', null, h('strong', null, 'Chưa phân tàu'), h('div.bl-names', null, orphan.flatMap((id) => people.get(id)).map((l) => h('span.bl-chip', null, crewById[l.personId].name, h('small', null, l.type))))) : null),
        pend ? h('p.muted', null, `Ngoài ra có ${pend} đơn chờ duyệt trùng ngày này (chưa tính là đang nghỉ).`) : null));
      return;
    }

    const rows = visible.filter((l) => l.status !== 'pending' && l.from <= last && l.to >= first && matchQ(l))
      .sort((a, b) => b.from.localeCompare(a.from));
    const mp = paged(rows, 'month');
    right.append(h('section.card', null, h('h2', null, `Lịch nghỉ tháng ${m}/${y}`, h('span.muted', null, ` (${rows.length})`)), toolbar,
      rows.length ? h('ul.rows', null, mp.items.map((l) => row(l, crewById, boatName, false))) : h('p.muted', null, 'Không có lịch nghỉ.'), mp.bar));
  };

  function row(l, crewById, boatName, isPending) {
    const p = crewById[l.personId];
    const role = S.user.role;
    const canEdit = role !== 'manager';
    const canDelete = App.canEdit() || (role === 'staff' && l.status !== 'approved');
    const waiting = S.outbox.some((o) => (o.id === l.id || o.record?.id === l.id) && (o.status === 'queued' || o.status === 'sending'));
    const tone = l.status === 'approved' ? 'ok' : l.status === 'rejected' ? 'bad' : 'warn';
    return h('li', { 'data-leave': l.id },
      isPending && App.canEdit() ? h('input', { type: 'checkbox', checked: chosen.has(l.id), 'aria-label': 'Chọn ' + p.name, onchange: (e) => { if (e.target.checked) chosen.add(l.id); else chosen.delete(l.id); App.render(); } }) : null,
      h('div.grow', null,
        h('strong', null, p.name), ' ', badge(C.STATUS[l.status], tone), waiting ? badge('Chờ gửi', '') : null,
        h('small', null, `${boatName(p.boatId)} · ${C.viDate(l.from)}${l.to !== l.from ? ' – ' + C.viDate(l.to) : ''} · ${(C.LEAVE_TYPES.find((t) => t[0] === l.type) || [l.type, l.type])[1]} (${l.type})${l.note ? ' · ' + l.note : ''}`),
        l.status === 'rejected' && l.reason ? h('small.bad', null, 'Lý do từ chối: ' + l.reason) : null),
      h('div.row-actions', null,
        isPending && App.canEdit() ? [
          button('Duyệt', () => Store.change({ type: 'leave.decide', id: l.id, decision: 'approved' }), 'primary', { 'data-approve': l.id }),
          button('Từ chối', () => reject(l, p), '', { 'data-reject': l.id }),
        ] : null,
        canEdit ? button('Sửa', () => {
          Object.assign(form, { personId: l.personId, from: l.from, to: l.to, type: l.type, note: l.note || '', editing: l.id });
          App.render();
          setTimeout(() => window.scrollTo(0, 0), 10);
        }, 'ghost') : null,
        canDelete ? button('Xoá', async () => {
          if (await confirmBox('Xoá lịch nghỉ', `Xoá lịch nghỉ của ${p.name} (${C.viDate(l.from)} – ${C.viDate(l.to)})?`, 'Xoá')) Store.change({ type: 'leave.delete', id: l.id });
        }, 'ghost danger') : null));
  }

  function reject(l, p) {
    const reason = h('input', { placeholder: 'Lý do (người đăng ký sẽ thấy)' });
    modal('Từ chối đơn của ' + p.name, field('Lý do', reason), (close) => [button('Huỷ', close), button('Từ chối', () => {
      close();
      Store.change({ type: 'leave.decide', id: l.id, decision: 'rejected', reason: reason.value });
    }, 'primary')]);
  }

  async function submit(data, crewById) {
    const p = crewById[form.personId];
    if (!p) return toast('Hãy chọn thuyền viên.', 'bad');
    const from = form.from;
    const to = form.to;
    if (!from || !to || to < from) return toast('Khoảng ngày chưa đúng.', 'bad');
    const overlap = data.leaves.find((l) => l.id !== form.editing && l.personId === p.id && l.status !== 'rejected' && l.from <= to && from <= l.to);
    if (overlap) return toast(`${p.name} đã có lịch nghỉ ${C.viDate(overlap.from)} – ${C.viDate(overlap.to)}. Hãy sửa lịch đó.`, 'bad');
    const staff = S.user.role === 'staff';
    const conflicts = data.trips.filter((t) => t.id >= from && t.id <= to && t.selected.some((bid) => (t.boats[bid]?.crew || []).some((c) => c.id === p.id))).map((t) => C.viDate(t.id));
    if (!staff && conflicts.length && !(await confirmBox('Đang có tên trong danh sách chạy tàu', `${p.name} được xếp đi tàu ngày ${conflicts.slice(0, 5).join(', ')}. Lưu lịch nghỉ sẽ bỏ tên khỏi danh sách các ngày đó.`, 'Lưu lịch nghỉ'))) return;
    const record = { id: form.editing || Store.newId('leave'), personId: p.id, from, to, type: form.type, note: form.note.trim() };
    reset();
    await Store.change({ type: 'leave.save', record });
    toast(staff ? 'Đã đăng ký, chờ Điều hành duyệt.' : 'Đã lưu lịch nghỉ.', 'ok');
  }
  Views.leave.prefs = { state: filter, keys: ['view'] };
})();
