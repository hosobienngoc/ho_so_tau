/* Tiện ích dựng giao diện. Không dùng innerHTML với dữ liệu người dùng. */
(function () {
  'use strict';
  function h(tag, attrs, ...children) {
    const [name, ...classes] = tag.split('.');
    const el = document.createElement(name || 'div');
    if (classes.length) el.className = classes.join(' ');
    let value;
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'value') value = v;
      else if (k === 'class') el.className = (el.className + ' ' + v).trim();
      else if (k === 'checked') el.checked = !!v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat(Infinity)) {
      if (c === null || c === undefined || c === false) continue;
      el.append(c.nodeType ? c : document.createTextNode(String(c)));
    }
    if (value !== undefined) el.value = value;
    return el;
  }

  const select = (attrs, options, value) =>
    h('select', Object.assign({}, attrs, { value: value ?? '' }), options.map((o) => h('option', { value: o[0] }, o[1])));
  const field = (label, control, hint) => h('label.field', null, h('span', null, label), control, hint ? h('small', null, hint) : null);
  const button = (label, onclick, cls, attrs) => h('button', Object.assign({ type: 'button', class: cls || '', onclick }, attrs), label);
  /* Dải phân biệt: "real" = thực tế (tính công), "plan" = kế hoạch dự kiến (không tính công). */
  const kindNote = (kind, text) => h('p.kind', { class: kind }, h('b', null, kind === 'plan' ? 'DỰ KIẾN' : 'THỰC TẾ'), h('span', null, text));
  const badge = (text, tone) => h('span.badge', { class: tone || '' }, text);

  function toast(message, tone) {
    const box = document.getElementById('toasts');
    const el = h('div.toast', { class: tone || '' }, message);
    box.append(el);
    setTimeout(() => el.remove(), tone === 'bad' ? 7000 : 4000);
  }

  /* Hộp thoại; trả về hàm đóng. */
  function modal(title, body, actions, options) {
    const close = () => {
      back.remove();
      document.removeEventListener('keydown', onKey);
      options && options.onClose && options.onClose();
    };
    // Chỉ đóng hộp thoại trên cùng.
    const onKey = (e) => e.key === 'Escape' && !(options && options.required) && back === back.parentNode.lastElementChild && close();
    const back = h('div.backdrop', null,
      h('div.modal', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title, class: (options && options.wide) ? 'wide' : '' },
        h('div.modal-head', null, h('h2', null, title), options && options.required ? null : button('✕', () => close(), 'ghost', { 'aria-label': 'Đóng' })),
        h('div.modal-body', null, body),
        actions ? h('div.modal-actions', null, actions(close)) : null));
    document.getElementById('modals').append(back);
    document.addEventListener('keydown', onKey);
    const first = back.querySelector('input,select,textarea');
    if (first && matchMedia('(pointer:fine)').matches) first.focus();
    return close;
  }

  function confirmBox(title, body, okLabel) {
    return new Promise((ok) => {
      let done = false;
      const finish = (v, close) => {
        done = true;
        close();
        ok(v);
      };
      modal(title, typeof body === 'string' ? h('p.pre', null, body) : body,
        (close) => [button('Huỷ', () => finish(false, close)), button(okLabel || 'Đồng ý', () => finish(true, close), 'primary')],
        { onClose: () => !done && ok(false) });
    });
  }

  function download(blob, name) {
    const a = h('a', { href: URL.createObjectURL(blob), download: name });
    document.body.append(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 3000);
  }

  /* Thu nhỏ ảnh về tối đa maxSide và xoay đúng chiều chụp, trả về JPEG. */
  /* ---------- Ảnh: nhận các định dạng phổ thông, luôn gửi đi dạng JPG đã thu nhỏ ---------- */
  const IMAGE_ACCEPT = 'image/*,.jpg,.jpeg,.jfif,.png,.webp,.gif,.bmp,.avif,.heic,.heif';

  /* Trình duyệt tự đọc được (JPG, PNG, WEBP, GIF, BMP, AVIF...; HEIC trên Safari). */
  async function decodeNative(file) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch (e) {
      // Một số máy không mở được bằng cách trên nhưng thẻ ảnh thì được.
      const url = URL.createObjectURL(file);
      try {
        const img = new Image();
        img.src = url;
        await img.decode();
        return img;
      } finally {
        URL.revokeObjectURL(url);
      }
    }
  }

  async function isHeic(file) {
    const head = String.fromCharCode(...new Uint8Array(await file.slice(0, 12).arrayBuffer()));
    return head.slice(4, 8) === 'ftyp' && /^(hei|hev|mif1|msf1)/.test(head.slice(8));
  }

  let heicLib = null;
  function loadHeic() {
    heicLib = heicLib || new Promise((ok, no) => {
      const s = h('script', { src: 'libheif.js' });
      s.onload = () => ok(self.libheif());
      s.onerror = () => {
        heicLib = null;
        s.remove();
        no(new Error('Cần có mạng trong lần đầu mở ảnh HEIC. Hãy thử lại khi có mạng, hoặc chọn ảnh JPG.'));
      };
      document.head.append(s);
    });
    return heicLib;
  }

  /* Ảnh HEIC (iPhone) trên trình duyệt không tự đọc được. */
  async function decodeHeic(file) {
    const lib = await loadHeic();
    const images = new (await lib).HeifDecoder().decode(new Uint8Array(await file.arrayBuffer()));
    if (!images.length) throw new Error('empty');
    const image = images[0];
    const canvas = h('canvas', { width: image.get_width(), height: image.get_height() });
    const ctx = canvas.getContext('2d');
    const pixels = ctx.createImageData(canvas.width, canvas.height);
    await new Promise((ok, no) => image.display(pixels, (out) => (out ? ok() : no(new Error('heic')))));
    ctx.putImageData(pixels, 0, 0);
    images.forEach((x) => x.free && x.free());
    return canvas;
  }

  async function readImage(file, maxSide) {
    const bad = () => new Error(`Không đọc được tệp "${file.name}". Hãy dùng ảnh JPG, PNG, WEBP, HEIC, GIF, BMP hoặc AVIF.`);
    let pic;
    try {
      pic = await decodeNative(file);
    } catch (e) {
      if (!(await isHeic(file))) throw bad();
      pic = await decodeHeic(file).catch((err) => {
        throw /mạng/.test(err.message) ? err : bad();
      });
    }
    const width = pic.naturalWidth || pic.width;
    const height = pic.naturalHeight || pic.height;
    if (!width || !height) throw bad();
    const k = Math.min(1, maxSide / Math.max(width, height));
    const canvas = h('canvas', { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) });
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; // nền trắng cho ảnh PNG trong suốt
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(pic, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/jpeg', 0.85);
    return { mimeType: 'image/jpeg', base64: url.slice(url.indexOf(',') + 1) };
  }

  self.UI = { readImage, IMAGE_ACCEPT, h, select, field, button, badge, kindNote, toast, modal, confirmBox, download };
  self.Views = {};
})();
