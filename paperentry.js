/*
 * Nhập công từ bảng chấm công giấy (chỉ quản trị).
 * Ảnh bảng giấy chỉ để xem trên máy này (không tải lên máy chủ). Người nhập đối chiếu ảnh với bảng bên dưới,
 * bảng được điền sẵn theo công hiện có của hệ thống; chỉ những ô khác đi mới được ghi lại thành "sửa tay".
 */
(function () {
  'use strict';
  const { h, select, button, toast, modal, confirmBox } = UI;
  const C = Core;
  const S = Store.state;

  /* Ký hiệu trên bảng giấy (theo "Tiêu chí chấm công") và mã tương ứng trong hệ thống. */
  const PALETTE = [
    ['NĐ', 'NĐ', 'Đi ngủ đêm'],
    ['TV', 'V1/2', 'Đi vịnh 1/2 chuyến trong ngày'],
    ['X', 'X', 'Tàu đỗ'],
    ['Sc', 'SC', 'Tàu đỗ để sửa chữa'],
    ['LĐ', 'LĐ', 'Tàu lên đà'],
    ['BA', 'BA', 'Tàu đi tránh bão'],
    ['H', 'H', 'Công ty cử đi học, họp'],
    ['KP', 'KP', 'Nghỉ không phép'],
    ['TS', 'TS', 'Nghỉ thai sản'],
    ['P', 'P', 'Nghỉ phép định kỳ trong tháng'],
    ['Ô', 'Ô', 'Nghỉ ốm'],
    ['RC', 'R', 'Nghỉ việc riêng có lương'],
    ['RO', 'RO', 'Nghỉ việc riêng không lương'],
    ['-', '-', 'Không xác định (không đọc được trên giấy): không ghi vào hệ thống, giữ nguyên công hiện có'],
  ];
  /* Phím tắt khi đang chọn một ô. */
  const KEYS = { n: 'NĐ', v: 'TV', x: 'X', s: 'Sc', l: 'LĐ', b: 'BA', h: 'H', k: 'KP', t: 'TS', p: 'P', o: 'Ô', r: 'RC', e: 'RO', '-': '-' };
  const DOW = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const HEIGHTS = [22, 32, 44, 58];

  const UNK = '-'; // không xác định: chỉ để đánh dấu khi đối chiếu, không ghi vào hệ thống và không tính công
  const kindOf = (code) => (code === UNK ? 'unk' : Views.attendance && Views.attendance.kind ? Views.attendance.kind(code) : '');
  const isChg = (c) => c.on && c.val !== c.init && c.val !== UNK;

  function open(opts) {
    if (!S.user || S.user.role !== 'admin') return;
    const st = { month: (opts && opts.month) || C.todayISO().slice(0, 7), boat: (opts && opts.boat) || '', brush: '', zoom: 1, rot: 0, hIdx: 1 };
    let rows = [];
    let cells = new Map();
    let focusId = '';
    let painting = false;
    let source = '';

    const boats = S.view.boats;
    if (!st.boat && boats.length) st.boat = boats[0].id;

    /* ---------- ảnh ---------- */
    const img = h('img', { alt: 'Bảng chấm công giấy', draggable: false });
    img.hidden = true;
    const stage = h('div.pe-stage', { id: 'peStage' }, h('p.muted.pe-empty', { id: 'peEmpty' }, 'Chọn ảnh bảng chấm công giấy để đối chiếu. Ảnh chỉ xem trên máy này, không lưu lên hệ thống.'), img);
    const applyStage = () => {
      stage.style.height = `${HEIGHTS[st.hIdx]}vh`;
      img.style.width = `${Math.round(st.zoom * 100)}%`;
      // Ảnh và bảng cùng nằm gọn trong màn hình: bảng cuộn riêng bên dưới ảnh, hàng ngày tháng luôn thấy.
      gridBox.style.maxHeight = `max(200px, calc(${100 - HEIGHTS[st.hIdx]}vh - 330px))`;
    };
    const fileInput = h('input', { type: 'file', accept: UI.IMAGE_ACCEPT, hidden: true, id: 'peFile', onchange: async (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      try {
        const pic = await UI.readImage(f, 2600);
        source = `data:${pic.mimeType};base64,${pic.base64}`;
        st.rot = 0;
        img.src = source;
        img.hidden = false;
        stage.querySelector('.pe-empty').hidden = true;
        st.zoom = 1;
        applyStage();
      } catch (err) {
        toast(err.message, 'bad');
      }
    } });
    /* Xoay thật ảnh (không chỉ xoay bằng CSS) để khung cuộn đúng kích thước. */
    function rotate(dir) {
      if (!source) return;
      const im = new Image();
      im.onload = () => {
        const cv = document.createElement('canvas');
        cv.width = im.naturalHeight;
        cv.height = im.naturalWidth;
        const g = cv.getContext('2d');
        g.translate(cv.width / 2, cv.height / 2);
        g.rotate((dir * Math.PI) / 2);
        g.drawImage(im, -im.naturalWidth / 2, -im.naturalHeight / 2);
        source = cv.toDataURL('image/jpeg', 0.9);
        img.src = source;
      };
      im.src = source;
    }
    let pan = null;
    stage.addEventListener('pointerdown', (e) => {
      if (e.target !== img) return;
      pan = { x: e.clientX, y: e.clientY, l: stage.scrollLeft, t: stage.scrollTop };
      stage.setPointerCapture(e.pointerId);
    });
    stage.addEventListener('pointermove', (e) => {
      if (!pan) return;
      stage.scrollLeft = pan.l - (e.clientX - pan.x);
      stage.scrollTop = pan.t - (e.clientY - pan.y);
    });
    const endPan = () => { pan = null; };
    stage.addEventListener('pointerup', endPan);
    stage.addEventListener('pointercancel', endPan);

    const photoBar = h('div.toolbar.pe-photobar', null,
      button('📷 Chọn ảnh bảng giấy', () => fileInput.click(), 'primary', { id: 'pePick' }), fileInput,
      button('−', () => { st.zoom = Math.max(0.3, st.zoom / 1.25); applyStage(); }, '', { 'aria-label': 'Thu nhỏ' }),
      button('Vừa khung', () => { st.zoom = 1; applyStage(); }),
      button('+', () => { st.zoom = Math.min(5, st.zoom * 1.25); applyStage(); }, '', { 'aria-label': 'Phóng to' }),
      button('⟲', () => rotate(-1), '', { 'aria-label': 'Xoay trái', id: 'peRotL' }),
      button('⟳', () => rotate(1), '', { 'aria-label': 'Xoay phải', id: 'peRotR' }),
      button('Ảnh thấp hơn', () => { st.hIdx = Math.max(0, st.hIdx - 1); applyStage(); }, 'ghost'),
      button('Ảnh cao hơn', () => { st.hIdx = Math.min(HEIGHTS.length - 1, st.hIdx + 1); applyStage(); }, 'ghost'));

    /* ---------- bảng ---------- */
    const brushBar = h('div.pe-brushes', { id: 'peBrushes' });
    const summary = h('p.pe-summary', { id: 'peSummary' });
    /* Bảng giấy phần lớn là một mã (thường NĐ): điền các ô còn trống bằng cọ rồi chỉ sửa các ô khác. */
    const fillEmpty = button('Điền các ô trống bằng cọ đang chọn', () => {
      if (!st.brush || st.brush === 'AUTO') return toast('Chọn một cọ (ví dụ NĐ) trước.', 'warn');
      let n = 0;
      cells.forEach((c) => { if (c.on && !c.val) { setVal(c.id, st.brush); n++; } });
      toast(n ? `Đã điền ${n} ô trống. Bây giờ chỉ cần sửa các ô khác trên giấy.` : 'Không còn ô trống.', n ? 'ok' : 'warn');
    }, '', { id: 'peFillEmpty' });
    const gridBox = h('div.scroll-x.pe-grid', { id: 'peGrid' });
    const setBrush = (code) => {
      st.brush = st.brush === code ? '' : code;
      drawBrushes();
      const t = gridBox.querySelector('table');
      if (t) t.style.touchAction = st.brush ? 'none' : '';
    };
    function drawBrushes() {
      brushBar.replaceChildren(
        h('span.muted', null, 'Cọ:'),
        ...PALETTE.map(([code, paper, name]) => h('button', { type: 'button', class: 'pe-brush' + (st.brush === code ? ' on' : ''), title: name, 'data-brush': code, onclick: () => setBrush(code) },
          h('b.code', { class: kindOf(code) }, paper))),
        h('button', { type: 'button', class: 'pe-brush auto' + (st.brush === 'AUTO' ? ' on' : ''), 'data-brush': 'AUTO', title: 'Trả ô về công hệ thống tự tính', onclick: () => setBrush('AUTO') }, 'Tự tính'));
    }

    function build() {
      const index = C.attendanceIndex(S.view);
      const auto = Object.assign({}, index, { adjust: Object.create(null) });
      const keys = C.monthDays(st.month);
      const sheet = C.sheetPeople(S.view, st.month, st.boat, keys, index);
      const people = C.sortPeople(sheet.rows, S.view.boats);
      rows = people.map((p) => ({
        p, paper: '',
        cells: keys.map((date) => {
          const own = sheet.boatOf(p, date) === st.boat;
          const on = C.employedOn(p, date) && own;
          const init = on ? C.attendanceCode(index, date, p) : '';
          return { id: `${date}|${p.id}`, date, p, on, ext: C.employedOn(p, date) && !own ? sheet.boatOf(p, date) : '', init, auto: on ? C.attendanceCode(auto, date, p) : '', val: init };
        }),
      }));
      cells = new Map();
      rows.forEach((r) => r.cells.forEach((c) => cells.set(c.id, c)));
      drawGrid(keys, index);
      drawAdd();
    }

    const rowTotals = (r) => C.attTotals(r.cells.filter((c) => c.on && c.val && c.val !== UNK).map((c) => c.val));
    function updateRow(r) {
      const t = rowTotals(r);
      const el = gridBox.querySelector(`[data-row="${CSS.escape(r.p.id)}"]`);
      if (!el) return;
      el.querySelector('.pe-work').textContent = C.fmtCong(t.work);
      el.querySelector('.pe-leave').textContent = String(t.leave);
      const chk = el.querySelector('.pe-check');
      const typed = r.paper === '' ? null : Number(r.paper);
      chk.className = 'pe-check';
      if (typed === null || Number.isNaN(typed)) chk.textContent = '';
      else if (typed === t.work) { chk.textContent = '✓ khớp'; chk.classList.add('ok'); }
      else { chk.textContent = `⚠ lệch ${t.work - typed > 0 ? '+' : ''}${t.work - typed}`; chk.classList.add('bad'); }
    }
    function updateSummary() {
      const changed = [...cells.values()].filter(isChg).length;
      const unk = [...cells.values()].filter((c) => c.on && c.val === UNK).length;
      const off = rows.filter((r) => { const t = Number(r.paper); return r.paper !== '' && t !== rowTotals(r).work; }).length;
      summary.replaceChildren(`Đã đổi ${changed} ô so với hệ thống`, unk ? h('span.muted', null, ` · ${unk} ô không xác định (-), giữ nguyên công hiện có`) : '', off ? h('span.bad', null, ` · ${off} người lệch với "Ngày công" trên giấy`) : '');
      const save = document.getElementById('peSave');
      if (save) save.disabled = !changed;
    }
    function paintCell(c) {
      const td = gridBox.querySelector(`[data-cell="${CSS.escape(c.id)}"]`);
      if (!td) return;
      td.replaceChildren(c.val ? h('b.code', { class: kindOf(c.val) }, c.val) : '');
      td.classList.toggle('chg', isChg(c));
    }
    function setVal(id, code) {
      const c = cells.get(id);
      if (!c || !c.on) return;
      const v = code === 'AUTO' ? c.auto : code;
      if (c.val === v) return;
      c.val = v;
      paintCell(c);
      updateRow(rows.find((r) => r.p.id === c.p.id));
      updateSummary();
    }
    const brushCode = () => st.brush;
    const focusCell = (id) => {
      focusId = id;
      const td = gridBox.querySelector(`[data-cell="${CSS.escape(id)}"]`);
      if (td) td.focus({ preventScroll: false });
    };

    function drawGrid(keys, index) {
      if (!rows.length) {
        gridBox.replaceChildren(h('p.note', null, 'Tàu này chưa có thuyền viên đang làm trong tháng đã chọn.'));
        updateSummary();
        return;
      }
      const head = h('tr', null, h('th.pe-name', null, 'Họ và tên'),
        keys.map((k) => {
          const d = new Date(k + 'T00:00:00Z');
          return h('th.pe-day', { class: [0, 6].includes(d.getUTCDay()) ? 'we' : '', title: 'Có cọ đang chọn: bấm để điền cả cột', onclick: () => {
            if (!st.brush) return;
            rows.forEach((r) => setVal(`${k}|${r.p.id}`, st.brush));
          } }, h('span', null, String(Number(k.slice(8)))), h('small', null, DOW[d.getUTCDay()]));
        }),
        h('th', null, 'Công'), h('th', null, 'Nghỉ'), h('th', null, 'Công trên giấy'), h('th', null, 'Đối chiếu'));
      const body = rows.map((r) => h('tr', { 'data-row': r.p.id },
        h('th.pe-name', { title: 'Có cọ đang chọn: bấm để điền cả hàng', onclick: () => {
          if (!st.brush) return;
          r.cells.forEach((c) => setVal(c.id, st.brush));
        } }, r.p.name, h('small', null, C.primaryRole(r.p) + (r.p.boatId !== st.boat ? ' · hiện ở ' + ((S.view.boats.find((b) => b.id === r.p.boatId) || {}).name || 'tàu khác') : ''))),
        r.cells.map((c) => h('td.pe-cell', { 'data-cell': c.id, tabindex: c.on ? (c.id === focusId ? 0 : -1) : null, class: (c.on ? '' : 'gone') + (isChg(c) ? ' chg' : '') },
          c.val ? h('b.code', { class: kindOf(c.val) }, c.val) : c.ext ? h('small.pe-ext', { title: 'Tàu ngoài: ' + ((S.view.boats.find((b) => b.id === c.ext) || {}).name || '') }, '→' + (((S.view.boats.find((b) => b.id === c.ext) || {}).name || '?').match(/\d+\s*$/) || ['?'])[0].trim()) : '')),
        h('td.pe-work', null, '0'), h('td.pe-leave', null, '0'),
        h('td', null, h('input', { type: 'number', min: '0', max: '31', step: 'any', class: 'pe-paper', 'aria-label': `Công trên giấy của ${r.p.name}`, oninput: (e) => { r.paper = e.target.value; updateRow(r); updateSummary(); } })),
        h('td.pe-check')));
      const table = h('table.pe-table', { id: 'peTable' }, h('thead', null, head), h('tbody', null, body));
      table.addEventListener('pointerdown', (e) => {
        const td = e.target.closest('td[data-cell]');
        if (!td) return;
        if (st.brush) {
          painting = true;
          setVal(td.dataset.cell, brushCode());
          e.preventDefault();
        }
        focusId = td.dataset.cell;
      });
      table.addEventListener('pointermove', (e) => {
        if (!painting || !st.brush) return;
        const el = document.elementFromPoint(e.clientX, e.clientY);
        const td = el && el.closest && el.closest('td[data-cell]');
        if (td) setVal(td.dataset.cell, brushCode());
      });
      table.addEventListener('keydown', (e) => {
        const td = e.target.closest && e.target.closest('td[data-cell]');
        if (!td || e.ctrlKey || e.metaKey || e.altKey) return;
        const ri = rows.findIndex((r) => r.cells.some((c) => c.id === td.dataset.cell));
        const row = rows[ri];
        const col = row.cells.findIndex((c) => c.id === td.dataset.cell);
        const go = (dr, dc) => {
          let r2 = ri + dr;
          let c2 = col + dc;
          while (rows[r2] && rows[r2].cells[c2] && !rows[r2].cells[c2].on) c2 += dc || 1; // bỏ qua ô ngoài thời gian làm việc
          if (rows[r2] && rows[r2].cells[c2]) focusCell(rows[r2].cells[c2].id);
          e.preventDefault();
        };
        if (e.key === 'ArrowRight') return go(0, 1);
        if (e.key === 'ArrowLeft') return go(0, -1);
        if (e.key === 'ArrowDown') return go(1, 0);
        if (e.key === 'ArrowUp') return go(-1, 0);
        if (e.key === 'Delete' || e.key === 'Backspace') {
          setVal(td.dataset.cell, 'AUTO');
          e.preventDefault();
          return;
        }
        const code = KEYS[String(e.key).toLowerCase()];
        if (code) {
          setVal(td.dataset.cell, code);
          e.preventDefault();
          if (row.cells[col + 1] && row.cells[col + 1].on) focusCell(row.cells[col + 1].id);
        }
      });
      gridBox.replaceChildren(table);
      table.style.touchAction = st.brush ? 'none' : '';
      rows.forEach(updateRow);
      updateSummary();
    }
    const stopPaint = () => { painting = false; };
    document.addEventListener('pointerup', stopPaint);
    document.addEventListener('pointercancel', stopPaint);

    /* ---------- chọn tàu, tháng ---------- */
    async function reload() {
      const first = st.month + '-01';
      if (S.online && S.from && first < S.from) {
        try { await Store.sync(first); } catch (e) { /* dùng dữ liệu đang có */ }
      }
      build();
    }
    const boatSel = select({ id: 'peBoat', 'aria-label': 'Tàu', onchange: (e) => { st.boat = e.target.value; reload(); } }, boats.map((b) => [b.id, b.name]), st.boat);
    const monthIn = h('input', { type: 'month', id: 'peMonth', 'aria-label': 'Tháng', value: st.month, onchange: (e) => { if (e.target.value) { st.month = e.target.value; reload(); } } });

    /* Nhân sự của bảng: thêm người từ tàu khác, bỏ người không còn thuộc bảng (dùng chung với Bảng công). */
    const addBox = h('div.toolbar.pe-add', { id: 'peAddBox' });
    function drawAdd() {
      addBox.replaceChildren(button('👥 Thay đổi nhân sự của bảng', () => Views.attendance.sheetDialog(st.month, st.boat, build), '', { id: 'peSheet' }),
        h('span.muted', null, 'Thêm người từ tàu khác hoặc bỏ người không còn thuộc bảng tháng này.'));
    }

    const help = h('p.muted.pe-help', null, 'Mẹo: chụp bảng giấy thẳng từ trên xuống, đủ sáng, giấy phẳng thì ảnh rõ hơn. Cách nhập: chọn cọ phổ biến nhất (thường NĐ), bấm "Điền các ô trống", rồi chỉ sửa các ô khác trên giấy. Hoặc chọn một "cọ" rồi bấm hoặc rê chuột lên các ô (bấm tiêu đề ngày hoặc tên để điền cả cột, cả hàng). Hoặc bấm một ô rồi gõ phím: ',
      h('b', null, 'N'), '=NĐ · ', h('b', null, 'V'), '=V1/2 · ', h('b', null, 'X'), ' · ', h('b', null, 'S'), '=SC · ', h('b', null, 'L'), '=LĐ · ', h('b', null, 'B'), '=BA · ', h('b', null, 'H'), ' · ',
      h('b', null, 'K'), '=KP · ', h('b', null, 'T'), '=TS · ', h('b', null, 'P'), ' · ', h('b', null, 'O'), '=Ô · ', h('b', null, 'R'), ' · ', h('b', null, 'E'), '=RO · Delete=tự tính. Nhập "Công trên giấy" để hệ thống báo ô nào đếm lệch.');

    const body = h('div.paper-entry', null,
      h('div.pe-top', null,
        h('div.toolbar', null, h('label', null, 'Tàu ', boatSel), h('label', null, 'Tháng ', monthIn)),
        photoBar, stage),
      h('div.pe-tools', null, brushBar, fillEmpty, summary),
      addBox,
      gridBox, help);
    drawBrushes();
    applyStage();

    modal('Nhập công từ bảng chấm công giấy', body, (close) => [
      button('Đóng', async () => {
        const changed = [...cells.values()].some(isChg);
        if (changed && !(await confirmBox('Đóng không lưu?', 'Các ô đã sửa chưa được ghi vào hệ thống.', 'Đóng, bỏ thay đổi'))) return;
        document.removeEventListener('pointerup', stopPaint);
        document.removeEventListener('pointercancel', stopPaint);
        close();
      }),
      button('Ghi vào bảng công', async () => {
        const index = C.attendanceIndex(S.view);
        const ops = [];
        let blocked = 0;
        let unknown = 0;
        for (const c of cells.values()) {
          if (c.on && c.val === UNK) { unknown++; continue; }
          if (!c.on || c.val === c.init) continue;
          if (c.val === c.auto) {
            if (index.adjust[c.id]) ops.push({ type: 'adjust.set', date: c.date, personId: c.p.id, code: '', reason: '' });
            continue;
          }
          if (!c.val) continue;
          if (C.LEAVE_ATT_CODES.includes(c.val) && index.assigned[c.date] && index.assigned[c.date][c.p.id]) {
            blocked++;
            continue;
          }
          ops.push({ type: 'adjust.set', date: c.date, personId: c.p.id, code: c.val, reason: 'Nhập từ bảng chấm công giấy' });
        }
        if (!ops.length) return toast(blocked ? `${blocked} ô bị bỏ qua vì người đó đang có tên trong danh sách chạy tàu.` : 'Chưa có thay đổi nào để ghi.', 'warn');
        const boat = (boats.find((b) => b.id === st.boat) || {}).name || '';
        if (!(await confirmBox('Ghi vào bảng công', `Ghi ${ops.length} ô công của ${boat}, tháng ${st.month.slice(5)}/${st.month.slice(0, 4)}? Các ô này sẽ hiện là "sửa tay" trong Bảng công; bấm "Tự tính lại" ở ô đó để trả về tự tính.${blocked ? ` ${blocked} ô nghỉ sẽ bị bỏ qua vì người đó đang có tên trong danh sách chạy tàu.` : ''}${unknown ? ` ${unknown} ô đánh dấu không xác định (-) được giữ nguyên.` : ''}`, 'Ghi'))) return;
        document.removeEventListener('pointerup', stopPaint);
        document.removeEventListener('pointercancel', stopPaint);
        close();
        await Store.change(ops);
        toast(`Đã ghi ${ops.length} ô công.`, 'ok');
      }, 'primary', { id: 'peSave', disabled: true }),
    ], { wide: true });
    reload();
  }

  self.PaperEntry = { open };
})();
