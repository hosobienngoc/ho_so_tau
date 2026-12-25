/* Quy tắc nghiệp vụ dùng chung (không đụng tới giao diện hay mạng). */
(function (root) {
  'use strict';
  const ROLE_NAMES = { admin: 'Quản trị', coord: 'Điều hành', staff: 'Nhân viên tàu', manager: 'Quản lý' };
  const BUILTIN_ROLES = ['Thuyền trưởng', 'Thuyền phó', 'Máy trưởng', 'Máy phó', 'Thủy thủ', 'Thợ máy', 'Phục vụ'];
  const REPORT_ROLES = BUILTIN_ROLES.slice();
  /* Danh sách chức vụ do quản trị đặt (cài đặt 'roles'); sửa tại chỗ để mọi nơi đang dùng REPORT_ROLES thấy ngay. */
  function applyRoles(settings) {
    const rec = (settings || []).find((x) => x.id === 'roles');
    let list = rec && Array.isArray(rec.value) ? rec.value.map((x) => String(x || '').trim()).filter(Boolean) : [];
    for (const b of BUILTIN_ROLES) if (!list.includes(b)) list.push(b);
    list = [...new Set(list)];
    if (!list.length) list = BUILTIN_ROLES.slice();
    if (list.join('|') !== REPORT_ROLES.join('|')) REPORT_ROLES.splice(0, REPORT_ROLES.length, ...list);
  }

  /* Khu vực làm việc: "Trên tàu" (có tàu), "Văn phòng", "Tổ Dịch vụ"… do quản trị đặt (cài đặt 'areas'). Mỗi khu vực có tiền tố mã nhân viên. */
  const DEFAULT_AREAS = [{ id: 'tau', name: 'Trên tàu', prefix: 'TDL', boats: true }, { id: 'vp', name: 'Văn phòng', prefix: 'VP' }, { id: 'tdv', name: 'Tổ Dịch vụ', prefix: 'VP' }];
  const AREAS = DEFAULT_AREAS.map((a) => Object.assign({}, a));
  function applyAreas(settings) {
    const rec = (settings || []).find((x) => x.id === 'areas');
    const list = rec && Array.isArray(rec.value) && rec.value.length ? rec.value.filter((a) => a && a.id && a.name).map((a) => ({ id: String(a.id), name: String(a.name), prefix: String(a.prefix || '').toUpperCase(), boats: !!a.boats })) : DEFAULT_AREAS.map((a) => Object.assign({}, a));
    if (JSON.stringify(list) !== JSON.stringify(AREAS)) AREAS.splice(0, AREAS.length, ...list);
  }
  /* Khu vực của một người: theo hồ sơ; chưa ghi thì có tàu = "Trên tàu". */
  function areaOf(p) {
    const a = p && p.area && AREAS.find((x) => x.id === p.area);
    if (a) return a;
    return p && p.boatId ? AREAS.find((x) => x.boats) || null : null;
  }
  /* Người thuộc diện thuyền viên (tính công theo tàu). Không ghi khu vực và không có tàu: vẫn coi là thuyền viên chưa phân tàu như trước. */
  const isBoatCrew = (p) => { const a = areaOf(p); return a ? !!a.boats : !(p && p.area); };
  /* Mã nhân viên dạng "TIỀN_TỐ SỐ", ví dụ "VP 01", "TDL 12". Trả về { prefix, n } hoặc null. */
  function parseCode(code) {
    const m = String(code || '').trim().toUpperCase().match(/^([A-ZĐ]{1,6})[\s_-]*(\d{1,5})$/);
    return m ? { prefix: m[1], n: Number(m[2]) } : null;
  }
  const formatCode = (prefix, n) => `${prefix} ${String(n).padStart(2, '0')}`;
  /* Số mã cao nhất đã dùng của một tiền tố (kể cả người đã nghỉ); seq là bộ đếm máy chủ để không dùng lại mã đã cấp. */
  function maxCode(crew, prefix, seq) {
    let max = Number(seq && seq[prefix]) || 0;
    for (const p of crew || []) { const c = parseCode(p.employeeCode); if (c && c.prefix === prefix && c.n > max) max = c.n; }
    return max;
  }
  const nextEmployeeCode = (crew, prefix, seq) => formatCode(prefix, maxCode(crew, prefix, seq) + 1);
  const DEPARTMENTS = ['Thuyền trưởng', 'Thuyền phó', 'Máy trưởng', 'Máy phó', 'Bar trưởng', 'Bar phó', 'Bếp trưởng', 'Bếp phó'];
  const LEAVE_TYPES = [
    ['PN', 'Nghỉ phép năm'],
    ['P', 'Nghỉ có phép'],
    ['Ô', 'Nghỉ ốm'],
    ['RO', 'Việc riêng không lương'],
    ['RC', 'Việc riêng có lương'],
    ['TS', 'Thai sản'],
    ['BU', 'Nghỉ bù'],
  ];
  const ATT_CODES = [
    ['HD', 'Đi làm hướng dẫn viên theo điều động của công ty'],
    ['X', 'Tàu đỗ nghỉ không khách (tàu) · Đi làm (văn phòng, tổ dịch vụ)'],
    ['/', 'Làm nửa ngày (văn phòng, tổ dịch vụ) · 1/2 công'],
    ['Sc', 'Tàu đỗ nghỉ do hỏng hóc phải sửa chữa'],
    ['NĐ', 'Đi ngủ đêm'],
    ['TV', 'Thăm vịnh trong ngày, đi Gia Luận'],
    ['TN', 'Cứ đi tàu ngoài'],
    ['LĐ', 'Khi tàu lên đà'],
    ['BA', 'Khi tàu đi tránh bão'],
    ['H', 'Đi học, đi họp'],
    ['BU', 'Nghỉ bù'],
    ['RC', 'Nghỉ việc riêng có lương theo chế độ (Ma chay, cưới hỏi)'],
    ['RO', 'Nghỉ việc riêng không hưởng lương (Có xin phép và được chấp nhận)'],
    ['KP', 'Trốn việc, tự ý nghỉ không phép hoặc không được chấp thuận'],
    ['Ô', 'Nghỉ ốm'],
    ['TS', 'Nghỉ thai sản'],
    ['P', 'Nghỉ có phép'],
    ['PN', 'Nghỉ phép năm'],
  ];
  const LEAVE_ATT_CODES = ['PN', 'Ô', 'RO', 'RC', 'TS', 'BU', 'P', 'KP'];
  /* Cách tính công (một nơi duy nhất): mã nghỉ = 0 công; mã nửa ngày "/" = 0,5 công; mọi mã còn lại = 1 công
     (kể cả tàu đỗ X, Sc, LĐ, BA). Mã trống (chưa có công) không tính. */
  const HALF_DAY_CODES = ['/'];
  const WORK_ATT_CODES = ['NĐ', 'HD', 'TV', 'TN', 'H', '/'];
  const congOf = (code) => (!code || LEAVE_ATT_CODES.includes(code) ? 0 : HALF_DAY_CODES.includes(code) ? 0.5 : 1);
  const congText = (code) => (LEAVE_ATT_CODES.includes(code) ? 'Nghỉ, không tính công' : HALF_DAY_CODES.includes(code) ? '1/2 công (0,5)' : '1 công');
  const fmtCong = (n) => String(n).replace('.', ',');
  const sumCodes = (codes, list) => codes.filter((c) => list.includes(c)).length;
  const attTotals = (codes) => ({ work: codes.reduce((n, c) => n + congOf(c), 0), leave: sumCodes(codes, LEAVE_ATT_CODES) });
  const STATUS = { pending: 'Chờ duyệt', approved: 'Đã duyệt', rejected: 'Từ chối' };
  const EMPLOYMENT = { working: 'Đang làm việc', paused: 'Tạm nghỉ', left: 'Đã nghỉ việc' };
  const TRIP_DEFAULTS = {
    guests: '', children: '', arrival: '11:00', departure: '12:30', route: 'VHL2-Lưu trú', group: '',
    ticketGuests: '', ticketPrice: '630', kayaks: '', kayakPrice: '160', water: '50', change: '',
  };
  const P_LIMIT_DEFAULT = 5;
  const PLAN_MAX_DEFAULT = 5;
  const PLAN_STATUS = { draft: 'Chưa gửi', submitted: 'Chờ duyệt', approved: 'Đã duyệt', returned: 'Trả lại' };

  /* Tiền vé của một tàu: trẻ em (nằm trong số khách đăng ký) tính 80% giá vé người lớn. */
  const CHILD_PERCENT = 80;
  function tickets(v) {
    const n = (x) => Number(x) || 0;
    const children = n(v.children);
    const adults = v.ticketGuests === '' || v.ticketGuests == null ? Math.max(0, n(v.guests) - children) : n(v.ticketGuests);
    const price = n(v.ticketPrice);
    const childPrice = Math.round(price * CHILD_PERCENT * 10) / 1000;
    return { adults, price, adultMoney: adults * price, children, childPrice, childMoney: children * childPrice };
  }
  /* Tổng dự kiến: vé người lớn + vé trẻ em + kayak + nước − tiền thừa. */
  function tripTotal(v) {
    const n = (x) => Number(x) || 0;
    const t = tickets(v);
    return t.adultMoney + t.childMoney + n(v.kayaks) * n(v.kayakPrice) + n(v.water) - n(v.change);
  }
  const clone = (x) => JSON.parse(JSON.stringify(x));

  /* ---------- Ghép danh bạ đọc từ ảnh với hồ sơ ---------- */
  const plain = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  function nameTokens(s) {
    return plain(s).split(' ').filter(Boolean).map((t, i) => (i === 0 && t === 'ng' ? 'nguyen' : i > 0 && t === 'v' ? 'van' : t));
  }
  function distance(a, b) {
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) next[j] = Math.min(prev[j] + 1, next[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = next;
    }
    return prev[b.length];
  }
  const alike = (a, b) => (a && b ? 1 - distance(a, b) / Math.max(a.length, b.length) : 0);
  function nameLikeness(a, b) {
    const x = nameTokens(a);
    const y = nameTokens(b);
    if (!x.length || !y.length) return 0;
    return 0.6 * alike(x.join(' '), y.join(' ')) + 0.4 * alike(x[x.length - 1], y[y.length - 1]);
  }
  /* Phần số đầu tiên của số bằng, bỏ số 0 ở đầu ("00005253 T2" -> "5253"). */
  const licence = (s) => (String(s || '').replace(/(\d) (?=\d)/g, '$1').match(/\d+/) || [''])[0].replace(/^0+/, '');
  /* Chức danh viết tay -> chức danh chuẩn. */
  function roleFromText(s) {
    const t = plain(s);
    if (!t) return '';
    if (/may.*truong/.test(t)) return 'Máy trưởng';
    if (/may.*(pho|fo)\b|\b(pho|fo)\b.*may/.test(t)) return 'Máy phó';
    if (/tho may|^t may/.test(t)) return 'Thợ máy';
    if (/thuy thu/.test(t)) return 'Thủy thủ';
    if (/phuc vu/.test(t)) return 'Phục vụ';
    if (/^(thuyen |t ?)truong/.test(t)) return 'Thuyền trưởng';
    if (/^(thuyen |t ?)(pho|fo)/.test(t)) return 'Thuyền phó';
    return '';
  }
  /*
   * Mỗi dòng đọc được -> {row, personId, level: 'sure' | 'check' | 'none', role, certId}.
   * Ưu tiên số bằng, rồi họ tên, năm sinh, tàu mặc định. Mỗi hồ sơ chỉ dùng cho một dòng.
   */
  function matchRoster(rows, crew, boatId) {
    const pairs = [];
    rows.forEach((row, i) => {
      const number = licence(row.number);
      const year = (String(row.birthYear || '').match(/(19|20)\d\d/) || [''])[0];
      for (const p of crew) {
        if ((p.employmentStatus || 'working') === 'left') continue;
        const numbers = [...(p.certificates || []).map((c) => licence(c.number)), licence(p.certificate)].filter(Boolean);
        const exact = number.length >= 3 && numbers.includes(number);
        const close = !exact && number.length >= 4 && numbers.some((n) => Math.abs(n.length - number.length) <= 1 && distance(n, number) === 1);
        const name = nameLikeness(row.name, p.name);
        const born = !!year && String(p.dob || '').includes(year);
        // Không có số bằng làm chứng thì tên phải gần như trùng, hoặc khá giống và đúng năm sinh.
        // Thà để trống cho điều hành chọn còn hơn chọn sẵn nhầm người.
        if (exact ? false : close ? name < 0.6 : !(name >= 0.9 || (name >= 0.75 && born))) continue;
        const score = (exact ? (name >= 0.6 ? 45 : 35) : close ? 15 : 0) + name * 60 + (born ? 15 : 0) + (p.boatId === boatId ? 4 : 0);
        if (score < 40) continue;
        const sure = (exact && name >= 0.6) || (name >= 0.9 && (born || close || !number)) || (name >= 0.75 && born && close);
        // Năm sinh lệch thì không đánh dấu xanh, để điều hành nhìn lại.
        const dobYear = (String(p.dob || '').match(/(19|20)\d\d/) || [''])[0];
        pairs.push({ i, p, score, sure: sure && !(year && dobYear && year !== dobYear) });
      }
    });
    pairs.sort((a, b) => b.score - a.score);
    const byRow = [];
    const used = new Set();
    for (const x of pairs) {
      if (byRow[x.i] || used.has(x.p.id)) continue;
      byRow[x.i] = x;
      used.add(x.p.id);
    }
    return rows.map((row, i) => {
      const m = byRow[i];
      const role = roleFromText(row.position) || (m ? primaryRole(m.p) : '') || 'Phục vụ';
      const number = licence(row.number);
      const cert = m && number && (m.p.certificates || []).find((c) => c.id && licence(c.number) === number && (c.roles || []).map(normRole).includes(role));
      // Số bằng trên ảnh trùng hồ sơ của người khác: phải xem lại.
      const owner = number.length >= 3 && crew.find((p) => [...(p.certificates || []).map((c) => c.number), p.certificate].some((n) => licence(n) === number));
      const numberOf = owner && (!m || (owner.id !== m.p.id && ![...(m.p.certificates || []).map((c) => c.number), m.p.certificate].some((n) => licence(n) === number))) ? owner.name : '';
      return { row, personId: m ? m.p.id : '', level: m ? (m.sure && !numberOf ? 'sure' : 'check') : 'none', role, certId: cert ? cert.id : '', numberOf };
    });
  }
  const pad = (n) => String(n).padStart(2, '0');

  function todayISO(now) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(now || new Date());
  }
  function addDays(iso, n) {
    const d = new Date(iso + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function monthDays(ym) {
    const [y, m] = ym.split('-').map(Number);
    const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return Array.from({ length: n }, (_, i) => `${ym}-${pad(i + 1)}`);
  }
  function viDate(iso) {
    const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso || '');
  }
  function weekday(iso) {
    return ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'][new Date(iso + 'T00:00:00Z').getUTCDay()];
  }
  /* "dd/mm/yyyy" hoặc "yyyy-mm-dd" -> ISO, sai thì '' */
  function toISO(v) {
    v = String(v || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
    const m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    return m ? `${m[3]}-${pad(m[2])}-${pad(m[1])}` : '';
  }
  function daysUntil(v, today) {
    const d = toISO(v);
    if (!d) return null;
    const t = Date.parse(d + 'T00:00:00Z');
    return isNaN(t) ? null : Math.round((t - Date.parse((today || todayISO()) + 'T00:00:00Z')) / 86400000);
  }

  /* Kiểm tra logic hồ sơ: không chặn lưu, chỉ nhắc. Trả về [{ key, label, level: 'bad'|'warn', msg }]. */
  function checkCrew(p, today, all) {
    const out = [];
    const add = (key, label, level, msg) => out.push({ key, label, level, msg });
    today = today || todayISO();
    const doc = String(p.doc || '').replace(/\s+/g, '');
    const dobISO = toISO(p.dob);
    if (/^\d+$/.test(doc)) {
      if (doc.length === 9) add('doc9', 'Còn số CMND 9 số', 'warn', 'Số giấy tờ là CMND 9 số cũ, nên đổi sang CCCD 12 số.');
      else if (doc.length !== 12) add('docLen', 'Số CCCD không đủ 12 số', 'bad', `Số giấy tờ có ${doc.length} chữ số.`);
      else {
        const century = { 0: 1900, 1: 1900, 2: 2000, 3: 2000, 4: 2100, 5: 2100 }[doc[3]];
        const year = century ? century + Number(doc.slice(4, 6)) : null;
        if (year && dobISO && Number(dobISO.slice(0, 4)) !== year) add('docYear', 'Năm sinh khác số CCCD', 'bad', `Số CCCD cho năm sinh ${year}, hồ sơ ghi ${dobISO.slice(0, 4)}.`);
        const female = Number(doc[3]) % 2 === 1;
        if (p.gender && /^(nam|nữ)$/i.test(p.gender) && (/^nữ$/i.test(p.gender) !== female)) add('docGender', 'Giới tính khác số CCCD', 'bad', 'Giới tính trong hồ sơ khác với mã giới tính của số CCCD.');
        const issue = toISO(p.docIssueDate);
        if (issue && issue < '2016-01-01') add('issueOld', 'Ngày cấp CCCD trước 2016', 'warn', 'CCCD 12 số chỉ phát hành từ 2016, ngày cấp có thể sai.');
      }
    }
    const issue = toISO(p.docIssueDate);
    if (issue && issue > today) add('issueFuture', 'Ngày cấp CCCD ở tương lai', 'bad', 'Ngày cấp giấy tờ sau hôm nay.');
    if (dobISO) {
      const y = Number(dobISO.slice(0, 4)), now = Number(today.slice(0, 4));
      if (y < 1940 || now - y < 16) add('dobRange', 'Ngày sinh bất thường', 'bad', `Năm sinh ${y} không hợp lý.`);
    } else if (String(p.dob || '').trim()) add('dobFormat', 'Ngày sinh sai định dạng', 'bad', 'Hãy nhập dd/mm/yyyy.');
    const phone = String(p.phone || '').replace(/\D/g, '');
    if (phone && !(phone.length === 10 && phone[0] === '0')) add('phone', 'Số điện thoại bất thường', 'warn', `Số điện thoại có ${phone.length} chữ số (cần 10 số, bắt đầu bằng 0).`);
    const limit = addDays(today, 3653);
    for (const c of p.certificates || []) {
      const e = toISO(c.expiry);
      if (e && e > limit) add('certFar', 'Hạn bằng quá xa', 'warn', `${c.type || 'Bằng'} hết hạn ${viDate(e)}, cách hơn 10 năm – có thể gõ nhầm.`);
      const i = toISO(c.issued);
      if (e && i && e < i) add('certOrder', 'Hạn bằng trước ngày cấp', 'bad', `${c.type || 'Bằng'} có hạn trước ngày cấp.`);
    }
    for (const d of p.dependentsList || []) {
      if (String(d.dob || '').trim() && !toISO(d.dob)) { add('depDob', 'Ngày sinh người phụ thuộc sai định dạng', 'warn', `Người phụ thuộc "${d.name || ''}" cần ngày sinh dd/mm/yyyy.`); break; }
    }
    if (all) return out;
    const done = new Set(p.checkedKeys || []);
    return out.filter((x) => !done.has(x.key));
  }

  /* ---------- Giai đoạn 2: hợp đồng, thâm niên, nghỉ việc ---------- */
  const OFFBOARD = [['handover', 'Bàn giao tài sản, hồ sơ'], ['finalPay', 'Chốt công và lương cuối'], ['bhxh', 'Báo giảm BHXH, BHYT'], ['records', 'Lưu hồ sơ nghỉ việc']];
  const CONTRACT_TYPES = { fixed: 'Có thời hạn', indefinite: 'Không xác định thời hạn', probation: 'Thử việc', seasonal: 'Thời vụ' };

  /* Thâm niên từ ngày bắt đầu làm, trừ các giai đoạn nghỉ dài (p.serviceGaps) nằm trong thời gian làm việc. */
  function seniority(p, today) {
    today = today || todayISO();
    const start = toISO(p.hireDate);
    if (!start) return null;
    const term = toISO(p.terminationDate);
    const end = term && term < today ? term : today;
    if (end < start) return { start, end, days: 0, gapDays: 0, years: 0, months: 0, future: true };
    const day = (iso) => Date.parse(iso + 'T00:00:00Z') / 86400000;
    let gap = 0;
    for (const g of p.serviceGaps || []) {
      const a = toISO(g.from), b = toISO(g.to) || end;
      if (!a) continue;
      const from = a > start ? a : start, to = b < end ? b : end;
      if (to > from) gap += day(to) - day(from);
    }
    const days = Math.max(0, day(end) - day(start) - gap);
    // Số tháng đủ theo lịch, tính từ ngày bắt đầu đến ngày kết thúc đã trừ thời gian nghỉ.
    const eff = addDays(end, -gap);
    let total = (Number(eff.slice(0, 4)) - Number(start.slice(0, 4))) * 12 + Number(eff.slice(5, 7)) - Number(start.slice(5, 7));
    if (eff.slice(8, 10) < start.slice(8, 10)) total--;
    total = Math.max(0, total);
    const years = Math.floor(total / 12);
    const o = { start, end, days, gapDays: gap, years, months: total - years * 12 };
    // Mốc kế tiếp (5, 10, 15... năm): ngày đạt mốc = bắt đầu + mốc năm + tổng ngày nghỉ (xấp xỉ).
    const nextYears = (Math.floor(years / 5) + 1) * 5;
    const date = addDays(start, Math.round(nextYears * 365.25 + gap));
    o.next = { years: nextYears, date, n: daysUntil(date, today) };
    return o;
  }
  const seniorityText = (s) => (!s ? '' : s.years ? `${s.years} năm${s.months ? ' ' + s.months + ' tháng' : ''}` : `${s.months} tháng`);

  /* Mốc thâm niên tròn 5 năm: vừa qua (≤ 30 ngày) hoặc sắp tới (≤ 90 ngày). Dùng ngày thực tế đạt mốc. */
  function milestone(p, today) {
    today = today || todayISO();
    const s = seniority(p, today);
    if (!s || s.future || p.terminationDate && toISO(p.terminationDate) < today) return null;
    const gapShift = s.gapDays;
    for (const y of [Math.floor(s.years / 5) * 5, (Math.floor(s.years / 5) + 1) * 5]) {
      if (y < 5) continue;
      const date = addDays(s.start, Math.round(y * 365.25 + gapShift));
      const n = daysUntil(date, today);
      if (n >= -30 && n <= 90) return { years: y, date, n };
    }
    return null;
  }

  /* Tình trạng hợp đồng của một người đang làm việc. Trả về danh sách vấn đề (có thể rỗng). */
  function contractIssues(p, today) {
    today = today || todayISO();
    const out = [];
    const add = (key, label, level, n, date) => out.push({ key, label, level, n, date });
    const type = p.contractType || '';
    const end = toISO(p.contractEnd);
    if (!type && !String(p.contractNumber || '').trim() && !toISO(p.contractStart) && !end) add('none', 'Chưa có thông tin hợp đồng', 'warn', null, '');
    if (end && type !== 'indefinite') {
      const n = daysUntil(end, today);
      if (n < 0) add('expired', `Hợp đồng đã hết hạn ${-n} ngày`, 'bad', n, end);
      else if (n <= 30) add('d30', `Hợp đồng còn ${n} ngày`, 'bad', n, end);
      else if (n <= 60) add('d60', `Hợp đồng còn ${n} ngày`, 'warn', n, end);
    }
    if (type === 'fixed' && !end) add('noEnd', 'Hợp đồng có thời hạn nhưng chưa ghi ngày hết hạn', 'warn', null, '');
    const pe = toISO(p.probationEnd);
    if (pe) {
      const n = daysUntil(pe, today);
      if (n >= -7 && n <= 15) add('probation', n < 0 ? 'Đã quá hạn thử việc' : `Hết thử việc sau ${n} ngày`, 'warn', n, pe);
    }
    // Bộ luật Lao động: hợp đồng xác định thời hạn tối đa 36 tháng, ký tối đa 2 lần rồi phải chuyển không xác định thời hạn.
    const s = seniority(p, today);
    if (type === 'fixed' && s && !s.future && s.days > 36 * 30.4375) add('over36', `Làm trên 36 tháng theo hợp đồng có thời hạn (${seniorityText(s)}) – xem xét ký không xác định thời hạn`, 'warn', null, '');
    return out;
  }

  /* Nghỉ việc: đã có ngày nghỉ hoặc trạng thái "Đã nghỉ việc" mà chưa xong các việc cần làm. */
  function offboarding(p, today) {
    today = today || todayISO();
    const term = toISO(p.terminationDate);
    if (p.employmentStatus !== 'left' && !term) return null;
    const done = p.offboarding || {};
    const open = OFFBOARD.filter(([k]) => !done[k]);
    return { term, upcoming: !!term && term > today, days: term ? -daysUntil(term, today) : null, open, complete: !open.length };
  }

  function normRole(x) {
    const r = String(x || '').normalize('NFC').trim().replace(/Thuỷ thủ/g, 'Thủy thủ').replace(/^Máy phó$/i, 'Máy phó');
    if (/^Thuyền trưởng(\s*[12])?$/i.test(r)) return 'Thuyền trưởng';
    if (/^Máy trưởng(\s*[12])?$/i.test(r)) return 'Máy trưởng';
    if (r === 'Nhân viên phục vụ') return 'Phục vụ';
    return r;
  }
  const splitRoles = (v) => (Array.isArray(v) ? v : String(v || '').split(/[,;\n|]+/)).map(normRole).filter(Boolean);
  /* Chức vụ mặc định trước, các chức vụ kiêm sau. */
  function qualifications(p) {
    const all = [normRole(p.primaryRole || p.role), ...splitRoles(p.concurrentRoles), ...splitRoles(p.roles)];
    return [...new Set(all.filter((r) => REPORT_ROLES.includes(r)))];
  }
  function primaryRole(p) {
    return normRole(p.primaryRole || p.role) || qualifications(p)[0] || '';
  }
  /* Bằng dùng cho một chức vụ (giống bản cũ). */
  function certFor(p, role) {
    const list = Array.isArray(p.certificates) ? p.certificates : [];
    const r = normRole(role);
    const match = list.filter((c) => (c.roles || []).map(normRole).includes(r));
    const cert = match.find((c) => (c.preferredRoles || []).map(normRole).includes(r)) || match[0];
    if (cert) return { id: cert.id || '', number: cert.number || '', expiry: cert.expiry || '', type: cert.type || '' };
    if (!list.length) return { id: '', number: p.certificate || '', expiry: p.expiry || '', type: '' };
    return { id: '', number: '', expiry: '', type: '' };
  }
  function memberCert(p, member) {
    return member.cert && member.cert.number ? member.cert : certFor(p, member.role);
  }

  const covers = (l, date) => l.from <= date && date <= l.to;
  function leaveOn(leaves, personId, date, status) {
    return leaves.find((l) => l.personId === personId && l.status === (status || 'approved') && covers(l, date)) || null;
  }
  const isWorking = (p) => (p.employmentStatus || 'working') === 'working';
  /*
   * Có được tính công ngày này không: đang làm việc, hoặc đã nghỉ việc nhưng ngày đó còn trước ngày nghỉ việc.
   * Tạm nghỉ, hoặc nghỉ việc mà hồ sơ chưa ghi ngày: không tính ngày nào.
   */
  function employedOn(p, date) {
    if (isWorking(p)) return true;
    const end = p.employmentStatus === 'left' ? toISO(p.terminationDate) : '';
    return !!end && date < end;
  }
  /*
   * Tàu đỗ ngày này: danh sách đã lưu (nháp hoặc chốt) không chọn tàu. Ngày chưa lập thì không coi là đỗ.
   * Tài khoản tàu chỉ nhận danh sách đã chốt, nên máy chủ gửi thêm data.parked cho ngày còn nháp.
   */
  function isParked(data, date, boatId) {
    const trip = data.trips.find((t) => t.id === date);
    if (trip) return !trip.selected.includes(boatId);
    return (data.parked || []).includes(date);
  }
  const byName = (a, b) => String(a.name).localeCompare(String(b.name), 'vi');
  const byOrder = (a, b) => (Number(a.order) || 999) - (Number(b.order) || 999) || byName(a, b);

  /* Danh sách chạy tàu mặc định cho một ngày chưa lập. Mỗi tàu chỉ 1 thuyền trưởng, 1 máy trưởng. */
  function newTrip(date, data) {
    const trip = { id: date, selected: data.boats.map((b) => b.id), boats: {}, locked: false };
    for (const b of data.boats) {
      const taken = {};
      const crew = [];
      for (const p of data.crew.filter((p) => p.boatId === b.id && employedOn(p, date)).sort(byOrder)) {
        if (leaveOn(data.leaves, p.id, date)) continue;
        const role = primaryRole(p) || 'Phục vụ';
        if (role === 'Thuyền trưởng' || role === 'Máy trưởng') {
          if (taken[role]) continue;
          taken[role] = true;
        }
        crew.push({ id: p.id, role });
      }
      trip.boats[b.id] = Object.assign({}, TRIP_DEFAULTS, { crew });
    }
    return trip;
  }

  function sortMembers(members, crewById) {
    const rank = (m) => {
      const i = REPORT_ROLES.indexOf(normRole(m.role));
      return i < 0 ? 99 : i;
    };
    return members
      .filter((m) => crewById[m.id])
      .slice()
      .sort((a, b) => rank(a) - rank(b) || byName(crewById[a.id], crewById[b.id]));
  }
  const indexBy = (list, key) => list.reduce((m, x) => ((m[x[key || 'id']] = x), m), Object.create(null));

  /* Lỗi (chặn chốt/xuất) và cảnh báo của một ngày. */
  function tripIssues(trip, data) {
    const errors = [];
    const warnings = [];
    const crewById = indexBy(data.crew);
    const seen = Object.create(null);
    if (!trip.selected.length) errors.push('Chưa chọn tàu hoạt động');
    for (const b of data.boats) {
      if (!trip.selected.includes(b.id)) continue;
      const v = trip.boats[b.id];
      if (!v) continue;
      const count = (x) => x !== '' && x != null && Number.isInteger(Number(x)) && Number(x) >= 0;
      if (!count(v.guests)) errors.push(`${b.name}: thiếu số khách đăng ký`);
      if (!v.arrival || !v.departure) errors.push(`${b.name}: thiếu giờ vào/rời cảng`);
      if (!v.route) errors.push(`${b.name}: thiếu tuyến hành trình`);
      if (v.ticketGuests !== '' && v.ticketGuests != null && !count(v.ticketGuests)) errors.push(`${b.name}: số khách tính vé không hợp lệ`);
      if (v.children && !count(v.children)) errors.push(`${b.name}: số trẻ em không hợp lệ`);
      else if (count(v.guests) && Number(v.children || 0) > Number(v.guests)) errors.push(`${b.name}: số trẻ em nhiều hơn số khách đăng ký`);
      if (!v.crew.length) warnings.push(`${b.name}: chưa phân công thuyền viên`);
      for (const role of ['Thuyền trưởng', 'Máy trưởng']) {
        const n = v.crew.filter((m) => normRole(m.role) === role).length;
        if (!n) warnings.push(`${b.name}: chưa có ${role.toLowerCase()}`);
        if (n > 1) warnings.push(`${b.name}: có ${n} ${role.toLowerCase()}`);
      }
      for (const m of v.crew) {
        const p = crewById[m.id];
        if (!p) {
          errors.push(`${b.name}: có thuyền viên không còn trong danh bạ`);
          continue;
        }
        if (p.employmentStatus === 'left' && !employedOn(p, trip.id)) errors.push(`${p.name} đã nghỉ việc nhưng có tên trên ${b.name}`);
        else if (p.employmentStatus === 'paused') warnings.push(`${p.name} đang tạm nghỉ nên không được tính công`);
        if (seen[m.id]) errors.push(`${p.name} đang ở cả ${seen[m.id]} và ${b.name}`);
        seen[m.id] = b.name;
        if (leaveOn(data.leaves, m.id, trip.id)) errors.push(`${p.name} đang nghỉ nhưng có tên trên ${b.name}`);
        if (leaveOn(data.leaves, m.id, trip.id, 'pending')) warnings.push(`${p.name} có đơn xin nghỉ đang chờ duyệt`);
        if (p.doc !== undefined && (!p.doc || !p.dob)) warnings.push(`${b.name}: ${p.name} thiếu CCCD hoặc ngày sinh`);
        if (p.doc !== undefined) {
          const cert = memberCert(p, m);
          const left = daysUntil(cert.expiry, trip.id);
          if (left !== null && left < 0) warnings.push(`${p.name}: bằng đã hết hạn`);
        }
      }
    }
    return { errors, warnings };
  }

  /* Chỉ số tra cứu để tính công nhanh cho cả tháng. */
  /* Công của mỗi người trong tháng thuộc tàu nào.
     - Ngày có tên trong danh sách chạy tàu đã chốt: thuộc tàu chạy ngày đó.
     - Các ngày còn lại (tàu đỗ, nghỉ...): thuộc tàu gốc của người đó, trừ khi mọi ngày chạy tàu trong tháng đều ở tàu khác
       (đã sang hẳn tàu đó) thì thuộc tàu khác đó. */
  function boatPlan(index, keys, p) {
    const tripBoat = {};
    const count = {};
    for (const k of keys) {
      const t = index.trips[k];
      const b = t && t.locked && index.assigned[k] && index.assigned[k][p.id];
      if (b) { tripBoat[k] = b; count[b] = (count[b] || 0) + 1; }
    }
    let base = p.boatId;
    const others = Object.keys(count);
    if (others.length && !count[p.boatId]) base = others.sort((x, y) => count[y] - count[x])[0];
    return { base, tripBoat };
  }
  /* Nhân sự của bảng công một tàu trong một tháng: người có ngày công thuộc tàu đó, cộng người được thêm tay, trừ người bị bỏ khỏi bảng.
     boatOf(p, ngày) cho biết ngày đó thuộc tàu nào; ngày thuộc tàu khác hiện là "tàu ngoài" và không tính vào bảng này. */
  function sheetOverride(data, month, boatId) {
    const rec = (data.settings || []).find((x) => x.id === `sheet:${month}:${boatId}`);
    return { add: (rec && rec.add) || [], remove: (rec && rec.remove) || [] };
  }
  function sheetPeople(data, month, boatId, keys, index) {
    const o = sheetOverride(data, month, boatId);
    const plans = Object.create(null);
    const live = (p) => isWorking(p) || keys.some((k) => attendanceCode(index, k, p));
    const natural = Object.create(null);
    const rows = [];
    const removed = [];
    for (const p of data.crew) {
      if (!isBoatCrew(p) || !live(p)) continue;
      const plan = (plans[p.id] = boatPlan(index, keys, p));
      const own = keys.some((k) => employedOn(p, k) && (plan.tripBoat[k] || plan.base) === boatId);
      natural[p.id] = own;
      if (o.remove.includes(p.id)) { if (own) removed.push(p); continue; }
      if (own || o.add.includes(p.id)) rows.push(p);
    }
    const boatOf = (p, date) => (!natural[p.id] && o.add.includes(p.id) ? boatId : (plans[p.id] ? (plans[p.id].tripBoat[date] || plans[p.id].base) : p.boatId));
    return { rows, removed, override: o, boatOf };
  }

  function attendanceIndex(data) {
    const trips = indexBy(data.trips);
    const adjust = Object.create(null);
    for (const a of data.adjust) adjust[a.date + '|' + a.personId] = a;
    const leaves = Object.create(null);
    for (const l of data.leaves) if (l.status === 'approved') (leaves[l.personId] = leaves[l.personId] || []).push(l);
    const assigned = Object.create(null);
    for (const t of data.trips) {
      const m = (assigned[t.id] = Object.create(null));
      for (const bid of t.selected) for (const c of (t.boats[bid] || { crew: [] }).crew) m[c.id] = bid;
    }
    return { trips, adjust, leaves, assigned };
  }
  /* Thứ tự ưu tiên: sửa tay > nghỉ đã duyệt > danh sách ngày ĐÃ CHỐT (NĐ / X / P). */
  function attendanceCode(index, date, p) {
    if (!employedOn(p, date)) return '';
    const adj = index.adjust[date + '|' + p.id];
    if (adj) return adj.code === 'LV' ? 'X' : adj.code; // 'LV' là mã cũ (đã bỏ), nay dùng X
    const leave = (index.leaves[p.id] || []).find((l) => covers(l, date));
    if (leave) return leave.type;
    if (!isBoatCrew(p)) return ''; // văn phòng, tổ dịch vụ: không có lịch tàu, công do điều hành chấm tay
    const t = index.trips[date];
    if (!t || !t.locked) return '';
    if (index.assigned[date][p.id]) return 'NĐ';
    return p.boatId && !t.selected.includes(p.boatId) ? 'X' : 'P';
  }

  const RANK = ['thuyền trưởng', 'thuyền phó', 'máy trưởng', 'máy phó', 'thợ máy', 'thủy thủ', 'phục vụ'];
  function sortPeople(people, boats) {
    const order = indexBy(boats.map((b, i) => ({ id: b.id, i })));
    const boat = (p) => (order[p.boatId] ? order[p.boatId].i : 999);
    const rank = (p) => {
      const i = RANK.indexOf(primaryRole(p).toLocaleLowerCase('vi'));
      return i < 0 ? 99 : i;
    };
    return people.slice().sort((a, b) => boat(a) - boat(b) || rank(a) - rank(b) || byName(a, b));
  }

  /*
   * Áp một thay đổi lên bản dữ liệu trên máy (để thấy ngay, kể cả khi mất mạng).
   * Máy chủ áp cùng quy tắc và là nơi quyết định cuối cùng.
   */
  function applyOp(data, op, user) {
    const upsert = (list, rec) => {
      const i = list.findIndex((x) => x.id === rec.id);
      if (i < 0) list.push(rec);
      else list[i] = rec;
    };
    const remove = (list, id) => {
      const i = list.findIndex((x) => x.id === id);
      if (i >= 0) list.splice(i, 1);
    };
    const dropFromTrips = (leave) => {
      for (const t of data.trips) {
        if (!covers(leave, t.id)) continue;
        for (const bid in t.boats) t.boats[bid].crew = t.boats[bid].crew.filter((c) => c.id !== leave.personId);
      }
    };
    const keepV = (list, rec) => {
      const old = list.find((x) => x.id === rec.id);
      return Object.assign({}, rec, { v: old ? old.v : 0 });
    };
    switch (op.type) {
      case 'boat.save':
        upsert(data.boats, keepV(data.boats, clone(op.record)));
        data.boats.sort((a, b) => (a.order || 0) - (b.order || 0));
        break;
      case 'crew.save':
        upsert(data.crew, keepV(data.crew, clone(op.record)));
        break;
      case 'cert.save': {
        const person = data.crew.find((x) => x.id === op.personId);
        if (!person) break;
        person.certificates = person.certificates || [];
        const cur = person.certificates.find((c) => c.id === op.cert.id);
        if (cur) Object.assign(cur, clone(op.cert));
        else person.certificates.push(clone(op.cert));
        break;
      }
      case 'trip.save': {
        const rec = keepV(data.trips, clone(op.record));
        if (rec.locked && !rec.lockedBy) rec.lockedBy = user.username;
        upsert(data.trips, rec);
        break;
      }
      case 'leave.save': {
        const rec = keepV(data.leaves, clone(op.record));
        rec.status = user.role === 'staff' ? 'pending' : 'approved';
        rec.reason = '';
        upsert(data.leaves, rec);
        if (rec.status === 'approved') dropFromTrips(rec);
        break;
      }
      case 'leave.delete':
        remove(data.leaves, op.id);
        break;
      case 'leave.decide': {
        const l = data.leaves.find((x) => x.id === op.id);
        if (l) {
          l.status = op.decision;
          l.reason = op.reason || '';
          if (l.status === 'approved') dropFromTrips(l);
        }
        break;
      }
      case 'adjust.set': {
        const id = op.date + '|' + op.personId;
        if (!op.code) remove(data.adjust, id);
        else upsert(data.adjust, keepV(data.adjust, { id, date: op.date, personId: op.personId, code: op.code, reason: op.reason || '' }));
        break;
      }
      case 'roster.decide': {
        const r = (data.rosters || []).find((x) => x.id === op.id);
        if (r) Object.assign(r, { status: op.decision, note: op.note || '', decidedBy: user.username });
        break;
      }
      case 'plan.save': {
        data.plans = data.plans || [];
        const old = data.plans.find((x) => x.id === op.record.id);
        upsert(data.plans, keepV(data.plans, Object.assign({ status: 'draft', note: '' }, old, clone(op.record))));
        break;
      }
      case 'plan.decide': {
        const p = (data.plans || []).find((x) => x.id === op.id);
        if (p) Object.assign(p, { status: op.decision }, op.decision === 'submitted' ? {} : { note: op.note || '', decidedBy: user.username });
        break;
      }
      case 'plan.max':
        upsert(data.settings, keepV(data.settings, { id: 'planmax:' + op.month, value: Number(op.value) }));
        break;
      case 'sheet.set': {
        const id = `sheet:${op.month}:${op.boatId}`;
        if (!(op.add || []).length && !(op.remove || []).length) remove(data.settings, id);
        else upsert(data.settings, keepV(data.settings, { id, month: op.month, boatId: op.boatId, add: op.add || [], remove: (op.remove || []).filter((x) => !(op.add || []).includes(x)) }));
        break;
      }
      case 'quota.set':
        upsert(data.settings, keepV(data.settings, { id: 'quota:' + op.month, value: Number(op.value) }));
        break;
    }
    return data;
  }

  /* Bản ghi mà một thay đổi tác động tới. */
  function opTarget(op) {
    switch (op.type) {
      case 'boat.save': return ['boats', op.record.id];
      case 'crew.save': return ['crew', op.record.id];
      case 'cert.save': return ['crew', op.personId];
      case 'trip.save': return ['trips', op.record.id];
      case 'leave.save': return ['leaves', op.record.id];
      case 'leave.delete':
      case 'leave.decide': return ['leaves', op.id];
      case 'roster.decide': return ['rosters', op.id];
      case 'adjust.set': return ['adjust', op.date + '|' + op.personId];
      case 'quota.set': return ['settings', 'quota:' + op.month];
      case 'sheet.set': return ['settings', `sheet:${op.month}:${op.boatId}`];
      case 'plan.save': return ['plans', op.record.id];
      case 'plan.decide': return ['plans', op.id];
      case 'plan.max': return ['settings', 'planmax:' + op.month];
      default: return ['', ''];
    }
  }

  /* ---------- Lịch nghỉ dự kiến ---------- */
  const planMax = (data, month) => data.settings.find((s) => s.id === 'planmax:' + month)?.value ?? PLAN_MAX_DEFAULT;
  const isCook = (p) => [p.department, ...qualifications(p), p.primaryRole, ...splitRoles(p.concurrentRoles)].some((r) => /^(bếp|cấp dưỡng)/i.test(String(r || '').normalize('NFC')));
  /* Mỗi ngày tàu cần ít nhất một người của từng nhóm. */
  const PLAN_GROUPS = [
    { id: 'deck', label: 'thuyền trưởng hoặc thuyền phó', has: (p) => qualifications(p).some((r) => r === 'Thuyền trưởng' || r === 'Thuyền phó') },
    { id: 'engine', label: 'máy trưởng hoặc máy phó', has: (p) => qualifications(p).some((r) => r === 'Máy trưởng' || r === 'Máy phó') },
    { id: 'cook', label: 'bếp', has: isCook },
  ];
  /* Người trong bảng của một tàu: đang làm việc tại tàu, cùng người đã đăng ký trước khi chuyển đi. */
  function planPeople(data, boatId, plan) {
    const days = (plan && plan.days) || {};
    // Xếp theo chức danh như danh sách đi tàu.
    const rank = (p) => { const i = REPORT_ROLES.indexOf(primaryRole(p)); return i < 0 ? 99 : i; };
    return data.crew.filter((p) => (p.boatId === boatId && isWorking(p)) || days[p.id]).sort((a, b) => rank(a) - rank(b) || byOrder(a, b));
  }
  /* Cảnh báo: ngày thiếu vị trí, người vượt số ngày tối đa, nhóm chưa có hồ sơ. */
  function planCheck(data, boatId, month) {
    const plan = (data.plans || []).find((x) => x.id === boatId + '_' + month) || null;
    const days = (plan && plan.days) || {};
    const members = data.crew.filter((p) => p.boatId === boatId && isWorking(p));
    const max = planMax(data, month);
    const gaps = [], missing = [];
    for (const g of PLAN_GROUPS) {
      const group = members.filter(g.has);
      if (!group.length) { missing.push(g); continue; }
      const off = monthDays(month).map((d) => Number(d.slice(8))).filter((d) => group.every((p) => (days[p.id] || []).includes(d)));
      if (off.length) gaps.push({ id: g.id, label: g.label, days: off, people: group.map((p) => p.name) });
    }
    const over = planPeople(data, boatId, plan).filter((p) => (days[p.id] || []).length > max)
      .map((p) => ({ id: p.id, name: p.name, n: days[p.id].length }));
    return { plan, max, gaps, missing, over };
  }

  /*
   * So ngày nghỉ dự kiến (lịch tàu đăng ký) với ngày nghỉ thực tế (bảng công).
   * match = dự kiến và đã nghỉ; extra = nghỉ ngoài dự kiến; missed = dự kiến nhưng đã có công làm việc;
   * pending = dự kiến, ngày đã đến nhưng chưa chốt công; upcoming = dự kiến, chưa đến ngày.
   */
  function planCompare(data, index, month, p, today) {
    const planned = new Set();
    let status = '';
    for (const pl of data.plans || []) {
      if (pl.month !== month || !(pl.days && pl.days[p.id])) continue;
      pl.days[p.id].forEach((d) => planned.add(d));
      status = pl.status;
    }
    const r = { p, planned: [...planned].sort((a, b) => a - b), status, match: [], extra: [], missed: [], pending: [], upcoming: [] };
    for (const date of monthDays(month)) {
      if (!employedOn(p, date)) continue;
      const d = Number(date.slice(8));
      const leave = LEAVE_ATT_CODES.includes(attendanceCode(index, date, p));
      const plan = planned.has(d);
      if (plan && leave) r.match.push(d);
      else if (leave) r.extra.push(d);
      else if (plan) (date > today ? r.upcoming : attendanceCode(index, date, p) ? r.missed : r.pending).push(d);
    }
    return r;
  }

  const BUILD = '1.33.1';
  const api = { BUILD, WORK_ATT_CODES, congOf, congText, fmtCong, attTotals, planCompare, PLAN_STATUS, PLAN_MAX_DEFAULT, planMax, isCook, planPeople, planCheck, tickets, tripTotal, matchRoster, roleFromText,
    ROLE_NAMES, REPORT_ROLES, BUILTIN_ROLES, applyRoles, DEFAULT_AREAS, AREAS, applyAreas, areaOf, isBoatCrew, parseCode, formatCode, maxCode, nextEmployeeCode, DEPARTMENTS, LEAVE_TYPES, ATT_CODES, LEAVE_ATT_CODES, STATUS, EMPLOYMENT, TRIP_DEFAULTS, P_LIMIT_DEFAULT,
    clone, pad, todayISO, addDays, monthDays, viDate, weekday, toISO, daysUntil, checkCrew, OFFBOARD, CONTRACT_TYPES, seniority, seniorityText, milestone, contractIssues, offboarding, normRole, splitRoles, qualifications, primaryRole,
    certFor, memberCert, covers, leaveOn, isWorking, employedOn, isParked, byName, byOrder, newTrip, sortMembers, indexBy, tripIssues,
    attendanceIndex, sheetPeople, sheetOverride, attendanceCode, sortPeople, applyOp, opTarget,
  };
  root.Core = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
