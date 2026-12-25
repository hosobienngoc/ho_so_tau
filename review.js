/* Đối chiếu ảnh bằng/chứng chỉ: xem ảnh và sửa thông tin cạnh nhau; khoanh vùng trên ảnh để máy đọc lại đúng chỗ. */
(function () {
  'use strict';
  const { h, button, toast } = UI;
  const KEY = 'bn.ocrZones';
  const FIELDS = [
    ['type', 'Loại bằng / chứng chỉ', 'type', 'Ví dụ: M2, Thuyền trưởng hạng ba'],
    ['number', 'Số bằng', 'number', ''],
    ['firstIssued', 'Ngày cấp lần đầu', 'date', 'dd/mm/yyyy'],
    ['issued', 'Ngày cấp', 'date', 'dd/mm/yyyy'],
    ['expiry', 'Ngày hết hạn', 'date', 'dd/mm/yyyy'],
  ];

  const loadZones = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } };
  const saveZones = (z) => { try { localStorage.setItem(KEY, JSON.stringify(z)); } catch (e) { /* bỏ qua */ } };
  const zoneKey = (cert, side) => `${String(cert.type || 'chung').trim().toLowerCase().slice(0, 40)}|${side || ''}`;

  /* Cắt vùng (tỷ lệ 0–1) từ ảnh, phóng to nếu nhỏ để chữ dễ đọc, trả về { mimeType, base64 }. */
  function crop(img, z) {
    const sx = Math.max(0, Math.round(z.x * img.naturalWidth)), sy = Math.max(0, Math.round(z.y * img.naturalHeight));
    const sw = Math.max(8, Math.min(img.naturalWidth - sx, Math.round(z.w * img.naturalWidth)));
    const sh = Math.max(8, Math.min(img.naturalHeight - sy, Math.round(z.h * img.naturalHeight)));
    const scale = Math.min(3, Math.max(1, 160 / sh));
    const pad = 12;
    const cv = document.createElement('canvas');
    cv.width = Math.round(sw * scale) + pad * 2;
    cv.height = Math.round(sh * scale) + pad * 2;
    const g = cv.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, cv.width, cv.height);
    g.drawImage(img, sx, sy, sw, sh, pad, pad, Math.round(sw * scale), Math.round(sh * scale));
    return { mimeType: 'image/jpeg', base64: cv.toDataURL('image/jpeg', 0.92).split(',')[1] };
  }

  /* opts: { person, cert, image, label, res (kết quả image.get), edit, onChange } */
  function open(opts) {
    const { person, cert, image, edit, onChange } = opts;
    const side = image.side || '';
    let zoom = 1;
    let picking = '';
    const zones = () => (loadZones()[zoneKey(cert, side)] || {});
    const status = {};
    const img = h('img', { alt: opts.label, src: `data:${opts.res.mimeType};base64,${opts.res.base64}`, draggable: false });
    const wrap = h('div.rv-wrap', null, img);
    const stage = h('div.rv-stage', { id: 'rvStage' }, wrap);
    const fieldsBox = h('div.rv-fields', { id: 'rvFields' });
    const hint = h('p.muted', { id: 'rvHint' });

    const applyZoom = () => { img.style.width = `${Math.round(zoom * 100)}%`; drawZones(); };
    const rect = (z, cls, label) => {
      const el = h('div', { class: 'rv-box ' + cls }, label ? h('span', null, label) : null);
      Object.assign(el.style, { left: `${z.x * 100}%`, top: `${z.y * 100}%`, width: `${z.w * 100}%`, height: `${z.h * 100}%` });
      return el;
    };
    function drawZones() {
      wrap.querySelectorAll('.rv-box.saved').forEach((n) => n.remove());
      const zs = zones();
      for (const [k, label] of FIELDS.map((f) => [f[0], f[1]])) if (zs[k]) wrap.append(rect(zs[k], 'saved', label));
    }

    async function readRegion(key, z) {
      const f = FIELDS.find((x) => x[0] === key);
      status[key] = 'đang đọc…';
      drawFields();
      try {
        const c = crop(img, z);
        const res = await Store.call('image.region', { field: f[2], mimeType: c.mimeType, base64: c.base64 });
        status[key] = res.value ? `máy đọc: ${res.value}` : `không đọc được${res.text ? ' (thấy: ' + res.text.replace(/\s+/g, ' ').slice(0, 40) + ')' : ''} – hãy khoanh lại hoặc gõ tay`;
        if (res.value) { cert[key] = res.value; onChange(); }
      } catch (e) {
        status[key] = e.message;
      }
      drawFields();
    }

    // Khoanh vùng bằng chuột hoặc ngón tay.
    let drag = null;
    let live = null;
    const pos = (e) => { const r = wrap.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }; };
    wrap.addEventListener('pointerdown', (e) => {
      if (!picking) return;
      e.preventDefault();
      wrap.setPointerCapture(e.pointerId);
      drag = pos(e);
      live = rect({ x: drag.x, y: drag.y, w: 0, h: 0 }, 'live');
      wrap.append(live);
    });
    wrap.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const p = pos(e);
      const z = { x: Math.min(drag.x, p.x), y: Math.min(drag.y, p.y), w: Math.abs(p.x - drag.x), h: Math.abs(p.y - drag.y) };
      Object.assign(live.style, { left: `${z.x * 100}%`, top: `${z.y * 100}%`, width: `${z.w * 100}%`, height: `${z.h * 100}%` });
    });
    const finish = (e) => {
      if (!drag) return;
      const p = pos(e);
      const z = { x: Math.min(drag.x, p.x), y: Math.min(drag.y, p.y), w: Math.abs(p.x - drag.x), h: Math.abs(p.y - drag.y) };
      drag = null;
      live.remove();
      const key = picking;
      picking = '';
      hint.textContent = '';
      wrap.classList.remove('picking');
      if (z.w < 0.01 || z.h < 0.008) { hint.textContent = 'Vùng quá nhỏ, hãy khoanh lại.'; drawFields(); return; }
      const all = loadZones();
      all[zoneKey(cert, side)] = Object.assign(all[zoneKey(cert, side)] || {}, { [key]: z });
      saveZones(all);
      drawZones();
      readRegion(key, z);
    };
    wrap.addEventListener('pointerup', finish);
    wrap.addEventListener('pointercancel', () => { if (live) live.remove(); drag = null; picking = ''; wrap.classList.remove('picking'); drawFields(); });

    function pick(key) {
      picking = key;
      wrap.classList.add('picking');
      const f = FIELDS.find((x) => x[0] === key);
      hint.textContent = `Dùng ngón tay hoặc chuột khoanh quanh "${f[1]}" trên ảnh (chỉ khoanh phần giá trị, không khoanh nhãn).`;
      stage.scrollIntoView({ block: 'nearest' });
      drawFields();
    }

    async function readAll() {
      const zs = zones();
      const keys = FIELDS.map((f) => f[0]).filter((k) => zs[k]);
      if (!keys.length) { toast('Chưa có vùng nào được lưu cho loại bằng này. Hãy khoanh từng trường một lần.', 'bad'); return; }
      for (const k of keys) await readRegion(k, zs[k]);
    }
    async function rereadWhole() {
      hint.textContent = 'Đang đọc lại cả ảnh…';
      try {
        const res = await Store.call('image.reread', { personId: person.id, fileId: image.fileId });
        const o = res.ocr || {};
        const map = { type: o.certificateType, number: o.certificateNumber, firstIssued: o.firstIssueDate, issued: o.issueDate, expiry: o.expiryDate };
        let n = 0;
        for (const [k, v] of Object.entries(map)) if (v && !cert[k]) { cert[k] = v; n++; status[k] = `máy đọc: ${v}`; }
        if (n) onChange();
        hint.textContent = n ? `Đã điền ${n} ô còn trống. Ô đã có giá trị được giữ nguyên.` : 'Không có ô trống nào đọc thêm được. Hãy khoanh vùng từng trường.';
      } catch (e) {
        hint.textContent = e.message;
      }
      drawFields();
    }

    function drawFields() {
      const zs = zones();
      fieldsBox.replaceChildren(...FIELDS.map(([k, label, , ph]) => h('div.field', { 'data-rv': k },
        h('label', null, label),
        h('div.inline', null,
          h('input', { value: cert[k] || '', placeholder: ph, disabled: !edit, id: 'rv_' + k, inputmode: k === 'number' ? 'numeric' : undefined, oninput: (e) => { cert[k] = e.target.value; onChange(); } }),
          edit ? button(picking === k ? 'Đang chọn…' : (zs[k] ? '🎯 Khoanh lại' : '🎯 Khoanh vùng'), () => pick(k), picking === k ? 'primary' : '', { 'data-pick': k, title: 'Khoanh vùng chứa giá trị trên ảnh để máy đọc lại' }) : null),
        status[k] ? h('small.muted', { 'data-status': k }, status[k]) : null)));
    }

    const tools = h('div.rv-tools', null,
      button('−', () => { zoom = Math.max(0.5, zoom - 0.25); applyZoom(); }, 'ghost', { 'aria-label': 'Thu nhỏ' }),
      button('Vừa khung', () => { zoom = 1; applyZoom(); }, 'ghost'),
      button('+', () => { zoom = Math.min(4, zoom + 0.25); applyZoom(); }, 'ghost', { 'aria-label': 'Phóng to' }),
      button('⟳ Xoay', () => rotate(), 'ghost', { id: 'rvRotate' }));

    function rotate() {
      const cv = document.createElement('canvas');
      cv.width = img.naturalHeight;
      cv.height = img.naturalWidth;
      const g = cv.getContext('2d');
      g.translate(cv.width, 0);
      g.rotate(Math.PI / 2);
      g.drawImage(img, 0, 0);
      img.src = cv.toDataURL('image/jpeg', 0.92);
      // Vùng đã lưu theo ảnh cũ không còn đúng sau khi xoay.
      const all = loadZones();
      delete all[zoneKey(cert, side)];
      saveZones(all);
      drawZones();
    }

    const body = h('div.review', null,
      h('div.rv-left', null, tools, stage),
      h('div.rv-right', null,
        h('p.muted', null, 'Đối chiếu từng ô với ảnh. Sửa trực tiếp nếu sai, hoặc bấm "Khoanh vùng" rồi khoanh quanh giá trị trên ảnh để máy đọc lại đúng chỗ. Hồ sơ chỉ được lưu khi bạn bấm "Lưu hồ sơ".'),
        fieldsBox,
        edit ? h('div.rv-actions', null,
          button('Đọc lại cả ảnh', rereadWhole, '', { id: 'rvReread' }),
          button('Đọc theo vùng đã lưu', readAll, '', { id: 'rvReadZones' }),
          button('Quên vùng đã lưu', () => { const all = loadZones(); delete all[zoneKey(cert, side)]; saveZones(all); drawZones(); drawFields(); hint.textContent = 'Đã xoá vùng đã lưu của loại bằng này.'; }, 'ghost')) : null,
        hint,
        h('p.muted', null, 'Vùng khoanh được ghi nhớ theo loại bằng và mặt bằng, lưu trên thiết bị này.')));

    img.addEventListener('load', () => { applyZoom(); });
    drawFields();
    return UI.modal(`${person.name} · ${opts.label}`, body, (close) => [button('Xong', close, 'primary', { id: 'rvDone' })], { wide: true, onClose: () => opts.onClose && opts.onClose() });
  }

  self.Review = { open, crop };
})();
