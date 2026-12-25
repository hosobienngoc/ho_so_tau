/* Lịch nghỉ dự kiến: tàu đăng ký theo tháng, Điều hành duyệt. Tách riêng khỏi Báo nghỉ, không tính công. */
(function () {
  'use strict';
  const { h, button, field, toast, modal, confirmBox, badge, download } = UI;
  const C = Core;
  const S = Store.state;

  let month = '';
  let boatId = '';
  let openPerson = '';
  const TONE = { draft: '', submitted: 'warn', approved: 'ok', returned: 'bad' };
  const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const dow = (iso) => new Date(iso + 'T00:00:00Z').getUTCDay();
  const thisMonth = () => C.todayISO().slice(0, 7);
  const monthName = (m) => `tháng ${Number(m.slice(5))}/${m.slice(0, 4)}`;
  const shift = (m, n) => {
    const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)) - 1 + n, 1));
    return d.toISOString().slice(0, 7);
  };
  const idOf = (b, m) => `${b}_${m}`;
  const planOf = (b, m) => (S.view.plans || []).find((p) => p.id === idOf(b, m)) || null;
  const office = () => S.user.role !== 'staff';
  const canTick = (plan, m) => App.canEdit() || (S.user.role === 'staff' && m >= thisMonth() && plan?.status !== 'approved');
  const record = (b, m, days) => ({ id: idOf(b, m), boatId: b, month: m, days });

  function toggle(b, m, pid, day) {
    // Đọc lại bản mới nhất, để bấm nhanh nhiều ô không mất ô nào.
    const plan = planOf(b, m);
    if (!canTick(plan, m)) return;
    const days = C.clone(plan?.days || {});
    const set = new Set(days[pid] || []);
    if (!set.delete(day)) set.add(day);
    if (set.size) days[pid] = [...set].sort((x, y) => x - y);
    else delete days[pid];
    Store.change({ type: 'plan.save', record: record(b, m, days) });
  }

  async function decide(b, m, decision, note) {
    const ops = [];
    if (!planOf(b, m)) ops.push({ type: 'plan.save', record: record(b, m, {}) });
    ops.push({ type: 'plan.decide', id: idOf(b, m), decision, note: note || '' });
    for (const op of ops) await Store.change(op);
  }

  const gapText = (g) => `Ngày ${g.days.join(', ')}: không có ${g.label} (${g.people.join(', ')} cùng nghỉ)`;
  function missingText(g) {
    return g.id === 'cook'
      ? 'Chưa kiểm tra được bếp: vào Hồ sơ, chọn "Vị trí theo hợp đồng" là Bếp trưởng hoặc Bếp phó.'
      : `Tàu chưa có hồ sơ ${g.label}.`;
  }

  function askReturn(b, m, check, reopen) {
    const lines = [...check.gaps.map(gapText), ...check.over.map((x) => `${x.name}: đăng ký ${x.n} ngày, tối đa ${check.max}`)];
    const note = h('textarea', { id: 'planNote', rows: 6, placeholder: 'Nội dung phản hồi cho tàu' });
    note.value = lines.join('\n');
    modal(reopen ? 'Mở lại để tàu sửa' : 'Trả lại cho tàu', field('Tàu sẽ thấy nội dung này', note), (close) => [
      button('Huỷ', close),
      button('Gửi phản hồi', () => {
        if (!note.value.trim()) return toast('Hãy ghi nội dung cần tàu sửa.', 'bad');
        close();
        decide(b, m, 'returned', note.value.trim());
      }, 'primary', { id: 'planReturnSend' }),
    ]);
  }

  function statusBadge(plan) {
    const s = plan?.status || 'draft';
    const empty = !plan || (s === 'draft' && !Object.keys(plan.days || {}).length);
    return badge(empty ? 'Chưa đăng ký' : C.PLAN_STATUS[s], empty ? '' : TONE[s]);
  }

  /* Bảng người × ngày cho máy tính. */
  function grid(b, m, plan, check) {
    const days = C.monthDays(m);
    const people = C.planPeople(S.view, b, plan);
    const tick = canTick(plan, m);
    const gapDays = new Set(office() ? check.gaps.flatMap((g) => g.days) : []);
    const cls = (d, n) => [dow(d) === 0 ? 'sun' : '', gapDays.has(n) ? 'gap' : ''].join(' ').trim();
    const rows = people.map((p) => {
      const mine = new Set(plan?.days?.[p.id] || []);
      return h('tr', { 'data-person': p.id },
        h('th.name', null, h('strong', null, p.name), h('small', null, C.primaryRole(p) + (C.isCook(p) ? ' · Bếp' : '') + (p.boatId === b ? '' : ' · đã chuyển tàu'))),
        days.map((d) => {
          const n = Number(d.slice(8));
          return h('td', { class: cls(d, n) }, h('button', {
            type: 'button', class: mine.has(n) ? 'off' : '', 'data-k': `plan.${p.id}.${n}`, disabled: !tick,
            'aria-pressed': mine.has(n) ? 'true' : 'false', 'aria-label': `${p.name}, ngày ${n}`,
            onclick: () => toggle(b, m, p.id, n),
          }, mine.has(n) ? 'N' : ''));
        }),
        h('td.total', { class: mine.size > check.max ? 'over' : '' }, `${mine.size}/${check.max}`));
    });
    return h('div.scroll-x', null, h('table.plan', null,
      h('thead', null, h('tr', null, h('th.name', null, 'Thuyền viên'),
        days.map((d) => h('th', { class: cls(d, Number(d.slice(8))) }, Number(d.slice(8)), h('small', null, WD[dow(d)]))),
        h('th', null, 'Tổng'))),
      h('tbody', null, rows),
      h('tfoot', null, h('tr', null, h('th.name', null, 'Số người nghỉ'),
        days.map((d) => {
          const n = Number(d.slice(8));
          return h('td', { class: cls(d, n) }, people.filter((p) => (plan?.days?.[p.id] || []).includes(n)).length || '');
        }),
        h('td')))));
  }

  /* Điện thoại: mỗi người một thẻ, mở ra lịch tháng để chọn ngày. */
  function cards(b, m, plan, check) {
    const days = C.monthDays(m);
    const tick = canTick(plan, m);
    const lead = (dow(days[0]) + 6) % 7;
    return h('div.plan-cards', null, C.planPeople(S.view, b, plan).map((p) => {
      const mine = plan?.days?.[p.id] || [];
      const open = openPerson === p.id;
      return h('section.card.plan-person', { 'data-person': p.id, class: open ? 'open' : '' },
        h('button.plan-head', { type: 'button', 'data-k': 'planopen.' + p.id, 'aria-expanded': open ? 'true' : 'false', onclick: () => { openPerson = open ? '' : p.id; App.render(); } },
          h('span.grow', null, h('strong', null, p.name),
            h('small', null, C.primaryRole(p)),
            mine.length ? h('small.picked', null, 'Nghỉ ngày ' + mine.join(', ')) : null),
          h('b', { class: mine.length > check.max ? 'over' : mine.length ? 'has' : '' }, `${mine.length}/${check.max}`),
          h('span.chev', { 'aria-hidden': 'true' }, open ? '▲' : '▼')),
        open ? h('div.plan-month', null,
          ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((x) => h('span.wd', null, x)),
          Array.from({ length: lead }, () => h('span')),
          days.map((d) => {
            const n = Number(d.slice(8));
            return h('button', {
              type: 'button', class: mine.includes(n) ? 'off' : '', disabled: !tick, 'data-k': `plan.${p.id}.${n}`,
              'aria-pressed': mine.includes(n) ? 'true' : 'false', onclick: () => toggle(b, m, p.id, n),
            }, n);
          })) : null);
    }));
  }

  function actions(b, m, plan, check) {
    const status = plan?.status || 'draft';
    if (S.user.role === 'staff') {
      if (status === 'approved' || m < thisMonth()) return null;
      return h('div.actions.sticky', null, button(status === 'submitted' ? 'Đã gửi Điều hành ✓' : status === 'returned' ? 'Gửi lại Điều hành' : 'Gửi Điều hành', async () => {
        const n = Object.keys(planOf(b, m)?.days || {}).length;
        const ok = await confirmBox('Gửi lịch nghỉ dự kiến', n ? `Gửi lịch ${monthName(m)}: ${n} người có đăng ký nghỉ.` : `Gửi lịch ${monthName(m)} với KHÔNG ai đăng ký nghỉ?`, 'Gửi');
        if (ok) await decide(b, m, 'submitted');
      }, 'primary', { id: 'planSubmit', disabled: status === 'submitted' }));
    }
    if (!App.canEdit()) return null;
    const filled = Object.keys(plan?.days || {}).length > 0;
    if (status === 'approved') return h('div.actions', null, button('Mở lại để tàu sửa', () => askReturn(b, m, check, true), '', { id: 'planReturn' }));
    if (status !== 'submitted' && !filled) return null;
    return h('div.actions', null,
      status === 'submitted' ? button('Trả lại cho tàu', () => askReturn(b, m, check, false), '', { id: 'planReturn' }) : null,
      button('Duyệt', async () => {
        if ((check.gaps.length || check.over.length) && !(await confirmBox('Duyệt lịch nghỉ dự kiến', 'Bảng này còn cảnh báo. Vẫn duyệt?', 'Vẫn duyệt'))) return;
        await decide(b, m, 'approved', '');
      }, 'primary', { id: 'planApprove' }));
  }

  function boatSection(root, b, m) {
    const boat = S.view.boats.find((x) => x.id === b);
    const check = C.planCheck(S.view, b, m);
    const plan = check.plan;
    const status = plan?.status || 'draft';
    const staff = S.user.role === 'staff';
    const info = status === 'submitted' ? (staff ? 'Đã gửi, chờ Điều hành duyệt. Vẫn sửa được.' : 'Tàu đã gửi, chờ duyệt.')
      : status === 'approved' ? (staff ? 'Đã duyệt. Muốn đổi thì báo Điều hành mở lại.' : 'Đã duyệt.')
        : status === 'returned' ? (staff ? 'Sửa theo phản hồi rồi gửi lại.' : 'Đã trả lại, chờ tàu sửa.')
          : staff ? 'Bấm vào tên để chọn ngày, xong bấm Gửi Điều hành.' : 'Tàu chưa gửi.';
    root.append(h('section.card', { id: 'planHead' },
      h('div.card-head', null, h('h2', null, `${boat?.name || ''} · ${monthName(m)}`), statusBadge(plan)),
      h('p.plan-info', null, info),
      h('small', null, `Tối đa ${check.max} ngày/người. Khi nghỉ thật vẫn phải Báo nghỉ.`),
      plan?.note && status !== 'draft' ? h('p.note.warn.pre', { id: 'planFeedback' }, 'Điều hành phản hồi:\n' + plan.note) : null));
    if (office()) {
      const items = [...check.gaps.map((g) => h('li.bad', null, gapText(g))),
        ...check.over.map((x) => h('li.bad', null, `${x.name}: đăng ký ${x.n} ngày, tối đa ${check.max}`)),
        ...check.missing.map((g) => h('li.muted', null, missingText(g)))];
      const serious = check.gaps.length + check.over.length;
      // Bảng chưa có gì thì không cần khen "không thiếu vị trí".
      const filled = Object.keys(plan?.days || {}).length > 0;
      if (items.length || filled) root.append(h('section.card.plan-warn', { id: 'planWarnings', class: serious ? 'alert' : '' },
        serious ? h('h3', null, `Cảnh báo (${serious})`) : null,
        items.length ? h('ul.issues-list', null, items) : h('p.note.ok', null, 'Không thiếu vị trí, không ai vượt số ngày.')));
    }
    if (!C.planPeople(S.view, b, plan).length) return root.append(h('p.note', null, S.syncing ? 'Đang tải dữ liệu…' : 'Tàu chưa có thuyền viên.'));
    root.append(matchMedia('(max-width: 700px)').matches ? cards(b, m, plan, check) : grid(b, m, plan, check));
    const bar = actions(b, m, plan, check);
    if (bar) root.append(bar);
  }

  function overview(m) {
    return h('div.plan-boats', { id: 'planOverview' }, S.view.boats.map((b) => {
      const check = C.planCheck(S.view, b.id, m);
      const gap = new Set(check.gaps.flatMap((g) => g.days)).size;
      const issues = [gap ? `${gap} ngày thiếu vị trí` : '', check.over.length ? `${check.over.length} người vượt ngày` : ''].filter(Boolean).join(' · ');
      return h('button.plan-boat', {
        type: 'button', 'data-boat': b.id, class: b.id === boatId ? 'on' : '', 'aria-pressed': b.id === boatId ? 'true' : 'false',
        onclick: () => {
          boatId = b.id;
          openPerson = '';
          App.render();
          // Điện thoại: đưa bảng của tàu vừa chọn lên trước mắt.
          if (matchMedia('(max-width: 700px)').matches) setTimeout(() => document.getElementById('planHead')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 50);
        },
      }, h('strong', null, b.name), statusBadge(check.plan), issues ? h('small.bad', null, issues) : null);
    }));
  }

  Views.plan = function (root) {
    if (!month) month = thisMonth();
    const go = (m) => {
      if (!/^\d{4}-\d{2}$/.test(m)) return;
      month = m;
      openPerson = '';
      if (S.from && m + '-01' < S.from && S.online) Store.sync(m + '-01');
      App.render();
    };
    const max = C.planMax(S.view, month);
    root.append(h('div.plan-bar', null,
      h('h2', null, 'Lịch nghỉ dự kiến'),
      h('div.plan-nav', null,
        button('‹', () => go(shift(month, -1)), '', { 'aria-label': 'Tháng trước' }),
        h('input', { type: 'month', value: month, 'data-k': 'plan.month', 'aria-label': 'Tháng', onchange: (e) => go(e.target.value) }),
        button('›', () => go(shift(month, 1)), '', { 'aria-label': 'Tháng sau' })),
      office() ? h('div.plan-tools', null,
        App.canEdit() ? h('label.inline', null, 'Tối đa', h('input.num', {
          type: 'number', min: 0, max: 31, value: max, inputmode: 'numeric', 'data-k': 'plan.max', 'aria-label': 'Số ngày nghỉ tối đa mỗi người',
          onchange: (e) => {
            const n = Number(e.target.value);
            if (e.target.value === '' || !(n >= 0 && n <= 31 && n % 1 === 0)) return toast('Nhập số ngày từ 0 đến 31.', 'bad');
            Store.change({ type: 'plan.max', month, value: n });
          },
        }), 'ngày/người') : h('span'),
        button('Xuất Excel', async () => download(await Excel.plan(S.view, month), `LichNghiDuKien_${month}.xlsx`), '', { id: 'planExcel' })) : null));

    root.append(UI.kindNote('plan', 'Kế hoạch đầu tháng. Không tính công; khi nghỉ thật vẫn phải Báo nghỉ.'));
    if (S.from && month + '-01' < S.from) root.append(h('p.note.warn', null, 'Tháng này chưa được tải. Kết nối mạng rồi chọn lại.'));
    if (S.lastSync && !S.base.plans) root.append(h('p.note.bad', { id: 'planOld' }, 'Máy chủ Apps Script chưa được cập nhật lên bản 1.6 nên chưa lưu được lịch này. Quản trị cần cập nhật máy chủ.'));
    if (office()) {
      if (!S.view.boats.some((b) => b.id === boatId)) boatId = S.view.boats[0]?.id || '';
      root.append(overview(month));
    } else boatId = S.user.boatId;
    if (!boatId || !S.view.boats.some((b) => b.id === boatId)) return root.append(h('p.note.warn', null, S.syncing ? 'Đang tải dữ liệu…' : 'Tài khoản chưa được chỉ định tàu.'));
    boatSection(root, boatId, month);
  };

  /* Cho trang Tổng quan. */
  self.Plan = {
    open(b, m) {
      month = m || thisMonth();
      if (b) boatId = b;
      App.go('plan');
    },
    waiting: () => (S.view.plans || []).filter((p) => p.status === 'submitted' && p.month >= thisMonth()).sort((a, b) => a.month.localeCompare(b.month)),
  };
})();
