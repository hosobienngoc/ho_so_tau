/* Đọc chữ trong hợp đồng lao động thành các ô của hồ sơ. Chỉ gợi ý, người dùng duyệt trước khi điền. */
(function (root) {
  'use strict';
  const C = root.Core || require('./core.js');

  const clean = (s) => String(s || '').normalize('NFC').replace(/\r/g, '\n').replace(/[ \t]/g, '  ')
    .replace(/[.…_]{3,}/g, ' ').replace(/\n\s*\n+/g, '\n');
  const DATE = '(\\d{1,2}\\s*[\\/.\\-]\\s*\\d{1,2}\\s*[\\/.\\-]\\s*\\d{4}|(?:ngày\\s*)?\\d{1,2}\\s*tháng\\s*\\d{1,2}\\s*năm\\s*\\d{4})';
  const re = (src) => new RegExp(src, 'iu');

  /* "05/3/1990", "ngày 5 tháng 3 năm 1990" -> "1990-03-05"; ngày không có thật -> ''. */
  function iso(text) {
    const n = String(text || '').match(/\d+/g);
    if (!n || n.length < 3) return '';
    const [d, m, y] = n.slice(-3).map(Number);
    const date = new Date(Date.UTC(y, m - 1, d));
    if (y < 1940 || y > 2100 || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return '';
    return date.toISOString().slice(0, 10);
  }
  const vn = (value) => (value ? value.split('-').reverse().join('/') : '');
  /* Tìm giá trị đứng sau một nhãn (cùng dòng hoặc dòng kế). */
  const after = (text, label, value) => {
    const m = text.match(re(`(?:${label})\\s*(?:\\([^)\\n]*\\))?\\s*[:：]?[ \\n]*${value || '([^\\n;]+)'}`));
    return m ? m[1].trim() : '';
  };
  const NEXT = /(?:\s{2,}|\s*(?:[,;|]|\b(?:Sinh ngày|Ngày sinh|Năm sinh|Quốc tịch|Giới tính|Chức vụ|Chức danh|Dân tộc|Nam\/Nữ|Số CCCD|CCCD))).*$/iu;
  const cut = (s) => String(s || '').replace(NEXT, '').replace(/[.\s:-]+$/, '').trim();
  const title = (s) => (s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()) : s);

  /* Tách phần nói về người lao động, để không lấy nhầm thông tin của người đại diện công ty (có cả điện thoại, địa chỉ). */
  function sections(text) {
    const firstArticle = text.search(/(^|\n)\s*Điều\s*1\b/iu);
    const end = firstArticle < 0 ? text.length : firstArticle;
    const head = text.slice(0, end);
    let person = '';
    for (const m of head.matchAll(/(?:bên\s*là\s*)?người\s*lao\s*động\s*[,:(]?\s*(?:ông|bà|anh|chị)\b|và\s*(?:một\s*)?bên\s*là\s*(?:ông|bà)|bên\s*B\b|người\s*lao\s*động\s*[:：]/giu)) {
      if (/sinh|CCCD|căn cước|CMND|chứng minh|quốc tịch/iu.test(head.slice(m.index, m.index + 400))) {
        person = head.slice(m.index);
        break;
      }
    }
    // Không thấy câu mở đầu quen thuộc (máy đọc sai chữ): bỏ các dòng của công ty rồi coi phần còn lại là của người lao động.
    if (!person && /sinh|CCCD|căn cước|CMND|chứng minh|quốc tịch|thường trú/iu.test(head)) {
      const cutAt = head.search(/(?:^|\n)[^\n]*(?:một bên là|bên B|người lao động)[^\n]*/iu);
      const from = cutAt >= 0 ? cutAt : head.search(/Email[^\n]*\n/iu);
      if (from >= 0) person = head.slice(from);
    }
    const stop = person.search(/Thỏa thuận|Bằng cấp|Trình độ chuyên môn/iu);
    if (stop > 0) person = person.slice(0, stop);
    return { head, person, body: text.slice(end) };
  }

  /* Địa chỉ thường trú: sau nhãn, có thể xuống dòng; dừng ở nhãn kế tiếp (Số CCCD, Cấp ngày...). */
  function address(person) {
    const m = person.match(/(?:địa\s*chỉ\s*thường\s*trú|nơi\s*thường\s*trú|hộ\s*khẩu\s*thường\s*trú|HKTT|thường\s*trú|nơi\s*cư\s*trú|nơi\s*ở\s*hiện\s*(?:nay|tại)|địa\s*chỉ)\s*(?:\([^)\n]*\))?\s*[:：]?[ \t]*([^\n]*)\n?([^\n]*)/iu);
    if (!m) return '';
    const STOP = /(?:S[\p{L}]{0,2}\s*(?:CCCD|CMND|CMTND)|căn cước|chứng minh|Cấp ngày|Điện thoại|SĐT|Thỏa thuận|Nghề nghiệp|Quốc tịch|Sinh ngày).*$/iu;
    let first = m[1].replace(STOP, '').trim();
    const next = m[2];
    if (first && next && !STOP.test(next.slice(0, 12)) && !/[:：]/.test(next.slice(0, 25)) && !/^(?:Điều|\d+\.)/iu.test(next.trim())) first += ' ' + next.replace(STOP, '').trim();
    else if (!first && next && !/[:：]/.test(next.slice(0, 25))) first = next.replace(STOP, '').trim();
    return first.replace(/[\s,;.:-]+$/, '').replace(/\s{2,}/g, ' ').trim();
  }

  function contractType(all, body) {
    const read = (s) => {
      if (/thử việc/iu.test(s)) return 'probation';
      if (/không\s*(?:xác định|có)\s*thời hạn/iu.test(s)) return 'indefinite';
      if (/thời vụ|mùa vụ/iu.test(s)) return 'seasonal';
      if (/xác định thời hạn|có thời hạn|\d+\s*(?:\(\S+\)\s*)?tháng/iu.test(s)) return 'fixed';
      return '';
    };
    const line = after(body || all, 'Loại (?:hợp đồng|HĐLĐ)(?: lao động)?');
    if (read(line)) return read(line);
    if (/hợp đồng\s*thử việc/iu.test(all.slice(0, 600))) return 'probation';
    return read(after(body || all, 'Thời hạn(?: của)?(?: hợp đồng)?(?: lao động)?'));
  }

  function parseContract(raw, boats) {
    const text = clean(raw);
    const { head, person, body } = sections(text);
    const out = {};
    const set = (key, value) => { if (value) out[key] = value; };

    if (person) {
      const name = title(cut(after(person, 'Người lao động\\s*,?\\s*(?:ông|bà|anh|chị)|Ông\\s*\\/\\s*Bà|Ông\\s*\\(\\s*Bà\\s*\\)|Họ\\s*(?:và\\s*)?(?:chữ đệm và )?tên(?: người lao động)?|(?<=\\n|một bên là\\s|^)(?:Ông|Bà)(?=\\s+\\p{Lu})|(?<![\\p{L}])(?:Ông|Bà)(?=\\s*[:：])')));
      if (/^\p{L}+(?:\s\p{L}+){1,6}$/u.test(name)) out.name = name;
      set('dob', vn(iso(after(person, 'Sinh ngày|Ngày(?:,? tháng,?)?(?:,? năm)? sinh|Năm sinh', DATE))));
      const idLine = person.match(/(?:S[\p{L}]{0,2}\s*)?(?:CCCD|CMND|CMTND|căn cước|chứng minh[^\n:]{0,25}|định danh[^\n:]{0,20})\s*(?:số)?\s*[:：.]?\s*([^\n]*)\n?([^\n]*)/iu);
      const digits = (t) => (String(t).match(/(?:\d[ .]?){9,12}/) || [''])[0].replace(/\D/g, '');
      let doc = idLine ? digits(idLine[1]) || digits(idLine[2].slice(0, 20)) : '';
      if (!doc) doc = (person.match(/(?<!\d)0\d{2}[ .]?\d{9}(?!\d)|(?<!\d)\d{12}(?!\d)/) || [''])[0].replace(/\D/g, '');
      if (doc.length === 9 || doc.length === 12) out.doc = doc;
      const gender = after(person, 'Giới tính', '(Nam|Nữ)(?![\\p{L}\\/])');
      set('gender', gender ? title(gender) : '');
      set('nationality', title(cut(after(person, 'Quốc tịch'))));
      // "Sinh ngày ... Tại: Thái Bình" là nơi sinh; hợp đồng ít khi ghi riêng quê quán nên lấy cùng giá trị.
      const born = cut(after(person, `Nơi sinh|Sinh ngày\\s*[:：]?\\s*${DATE.replace('(', '(?:')}\\s*,?\\s*tại`)).replace(/,$/, '');
      set('birthplace', born);
      set('hometown', cut(after(person, 'Quê quán|Nguyên quán|Quê\\s*(?=[:：])')).replace(/,$/, '') || born);
      set('address', address(person));
      const phone = after(person, 'Điện thoại(?: di động| liên hệ)?|SĐT|ĐT|Số điện thoại|Tel|Phone|Liên hệ', '((?:\\+84|0)[\\d .]{8,13})').replace(/\D/g, '').replace(/^84/, '0');
      if (phone.length === 10) out.phone = phone;
      else {
        // Số ghi lẻ ở chỗ khác trong phần người lao động (không có nhãn): nhận số di động 10 chữ số, không trùng số CCCD.
        const loose = (person.match(/(?<!\d)(?:\+84|0)(?:[ .]?\d){9}(?!\d)/g) || []).map((x) => x.replace(/\D/g, '').replace(/^84/, '0')).find((x) => x.length === 10 && x !== out.doc);
        if (loose) out.phone = loose;
      }
    }

    // Số CCCD ghi ở chỗ khác (không đứng sau nhãn): lấy dãy 12 số bắt đầu bằng 0 trong phần đầu hợp đồng, bỏ qua số điện thoại.
    if (!out.doc) {
      const cand = (head.match(/(?<!\d)0\d{2}[ .]?\d{9}(?!\d)/g) || []).map((x) => x.replace(/\D/g, '')).find((x) => x.length === 12);
      if (cand) out.doc = cand;
    }

    const number = (head.match(/Số\s*(?:hợp đồng|HĐLĐ|HĐ)?\s*[:：]?\s*([0-9]{1,5}[\p{L}\d]*\s*[\/\-]\s*[\p{L}\d\/\-.&]*(?:HĐ|HD)[\p{L}\d\/\-.&]*)/iu) || [])[1];
    set('contractNumber', number ? number.replace(/\s+/g, '').replace(/[.\-\/]+$/, '') : '');
    const signed = (head.match(re(`(?:Hôm nay\\s*,?|,)\\s*(ngày\\s*\\d{1,2}\\s*tháng\\s*\\d{1,2}\\s*năm\\s*\\d{4})`))
      || head.match(re(`Ngày ký\\s*[:：]?\\s*${DATE}`)) || head.match(re(`Hôm nay\\s*,?\\s*(?:ngày)?\\s*${DATE}`)) || [])[1];
    set('contractSigned', iso(signed));

    // Thời hạn lấy từ Điều 1 trở đi, tránh ngày cấp giấy tờ ở phần đầu.
    const terms = body || text;
    const range = terms.match(re(`(?:từ|bắt đầu)\\s*(?:ngày)?\\s*[:：]?\\s*${DATE}[\\s,]*(?:cho\\s*)?(?:đến|tới)\\s*(?:hết\\s*)?(?:ngày)?\\s*[:：]?\\s*${DATE}`));
    set('contractStart', iso(range ? range[1] : after(terms, '(?:kể\\s*)?từ ngày|ngày bắt đầu(?: hợp đồng)?', DATE)));
    set('contractEnd', iso(range ? range[2] : after(terms, '(?:đến|tới)\\s*(?:hết\\s*)?ngày|ngày (?:kết thúc|hết hạn)(?: hợp đồng)?', DATE)));
    set('contractType', contractType(text, body));
    if (out.contractType === 'indefinite') delete out.contractEnd;
    set('hireDate', iso(after(text, 'Ngày (?:bắt đầu (?:làm việc|đi làm)|vào làm(?: việc)?)', DATE)));

    // Ưu tiên nhãn rõ nghĩa; "Công việc" phải có dấu hai chấm để không bắt nhầm tiêu đề Điều 1.
    const job = ['Chức danh(?: chuyên môn| công việc| nghề nghiệp)?', 'Vị trí(?: công việc| làm việc| chuyên môn)?', 'Nghề nghiệp', 'Chức vụ', 'Công việc(?: phải làm| chuyên môn| đảm nhận)?(?=\\s*[:：])']
      .map((label) => cut(after(label === 'Nghề nghiệp' ? person || terms : terms, label))).find((x) => x && C.roleFromText(x)) || '';
    if (job) {
      const role = C.roleFromText(job);
      set('primaryRole', C.REPORT_ROLES.includes(role) ? role : '');
      set('department', C.DEPARTMENTS.find((d) => job.toLocaleLowerCase('vi').includes(d.toLocaleLowerCase('vi'))) || '');
    }
    // Tàu: chỉ điền khi hợp đồng nhắc đúng một tàu.
    const flat = text.toLocaleLowerCase('vi').replace(/\s+/g, ' ');
    const found = (boats || []).filter((b) => flat.includes(String(b.name).toLocaleLowerCase('vi')));
    if (found.length === 1) out.boatId = found[0].id;
    return out;
  }

  const api = { parseContract };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Contract = api;
})(typeof self !== 'undefined' ? self : this);
