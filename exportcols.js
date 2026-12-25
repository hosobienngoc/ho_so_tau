/* Xuất Excel có chọn cột: người dùng tích các trường cần xuất, chỉ xuất đúng các cột đó. */
(function () {
  'use strict';
  const { h, button } = UI;
  const C = Core;
  const KEY = 'bn.exportCols';
  const D = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? C.viDate(v) : v || '');
  const boatOf = (p, ctx) => (ctx.boats.find((b) => b.id === p.boatId) || {}).name || '';
  const when = (v, today) => { const n = C.daysUntil(v, today); return n == null ? '' : n < 0 ? `Quá ${-n} ngày` : `${n} ngày`; };

  /* [khoá, nhãn, nhóm, hàm lấy giá trị, nhạy cảm?] */
  const FIELDS = [
    ['employeeCode', 'Mã nhân viên', 'Cơ bản', (p) => p.employeeCode || ''],
    ['name', 'Họ và tên', 'Cơ bản', (p) => p.name],
    ['area', 'Khu vực', 'Cơ bản', (p) => (C.areaOf(p) || {}).name || ''],
    ['boat', 'Tàu', 'Cơ bản', (p, c) => boatOf(p, c)],
    ['primaryRole', 'Chức vụ chính', 'Cơ bản', (p) => C.primaryRole(p)],
    ['roles', 'Chức vụ kiêm nhiệm', 'Cơ bản', (p) => C.qualifications(p).filter((r) => r !== C.primaryRole(p)).join(', ')],
    ['department', 'Chức vụ theo hợp đồng', 'Cơ bản', (p) => p.department || ''],
    ['status', 'Trạng thái', 'Cơ bản', (p) => C.EMPLOYMENT[p.employmentStatus || 'working']],

    ['dob', 'Ngày sinh', 'Cá nhân', (p) => p.dob || ''],
    ['gender', 'Giới tính', 'Cá nhân', (p) => p.gender || ''],
    ['nationality', 'Quốc tịch', 'Cá nhân', (p) => p.nationality || ''],
    ['ethnicity', 'Dân tộc', 'Cá nhân', (p) => p.ethnicity || ''],
    ['marital', 'Tình trạng hôn nhân', 'Cá nhân', (p) => p.maritalStatus || ''],
    ['education', 'Trình độ học vấn', 'Cá nhân', (p) => p.educationLevel || ''],
    ['major', 'Chuyên ngành', 'Cá nhân', (p) => p.major || ''],
    ['birthplace', 'Nơi sinh', 'Cá nhân', (p) => p.birthplace || ''],
    ['hometown', 'Quê quán', 'Cá nhân', (p) => p.hometown || ''],
    ['address', 'Địa chỉ thường trú', 'Cá nhân', (p) => p.address || ''],
    ['currentAddress', 'Nơi ở hiện tại', 'Cá nhân', (p) => p.currentAddress || ''],

    ['phone', 'Điện thoại', 'Liên hệ', (p) => p.phone || ''],
    ['email', 'Email', 'Liên hệ', (p) => p.email || ''],
    ['emName', 'Người liên hệ khẩn cấp', 'Liên hệ', (p) => p.emergencyName || ''],
    ['emRel', 'Quan hệ (khẩn cấp)', 'Liên hệ', (p) => p.emergencyRelation || ''],
    ['emPhone', 'Điện thoại (khẩn cấp)', 'Liên hệ', (p) => p.emergencyPhone || ''],

    ['doc', 'Số CCCD', 'Giấy tờ, bảo hiểm', (p) => p.doc || '', true],
    ['docIssueDate', 'Ngày cấp CCCD', 'Giấy tờ, bảo hiểm', (p) => p.docIssueDate || ''],
    ['docIssuePlace', 'Nơi cấp CCCD', 'Giấy tờ, bảo hiểm', (p) => p.docIssuePlace || ''],
    ['taxCode', 'Mã số thuế', 'Giấy tờ, bảo hiểm', (p) => p.taxCode || '', true],
    ['socialInsurance', 'Số sổ BHXH', 'Giấy tờ, bảo hiểm', (p) => p.socialInsurance || '', true],
    ['healthInsurance', 'Số thẻ BHYT', 'Giấy tờ, bảo hiểm', (p) => p.healthInsurance || '', true],
    ['healthCheck', 'Hạn giấy khám sức khoẻ', 'Giấy tờ, bảo hiểm', (p) => D(p.healthCheckExpiry)],

    ['certNumber', 'Số bằng (chức vụ chính)', 'Bằng cấp', (p) => C.certFor(p, C.primaryRole(p)).number || ''],
    ['certExpiry', 'Hạn bằng (chức vụ chính)', 'Bằng cấp', (p) => D(C.certFor(p, C.primaryRole(p)).expiry)],
    ['certLeft', 'Bằng còn lại (chức vụ chính)', 'Bằng cấp', (p, c) => when(C.certFor(p, C.primaryRole(p)).expiry, c.today)],
    ['certAll', 'Tất cả bằng cấp (loại – số – hạn)', 'Bằng cấp', (p) => (p.certificates || []).map((x) => [x.type, x.number, x.expiry ? 'hạn ' + C.viDate(x.expiry) : ''].filter(Boolean).join(' – ')).join('; ')],

    ['hireDate', 'Ngày bắt đầu làm', 'Việc làm, hợp đồng', (p) => D(p.hireDate)],
    ['seniority', 'Thâm niên', 'Việc làm, hợp đồng', (p, c) => C.seniorityText(C.seniority(p, c.today))],
    ['probationEnd', 'Hết thử việc', 'Việc làm, hợp đồng', (p) => D(p.probationEnd)],
    ['terminationDate', 'Ngày nghỉ việc', 'Việc làm, hợp đồng', (p) => D(p.terminationDate)],
    ['contractType', 'Loại hợp đồng', 'Việc làm, hợp đồng', (p) => C.CONTRACT_TYPES[p.contractType] || ''],
    ['contractNumber', 'Số hợp đồng', 'Việc làm, hợp đồng', (p) => p.contractNumber || ''],
    ['contractSigned', 'Ngày ký hợp đồng', 'Việc làm, hợp đồng', (p) => D(p.contractSigned)],
    ['contractStart', 'Bắt đầu hợp đồng', 'Việc làm, hợp đồng', (p) => D(p.contractStart)],
    ['contractEnd', 'Hết hạn hợp đồng', 'Việc làm, hợp đồng', (p) => D(p.contractEnd)],
    ['contractState', 'Tình trạng hợp đồng', 'Việc làm, hợp đồng', (p, c) => ((p.employmentStatus || 'working') === 'working' ? C.contractIssues(p, c.today).map((x) => x.label).join('; ') || 'Bình thường' : '')],

    ['dependents', 'Số người phụ thuộc', 'Gia đình', (p) => p.dependents || ''],
    ['dependentsList', 'Danh sách người phụ thuộc', 'Gia đình', (p) => (p.dependentsList || []).map((d) => [d.name, d.relation, d.gender, d.dob].filter(Boolean).join(' – ')).join('; ')],

    ['bankName', 'Ngân hàng', 'Ngân hàng', (p) => p.bankName || '', true],
    ['bankAccount', 'Số tài khoản', 'Ngân hàng', (p) => p.bankAccount || '', true],
    ['bankHolder', 'Chủ tài khoản', 'Ngân hàng', (p) => p.bankHolder || '', true],
  ];
  const GROUPS = [...new Set(FIELDS.map((f) => f[2]))];
  const PRESETS = [
    ['Danh bạ liên lạc', ['employeeCode', 'name', 'area', 'boat', 'primaryRole', 'phone', 'emName', 'emRel', 'emPhone']],
    ['Hạn giấy tờ', ['employeeCode', 'name', 'boat', 'primaryRole', 'certNumber', 'certExpiry', 'certLeft', 'healthCheck']],
    ['Hợp đồng và thâm niên', ['employeeCode', 'name', 'area', 'status', 'hireDate', 'seniority', 'contractType', 'contractNumber', 'contractStart', 'contractEnd', 'contractState']],
    ['Hồ sơ BHXH, thuế', ['employeeCode', 'name', 'dob', 'gender', 'doc', 'taxCode', 'socialInsurance', 'healthInsurance', 'dependents', 'dependentsList']],
    ['Cơ bản', ['employeeCode', 'name', 'area', 'boat', 'primaryRole', 'status']],
  ];
  const DEFAULT = PRESETS[4][1];

  function saved() {
    try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); if (Array.isArray(v)) return v.filter((k) => FIELDS.some((f) => f[0] === k)); } catch (e) { /* bỏ qua */ }
    return DEFAULT.slice();
  }
  const remember = (keys) => { try { localStorage.setItem(KEY, JSON.stringify(keys)); } catch (e) { /* bỏ qua */ } };

  /* Dựng bảng xuất: header + dòng theo thứ tự cột trong danh mục. */
  function build(list, keys, data) {
    const cols = FIELDS.filter((f) => keys.includes(f[0]));
    const ctx = { boats: data.boats, today: C.todayISO() };
    return { cols, rows: [cols.map((f) => f[1]), ...list.map((p) => cols.map((f) => String(f[3](p, ctx) ?? '')))] };
  }

  function dialog(list, data, name) {
    let chosen = new Set(saved());
    const box = h('div', { id: 'exportCols' });
    const count = h('span.muted', { id: 'exportCount' });
    const draw = () => {
      count.textContent = `${chosen.size} cột · ${list.length} người`;
      box.replaceChildren(
        h('div.stat-chips', null, PRESETS.map(([label, keys]) => h('button', { type: 'button', class: 'chip', 'data-preset': label, onclick: () => { chosen = new Set(keys); draw(); } }, label)),
          h('button', { type: 'button', class: 'chip', id: 'colsAll', onclick: () => { chosen = new Set(FIELDS.map((f) => f[0])); draw(); } }, 'Chọn tất cả'),
          h('button', { type: 'button', class: 'chip', id: 'colsNone', onclick: () => { chosen = new Set(); draw(); } }, 'Bỏ chọn hết')),
        ...GROUPS.map((g) => {
          const fs = FIELDS.filter((f) => f[2] === g);
          const all = fs.every((f) => chosen.has(f[0]));
          return h('fieldset', null, h('legend', null, h('label.check', null, h('input', { type: 'checkbox', checked: all, 'data-group': g, onchange: (e) => { fs.forEach((f) => (e.target.checked ? chosen.add(f[0]) : chosen.delete(f[0]))); draw(); } }), g)),
            h('div.chips', null, fs.map((f) => h('label.check', null, h('input', { type: 'checkbox', checked: chosen.has(f[0]), 'data-col': f[0], onchange: (e) => { if (e.target.checked) chosen.add(f[0]); else chosen.delete(f[0]); count.textContent = `${chosen.size} cột · ${list.length} người`; } }), f[1] + (f[4] ? ' 🔒' : '')))));
        }),
        h('p.muted', null, '🔒 là thông tin nhạy cảm, chỉ chọn khi thật cần và không gửi tệp cho người không có thẩm quyền. Lựa chọn được nhớ cho lần sau.'));
    };
    draw();
    UI.modal('Xuất Excel – chọn cột', h('div.stack', null, box, count), (close) => [
      button('Huỷ', close),
      button('Xuất Excel', async () => {
        const keys = FIELDS.filter((f) => chosen.has(f[0])).map((f) => f[0]);
        if (!keys.length) return UI.toast('Hãy chọn ít nhất một cột.', 'bad');
        remember(keys);
        const t = build(list, keys, data);
        UI.download(await Excel.simple([{ name: 'Danh sach', rows: t.rows, widths: t.cols.map((f) => Math.max(10, Math.min(36, f[1].length + 4))) }]), name);
        close();
      }, 'primary', { id: 'exportGo' })], { wide: true });
  }

  self.ExportCols = { FIELDS, PRESETS, build, dialog };
})();
