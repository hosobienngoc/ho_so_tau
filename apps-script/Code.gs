/**
 * HỆ THỐNG QUẢN LÝ HỒ SƠ TÀU — BIỂN NGỌC
 * Google Apps Script (V8). Sheets làm cơ sở dữ liệu, Drive lưu file.
 * Giao diện chính chạy trên GitHub Pages và gọi doPost() (API JSON) của ứng dụng web này.
 * doGet() vẫn phục vụ giao diện cũ để các link/mã QR đã in tiếp tục mở được.
 *
 * Mã nguồn gốc: github.com/hosobienngoc/ho_so_tau (thư mục apps-script/). Xem HUONG_DAN.md.
 */

var APP = {
  NAME: 'Hồ sơ tàu Biển Ngọc',
  TZ: 'Asia/Ho_Chi_Minh',
  VERSION: '2.7.0', // tăng mỗi lần cập nhật; phải trùng "version" trong package.json
  DB_NAME: 'HoSoTau_DB',
  ROOT_FOLDER: 'HoSoTau - Bien Ngoc',
  BACKUP_FOLDER: 'SaoLuu',
  ARCHIVE_FOLDER: '_LuuTru',
  BOAT_FOLDER: 'Xuong',
  MAX_FILE_BYTES: 15 * 1024 * 1024,
  PW_ITER: 100,
  MAX_FAILS: 5,
  LOCK_MINUTES: 15
};

var SCHEMA = {
  Tau: ['ma_tau', 'ten_tau', 'so_dang_ky', 'loai_tau', 'trang_thai', 'nguoi_phu_trach', 'cong_khai', 'public_token', 'folder_id', 'ghi_chu', 'tao_luc', 'sua_luc', 'co_xuong', 'xuong_ten', 'xuong_so_dk', 'xuong_ghi_chu'],
  LoaiGiayTo: ['ma_loai', 'ten_loai', 'co_thoi_han', 'thoi_han_thang', 'bat_buoc', 'moc_nhac', 'thu_tu', 'trang_thai', 'doi_tuong', 'cac_han'],
  HoSo: ['id', 'ma_tau', 'ma_loai', 'so_hieu', 'co_quan_cap', 'ngay_cap', 'ngay_het_han', 'files', 'cong_khai', 'hieu_luc', 'thay_the_boi', 'ghi_chu', 'tao_boi', 'tao_luc', 'sua_boi', 'sua_luc', 'cac_han'],
  NguoiDung: ['username', 'ho_ten', 'email', 'sdt', 'vai_tro', 'tau', 'trang_thai', 'pw_hash', 'pw_salt', 'doi_mk', 'sai_lien_tiep', 'khoa_den', 'dang_nhap_cuoi', 'tao_luc', 'zalo_id', 'zalo_ten', 'hop_dong'],
  Phien: ['token_hash', 'username', 'het_han', 'tao_luc'],
  NhatKyNhac: ['key', 'ngay', 'ho_so_id', 'ma_tau', 'moc', 'kenh', 'nguoi_nhan'],
  NhatKy: ['thoi_gian', 'username', 'hanh_dong', 'doi_tuong', 'chi_tiet'],
  CauHinh: ['khoa', 'gia_tri', 'mo_ta'],
  LoaiHopDong: ['ma_loai', 'ten_loai', 'truong', 'moc_nhac', 'thu_tu', 'trang_thai'],
  HopDong: ['id', 'ma_loai', 'so_hop_dong', 'ten', 'doi_tac', 'mst', 'lien_he', 'gia_tri', 'ngay_ky', 'ngay_hieu_luc', 'ngay_het_han', 'nguoi_phu_trach', 'truong', 'tu_doc', 'files', 'hieu_luc', 'thay_the_boi', 'ghi_chu', 'ma_gui', 'tao_boi', 'tao_luc', 'sua_boi', 'sua_luc'],
  HopDongChu: ['hop_dong_id', 'file_id', 'phan', 'noi_dung']
};

/* Bảng thêm từ bản 2.4.0: tự tạo khi dùng lần đầu, hệ thống đang chạy không cần chạy lại setup(). */
var AUTO_TABLES = ['LoaiHopDong', 'HopDong', 'HopDongChu'];

var DEFAULT_CONFIG = [
  ['ten_he_thong', 'Hồ sơ tàu Biển Ngọc', 'Tên hiển thị trên giao diện và email'],
  ['dia_chi_giao_dien', 'https://hosobienngoc.github.io/ho_so_tau/', 'Địa chỉ giao diện web (GitHub Pages), dùng cho link trong email và mã QR'],
  ['mk_toi_thieu', '4', 'Số ký tự tối thiểu của mật khẩu'],
  ['nguong_sap_het_han', '30', 'Còn bao nhiêu ngày thì coi là "sắp hết hạn"'],
  ['moc_nhac_mac_dinh', '60,30,15,7', 'Các mốc nhắc (ngày trước hạn) nếu loại giấy không đặt riêng'],
  ['nhac_qua_han_moi_ngay', '7', 'Sau khi hết hạn, nhắc lại mỗi bao nhiêu ngày'],
  ['gio_nhac', '7', 'Giờ gửi nhắc hằng ngày (0-23, giờ Việt Nam)'],
  ['email_nhan_them', '', 'Email nhận thêm bản tổng hợp, cách nhau bằng dấu phẩy'],
  ['phien_ngay_ghi_nho', '7', 'Số ngày giữ đăng nhập khi chọn "Ghi nhớ"'],
  ['phien_gio', '8', 'Số giờ giữ đăng nhập khi không chọn "Ghi nhớ"'],
  ['ten_cong_ty', 'Biển Ngọc', 'Tên công ty mình (để nhận ra bên nào là đối tác khi tự đọc hợp đồng), cách nhau bằng dấu phẩy'],
  ['zalo_bot_bat', 'FALSE', 'TRUE để gửi nhắc qua Zalo Bot (miễn phí; mỗi người nhắn cho bot một lần để liên kết)'],
  ['zalo_bat', 'FALSE', 'TRUE để gửi nhắc qua Zalo ZNS (trả phí; cần OA doanh nghiệp đã xác thực và mẫu tin đã duyệt)'],
  ['zalo_template_id', '', 'Mã mẫu tin ZNS đã được Zalo duyệt'],
  ['zalo_app_id', '', 'App ID của ứng dụng Zalo liên kết với OA']
];

var DEFAULT_TYPES = [
  ['DANG_KY', 'Đăng ký', 'FALSE', '', 'TRUE', '', '1', 'Hoạt động'],
  ['DANG_KIEM', 'Đăng kiểm', 'TRUE', '12', 'TRUE', '', '2', 'Hoạt động'],
  ['VSATTP', 'Vệ sinh an toàn thực phẩm', 'TRUE', '36', 'TRUE', '', '3', 'Hoạt động'],
  ['BAO_HIEM', 'Bảo hiểm', 'TRUE', '12', 'TRUE', '', '4', 'Hoạt động']
];

/* Giấy tờ của xuồng chở khách đi kèm tàu (mỗi tàu một xuồng). Hồ sơ vẫn lưu theo mã tàu trong bảng HoSo,
 * phân biệt bằng loại giấy có doi_tuong = 'xuong'. Các loại dưới đây có sẵn mà không cần chạy lại setup();
 * chỉ ghi vào bảng LoaiGiayTo khi quản trị viên sửa. */
var BOAT = 'xuong';
var DEFAULT_BOAT_TYPES = [
  ['XUONG_DANG_KY', 'Đăng ký xuồng', 'FALSE', '', 'TRUE', '', '1', 'Hoạt động', BOAT],
  ['XUONG_DANG_KIEM', 'Đăng kiểm xuồng', 'TRUE', '12', 'TRUE', '', '2', 'Hoạt động', BOAT],
  ['XUONG_BAO_HIEM', 'Bảo hiểm xuồng', 'TRUE', '12', 'TRUE', '', '3', 'Hoạt động', BOAT]
];

// Loại hợp đồng ban đầu; tên loại và các mục cần đọc do quản trị viên tự sửa trong Quản trị → Loại hợp đồng
var DEFAULT_CONTRACT_TYPES = [
  ['DICH_VU', 'Hợp đồng dịch vụ'], ['MUA_BAN', 'Hợp đồng mua bán'], ['THUE', 'Hợp đồng thuê, cho thuê'], ['DAI_LY', 'Hợp đồng đại lý, hợp tác'], ['KHAC', 'Hợp đồng khác']
];

var ROLES = { admin: 'Quản trị', editor: 'Biên tập', viewer: 'Người xem' };
var CURRENT = 'Hiện hành';
var REPLACED = 'Đã thay thế';
var DELETED = 'Đã xóa';
var ACTIVE = 'Hoạt động';
var STOPPED = 'Ngừng';
var LOCKED = 'Khóa';

/* ============================================================
 * LỖI & TIỆN ÍCH
 * ============================================================ */

function AppError(message, code) {
  this.message = message;
  this.code = code || 'ERR';
  this.isApp = true;
}
AppError.prototype = Object.create(Error.prototype);

function fail_(msg, code) { throw new AppError(msg, code); }

function str_(v) {
  if (v === null || v === undefined) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return isNaN(v.getTime()) ? '' : Utilities.formatDate(v, APP.TZ, 'yyyy-MM-dd');
  }
  if (v === true) return 'TRUE';
  if (v === false) return 'FALSE';
  return String(v).trim();
}

function bool_(v) { return String(v).trim().toUpperCase() === 'TRUE'; }
function int_(v, d) { var n = parseInt(v, 10); return isNaN(n) ? d : n; }

function nowIso_() { return Utilities.formatDate(new Date(), APP.TZ, "yyyy-MM-dd'T'HH:mm:ss"); }
function today_() { return Utilities.formatDate(new Date(), APP.TZ, 'yyyy-MM-dd'); }

function isYmd_(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  var p = s.split('-').map(Number);
  var d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  return d.getUTCFullYear() === p[0] && d.getUTCMonth() === p[1] - 1 && d.getUTCDate() === p[2];
}

function ymdToUtc_(s) { var p = s.split('-').map(Number); return Date.UTC(p[0], p[1] - 1, p[2]); }
function daysBetween_(fromYmd, toYmd) { return Math.round((ymdToUtc_(toYmd) - ymdToUtc_(fromYmd)) / 86400000); }
function fmtVn_(ymd) { if (!ymd) return ''; var p = ymd.split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }

function addMinutesIso_(min) {
  return Utilities.formatDate(new Date(Date.now() + min * 60000), APP.TZ, "yyyy-MM-dd'T'HH:mm:ss");
}

function sha256_(text) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return bytes.map(function (b) { var v = (b < 0 ? b + 256 : b).toString(16); return v.length === 1 ? '0' + v : v; }).join('');
}

function hashPassword_(pw, salt) {
  var h = salt + '|' + pw;
  for (var i = 0; i < APP.PW_ITER; i++) h = sha256_(h + '|' + salt);
  return h;
}

function randomToken_() { return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''); }

function shortId_(prefix) {
  return prefix + Utilities.formatDate(new Date(), APP.TZ, 'yyMMdd') + '-' + Utilities.getUuid().replace(/-/g, '').slice(0, 6).toUpperCase();
}

function slug_(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30);
}

function safeName_(s) { return String(s).replace(/[\\/:*?"<>|#%]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80); }

function escHtml_(s) {
  return String(s === undefined || s === null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function props_() { return PropertiesService.getScriptProperties(); }
function prop_(k) { return props_().getProperty(k); }

/* ============================================================
 * LỚP DỮ LIỆU (Google Sheets)
 * ============================================================ */

var CTX = { ss: null, tables: {}, config: null };

function resetCtx_() { CTX = { ss: null, tables: {}, config: null }; }

function db_() {
  if (CTX.ss) return CTX.ss;
  var id = prop_('DB_ID');
  if (!id) fail_('Hệ thống chưa được cài đặt. Quản trị viên cần chạy hàm setup() một lần.', 'NOT_SETUP');
  CTX.ss = SpreadsheetApp.openById(id);
  return CTX.ss;
}

function Table_(name) {
  this.name = name;
  this.sh = db_().getSheetByName(name) || (AUTO_TABLES.indexOf(name) >= 0 ? createTable_(name) : null);
  if (!this.sh) fail_('Thiếu bảng ' + name + '. Hãy chạy lại setup().', 'NOT_SETUP');
  var values = this.sh.getDataRange().getValues();
  this.header = (values[0] || []).map(str_);
  // Bản cập nhật thêm cột mới: tự bổ sung tiêu đề cột còn thiếu, không cần chạy lại setup()
  var missing = this.header.length ? (SCHEMA[name] || []).filter(function (c) { return this.header.indexOf(c) < 0; }, this) : [];
  if (missing.length) {
    var need = this.header.length + missing.length;
    if (this.sh.getMaxColumns() < need) this.sh.insertColumnsAfter(this.sh.getMaxColumns(), need - this.sh.getMaxColumns());
    this.sh.getRange(1, this.header.length + 1, 1, missing.length).setValues([missing]).setFontWeight('bold').setBackground('#8B1E2E').setFontColor('#ffffff');
    this.header = this.header.concat(missing);
  }
  this.rows = [];
  for (var i = 1; i < values.length; i++) {
    var r = values[i], empty = true, o = {};
    for (var j = 0; j < this.header.length; j++) {
      o[this.header[j]] = str_(r[j]);
      if (o[this.header[j]] !== '') empty = false;
    }
    if (empty) continue;
    o._row = i + 1;
    this.rows.push(o);
  }
}

Table_.prototype.all = function () { return this.rows; };
Table_.prototype.find = function (fn) { for (var i = 0; i < this.rows.length; i++) if (fn(this.rows[i])) return this.rows[i]; return null; };
Table_.prototype.filter = function (fn) { return this.rows.filter(fn); };
Table_.prototype.by = function (col, val) { return this.find(function (r) { return r[col] === val; }); };

Table_.prototype._toArray = function (obj) {
  return this.header.map(function (h) { return str_(obj[h]); });
};

Table_.prototype.insert = function (obj) {
  var row = this.sh.getLastRow() + 1;
  var arr = this._toArray(obj);
  this.sh.getRange(row, 1, 1, arr.length).setNumberFormat('@').setValues([arr]);
  var copy = {};
  this.header.forEach(function (h, i) { copy[h] = arr[i]; });
  copy._row = row;
  this.rows.push(copy);
  return copy;
};

Table_.prototype.update = function (obj) {
  if (!obj._row) fail_('Thiếu vị trí dòng khi cập nhật ' + this.name);
  var arr = this._toArray(obj);
  this.sh.getRange(obj._row, 1, 1, arr.length).setNumberFormat('@').setValues([arr]);
  return obj;
};

Table_.prototype.removeWhere = function (fn) {
  var rowsToDelete = this.rows.filter(fn).map(function (r) { return r._row; }).sort(function (a, b) { return b - a; });
  var sh = this.sh;
  rowsToDelete.forEach(function (r) { sh.deleteRow(r); });
  delete CTX.tables[this.name];
  return rowsToDelete.length;
};

function createTable_(name) {
  var ss = db_(), sh;
  try { sh = ss.insertSheet(name); } catch (e) { return ss.getSheetByName(name); } // người khác vừa tạo xong
  var cols = SCHEMA[name], rows = [cols];
  if (name === 'LoaiHopDong') rows = rows.concat(contractTypeSeed_());
  sh.getRange(1, 1, rows.length, cols.length).setNumberFormat('@').setValues(rows);
  sh.getRange(1, 1, 1, cols.length).setFontWeight('bold').setBackground('#8B1E2E').setFontColor('#ffffff');
  sh.setFrozenRows(1);
  return sh;
}

function contractTypeSeed_() {
  return DEFAULT_CONTRACT_TYPES.map(function (t, i) { return [t[0], t[1], '[]', '', String(i + 1), ACTIVE]; });
}

function T_(name) {
  if (!CTX.tables[name]) CTX.tables[name] = new Table_(name);
  return CTX.tables[name];
}

function config_() {
  if (CTX.config) return CTX.config;
  var c = {};
  DEFAULT_CONFIG.forEach(function (d) { c[d[0]] = d[1]; });
  T_('CauHinh').all().forEach(function (r) { if (r.khoa) c[r.khoa] = r.gia_tri; });
  CTX.config = c;
  return c;
}

function logAction_(user, action, obj, detail) {
  try {
    T_('NhatKy').insert({ thoi_gian: nowIso_(), username: user ? user.username : '(hệ thống)', hanh_dong: action, doi_tuong: obj || '', chi_tiet: detail || '' });
  } catch (e) { console.error('log fail', e); }
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) fail_('Hệ thống đang bận, vui lòng thử lại sau vài giây.', 'BUSY');
  try { return fn(); } finally { lock.releaseLock(); }
}

/* ============================================================
 * CÀI ĐẶT (chạy một lần trong trình soạn thảo)
 * ============================================================ */

function setup() {
  var p = props_();
  var ss = null;
  var id = p.getProperty('DB_ID');
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  var root = getOrCreateRoot_();
  try { iconUrl_(); } catch (e) { /* biểu tượng là tùy chọn */ }
  if (!ss) {
    ss = SpreadsheetApp.create(APP.DB_NAME);
    var file = DriveApp.getFileById(ss.getId());
    file.moveTo(root);
    p.setProperty('DB_ID', ss.getId());
  }
  resetCtx_();
  CTX.ss = ss;

  Object.keys(SCHEMA).forEach(function (name) {
    var sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    var cols = SCHEMA[name];
    var existing = sh.getLastRow() > 0 ? sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0].map(str_) : [];
    var header = existing.filter(function (h) { return h; });
    cols.forEach(function (c) { if (header.indexOf(c) < 0) header.push(c); });
    if (sh.getMaxColumns() < header.length) sh.insertColumnsAfter(sh.getMaxColumns(), header.length - sh.getMaxColumns());
    sh.getRange(1, 1, sh.getMaxRows(), header.length).setNumberFormat('@');
    sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold').setBackground('#8B1E2E').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  });
  var def = ss.getSheetByName('Sheet1') || ss.getSheetByName('Trang tính1');
  if (def && ss.getSheets().length > 1) ss.deleteSheet(def);

  var cfg = T_('CauHinh');
  DEFAULT_CONFIG.forEach(function (d) { if (!cfg.by('khoa', d[0])) cfg.insert({ khoa: d[0], gia_tri: d[1], mo_ta: d[2] }); });

  var types = T_('LoaiGiayTo');
  if (types.all().length === 0) {
    DEFAULT_TYPES.forEach(function (t) {
      var o = {}; SCHEMA.LoaiGiayTo.forEach(function (h, i) { o[h] = t[i]; }); types.insert(o);
    });
  }

  if (T_('LoaiHopDong').all().length === 0) {
    contractTypeSeed_().forEach(function (r) { var o = {}; SCHEMA.LoaiHopDong.forEach(function (h, i) { o[h] = r[i]; }); T_('LoaiHopDong').insert(o); });
  }

  var users = T_('NguoiDung');
  var msg = [];
  if (users.all().length === 0) {
    var salt = randomToken_().slice(0, 16);
    var ownerEmail = '';
    try { ownerEmail = Session.getEffectiveUser().getEmail() || ''; } catch (e) { ownerEmail = ''; }
    users.insert({ username: 'admin', ho_ten: 'Quản trị viên', email: ownerEmail, vai_tro: 'admin', tau: '*', trang_thai: ACTIVE, pw_salt: salt, pw_hash: hashPassword_('admin', salt), doi_mk: 'TRUE', sai_lien_tiep: '0', tao_luc: nowIso_() });
    msg.push('Đã tạo tài khoản quản trị: tên đăng nhập "admin", mật khẩu "admin" (bắt buộc đổi ở lần đăng nhập đầu).');
  }

  installTriggers_();
  logAction_(null, 'setup', '', 'Cài đặt/kiểm tra hệ thống v' + APP.VERSION);
  msg.unshift('Cài đặt xong. CSDL: ' + ss.getUrl());
  msg.push('Thư mục hồ sơ: ' + root.getUrl());
  msg.push('Bước tiếp theo: Triển khai > Tùy chọn triển khai mới > Ứng dụng web (Thực thi với: Tôi; Ai có quyền: Bất kỳ ai).');
  var out = msg.join('\n');
  console.log(out);
  return out;
}

/* Biểu tượng khi "Thêm vào màn hình chính" trên điện thoại.
 * Apps Script bỏ qua thẻ <link rel="icon"> trong file HTML; chỉ nhận setFaviconUrl() với một link ảnh công khai.
 * Ảnh logo (192x192) được tạo một lần trong thư mục gốc, chia sẻ "ai có link đều xem được". */
var ICON_PNG_B64 = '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';

var ICON_512_B64 = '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';
var ICON_180_B64 = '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';

/* iPhone chỉ lấy biểu tượng từ trang ngoài cùng (của Google), nên cần một "trang biểu tượng" nhỏ
 * đặt trên dịch vụ web tĩnh (Netlify, GitHub Pages…): trang này có apple-touch-icon và manifest,
 * còn nội dung hệ thống chạy trong khung bên trong. */
function buildIconKit_(appUrl, name) {
  var short = name.length > 14 ? 'Hồ sơ tàu' : name;
  var escH = function (v) { return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var html = '<!DOCTYPE html>\n<html lang="vi">\n<head>\n<meta charset="utf-8">\n' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    '<title>' + escH(name) + '</title>\n' +
    '<link rel="apple-touch-icon" sizes="180x180" href="apple-touch-icon.png">\n' +
    '<link rel="icon" type="image/png" sizes="192x192" href="icon-192.png">\n' +
    '<link rel="manifest" href="manifest.webmanifest">\n' +
    '<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="mobile-web-app-capable" content="yes">\n' +
    '<meta name="apple-mobile-web-app-title" content="' + escH(short) + '">\n' +
    '<meta name="apple-mobile-web-app-status-bar-style" content="default">\n<meta name="theme-color" content="#ffffff">\n' +
    '<style>html,body{margin:0;height:100%;background:#fff}iframe{position:fixed;top:0;left:0;width:100%;height:100%;border:0}</style>\n' +
    '</head>\n<body>\n<iframe id="app" title="' + escH(name) + '" allow="clipboard-write; fullscreen"></iframe>\n' +
    '<noscript><p><a href="' + escH(appUrl) + '">Mở ' + escH(name) + '</a></p></noscript>\n' +
    '<script>\nvar APP_URL = ' + JSON.stringify(appUrl).replace(/</g, '\\u003c') + ';\n' +
    'var q = location.search.replace(/[^A-Za-z0-9_=&?\\-]/g, "");\n' +
    'document.getElementById("app").src = APP_URL + q;\n</script>\n</body>\n</html>\n';
  var manifest = JSON.stringify({ name: name, short_name: short, lang: 'vi', start_url: './', scope: './', display: 'standalone',
    background_color: '#ffffff', theme_color: '#ffffff',
    icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }] }, null, 2);
  var png = function (b64, n) { return Utilities.newBlob(Utilities.base64Decode(b64), 'image/png', n); };
  return Utilities.zip([
    Utilities.newBlob(html, 'text/html', 'index.html'),
    Utilities.newBlob(manifest, 'application/manifest+json', 'manifest.webmanifest'),
    png(ICON_180_B64, 'apple-touch-icon.png'), png(ICON_PNG_B64, 'icon-192.png'), png(ICON_512_B64, 'icon-512.png')
  ], 'trang-bieu-tuong.zip');
}

function hIconKit_() {
  var url = '';
  try { url = ScriptApp.getService().getUrl() || ''; } catch (e) { url = ''; }
  if (!/^https:\/\/script\.google\.com\//.test(url) && !/^http:\/\/localhost/.test(url)) fail_('Chưa lấy được link ứng dụng web. Hãy triển khai ứng dụng web trước.');
  url = url.replace(/\?.*$/, '');
  var zip = buildIconKit_(url, config_().ten_he_thong || APP.NAME);
  return { name: 'trang-bieu-tuong.zip', data: Utilities.base64Encode(zip.getBytes()), appUrl: url };
}

function iconUrl_() {
  var p = props_();
  var custom = p.getProperty('ICON_URL');
  if (custom) return custom;
  var id = p.getProperty('ICON_FILE_ID');
  if (!id) {
    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      id = p.getProperty('ICON_FILE_ID');
      if (!id) {
        var blob = Utilities.newBlob(Utilities.base64Decode(ICON_PNG_B64), 'image/png', 'bieu-tuong-ung-dung.png');
        var f = getOrCreateRoot_().createFile(blob);
        f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
        id = f.getId();
        p.setProperty('ICON_FILE_ID', id);
      }
    } finally { lock.releaseLock(); }
  }
  // tham số cuối kết thúc bằng .png để Apps Script nhận đúng loại ảnh
  return 'https://drive.google.com/uc?export=download&id=' + id + '&name=icon.png';
}

function getOrCreateRoot_() {
  var p = props_();
  var id = p.getProperty('ROOT_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* tạo lại */ } }
  var f = DriveApp.createFolder(APP.ROOT_FOLDER);
  p.setProperty('ROOT_FOLDER_ID', f.getId());
  return f;
}

function installTriggers_() {
  var handlers = ['dailyReminders', 'weeklyBackup', 'zaloBotSync'];
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (handlers.indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
  var hour = Math.min(23, Math.max(0, int_(config_().gio_nhac, 7)));
  ScriptApp.newTrigger('dailyReminders').timeBased().everyDays(1).atHour(hour).inTimezone(APP.TZ).create();
  ScriptApp.newTrigger('weeklyBackup').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(2).inTimezone(APP.TZ).create();
  // Zalo Bot: mỗi giờ đọc tin nhân viên nhắn cho bot (để quản trị viên liên kết tài khoản)
  if (zaloBotOn_()) ScriptApp.newTrigger('zaloBotSync').timeBased().everyHours(1).create();
}

/** Dùng khi quên mật khẩu admin: chạy hàm này trong trình soạn thảo. */
function resetAdminPassword() {
  resetCtx_();
  var u = T_('NguoiDung').by('username', 'admin');
  var salt = randomToken_().slice(0, 16);
  if (!u) {
    T_('NguoiDung').insert({ username: 'admin', ho_ten: 'Quản trị viên', vai_tro: 'admin', tau: '*', trang_thai: ACTIVE, pw_salt: salt, pw_hash: hashPassword_('admin', salt), doi_mk: 'TRUE', sai_lien_tiep: '0', tao_luc: nowIso_() });
  } else {
    u.pw_salt = salt; u.pw_hash = hashPassword_('admin', salt); u.doi_mk = 'TRUE'; u.sai_lien_tiep = '0'; u.khoa_den = ''; u.trang_thai = ACTIVE; u.vai_tro = 'admin';
    T_('NguoiDung').update(u);
  }
  logAction_(null, 'reset_admin', 'admin', 'Đặt lại mật khẩu admin từ trình soạn thảo');
  console.log('Đã đặt lại: tên đăng nhập "admin", mật khẩu "admin".');
}

/* ============================================================
 * WEB APP
 * ============================================================ */

function doGet(e) {
  var p = (e && e.parameter) || {};
  var clean = function (v) { return String(v || '').replace(/[^A-Za-z0-9_\-]/g, '').slice(0, 80); };
  var boot = { mode: p.p ? 'public' : 'app', publicToken: clean(p.p), openShip: clean(p.tau), openContract: clean(p.hd), appUrl: '', name: APP.NAME, ready: true, version: APP.VERSION };
  try { boot.appUrl = ScriptApp.getService().getUrl() || ''; } catch (err) { boot.appUrl = ''; }
  try { boot.name = config_().ten_he_thong || APP.NAME; } catch (err) { boot.ready = false; }
  if (boot.ready) boot.frontUrl = frontUrl_();
  var t = HtmlService.createTemplateFromFile('Index');
  t.boot = JSON.stringify(boot).replace(/</g, '\\u003c');
  var out = t.evaluate();
  if (boot.ready) { try { out.setFaviconUrl(iconUrl_()); } catch (err) { /* không có biểu tượng thì vẫn mở trang */ } }
  return out
    .setTitle(boot.name)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * API JSON cho giao diện trên GitHub Pages.
 * Trình duyệt gửi POST với Content-Type text/plain (không cần CORS preflight), thân là
 * {"token": "...", "action": "...", "payload": {...}}. Trả về cùng định dạng với api().
 */
function doPost(e) {
  if (e && e.parameter && e.parameter.zalo_hook) {
    try { zaloWebhook_(e); } catch (err) { console.error('zaloWebhook', err && err.message ? err.message : err); }
    return ContentService.createTextOutput('{"ok":true}').setMimeType(ContentService.MimeType.JSON);
  }
  var out;
  try {
    var body = e && e.postData ? JSON.parse(e.postData.contents || '{}') : {};
    if (!body || typeof body.action !== 'string') throw new Error('Thiếu thao tác.');
    out = api(body.token || null, body.action, body.payload || {});
  } catch (err) {
    out = JSON.stringify({ ok: false, error: 'Yêu cầu không hợp lệ: ' + (err && err.message ? err.message : String(err)), code: 'BAD_REQUEST' });
  }
  return ContentService.createTextOutput(out).setMimeType(ContentService.MimeType.JSON);
}

/** Địa chỉ giao diện dùng trong email và mã QR: GitHub Pages nếu đã cấu hình, nếu không thì link Apps Script. */
function frontUrl_() {
  var u = '';
  try { u = String(config_().dia_chi_giao_dien || '').trim(); } catch (e) { u = ''; }
  if (/^https:\/\/[^\s"'<>]+$/.test(u)) return u;
  try { return ScriptApp.getService().getUrl() || ''; } catch (e) { return ''; }
}

/**
 * Điểm vào duy nhất cho giao diện: google.script.run.api(token, action, payloadJson) hoặc doPost().
 * Trả về chuỗi JSON { ok, data } hoặc { ok:false, error }.
 */
function api(token, action, payloadJson) {
  resetCtx_();
  try {
    var h = HANDLERS[action];
    if (!h) fail_('Thao tác không hợp lệ: ' + action);
    var payload = {};
    if (payloadJson) payload = typeof payloadJson === 'string' ? JSON.parse(payloadJson) : payloadJson;
    var user = h.pub ? null : requireSession_(token);
    if (user && user.doi_mk === 'TRUE' && !h.allowMustChange) fail_('Bạn cần đổi mật khẩu trước khi tiếp tục.', 'MUST_CHANGE');
    if (h.admin && (!user || user.vai_tro !== 'admin')) fail_('Chỉ quản trị viên được làm thao tác này.', 'FORBIDDEN');
    var run = function () { return h.fn(user, payload, token); };
    var data = h.write ? withLock_(run) : run();
    return JSON.stringify({ ok: true, data: data === undefined ? null : data });
  } catch (err) {
    if (err && err.isApp) return JSON.stringify({ ok: false, error: err.message, code: err.code });
    console.error(action, err && err.stack ? err.stack : err);
    return JSON.stringify({ ok: false, error: 'Lỗi hệ thống: ' + (err && err.message ? err.message : String(err)), code: 'INTERNAL' });
  }
}

var HANDLERS = {
  login: { pub: true, write: true, fn: hLogin_ },
  logout: { pub: true, write: true, fn: hLogout_ },
  me: { allowMustChange: true, fn: function (u) { return publicUser_(u); } },
  changePassword: { allowMustChange: true, write: true, fn: hChangePassword_ },
  dashboard: { fn: hDashboard_ },
  listShips: { fn: hListShips_ },
  getShip: { fn: hGetShip_ },
  saveDoc: { write: true, fn: hSaveDoc_ },
  deleteDoc: { write: true, fn: hDeleteDoc_ },
  getFile: { fn: hGetFile_ },
  listTypes: { fn: hListTypes_ },
  readDates: { fn: hReadDates_ },
  // hợp đồng (quyền kiểm tra trong từng hàm)
  listContracts: { fn: hListContracts_ },
  getContract: { fn: hGetContract_ },
  getContractFile: { fn: hGetContractFile_ },
  searchContracts: { fn: hSearchContracts_ },
  readContract: { fn: hReadContract_ },
  readContractFields: { fn: hReadContractFields_ },
  saveContract: { write: true, fn: hSaveContract_ },
  endContract: { write: true, fn: hEndContract_ },
  rereadContract: { fn: hRereadContract_ },
  deleteContract: { admin: true, write: true, fn: hDeleteContract_ },
  listContractTypes: { admin: true, fn: contractTypes_ },
  saveContractType: { admin: true, write: true, fn: hSaveContractType_ },
  // quản trị
  saveShip: { admin: true, write: true, fn: hSaveShip_ },
  importShips: { admin: true, write: true, fn: hImportShips_ },
  boatTargets: { admin: true, fn: hBoatTargets_ },
  moveBoat: { admin: true, write: true, fn: hMoveBoat_ },
  regenPublicToken: { admin: true, write: true, fn: hRegenPublicToken_ },
  listUsers: { admin: true, fn: hListUsers_ },
  saveUser: { admin: true, write: true, fn: hSaveUser_ },
  saveType: { admin: true, write: true, fn: hSaveType_ },
  getConfig: { admin: true, fn: hGetConfig_ },
  iconKit: { admin: true, fn: hIconKit_ },
  saveConfig: { admin: true, write: true, fn: hSaveConfig_ },
  getLog: { admin: true, fn: hGetLog_ },
  previewReminders: { admin: true, fn: function () { return buildReminders_(false).summary; } },
  runReminders: { admin: true, write: true, fn: function () { return runReminders_(); } },
  testEmail: { admin: true, fn: hTestEmail_ },
  zaloPending: { admin: true, write: true, fn: hZaloPending_ },
  testZalo: { admin: true, write: true, fn: hTestZalo_ },
  // công khai
  publicShip: { pub: true, fn: hPublicShip_ },
  publicFile: { pub: true, fn: hPublicFile_ },
  getAsset: { pub: true, fn: hGetAsset_ }
};

/** Tải thư viện đọc PDF (pdf.js) khi cần, để trang mở nhanh. */
var ASSETS = ['PdfLib', 'PdfWorker'];
function hGetAsset_(_, p) {
  if (ASSETS.indexOf(p.name) < 0) fail_('Tài nguyên không hợp lệ.');
  var html;
  try { html = HtmlService.createHtmlOutputFromFile(p.name).getContent(); }
  catch (e) {
    var m = String(e && e.message || e);
    if (/malformed|không đúng định dạng/i.test(m)) fail_('File ' + p.name + '.html chưa đúng bản mới (cần bắt đầu bằng <script>). Hãy dán lại file từ bộ cài mới nhất.', 'BAD_ASSET');
    fail_('Không đọc được file ' + p.name + '.html: ' + m, 'NO_ASSET');
  }
  var a = html.indexOf('<script>'), b = html.lastIndexOf('</script>');
  if (a < 0 || b < a) fail_('File ' + p.name + '.html chưa đúng bản mới (cần bắt đầu bằng <script>). Hãy dán lại file từ bộ cài mới nhất.', 'BAD_ASSET');
  return html.slice(a + 8, b);
}

/* ============================================================
 * ĐĂNG NHẬP & PHIÊN
 * ============================================================ */

function publicUser_(u) {
  return { username: u.username, ho_ten: u.ho_ten, email: u.email, sdt: u.sdt, vai_tro: u.vai_tro, vai_tro_ten: ROLES[u.vai_tro] || u.vai_tro, tau: u.tau, trang_thai: u.trang_thai, doi_mk: u.doi_mk === 'TRUE', dang_nhap_cuoi: u.dang_nhap_cuoi, phien_ban: APP.VERSION, zalo: !!u.zalo_id, zalo_ten: u.zalo_ten || '', hop_dong: contractRight_(u), xuong: 2 }; // xuong 2: chuyển được xuồng sang tàu khác
}

function hLogin_(_, p) {
  var username = String(p.username || '').trim().toLowerCase();
  var password = String(p.password || '');
  if (!username || !password) fail_('Nhập tên đăng nhập và mật khẩu.');
  var users = T_('NguoiDung');
  var u = users.find(function (r) { return r.username.toLowerCase() === username; });
  var generic = 'Sai tên đăng nhập hoặc mật khẩu.';
  if (!u) { Utilities.sleep(300); fail_(generic, 'BAD_LOGIN'); }
  if (u.trang_thai === LOCKED) fail_('Tài khoản đã bị khóa. Liên hệ quản trị viên.', 'LOCKED');
  var now = nowIso_();
  if (u.khoa_den && u.khoa_den > now) fail_('Đăng nhập sai quá nhiều lần. Thử lại sau ' + u.khoa_den.slice(11, 16) + '.', 'TEMP_LOCKED');
  if (hashPassword_(password, u.pw_salt) !== u.pw_hash) {
    var fails = int_(u.sai_lien_tiep, 0) + 1;
    u.sai_lien_tiep = String(fails);
    if (fails >= APP.MAX_FAILS) { u.khoa_den = addMinutesIso_(APP.LOCK_MINUTES); u.sai_lien_tiep = '0'; logAction_(u, 'khoa_tam', u.username, 'Sai mật khẩu ' + APP.MAX_FAILS + ' lần'); }
    users.update(u);
    fail_(generic, 'BAD_LOGIN');
  }
  u.sai_lien_tiep = '0'; u.khoa_den = ''; u.dang_nhap_cuoi = now;
  users.update(u);
  var cfg = config_();
  var minutes = p.remember ? int_(cfg.phien_ngay_ghi_nho, 7) * 1440 : int_(cfg.phien_gio, 8) * 60;
  var token = randomToken_();
  var sessions = T_('Phien');
  if (sessions.all().length > 200) sessions.removeWhere(function (r) { return r.het_han < now; });
  T_('Phien').insert({ token_hash: sha256_(token), username: u.username, het_han: addMinutesIso_(minutes), tao_luc: now });
  logAction_(u, 'dang_nhap', u.username, '');
  return { token: token, user: publicUser_(u) };
}

function hLogout_(_, p, token) {
  if (!token) return true;
  var h = sha256_(token);
  T_('Phien').removeWhere(function (r) { return r.token_hash === h; });
  try { CacheService.getScriptCache().remove('s_' + h); } catch (e) { /* bỏ qua */ }
  return true;
}

function requireSession_(token) {
  if (!token) fail_('Vui lòng đăng nhập.', 'AUTH');
  var h = sha256_(String(token));
  var cache = CacheService.getScriptCache();
  var now = nowIso_();
  var cached = cache.get('s_' + h);
  var username = null;
  if (cached) {
    var parts = cached.split('|');
    if (parts[1] > now) username = parts[0];
  }
  if (!username) {
    var s = T_('Phien').by('token_hash', h);
    if (!s || s.het_han <= now) fail_('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.', 'AUTH');
    username = s.username;
    cache.put('s_' + h, username + '|' + s.het_han, 600);
  }
  var u = T_('NguoiDung').by('username', username);
  if (!u || u.trang_thai !== ACTIVE) { cache.remove('s_' + h); fail_('Tài khoản không còn hoạt động.', 'AUTH'); }
  return u;
}

function hChangePassword_(u, p) {
  var min = int_(config_().mk_toi_thieu, 4);
  var oldPw = String(p.oldPassword || ''), newPw = String(p.newPassword || '');
  if (hashPassword_(oldPw, u.pw_salt) !== u.pw_hash) fail_('Mật khẩu hiện tại không đúng.');
  if (newPw.length < min) fail_('Mật khẩu mới phải có ít nhất ' + min + ' ký tự.');
  if (newPw === oldPw) fail_('Mật khẩu mới phải khác mật khẩu cũ.');
  var salt = randomToken_().slice(0, 16);
  u.pw_salt = salt; u.pw_hash = hashPassword_(newPw, salt); u.doi_mk = 'FALSE';
  T_('NguoiDung').update(u);
  logAction_(u, 'doi_mat_khau', u.username, '');
  return publicUser_(u);
}

/* ============================================================
 * QUYỀN
 * ============================================================ */

function shipList_(u) {
  var t = String(u.tau || '').trim();
  if (u.vai_tro === 'admin' || t === '' || t === '*') return null; // null = tất cả
  return t.split(',').map(function (x) { return x.trim(); }).filter(String);
}
function canSee_(u, maTau) { var l = shipList_(u); return l === null || l.indexOf(maTau) >= 0; }
function canEdit_(u, maTau) { return u.vai_tro === 'admin' || (u.vai_tro === 'editor' && canSee_(u, maTau)); }
function mustSee_(u, maTau) { if (!canSee_(u, maTau)) fail_('Bạn không có quyền xem tàu này.', 'FORBIDDEN'); }
function mustEdit_(u, maTau) { if (!canEdit_(u, maTau)) fail_('Bạn không có quyền sửa hồ sơ tàu này.', 'FORBIDDEN'); }

/* ============================================================
 * TRẠNG THÁI HỒ SƠ
 * ============================================================ */

/* ---------- Giấy có nhiều hạn (VD đăng kiểm: định kỳ, hàng năm, trên đà, trung gian) ----------
 * LoaiGiayTo.cac_han: tên các hạn, cách nhau bằng dấu phẩy; trống = mặc định dưới đây; '-' = quản trị viên đã bỏ hết.
 * HoSo.cac_han: JSON [{ten, ngay}]. HoSo.ngay_het_han luôn là hạn gần nhất, nên trạng thái và sắp xếp dùng chung với giấy một hạn. */
var INSPECTION_HANS = 'Định kỳ, Hàng năm, Trên đà, Trung gian';
var DEFAULT_HANS = { DANG_KIEM: INSPECTION_HANS, XUONG_DANG_KIEM: INSPECTION_HANS };

function hanNames_(s) {
  var out = [];
  String(s || '').split(/[,;\n]+/).forEach(function (x) { x = x.replace(/\s+/g, ' ').trim().slice(0, 60); if (x && x !== '-' && out.indexOf(x) < 0) out.push(x); });
  return out.slice(0, 12);
}
function typeHans_(t) { return bool_(t.co_thoi_han) ? hanNames_(t.cac_han || DEFAULT_HANS[t.ma_loai]) : []; }
function docHans_(d) { return parseFiles_(d.cac_han).filter(function (h) { return h && h.ten && isYmd_(String(h.ngay)); }); }

/** Các hạn cần theo dõi của một hồ sơ, gộp những hạn trùng ngày; giấy một hạn thì ten = ''. */
function deadlines_(d) {
  var hans = docHans_(d), by = {};
  if (!hans.length) return d.ngay_het_han ? [{ ten: '', ngay: d.ngay_het_han }] : [];
  hans.forEach(function (h) { (by[h.ngay] = by[h.ngay] || []).push(h.ten); });
  return Object.keys(by).sort().map(function (ngay) { return { ten: by[ngay].join(', '), ngay: ngay }; });
}
function hanLabel_(tenLoai, h) { return tenLoai + (h.ten ? ' · ' + h.ten : ''); }

/** Mọi loại giấy: các dòng trong bảng LoaiGiayTo, cộng loại giấy xuồng mặc định chưa được ghi vào bảng. */
function allTypes_() {
  var rows = T_('LoaiGiayTo').all();
  return rows.concat(DEFAULT_BOAT_TYPES.filter(function (d) { return !rows.some(function (t) { return t.ma_loai === d[0]; }); })
    .map(function (d) { var o = {}; SCHEMA.LoaiGiayTo.forEach(function (h, i) { o[h] = d[i]; }); return o; }));
}

/** Tên trong map luôn cho biết giấy là của xuồng, để dùng thẳng ở tổng quan, email, Zalo, trang công khai. */
function typesMap_() {
  var m = {};
  allTypes_().forEach(function (t) {
    var c = {}; Object.keys(t).forEach(function (k) { c[k] = t[k]; });
    if (isBoatType_(c) && !/xuồng/i.test(c.ten_loai.normalize('NFC'))) c.ten_loai += ' (xuồng)';
    m[t.ma_loai] = c;
  });
  return m;
}

function isBoatType_(t) { return !!t && t.doi_tuong === BOAT; }
function hasBoat_(ship) { return ship.co_xuong !== 'FALSE'; } // để trống = có xuồng
function typeOrder_(t) { return (isBoatType_(t) ? 1000 : 0) + int_(t.thu_tu, 99); } // giấy của tàu trước, của xuồng sau

function docStatus_(doc, today, threshold) {
  if (!doc.ngay_het_han) return { code: 'ok', label: 'Vô thời hạn', days: null };
  var d = daysBetween_(today, doc.ngay_het_han);
  if (d < 0) return { code: 'expired', label: 'Hết hạn ' + (-d) + ' ngày', days: d };
  if (d === 0) return { code: 'expired', label: 'Hết hạn hôm nay', days: 0 };
  if (d <= threshold) return { code: 'soon', label: 'Còn ' + d + ' ngày', days: d };
  return { code: 'ok', label: 'Còn hạn', days: d };
}

/* Mỗi loại giấy của một tàu chỉ có MỘT bản hiện hành: bản mới nhất (theo ngày cấp, rồi thời điểm tạo).
 * Các bản cũ giữ lại làm lịch sử (Đã thay thế); trang công khai, nhắc hạn, thống kê chỉ dùng bản mới nhất. */
function docRank_(d) { return (d.ngay_cap || String(d.tao_luc || '').slice(0, 10)) + '|' + (d.tao_luc || ''); }
function latestIds_() {
  if (CTX.latest) return CTX.latest;
  var best = {}, types = typesMap_(), noBoat = {};
  T_('Tau').all().forEach(function (s) { if (!hasBoat_(s)) noBoat[s.ma_tau] = true; });
  T_('HoSo').all().forEach(function (d) {
    if (d.hieu_luc !== CURRENT) return;
    if (noBoat[d.ma_tau] && isBoatType_(types[d.ma_loai])) return; // tàu không còn xuồng: giữ hồ sơ nhưng không tính, không nhắc
    var k = d.ma_tau + '|' + d.ma_loai;
    if (!best[k] || docRank_(d) > docRank_(best[k])) best[k] = d;
  });
  var ids = {};
  Object.keys(best).forEach(function (k) { ids[best[k].id] = true; });
  CTX.latest = ids;
  return ids;
}
function isLive_(d) { return d.hieu_luc === CURRENT && !!latestIds_()[d.id]; }

function parseFiles_(s) { try { var a = JSON.parse(s || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }

function hansOut_(d, today, threshold) {
  return docHans_(d).map(function (h) { var st = docStatus_({ ngay_het_han: h.ngay }, today, threshold); return { ten: h.ten, ngay: h.ngay, status: st.code, status_label: st.label }; });
}

function docOut_(d, types, today, threshold, user) {
  var t = types[d.ma_loai] || {};
  var st = docStatus_(d, today, threshold);
  return {
    id: d.id, ma_tau: d.ma_tau, ma_loai: d.ma_loai, ten_loai: t.ten_loai || d.ma_loai, co_thoi_han: bool_(t.co_thoi_han),
    so_hieu: d.so_hieu, co_quan_cap: d.co_quan_cap, ngay_cap: d.ngay_cap, ngay_het_han: d.ngay_het_han, cac_han: hansOut_(d, today, threshold),
    files: parseFiles_(d.files), cong_khai: bool_(d.cong_khai), hieu_luc: d.hieu_luc, ghi_chu: d.ghi_chu,
    tao_boi: d.tao_boi, tao_luc: d.tao_luc, sua_boi: d.sua_boi, sua_luc: d.sua_luc,
    status: st.code, status_label: st.label, days: st.days,
    can_edit: user ? canEdit_(user, d.ma_tau) : false
  };
}

/** Tóm tắt trạng thái từng tàu: số giấy hết hạn, sắp hết hạn, thiếu giấy bắt buộc. */
function shipSummaries_(ships) {
  var today = today_();
  var threshold = int_(config_().nguong_sap_het_han, 30);
  var types = typesMap_();
  var required = Object.keys(types).filter(function (k) { return bool_(types[k].bat_buoc) && types[k].trang_thai !== STOPPED; });
  var docs = T_('HoSo').filter(isLive_);
  var byShip = {};
  docs.forEach(function (d) { (byShip[d.ma_tau] = byShip[d.ma_tau] || []).push(d); });
  return ships.map(function (s) {
    var list = byShip[s.ma_tau] || [];
    var sum = { expired: 0, soon: 0, ok: 0, missing: 0, total: list.length, missing_types: [] };
    list.forEach(function (d) { sum[docStatus_(d, today, threshold).code]++; });
    required.forEach(function (k) {
      if (isBoatType_(types[k]) && !hasBoat_(s)) return;
      if (!list.some(function (d) { return d.ma_loai === k; })) { sum.missing++; sum.missing_types.push(types[k].ten_loai); }
    });
    var overall = sum.expired ? 'expired' : sum.missing ? 'missing' : sum.soon ? 'soon' : 'ok';
    return { ship: s, summary: sum, overall: overall };
  });
}

function shipOut_(s, user) {
  var o = { ma_tau: s.ma_tau, ten_tau: s.ten_tau, so_dang_ky: s.so_dang_ky, loai_tau: s.loai_tau, trang_thai: s.trang_thai, nguoi_phu_trach: s.nguoi_phu_trach, cong_khai: bool_(s.cong_khai), ghi_chu: s.ghi_chu,
    co_xuong: hasBoat_(s), xuong_ten: s.xuong_ten || '', xuong_so_dk: s.xuong_so_dk || '', xuong_ghi_chu: s.xuong_ghi_chu || '' };
  if (user && (user.vai_tro === 'admin' || canEdit_(user, s.ma_tau))) o.public_token = s.cong_khai === 'TRUE' ? s.public_token : '';
  if (user && user.vai_tro === 'admin') { o.folder_url = s.folder_id ? 'https://drive.google.com/drive/folders/' + s.folder_id : ''; o.public_token = s.public_token; }
  return o;
}

/* ============================================================
 * XỬ LÝ: TỔNG QUAN, TÀU, HỒ SƠ
 * ============================================================ */

function visibleShips_(u, includeStopped) {
  return T_('Tau').filter(function (s) { return canSee_(u, s.ma_tau) && (includeStopped || s.trang_thai !== STOPPED); });
}

function hDashboard_(u) {
  var ships = visibleShips_(u, false);
  var sums = shipSummaries_(ships);
  var today = today_();
  var threshold = int_(config_().nguong_sap_het_han, 30);
  var types = typesMap_();
  var shipNames = {};
  ships.forEach(function (s) { shipNames[s.ma_tau] = s.ten_tau; });
  var items = T_('HoSo').filter(function (d) { return isLive_(d) && shipNames[d.ma_tau] !== undefined; })
    .map(function (d) { var o = docOut_(d, types, today, threshold, u); o.ten_tau = shipNames[d.ma_tau]; return o; })
    .filter(function (d) { return d.status !== 'ok'; })
    .sort(function (a, b) { return a.days - b.days; });
  var missing = [];
  sums.forEach(function (x) { x.summary.missing_types.forEach(function (t) { missing.push({ ma_tau: x.ship.ma_tau, ten_tau: x.ship.ten_tau, ten_loai: t }); }); });
  var counts = { ships: ships.length, expired: 0, soon: 0, missing: missing.length, ok_ships: 0 };
  items.forEach(function (d) { counts[d.status]++; });
  sums.forEach(function (x) { if (x.overall === 'ok') counts.ok_ships++; });
  var calendar = [];
  T_('HoSo').filter(function (d) { return isLive_(d) && d.ngay_het_han && shipNames[d.ma_tau] !== undefined; }).forEach(function (d) {
    deadlines_(d).forEach(function (h) {
      calendar.push({ d: h.ngay, ma_tau: d.ma_tau, ma_loai: d.ma_loai, ten_tau: shipNames[d.ma_tau], ten_loai: hanLabel_((types[d.ma_loai] || {}).ten_loai || d.ma_loai, h), so_hieu: d.so_hieu, status: docStatus_({ ngay_het_han: h.ngay }, today, threshold).code });
    });
  });
  calendar.sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; });
  var contracts = null;
  if (contractRight_(u)) {
    var cTypes = contractTypesMap_();
    contracts = T_('HopDong').filter(function (d) { return d.hieu_luc === CURRENT && d.ngay_het_han; })
      .map(function (d) { var o = contractOut_(d, cTypes, today, threshold); return { id: o.id, d: o.ngay_het_han, ten: contractName_(d), so_hieu: o.so_hop_dong, ten_loai: o.ten_loai, doi_tac: o.doi_tac, status: o.status, status_label: o.status_label, days: o.days }; })
      .sort(function (a, b) { return a.days - b.days; });
  }
  return { today: today, threshold: threshold, counts: counts, contracts: contracts, items: items.slice(0, 200), missing: missing.slice(0, 200), calendar: calendar.slice(0, 3000) };
}

function hListShips_(u, p) {
  var ships = visibleShips_(u, !!p.includeStopped);
  return shipSummaries_(ships).map(function (x) {
    var o = shipOut_(x.ship, u); o.summary = x.summary; o.overall = x.overall; o.can_edit = canEdit_(u, x.ship.ma_tau); return o;
  }).sort(function (a, b) { return a.ten_tau.localeCompare(b.ten_tau, 'vi'); });
}

function hGetShip_(u, p) {
  var s = T_('Tau').by('ma_tau', String(p.ma_tau || ''));
  if (!s) fail_('Không tìm thấy tàu.', 'NOT_FOUND');
  mustSee_(u, s.ma_tau);
  var today = today_();
  var threshold = int_(config_().nguong_sap_het_han, 30);
  var types = typesMap_();
  var docs = T_('HoSo').filter(function (d) { return d.ma_tau === s.ma_tau && d.hieu_luc !== DELETED; })
    .map(function (d) { return docOut_(d, types, today, threshold, u); });
  var groups = Object.keys(types).map(function (k) { return types[k]; })
    .filter(function (t) { return hasBoat_(s) || !isBoatType_(t); })
    .filter(function (t) { return t.trang_thai !== STOPPED || docs.some(function (d) { return d.ma_loai === t.ma_loai; }); })
    .sort(function (a, b) { return typeOrder_(a) - typeOrder_(b); })
    .map(function (t) {
      var mine = docs.filter(function (d) { return d.ma_loai === t.ma_loai; });
      var live = latestIds_();
      var byRank = function (a, b) { return docRank_(b).localeCompare(docRank_(a)); };
      var cur = mine.filter(function (d) { return d.hieu_luc === CURRENT && live[d.id]; });
      var hist = mine.filter(function (d) { return d.hieu_luc === REPLACED || (d.hieu_luc === CURRENT && !live[d.id]); }).sort(byRank);
      var st = cur.length === 0 ? (bool_(t.bat_buoc) && t.trang_thai !== STOPPED ? 'missing' : 'none') :
        cur.some(function (d) { return d.status === 'expired'; }) ? 'expired' : cur.some(function (d) { return d.status === 'soon'; }) ? 'soon' : 'ok';
      return { ma_loai: t.ma_loai, ten_loai: t.ten_loai, xuong: isBoatType_(t), co_thoi_han: bool_(t.co_thoi_han), bat_buoc: bool_(t.bat_buoc), thoi_han_thang: t.thoi_han_thang, status: st, current: cur, history: hist };
    });
  var sum = shipSummaries_([s])[0];
  var out = shipOut_(s, u);
  out.summary = sum.summary; out.overall = sum.overall;
  return { ship: out, groups: groups, can_edit: canEdit_(u, s.ma_tau), today: today };
}

function hListTypes_() {
  return allTypes_().sort(function (a, b) { return typeOrder_(a) - typeOrder_(b); }).map(function (t) {
    return { ma_loai: t.ma_loai, ten_loai: t.ten_loai, co_thoi_han: bool_(t.co_thoi_han), thoi_han_thang: t.thoi_han_thang, bat_buoc: bool_(t.bat_buoc), moc_nhac: t.moc_nhac, thu_tu: int_(t.thu_tu, 99), trang_thai: t.trang_thai || ACTIVE, xuong: isBoatType_(t), cac_han: typeHans_(t) };
  });
}

/* ---------- Drive ---------- */

function rootFolder_() {
  var id = prop_('ROOT_FOLDER_ID');
  if (!id) fail_('Chưa có thư mục gốc. Hãy chạy setup().', 'NOT_SETUP');
  return DriveApp.getFolderById(id);
}

function childFolder_(parent, name) {
  var it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function subFolder_(parent, name) { var it = parent.getFoldersByName(name); return it.hasNext() ? it.next() : null; }

function shipFolder_(ship) {
  if (ship.folder_id) { try { return DriveApp.getFolderById(ship.folder_id); } catch (e) { /* tạo lại */ } }
  var f = childFolder_(rootFolder_(), safeName_(ship.ma_tau + '_' + ship.ten_tau));
  ship.folder_id = f.getId();
  T_('Tau').update(ship);
  return f;
}

function typeFolder_(ship, type) { return childFolder_(isBoatType_(type) ? childFolder_(shipFolder_(ship), APP.BOAT_FOLDER) : shipFolder_(ship), safeName_(type.ma_loai + '_' + type.ten_loai)); }
function archiveFolder_(ship) { return childFolder_(shipFolder_(ship), APP.ARCHIVE_FOLDER); }

function moveToArchive_(ship, fileIds) {
  if (!fileIds.length) return;
  var arch = archiveFolder_(ship);
  fileIds.forEach(function (id) { try { DriveApp.getFileById(id).moveTo(arch); } catch (e) { console.error('archive fail', id, e); } });
}

function extOf_(name, mime) {
  var m = /\.([A-Za-z0-9]{2,5})$/.exec(name || '');
  if (m) return m[1].toLowerCase();
  return { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic' }[mime] || 'bin';
}

var ALLOWED_MIME = /^(application\/pdf|image\/(jpeg|png|webp|gif|heic|heif))$/;

/** Lưu các file tải lên vào một thư mục Drive. nameOf(i): tên file chưa có đuôi. */
function storeUploads_(folder, uploads, allowed, allowedMsg, nameOf) {
  var list = (uploads || []).map(function (f) {
    if (!f || !f.data) fail_('Tệp tải lên bị lỗi.');
    var mime = String(f.mime || 'application/octet-stream');
    if (!allowed.test(mime)) fail_(allowedMsg + ': "' + f.name + '".');
    var bytes = Utilities.base64Decode(f.data);
    if (bytes.length > APP.MAX_FILE_BYTES) fail_('Tệp "' + f.name + '" quá lớn (tối đa 15 MB).');
    return { mime: mime, bytes: bytes, goc: f.name };
  });
  return list.map(function (f, i) {
    var name = safeName_(nameOf(i)) + '.' + extOf_(f.goc, f.mime);
    var file = folder.createFile(Utilities.newBlob(f.bytes, f.mime, name));
    return { id: file.getId(), name: name, mime: f.mime, size: f.bytes.length, goc: safeName_(f.goc || '') };
  });
}

function saveUploads_(ship, type, doc, uploads) {
  var existing = parseFiles_(doc.files).length;
  return storeUploads_(typeFolder_(ship, type), uploads, ALLOWED_MIME, 'Chỉ nhận ảnh (JPG, PNG, WEBP, HEIC) hoặc PDF', function (i) {
    return [ship.ma_tau, type.ma_loai, doc.ngay_cap || today_(), 'p' + (existing + i + 1)].join('_');
  });
}

/* ---------- Lưu / gia hạn / xóa hồ sơ ---------- */

function hSaveDoc_(u, p) {
  var ships = T_('Tau'), docsT = T_('HoSo');
  var types = typesMap_();
  var isNew = !p.id;
  var doc = isNew ? null : docsT.by('id', String(p.id));
  if (!isNew && (!doc || doc.hieu_luc === DELETED)) fail_('Không tìm thấy hồ sơ.', 'NOT_FOUND');
  var maTau = isNew ? String(p.ma_tau || '') : doc.ma_tau;
  var ship = ships.by('ma_tau', maTau);
  if (!ship) fail_('Không tìm thấy tàu.', 'NOT_FOUND');
  mustEdit_(u, maTau);
  var maLoai = isNew ? String(p.ma_loai || '') : doc.ma_loai;
  var type = types[maLoai];
  if (!type) fail_('Loại giấy tờ không hợp lệ.');
  if (isBoatType_(type) && !hasBoat_(ship)) fail_('Tàu này đang được đánh dấu là không có xuồng. Quản trị viên bật lại trong "Sửa thông tin tàu".');
  if (isNew && type.trang_thai === STOPPED) fail_('Loại giấy này đã ngừng sử dụng.');

  var so = str_(p.so_hieu), cq = str_(p.co_quan_cap), cap = str_(p.ngay_cap), het = str_(p.ngay_het_han), note = str_(p.ghi_chu);
  if (cap && !isYmd_(cap)) fail_('Ngày cấp không hợp lệ.');
  if (het && !isYmd_(het)) fail_('Ngày hết hạn không hợp lệ.');
  // Nhiều hạn: ngày hết hạn là hạn gần nhất. Giao diện cũ không gửi cac_han: giữ các hạn đang có, trừ khi ngày hết hạn bị sửa.
  var hans = !isNew && p.cac_han === undefined && het === doc.ngay_het_han ? docHans_(doc) : [];
  if (Array.isArray(p.cac_han) && bool_(type.co_thoi_han)) {
    p.cac_han.slice(0, 20).forEach(function (h) {
      var ten = hanNames_(h && h.ten)[0], ngay = str_(h && h.ngay);
      if (!ten || !ngay) return;
      if (!isYmd_(ngay)) fail_('Hạn "' + ten + '" không hợp lệ.');
      if (cap && ngay < cap) fail_('Hạn "' + ten + '" phải sau ngày cấp.');
      hans.push({ ten: ten, ngay: ngay });
    });
    if (hans.length) het = hans.map(function (h) { return h.ngay; }).sort()[0];
  }
  var hansJson = hans.length ? JSON.stringify(hans) : '';
  if (bool_(type.co_thoi_han) && !het) fail_('Loại giấy "' + type.ten_loai + '" cần có ngày hết hạn.');
  if (!bool_(type.co_thoi_han)) het = '';
  if (cap && het && het < cap) fail_('Ngày hết hạn phải sau ngày cấp.');
  if (cap && cap > today_()) fail_('Ngày cấp không được ở tương lai.');
  var uploads = p.uploads || [];
  var removeIds = (p.removeFileIds || []).map(String);
  var now = nowIso_();

  if (isNew) {
    var replaced = null;
    if (p.thay_the_id) {
      replaced = docsT.by('id', String(p.thay_the_id));
      if (!replaced || replaced.ma_tau !== maTau || replaced.hieu_luc === DELETED) fail_('Hồ sơ cần thay thế không hợp lệ.');
      if (replaced.ma_loai !== maLoai) fail_('Bản thay thế phải cùng loại giấy.');
      if (replaced.hieu_luc !== CURRENT) {
        // Bản cần thay đã được thay rồi: thường do lần bấm Lưu trước đã lưu xong nhưng điện thoại
        // không nhận được trả lời (mạng 4G chập chờn khi tải file lớn), hoặc trang đang mở đã cũ.
        var head = docsT.by('id', replaced.thay_the_boi);
        for (var hop = 0; head && head.hieu_luc === REPLACED && head.thay_the_boi && hop < 50; hop++) head = docsT.by('id', head.thay_the_boi);
        if (head && head.hieu_luc === CURRENT && head.ma_tau === maTau && head.ma_loai === maLoai &&
            head.tao_boi === u.username && head.so_hieu === so && head.ngay_cap === cap && head.ngay_het_han === het && (head.cac_han || '') === hansJson) {
          // Cùng người, cùng nội dung: đây là lần gửi lại của bản đã lưu, trả về bản đó, không tạo bản trùng.
          return docOut_(head, types, today_(), int_(config_().nguong_sap_het_han, 30), u);
        }
        // Khác nội dung: lưu như bản mới của loại giấy này, bản nào cấp mới nhất sẽ là bản hiện hành.
        replaced = null;
      }
    }
    if (!uploads.length && !p.allowNoFile) fail_('Hãy đính kèm ít nhất một ảnh hoặc file PDF.');
    doc = { id: shortId_('HS'), ma_tau: maTau, ma_loai: maLoai, so_hieu: so, co_quan_cap: cq, ngay_cap: cap, ngay_het_han: het, files: '[]', cong_khai: p.cong_khai ? 'TRUE' : 'FALSE', hieu_luc: CURRENT, thay_the_boi: '', ghi_chu: note, tao_boi: u.username, tao_luc: now, sua_boi: u.username, sua_luc: now, cac_han: hansJson };
    var saved = saveUploads_(ship, type, doc, uploads);
    doc.files = JSON.stringify(saved);
    // Các bản hiện hành cùng loại của tàu này: bản mới nhất giữ hiện hành, các bản khác chuyển thành lịch sử (không xóa file).
    var group = docsT.filter(function (d) { return d.ma_tau === maTau && d.ma_loai === maLoai && d.hieu_luc === CURRENT; });
    doc = docsT.insert(doc);
    var newest = doc;
    if (!replaced) group.forEach(function (d) { if (docRank_(d) > docRank_(newest)) newest = d; });
    var older = group.concat([doc]).filter(function (d) { return d !== newest; });
    older.forEach(function (d) {
      d.hieu_luc = REPLACED; d.thay_the_boi = newest.id; d.sua_boi = u.username; d.sua_luc = now;
      docsT.update(d);
      moveToArchive_(ship, parseFiles_(d.files).map(function (f) { return f.id; }));
    });
    CTX.latest = null;
    var oldIds = older.filter(function (d) { return d !== doc; }).map(function (d) { return d.id; });
    logAction_(u, replaced ? 'gia_han' : newest !== doc ? 'them_ban_cu' : oldIds.length ? 'ban_moi' : 'them_ho_so', doc.id,
      ship.ten_tau + ' · ' + type.ten_loai + (oldIds.length ? ' (thay ' + oldIds.join(', ') + ')' : newest !== doc ? ' (lưu vào lịch sử, bản hiện hành ' + newest.id + ')' : ''));
  } else {
    var files = parseFiles_(doc.files);
    var removed = files.filter(function (f) { return removeIds.indexOf(f.id) >= 0; });
    files = files.filter(function (f) { return removeIds.indexOf(f.id) < 0; });
    doc.so_hieu = so; doc.co_quan_cap = cq; doc.ngay_cap = cap; doc.ngay_het_han = het; doc.cac_han = hansJson; doc.ghi_chu = note;
    doc.cong_khai = p.cong_khai ? 'TRUE' : 'FALSE';
    doc.files = JSON.stringify(files);
    var added = saveUploads_(ship, type, doc, uploads);
    files = files.concat(added);
    if (!files.length && !p.allowNoFile) fail_('Hồ sơ cần ít nhất một file đính kèm.');
    doc.files = JSON.stringify(files);
    doc.sua_boi = u.username; doc.sua_luc = now;
    docsT.update(doc);
    moveToArchive_(ship, removed.map(function (f) { return f.id; }));
    logAction_(u, 'sua_ho_so', doc.id, ship.ten_tau + ' · ' + type.ten_loai);
  }
  return docOut_(doc, types, today_(), int_(config_().nguong_sap_het_han, 30), u);
}

function hDeleteDoc_(u, p) {
  var d = T_('HoSo').by('id', String(p.id || ''));
  if (!d || d.hieu_luc === DELETED) fail_('Không tìm thấy hồ sơ.', 'NOT_FOUND');
  if (u.vai_tro !== 'admin') fail_('Chỉ quản trị viên được xóa hồ sơ.', 'FORBIDDEN');
  var ship = T_('Tau').by('ma_tau', d.ma_tau);
  var wasCurrent = d.hieu_luc === CURRENT;
  d.hieu_luc = DELETED; d.sua_boi = u.username; d.sua_luc = nowIso_();
  T_('HoSo').update(d);
  if (ship) moveToArchive_(ship, parseFiles_(d.files).map(function (f) { return f.id; }));
  // Xóa nhầm bản mới nhất: bản trước đó (nó đã thay thế) trở lại làm bản hiện hành.
  var restored = null;
  if (wasCurrent && !T_('HoSo').find(function (x) { return x.ma_tau === d.ma_tau && x.ma_loai === d.ma_loai && x.hieu_luc === CURRENT; })) {
    T_('HoSo').filter(function (x) { return x.ma_tau === d.ma_tau && x.ma_loai === d.ma_loai && x.hieu_luc === REPLACED && x.thay_the_boi === d.id; })
      .forEach(function (x) { if (!restored || docRank_(x) > docRank_(restored)) restored = x; });
    if (restored) { restored.hieu_luc = CURRENT; restored.thay_the_boi = ''; restored.sua_boi = u.username; restored.sua_luc = d.sua_luc; T_('HoSo').update(restored); }
  }
  CTX.latest = null;
  logAction_(u, 'xoa_ho_so', d.id, (ship ? ship.ten_tau : d.ma_tau) + ' · ' + d.ma_loai + (restored ? ' (khôi phục bản trước ' + restored.id + ')' : ''));
  return true;
}

function fileOut_(fileId, meta) {
  var file = DriveApp.getFileById(fileId);
  var blob = file.getBlob();
  var bytes = blob.getBytes();
  return { id: fileId, name: meta && meta.name ? meta.name : file.getName(), mime: blob.getContentType() || (meta && meta.mime) || 'application/octet-stream', data: Utilities.base64Encode(bytes), size: bytes.length };
}

function hGetFile_(u, p) {
  var fid = String(p.fileId || '');
  var doc = T_('HoSo').find(function (d) { return d.hieu_luc !== DELETED && parseFiles_(d.files).some(function (f) { return f.id === fid; }); });
  if (!doc) fail_('Không tìm thấy file.', 'NOT_FOUND');
  mustSee_(u, doc.ma_tau);
  var meta = parseFiles_(doc.files).filter(function (f) { return f.id === fid; })[0];
  return fileOut_(fid, meta);
}

/* ============================================================
 * TỰ ĐỌC NGÀY CẤP / NGÀY HẾT HẠN TỪ FILE (OCR của Google Drive, miễn phí)
 * ============================================================ */

var OCR_MAX_BYTES = 10 * 1024 * 1024;
var OCR_MIME = /^(application\/pdf|image\/(jpeg|png|webp|gif)|application\/msword|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document)$/;

/** p.text: chữ có sẵn (PDF có lớp chữ); p.file: {name, mime, data(base64)} ảnh hoặc PDF để Google Drive đọc chữ. */
function hReadDates_(u, p) {
  if (u.vai_tro === 'viewer') fail_('Bạn không có quyền thêm hồ sơ.', 'FORBIDDEN');
  var text = String(p.text || '').slice(0, 60000), source = 'text';
  var found = text ? parseDocDates_(text, today_()) : null;
  if ((!found || !found.ngay_het_han) && p.file && p.file.data) {
    var mime = String(p.file.mime || '');
    if (!/^(application\/pdf|image\/(jpeg|png|webp|gif))$/.test(mime)) fail_('Chỉ đọc được ảnh JPG/PNG hoặc PDF.');
    var bytes = Utilities.base64Decode(p.file.data);
    if (bytes.length > OCR_MAX_BYTES) fail_('File quá lớn để đọc tự động.');
    var ocr = ocrText_(bytes, mime, p.file.name || 'giay-to');
    text = (text ? text + '\n' : '') + ocr;
    source = 'ocr';
    found = parseDocDates_(text, today_());
  }
  found = found || parseDocDates_('', today_());
  found.cac_han = readHans_(text, hanNames_((p.cac_han || []).join(',')));
  if (found.cac_han.length) {
    found.ngay_het_han = found.cac_han.map(function (h) { return h.ngay; }).sort()[0];
    if (found.ngay_cap > found.ngay_het_han || found.cac_han.some(function (h) { return h.ngay === found.ngay_cap; })) found.ngay_cap = '';
  }
  found.source = source;
  found.preview = text.replace(/\s+/g, ' ').trim().slice(0, 400);
  return found;
}

/** Tải file lên Drive dưới dạng Google Docs (Drive tự nhận dạng chữ), lấy chữ ra rồi xóa ngay bản tạm. */
function ocrText_(bytes, mime, name) {
  var tok = ScriptApp.getOAuthToken();
  var auth = { Authorization: 'Bearer ' + tok };
  var boundary = 'hst' + Utilities.getUuid().replace(/-/g, '');
  var meta = { name: 'tam-doc-chu-' + safeName_(name), mimeType: 'application/vnd.google-apps.document' };
  var root = prop_('ROOT_FOLDER_ID'); if (root) meta.parents = [root];
  var head = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta) + '\r\n--' + boundary + '\r\nContent-Type: ' + mime + '\r\n\r\n';
  var tail = '\r\n--' + boundary + '--';
  var payload = Utilities.newBlob(head).getBytes().concat(bytes, Utilities.newBlob(tail).getBytes());
  var up = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&ocrLanguage=vi&fields=id', {
    method: 'post', contentType: 'multipart/related; boundary=' + boundary, payload: payload, headers: auth, muteHttpExceptions: true
  });
  if (up.getResponseCode() >= 300) {
    var msg = up.getContentText();
    if (/has not been used|is disabled|accessNotConfigured/i.test(msg)) fail_('Chưa bật dịch vụ Drive API cho Apps Script (cần cập nhật appsscript.json mới).', 'OCR_SETUP');
    fail_('Google không đọc được file này (mã ' + up.getResponseCode() + ').', 'OCR_FAIL');
  }
  var id = JSON.parse(up.getContentText()).id;
  try {
    var ex = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + id + '/export?mimeType=text%2Fplain', { headers: auth, muteHttpExceptions: true });
    if (ex.getResponseCode() >= 300) fail_('Không lấy được chữ từ file (mã ' + ex.getResponseCode() + ').', 'OCR_FAIL');
    return ex.getContentText();
  } finally {
    try { UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + id, { method: 'delete', headers: auth, muteHttpExceptions: true }); } catch (e) { /* bản tạm */ }
  }
}

/* Bỏ dấu tiếng Việt từng ký tự (giữ nguyên độ dài chuỗi để vị trí khớp với bản gốc). */
function foldVi_(s) {
  var out = '';
  for (var i = 0; i < s.length; i++) {
    var c = s.charAt(i), f = c.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (c === 'đ') f = 'd'; else if (c === 'Đ') f = 'D';
    out += f.length === 1 ? f : c;
  }
  return out.toLowerCase();
}

var MONTHS_EN_ = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
var EXPIRY_KW_ = ['ngay het han', 'het han', 'het hieu luc', 'co gia tri den', 'gia tri den', 'co hieu luc den', 'hieu luc den', 'co gia tri su dung den', 'han su dung', 'han dang kiem', 'thoi han den', 'den het ngay', 'valid until', 'valid till', 'valid to', 'valid thru', 'date of expiry', 'expiry date', 'expiration date', 'expiry', 'expires', 'expiration'];
var ISSUE_KW_ = ['ngay cap', 'cap ngay', 'ngay ky', 'ky ngay', 'ngay kiem dinh', 'ngay kiem tra', 'date of issue', 'issue date', 'issued on', 'date issued', 'issued'];

/** Tìm mọi ngày trong chữ đã bỏ dấu, theo thứ tự xuất hiện. */
function findDates_(f) {
  var dates = [];
  var add = function (d, m, y, idx, len, kind) {
    d = +d; m = +m; y = +y;
    if (y < 100) y += 2000;
    if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return;
    var dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCMonth() !== m - 1) return;
    var ymd = y + '-' + (m < 10 ? '0' : '') + m + '-' + (d < 10 ? '0' : '') + d;
    if (dates.some(function (x) { return x.idx < idx + len && idx < x.idx + x.len; })) return;
    dates.push({ ymd: ymd, idx: idx, len: len, kind: kind });
  };
  var m, re;
  re = /ngay\s*(\d{1,2})\s*(?:thang|\/|-)\s*(\d{1,2})\s*(?:nam|\/|-)\s*(\d{4})/g;
  while ((m = re.exec(f))) add(m[1], m[2], m[3], m.index, m[0].length, 'vn');
  re = /\b(\d{4})\s*[\-\/\.]\s*(\d{1,2})\s*[\-\/\.]\s*(\d{1,2})\b/g;
  while ((m = re.exec(f))) add(m[3], m[2], m[1], m.index, m[0].length, 'iso');
  re = /\b(\d{1,2})\s*[\/\-\.]\s*(\d{1,2})\s*[\/\-\.]\s*(\d{4}|\d{2})(?!\d)/g;
  while ((m = re.exec(f))) add(m[1], m[2], m[3], m.index, m[0].length, 'num');
  re = /\b(\d{1,2})(?:st|nd|rd|th)?[\s\-]+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?[\s\-,]+(\d{4})/g;
  while ((m = re.exec(f))) add(m[1], MONTHS_EN_[m[2]], m[3], m.index, m[0].length, 'en');
  re = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/g;
  while ((m = re.exec(f))) add(m[2], MONTHS_EN_[m[1]], m[3], m.index, m[0].length, 'en');
  dates.sort(function (a, b) { return a.idx - b.idx; });
  return dates;
}

/** Sửa lỗi nhận dạng thường gặp: chữ O/o, l/I giữa các chữ số (chỉ trong cụm trông giống ngày/số). */
function fixDigits_(f) {
  return f.replace(/[\do]*\d[\do]*(?:[\/\.\-][\do]{1,4})+|\d+[o][\do]*/g, function (t) { return t.replace(/o/g, '0'); })
    .replace(/(\d)[il|](?=\d)/g, '$11');
}

/** Đọc các hạn có tên (VD "Hàng năm: 11/09/2027"). Google có thể trả bảng theo dòng hoặc theo cột,
 * nên ghép một dãy tên liền nhau với dãy ngày liền sau nó theo thứ tự; dãy thiếu ngày thì bỏ, không đoán. */
function readHans_(raw, names) {
  if (!names.length) return [];
  var f = fixDigits_(foldVi_(String(raw || '').normalize('NFC')));
  var at = f.search(/thoi\s+han\s+kiem\s+tra/);
  if (at >= 0) f = f.slice(at);
  var marks = findDates_(f).map(function (d) { return { idx: d.idx, len: d.len, ngay: d.ymd }; });
  names.forEach(function (ten) {
    var re = new RegExp('(^|[^a-z])(' + kwRegex_(ten) + ')(?![a-z])', 'g'), m;
    while ((m = re.exec(f))) marks.push({ idx: m.index + m[1].length, len: m[2].length, ten: ten });
  });
  marks.sort(function (a, b) { return a.idx - b.idx; });
  var got = {}, i = 0;
  while (i < marks.length) {
    var ls = [], ds = [], end = 0;
    while (i < marks.length && marks[i].ten) { ls.push(marks[i]); end = marks[i].idx + marks[i].len; i++; }
    while (i < marks.length && marks[i].ngay) { if (ls.length && ds.length < ls.length && marks[i].idx - end <= 60) { ds.push(marks[i]); end = marks[i].idx + marks[i].len; } i++; }
    if (ls.length && ds.length === ls.length) ls.forEach(function (l, k) { if (!got[l.ten]) got[l.ten] = ds[k].ngay; });
  }
  return names.filter(function (n) { return got[n]; }).map(function (n) { return { ten: n, ngay: got[n] }; });
}

/** Tìm các ngày trong chữ, đoán ngày cấp, ngày hết hạn và số hiệu. */
function parseDocDates_(raw, today) {
  var text = String(raw || '').normalize('NFC').replace(/\r/g, '');
  var f = fixDigits_(foldVi_(text));
  var dates = findDates_(f), m;

  var near = function (dt, kws, win) {
    var before = f.slice(Math.max(0, dt.idx - win), dt.idx);
    var best = -1;
    kws.forEach(function (k) { var i = before.lastIndexOf(k); if (i >= 0) { var dist = before.length - (i + k.length); if (best < 0 || dist < best) best = dist; } });
    return best;
  };
  var expiry = null, issue = null, conf = { ngay_het_han: '', ngay_cap: '' };
  // khoảng "từ ngày A đến ngày B" / "from A to B"
  for (var i = 0; i + 1 < dates.length && !expiry; i++) {
    var a = dates[i], b = dates[i + 1];
    var mid = f.slice(a.idx + a.len, b.idx);
    var pre = f.slice(Math.max(0, a.idx - 25), a.idx);
    if (mid.length <= 30 && /(den|toi|to|until|-)\s*(ngay)?\s*$/.test(mid) && /(tu|from|hieu luc|thoi han|valid)[^\d]*$/.test(pre) && b.ymd > a.ymd) {
      expiry = b; issue = a; conf.ngay_het_han = 'cao'; conf.ngay_cap = 'vua';
    }
  }
  var pick = function (kws, exclude) {
    var best = null, bd = 1e9;
    dates.forEach(function (dt) { if (dt === exclude) return; var d = near(dt, kws, 60); if (d >= 0 && d < bd) { bd = d; best = dt; } });
    return best;
  };
  var ex = pick(EXPIRY_KW_, null);
  if (ex) { expiry = ex; conf.ngay_het_han = 'cao'; }
  var is = pick(ISSUE_KW_, expiry);
  if (is && (!expiry || is.ymd <= expiry.ymd)) { issue = is; conf.ngay_cap = 'cao'; }
  if (!issue) {
    // dòng ký "…, ngày 12 tháng 3 năm 2026" thường là ngày cấp
    var vn = dates.filter(function (dt) { return dt.kind === 'vn' && dt !== expiry && dt.ymd <= today && (!expiry || dt.ymd < expiry.ymd); });
    if (vn.length) { issue = vn[vn.length - 1]; conf.ngay_cap = 'vua'; }
  }
  if (!expiry) {
    // không có chữ "hết hạn": lấy ngày muộn nhất nếu nó sau ngày cấp
    var later = dates.filter(function (dt) { return dt !== issue && (!issue || dt.ymd > issue.ymd); }).sort(function (x, y) { return y.ymd.localeCompare(x.ymd); });
    if (later.length && (issue || dates.length >= 2)) { expiry = later[0]; conf.ngay_het_han = 'thap'; }
  }
  if (!issue && expiry) {
    var earlier = dates.filter(function (dt) { return dt.ymd < expiry.ymd && dt.ymd <= today; }).sort(function (x, y) { return y.ymd.localeCompare(x.ymd); });
    if (earlier.length) { issue = earlier[0]; conf.ngay_cap = 'thap'; }
  }
  // số hiệu: sau "Số", "Số hiệu", "No."; phải có chữ số
  var so = '';
  var sre = /(?:^|[^a-z])(?:so hieu|so giay chung nhan|so gcn|so chung nhan|so dang ky|certificate no|cert\.? no|so|no)\s*[\.:]?\s*[:.]?\s*([a-z0-9][a-z0-9\/\-\.]{1,29})/g;
  while ((m = sre.exec(f)) && !so) {
    var tok = m[1].replace(/[\.\-\/]+$/, '');
    if (/\d/.test(tok) && tok.length >= 2 && !/^\d{1,2}$/.test(tok)) {
      var start = m.index + m[0].length - m[1].length;
      so = text.substr(start, tok.length).toUpperCase();
    }
  }
  return {
    ngay_cap: issue ? issue.ymd : '', ngay_het_han: expiry ? expiry.ymd : '', so_hieu: so,
    do_tin_cay: conf, cac_ngay: dates.map(function (d) { return d.ymd; })
  };
}

/* ============================================================
 * QUẢN TRỊ: TÀU
 * ============================================================ */

function normShipCode_(v) { return String(v || '').trim().toUpperCase().replace(/\s+/g, '-').replace(/[^A-Z0-9_\-\.]/g, ''); }

function hSaveShip_(u, p) {
  var ships = T_('Tau');
  var ma = normShipCode_(p.ma_tau);
  if (!ma) fail_('Nhập mã tàu (chỉ chữ, số, dấu gạch).');
  var ten = str_(p.ten_tau);
  if (!ten) fail_('Nhập tên tàu.');
  var phuTrach = str_(p.nguoi_phu_trach);
  if (phuTrach && !T_('NguoiDung').by('username', phuTrach)) fail_('Người phụ trách không tồn tại.');
  var existing = ships.by('ma_tau', ma);
  var now = nowIso_();
  if (p.isNew && existing) fail_('Mã tàu "' + ma + '" đã tồn tại.');
  if (!p.isNew && !existing) fail_('Không tìm thấy tàu.', 'NOT_FOUND');
  var s = existing || { ma_tau: ma, public_token: randomToken_().slice(0, 24), tao_luc: now, folder_id: '' };
  s.ten_tau = ten; s.so_dang_ky = str_(p.so_dang_ky); s.loai_tau = str_(p.loai_tau);
  s.trang_thai = p.trang_thai === STOPPED ? STOPPED : ACTIVE;
  s.nguoi_phu_trach = phuTrach; s.cong_khai = p.cong_khai ? 'TRUE' : 'FALSE'; s.ghi_chu = str_(p.ghi_chu); s.sua_luc = now;
  if (p.co_xuong !== undefined) { // giao diện cũ không gửi các mục này: giữ nguyên
    s.co_xuong = p.co_xuong ? 'TRUE' : 'FALSE'; s.xuong_ten = str_(p.xuong_ten); s.xuong_so_dk = str_(p.xuong_so_dk); s.xuong_ghi_chu = str_(p.xuong_ghi_chu);
  }
  if (!s.public_token) s.public_token = randomToken_().slice(0, 24);
  if (existing) ships.update(s); else s = ships.insert(s);
  shipFolder_(s);
  logAction_(u, existing ? 'sua_tau' : 'them_tau', ma, ten);
  return shipOut_(s, u);
}

/** rows: [{ma_tau, ten_tau, so_dang_ky, loai_tau, nguoi_phu_trach}] — dán từ Excel. */
function hImportShips_(u, p) {
  var rows = p.rows || [];
  if (!rows.length) fail_('Không có dòng nào để nhập.');
  if (rows.length > 500) fail_('Mỗi lần nhập tối đa 500 tàu.');
  var ships = T_('Tau'), users = T_('NguoiDung');
  var res = { created: 0, updated: 0, errors: [] };
  var seen = {};
  var now = nowIso_();
  rows.forEach(function (r, i) {
    var line = i + 1;
    var ma = normShipCode_(r.ma_tau), ten = str_(r.ten_tau);
    if (!ma || !ten) { res.errors.push('Dòng ' + line + ': thiếu mã tàu hoặc tên tàu.'); return; }
    if (seen[ma]) { res.errors.push('Dòng ' + line + ': mã ' + ma + ' bị lặp trong dữ liệu dán.'); return; }
    seen[ma] = true;
    var pt = str_(r.nguoi_phu_trach);
    if (pt && !users.by('username', pt)) { res.errors.push('Dòng ' + line + ': người phụ trách "' + pt + '" không tồn tại, đã để trống.'); pt = ''; }
    var s = ships.by('ma_tau', ma);
    if (s) {
      s.ten_tau = ten; if (r.so_dang_ky) s.so_dang_ky = str_(r.so_dang_ky); if (r.loai_tau) s.loai_tau = str_(r.loai_tau); if (pt) s.nguoi_phu_trach = pt; s.sua_luc = now;
      ships.update(s); res.updated++;
    } else {
      s = ships.insert({ ma_tau: ma, ten_tau: ten, so_dang_ky: str_(r.so_dang_ky), loai_tau: str_(r.loai_tau), trang_thai: ACTIVE, nguoi_phu_trach: pt, cong_khai: 'FALSE', public_token: randomToken_().slice(0, 24), folder_id: '', ghi_chu: '', tao_luc: now, sua_luc: now });
      res.created++;
    }
    shipFolder_(s);
  });
  logAction_(u, 'nhap_tau', '', 'Thêm ' + res.created + ', cập nhật ' + res.updated + ', lỗi ' + res.errors.length);
  return res;
}

/* ---------- Chuyển xuồng sang tàu khác ----------
 * Xuồng đi cùng toàn bộ giấy tờ (cả bản cũ). Tàu nhận đang có xuồng thì hai xuồng đổi chỗ, không giấy nào bị ghi đè. */
var BOAT_INFO = ['xuong_ten', 'xuong_so_dk', 'xuong_ghi_chu'];

function boatDocs_(maTau) {
  var types = typesMap_();
  return T_('HoSo').filter(function (d) { return d.ma_tau === maTau && isBoatType_(types[d.ma_loai]); });
}

/** dau_vet đổi khi thông tin hoặc giấy tờ xuồng đổi: bấm lại sau khi đã chuyển xong sẽ không chuyển ngược. */
function boatState_(ship) {
  var docs = boatDocs_(ship.ma_tau), kept = docs.filter(function (d) { return d.hieu_luc !== DELETED; });
  var info = BOAT_INFO.map(function (k) { return ship[k] || ''; });
  return {
    ma_tau: ship.ma_tau, ten_tau: ship.ten_tau, co_xuong: hasBoat_(ship), xuong_ten: info[0], xuong_so_dk: info[1],
    so_giay: kept.filter(function (d) { return d.hieu_luc === CURRENT; }).length, so_ban_cu: kept.filter(function (d) { return d.hieu_luc === REPLACED; }).length,
    trong: !kept.length && !info.join(''),
    dau_vet: sha256_(JSON.stringify([ship.ma_tau, hasBoat_(ship), info, docs.map(function (d) { return d.id + d.hieu_luc; }).sort()])).slice(0, 24)
  };
}

function hBoatTargets_(u, p) {
  var from = T_('Tau').by('ma_tau', String(p.ma_tau || ''));
  if (!from) fail_('Không tìm thấy tàu.', 'NOT_FOUND');
  return {
    from: boatState_(from),
    ships: T_('Tau').filter(function (s) { return s.ma_tau !== from.ma_tau && s.trang_thai !== STOPPED; }).map(boatState_)
      .sort(function (a, b) { return a.ten_tau.localeCompare(b.ten_tau, 'vi'); })
  };
}

function hMoveBoat_(u, p) {
  var ships = T_('Tau'), docsT = T_('HoSo');
  var a = ships.by('ma_tau', String(p.tu_tau || '')), b = ships.by('ma_tau', String(p.den_tau || ''));
  if (!a || !b) fail_('Không tìm thấy tàu.', 'NOT_FOUND');
  if (a === b) fail_('Hãy chọn một tàu khác.');
  if (b.trang_thai === STOPPED) fail_('Tàu nhận xuồng đang ngừng hoạt động.');
  var sa = boatState_(a), sb = boatState_(b);
  if (sa.dau_vet !== p.dau_vet_tu || sb.dau_vet !== p.dau_vet_den) fail_('Thông tin xuồng vừa thay đổi hoặc xuồng đã được chuyển. Hãy mở lại trang tàu để kiểm tra.', 'CHANGED');
  if (!sa.co_xuong || sa.trong) fail_('Tàu này chưa có thông tin hay giấy tờ xuồng để chuyển.');
  var swap = sb.co_xuong && !sb.trong, now = nowIso_();
  var da = boatDocs_(a.ma_tau), db = boatDocs_(b.ma_tau);
  var give = function (docs, ship) { docs.forEach(function (d) { d.ma_tau = ship.ma_tau; d.sua_boi = u.username; d.sua_luc = now; docsT.update(d); }); };
  give(da, b); give(db, a);
  BOAT_INFO.forEach(function (k) { var v = a[k]; a[k] = b[k]; b[k] = v; });
  a.co_xuong = swap ? 'TRUE' : 'FALSE'; b.co_xuong = 'TRUE'; a.sua_luc = b.sua_luc = now;
  ships.update(a); ships.update(b);
  CTX.latest = null;
  logAction_(u, 'chuyen_xuong', a.ma_tau + ' → ' + b.ma_tau, (sa.xuong_ten || 'Xuồng') + ': ' + a.ten_tau + ' → ' + b.ten_tau + ' (' + sa.so_giay + ' giấy, ' + sa.so_ban_cu + ' bản cũ)' + (swap ? '; đổi chỗ với ' + (sb.xuong_ten || 'xuồng') + ' của ' + b.ten_tau : ''));
  // Dời file trên Drive sau cùng: hệ thống mở file theo mã, nên lỗi ở bước này không làm mất giấy tờ.
  var res = { doi_cho: swap, loi_drive: false };
  try {
    var fa = shipFolder_(a), fb = shipFolder_(b), xa = subFolder_(fa, APP.BOAT_FOLDER), xb = subFolder_(fb, APP.BOAT_FOLDER);
    if (xa) xa.moveTo(fb);
    if (xb) xb.moveTo(fa);
    var old = function (docs) { var ids = []; docs.forEach(function (d) { if (d.hieu_luc !== CURRENT) parseFiles_(d.files).forEach(function (f) { ids.push(f.id); }); }); return ids; };
    moveToArchive_(b, old(da)); moveToArchive_(a, old(db));
  } catch (e) { console.error('moveBoat drive', e); res.loi_drive = true; }
  return res;
}

function hRegenPublicToken_(u, p) {
  var s = T_('Tau').by('ma_tau', String(p.ma_tau || ''));
  if (!s) fail_('Không tìm thấy tàu.', 'NOT_FOUND');
  s.public_token = randomToken_().slice(0, 24); s.sua_luc = nowIso_();
  T_('Tau').update(s);
  logAction_(u, 'doi_link_cong_khai', s.ma_tau, '');
  return shipOut_(s, u);
}

/* ============================================================
 * QUẢN TRỊ: NGƯỜI DÙNG
 * ============================================================ */

function hListUsers_() {
  return T_('NguoiDung').all().map(publicUser_).sort(function (a, b) { return a.username.localeCompare(b.username); });
}

function hSaveUser_(u, p) {
  var users = T_('NguoiDung');
  var username = String(p.username || '').trim().toLowerCase();
  if (!/^[a-z0-9._\-]{3,30}$/.test(username)) fail_('Tên đăng nhập 3–30 ký tự, chỉ chữ thường không dấu, số, dấu chấm, gạch.');
  var role = String(p.vai_tro || 'viewer');
  if (!ROLES[role]) fail_('Vai trò không hợp lệ.');
  var email = str_(p.email);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail_('Email không hợp lệ.');
  var sdt = String(p.sdt || '').replace(/[^0-9]/g, '');
  var status = p.trang_thai === LOCKED ? LOCKED : ACTIVE;
  var existing = users.find(function (r) { return r.username.toLowerCase() === username; });
  if (p.isNew && existing) fail_('Tên đăng nhập đã tồn tại.');
  if (!p.isNew && !existing) fail_('Không tìm thấy tài khoản.', 'NOT_FOUND');
  var min = int_(config_().mk_toi_thieu, 4);
  var pw = String(p.password || '');
  if ((p.isNew || pw) && pw.length < min) fail_('Mật khẩu phải có ít nhất ' + min + ' ký tự.');
  if (existing && existing.vai_tro === 'admin' && (role !== 'admin' || status !== ACTIVE)) {
    var admins = users.filter(function (r) { return r.vai_tro === 'admin' && r.trang_thai === ACTIVE; });
    if (admins.length <= 1) fail_('Phải còn ít nhất một quản trị viên đang hoạt động.');
  }
  var tau = Array.isArray(p.tau) ? p.tau.join(',') : str_(p.tau);
  var rec = existing || { username: username, tao_luc: nowIso_(), sai_lien_tiep: '0' };
  rec.ho_ten = str_(p.ho_ten) || username; rec.email = email; rec.sdt = sdt; rec.vai_tro = role; rec.tau = role === 'admin' ? '*' : (tau || '*'); rec.trang_thai = status;
  if (p.hop_dong !== undefined) rec.hop_dong = CONTRACT_RIGHTS[p.hop_dong] ? p.hop_dong : '';
  if (pw) {
    rec.pw_salt = randomToken_().slice(0, 16); rec.pw_hash = hashPassword_(pw, rec.pw_salt);
    rec.doi_mk = p.mustChange === false ? 'FALSE' : 'TRUE'; rec.sai_lien_tiep = '0'; rec.khoa_den = '';
  }
  if (p.unlock) { rec.sai_lien_tiep = '0'; rec.khoa_den = ''; }
  var newZalo = null;
  if (p.zalo_id !== undefined && String(p.zalo_id) !== String(rec.zalo_id || '')) {
    var zid = String(p.zalo_id || '');
    if (!zid) { rec.zalo_id = ''; rec.zalo_ten = ''; }
    else {
      var cho = zaloPendingList_().filter(function (c) { return c.id === zid; })[0];
      if (!cho) fail_('Không thấy người này trong danh sách đã nhắn cho bot Zalo. Bấm "Tải lại" rồi chọn lại.');
      users.filter(function (r) { return r.zalo_id === zid && r.username !== rec.username; }).forEach(function (r) { r.zalo_id = ''; r.zalo_ten = ''; users.update(r); });
      rec.zalo_id = zid; rec.zalo_ten = cho.ten || 'Zalo';
      zaloPendingSave_(zaloPendingList_().filter(function (c) { return c.id !== zid; }));
      newZalo = zid;
    }
  }
  if (existing) users.update(rec); else rec = users.insert(rec);
  if (newZalo) {
    try { zaloBotCall_('sendMessage', { chat_id: newZalo, text: 'Đã liên kết Zalo này với tài khoản "' + rec.username + '" (' + rec.ho_ten + ') trên ' + (config_().ten_he_thong || APP.NAME) + '. Bạn sẽ nhận nhắc hạn giấy tờ tàu tại đây.' }); } catch (e) { /* tin xác nhận là phụ */ }
  }
  if (status === LOCKED || pw) T_('Phien').removeWhere(function (r) { return r.username === rec.username && r.username !== u.username; });
  logAction_(u, existing ? (pw ? 'dat_lai_mat_khau' : 'sua_tai_khoan') : 'tao_tai_khoan', rec.username, ROLES[role] + (status === LOCKED ? ' · khóa' : ''));
  return publicUser_(rec);
}

/* ============================================================
 * QUẢN TRỊ: LOẠI GIẤY, CẤU HÌNH, NHẬT KÝ
 * ============================================================ */

function hSaveType_(u, p) {
  var types = T_('LoaiGiayTo');
  var ten = str_(p.ten_loai);
  if (!ten) fail_('Nhập tên loại giấy.');
  var ma = p.ma_loai ? String(p.ma_loai) : slug_(ten);
  if (!ma) fail_('Tên loại giấy không hợp lệ.');
  var known = function (code) { return allTypes_().filter(function (t) { return t.ma_loai === code; })[0] || null; };
  var existing = known(ma);
  if (!p.ma_loai) { var base = ma, n = 2; while (known(ma)) ma = base + '_' + (n++); existing = null; }
  else if (!existing) fail_('Không tìm thấy loại giấy.', 'NOT_FOUND');
  var moc = String(p.moc_nhac || '').split(/[,;\s]+/).map(function (x) { return parseInt(x, 10); }).filter(function (x) { return x > 0 && x < 1000; });
  var rec = existing || { ma_loai: ma, doi_tuong: p.xuong ? BOAT : '' }; // tàu hay xuồng: chọn khi tạo, không đổi về sau
  rec.ten_loai = ten; rec.co_thoi_han = p.co_thoi_han ? 'TRUE' : 'FALSE';
  rec.thoi_han_thang = p.co_thoi_han ? String(int_(p.thoi_han_thang, '') === '' ? '' : int_(p.thoi_han_thang, 0)) : '';
  rec.bat_buoc = p.bat_buoc ? 'TRUE' : 'FALSE'; rec.moc_nhac = moc.join(','); rec.thu_tu = String(int_(p.thu_tu, types.all().length + 1));
  rec.trang_thai = p.trang_thai === STOPPED ? STOPPED : ACTIVE;
  if (p.cac_han !== undefined) rec.cac_han = hanNames_(p.cac_han).join(', ') || '-';
  if (rec._row) types.update(rec); else types.insert(rec);
  logAction_(u, existing ? 'sua_loai_giay' : 'them_loai_giay', ma, ten);
  return hListTypes_();
}

var SECRET_KEYS = ['ZALO_BOT_TOKEN', 'ZALO_ACCESS_TOKEN', 'ZALO_REFRESH_TOKEN', 'ZALO_SECRET_KEY'];

function hGetConfig_() {
  var c = config_();
  var list = DEFAULT_CONFIG.map(function (d) { return { khoa: d[0], gia_tri: c[d[0]], mo_ta: d[2] }; });
  var secrets = {};
  SECRET_KEYS.forEach(function (k) { secrets[k] = !!prop_(k); });
  var url = ''; try { url = ScriptApp.getService().getUrl() || ''; } catch (e) { /* */ }
  var quota = null; try { quota = MailApp.getRemainingDailyQuota(); } catch (e) { /* */ }
  return { items: list, secrets: secrets, appUrl: url, frontUrl: frontUrl_(), mailQuota: quota, dbUrl: 'https://docs.google.com/spreadsheets/d/' + prop_('DB_ID'), rootUrl: 'https://drive.google.com/drive/folders/' + prop_('ROOT_FOLDER_ID'), version: APP.VERSION };
}

function hSaveConfig_(u, p) {
  var t = T_('CauHinh');
  var vals = p.values || {};
  var checks = {
    mk_toi_thieu: function (v) { var n = int_(v, -1); if (n < 4 || n > 64) fail_('Độ dài mật khẩu tối thiểu từ 4 đến 64.'); return String(n); },
    nguong_sap_het_han: function (v) { var n = int_(v, -1); if (n < 1 || n > 365) fail_('Ngưỡng sắp hết hạn từ 1 đến 365 ngày.'); return String(n); },
    nhac_qua_han_moi_ngay: function (v) { var n = int_(v, -1); if (n < 1 || n > 90) fail_('Chu kỳ nhắc quá hạn từ 1 đến 90 ngày.'); return String(n); },
    gio_nhac: function (v) { var n = int_(v, -1); if (n < 0 || n > 23) fail_('Giờ nhắc từ 0 đến 23.'); return String(n); },
    phien_ngay_ghi_nho: function (v) { var n = int_(v, -1); if (n < 1 || n > 90) fail_('Số ngày ghi nhớ từ 1 đến 90.'); return String(n); },
    phien_gio: function (v) { var n = int_(v, -1); if (n < 1 || n > 72) fail_('Số giờ phiên từ 1 đến 72.'); return String(n); },
    moc_nhac_mac_dinh: function (v) { var a = String(v).split(/[,;\s]+/).map(function (x) { return parseInt(x, 10); }).filter(function (x) { return x > 0 && x < 1000; }); if (!a.length) fail_('Nhập ít nhất một mốc nhắc.'); return a.join(','); },
    zalo_bat: function (v) { return bool_(v) || v === true ? 'TRUE' : 'FALSE'; },
    dia_chi_giao_dien: function (v) { v = String(v || '').trim(); if (v && !/^https:\/\/[^\s"'<>]+$/.test(v)) fail_('Địa chỉ giao diện phải bắt đầu bằng https://'); return v; }
  };
  var oldHour = config_().gio_nhac;
  var oldBot = zaloBotOn_();
  Object.keys(vals).forEach(function (k) {
    if (!DEFAULT_CONFIG.some(function (d) { return d[0] === k; })) return;
    var v = checks[k] ? checks[k](vals[k]) : str_(vals[k]);
    var r = t.by('khoa', k);
    if (r) { r.gia_tri = v; t.update(r); } else t.insert({ khoa: k, gia_tri: v, mo_ta: '' });
  });
  var sec = p.secrets || {};
  SECRET_KEYS.forEach(function (k) { if (sec[k]) props_().setProperty(k, String(sec[k]).trim()); });
  if (sec.ZALO_BOT_TOKEN) { props_().deleteProperty('ZALO_BOT_HOOK_URL'); props_().deleteProperty('ZALO_BOT_DA_DOC'); }
  CTX.config = null;
  if ((vals.gio_nhac !== undefined && String(config_().gio_nhac) !== String(oldHour)) || zaloBotOn_() !== oldBot) installTriggers_();
  logAction_(u, 'sua_cau_hinh', '', Object.keys(vals).join(', '));
  return hGetConfig_();
}

function hGetLog_(u, p) {
  var rows = T_('NhatKy').all();
  var lim = Math.min(int_(p.limit, 300), 1000);
  return rows.slice(-lim).reverse().map(function (r) { return { thoi_gian: r.thoi_gian, username: r.username, hanh_dong: r.hanh_dong, doi_tuong: r.doi_tuong, chi_tiet: r.chi_tiet }; });
}

function hTestEmail_(u) {
  if (!u.email) fail_('Tài khoản của bạn chưa có email. Hãy thêm email trong mục Người dùng.');
  MailApp.sendEmail({ to: u.email, subject: '[' + config_().ten_he_thong + '] Email thử', htmlBody: emailShell_('Email thử', '<p>Hệ thống gửi email nhắc hạn hoạt động bình thường.</p>') });
  return { to: u.email, quota: MailApp.getRemainingDailyQuota() };
}

/* ============================================================
 * TRANG CÔNG KHAI
 * ============================================================ */

function publicShipRec_(token) {
  token = String(token || '');
  if (token.length < 16) fail_('Liên kết không hợp lệ.', 'NOT_FOUND');
  var s = T_('Tau').find(function (r) { return r.public_token === token; });
  if (!s || s.cong_khai !== 'TRUE' || s.trang_thai === STOPPED) fail_('Trang này không tồn tại hoặc đã ngừng công khai.', 'NOT_FOUND');
  return s;
}

function hPublicShip_(_, p) {
  var s = publicShipRec_(p.token);
  var types = typesMap_();
  var today = today_();
  var threshold = int_(config_().nguong_sap_het_han, 30);
  var docs = T_('HoSo').filter(function (d) { return d.ma_tau === s.ma_tau && isLive_(d) && d.cong_khai === 'TRUE'; })
    .map(function (d) {
      var o = docOut_(d, types, today, threshold, null);
      return { id: o.id, ten_loai: o.ten_loai, so_hieu: o.so_hieu, co_quan_cap: o.co_quan_cap, ngay_cap: o.ngay_cap, ngay_het_han: o.ngay_het_han, cac_han: o.cac_han, status: o.status, status_label: o.status_label, files: o.files.map(function (f) { return { id: f.id, name: f.name, mime: f.mime }; }), thu_tu: typeOrder_(types[d.ma_loai] || {}) };
    }).sort(function (a, b) { return a.thu_tu - b.thu_tu; });
  return { ship: { ten_tau: s.ten_tau, ma_tau: s.ma_tau, so_dang_ky: s.so_dang_ky, loai_tau: s.loai_tau }, docs: docs, today: today, name: config_().ten_he_thong };
}

function hPublicFile_(_, p) {
  var s = publicShipRec_(p.token);
  var fid = String(p.fileId || '');
  var doc = T_('HoSo').find(function (d) { return d.ma_tau === s.ma_tau && isLive_(d) && d.cong_khai === 'TRUE' && parseFiles_(d.files).some(function (f) { return f.id === fid; }); });
  if (!doc) fail_('Không tìm thấy file.', 'NOT_FOUND');
  var meta = parseFiles_(doc.files).filter(function (f) { return f.id === fid; })[0];
  return fileOut_(fid, meta);
}

/* ============================================================
 * HỢP ĐỒNG CÔNG TY
 * Mỗi loại hợp đồng có danh sách "mục cần đọc" riêng (quản trị viên tự thêm, kèm từ khóa để dò).
 * Chữ đọc được từ file lưu ở bảng HopDongChu để tìm nhanh về sau.
 * ============================================================ */

var ENDED = 'Đã thanh lý';
var CONTRACT_FOLDER = '_HopDong';
var CONTRACT_RIGHTS = { xem: 'Chỉ xem', sua: 'Thêm, sửa' };
var CONTRACT_MIME = /^(application\/pdf|image\/(jpeg|png|webp|gif|heic|heif)|application\/msword|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document)$/;
var FIELD_KINDS = { chu: 'Chữ', ngay: 'Ngày', tien: 'Số tiền' };
var CELL_TEXT = 45000;   // một ô Google Sheets chứa tối đa 50.000 ký tự
var MAX_TEXT = 180000;   // chữ lưu tối đa cho mỗi file

/** Quyền với hợp đồng: 'sua' | 'xem' | ''. Người không phải quản trị viên phải được cấp riêng. */
function contractRight_(u) { return u.vai_tro === 'admin' ? 'sua' : CONTRACT_RIGHTS[u.hop_dong] ? u.hop_dong : ''; }
function mustSeeContracts_(u) { if (!contractRight_(u)) fail_('Bạn chưa được cấp quyền xem hợp đồng.', 'FORBIDDEN'); }
function mustEditContracts_(u) { if (contractRight_(u) !== 'sua') fail_('Bạn không có quyền thêm, sửa hợp đồng.', 'FORBIDDEN'); }

function parseJson_(s, d) { try { var v = JSON.parse(s || ''); return v && typeof v === 'object' ? v : d; } catch (e) { return d; } }

function contractTypeOut_(t) {
  var f = parseJson_(t.truong, []);
  return { ma_loai: t.ma_loai, ten_loai: t.ten_loai, truong: Array.isArray(f) ? f : [], moc_nhac: t.moc_nhac, thu_tu: int_(t.thu_tu, 99), trang_thai: t.trang_thai || ACTIVE };
}
function contractTypes_() { return T_('LoaiHopDong').all().map(contractTypeOut_).sort(function (a, b) { return a.thu_tu - b.thu_tu; }); }
function contractTypesMap_() { var m = {}; contractTypes_().forEach(function (t) { m[t.ma_loai] = t; }); return m; }

function contractOut_(d, types, today, threshold) {
  var t = types[d.ma_loai] || { ten_loai: d.ma_loai, truong: [] };
  var vals = parseJson_(d.truong, {}), auto = String(d.tu_doc || '').split(',');
  var st = d.hieu_luc === CURRENT ? docStatus_(d, today, threshold) : { code: 'ended', label: d.hieu_luc, days: null };
  if (d.hieu_luc === CURRENT && !d.ngay_het_han) st.label = 'Không thời hạn';
  return {
    id: d.id, ma_loai: d.ma_loai, ten_loai: t.ten_loai, so_hop_dong: d.so_hop_dong, ten: d.ten, doi_tac: d.doi_tac, mst: d.mst, lien_he: d.lien_he, gia_tri: d.gia_tri,
    ngay_ky: d.ngay_ky, ngay_hieu_luc: d.ngay_hieu_luc, ngay_het_han: d.ngay_het_han, nguoi_phu_trach: d.nguoi_phu_trach, ghi_chu: d.ghi_chu,
    files: parseFiles_(d.files), hieu_luc: d.hieu_luc, thay_the_boi: d.thay_the_boi,
    truong: t.truong.map(function (f) { return { key: f.key, ten: f.ten, kieu: f.kieu, gia_tri: str_(vals[f.key]), tu_doc: auto.indexOf(f.key) >= 0 }; }),
    tao_boi: d.tao_boi, tao_luc: d.tao_luc, sua_boi: d.sua_boi, sua_luc: d.sua_luc,
    status: st.code, status_label: st.label, days: st.days
  };
}

function contractById_(id) {
  var d = T_('HopDong').by('id', String(id || ''));
  if (!d || d.hieu_luc === DELETED) fail_('Không tìm thấy hợp đồng.', 'NOT_FOUND');
  return d;
}
function contractThreshold_() { return int_(config_().nguong_sap_het_han, 30); }
function contractName_(d) { return d.ten || (d.so_hop_dong ? 'Hợp đồng ' + d.so_hop_dong : 'Hợp đồng'); }

function hListContracts_(u) {
  mustSeeContracts_(u);
  var types = contractTypesMap_(), today = today_(), th = contractThreshold_();
  return {
    today: today, threshold: th, can_edit: contractRight_(u) === 'sua', types: contractTypes_(),
    people: T_('NguoiDung').filter(function (x) { return x.trang_thai === ACTIVE && contractRight_(x); }).map(function (x) { return { username: x.username, ho_ten: x.ho_ten }; }),
    items: T_('HopDong').filter(function (d) { return d.hieu_luc !== DELETED && d.hieu_luc !== REPLACED; }).map(function (d) { return contractOut_(d, types, today, th); })
  };
}

/** Các bản trước của một hợp đồng (đã được bản này thay khi gia hạn), mới nhất trước. */
function contractHistory_(d) {
  var out = [], ids = [d.id];
  for (var i = 0; i < ids.length && i < 100; i++) {
    T_('HopDong').filter(function (x) { return x.thay_the_boi === ids[i] && x.hieu_luc === REPLACED && ids.indexOf(x.id) < 0; })
      .forEach(function (x) { ids.push(x.id); out.push(x); });
  }
  return out;
}

function hGetContract_(u, p) {
  mustSeeContracts_(u);
  var d = contractById_(p.id), types = contractTypesMap_(), today = today_(), th = contractThreshold_();
  var out = contractOut_(d, types, today, th);
  var pt = d.nguoi_phu_trach ? T_('NguoiDung').by('username', d.nguoi_phu_trach) : null;
  out.phu_trach_ten = pt ? pt.ho_ten : d.nguoi_phu_trach;
  out.co_chu = T_('HopDongChu').all().some(function (r) { return r.hop_dong_id === d.id; });
  return { contract: out, history: contractHistory_(d).map(function (x) { return contractOut_(x, types, today, th); }), can_edit: contractRight_(u) === 'sua' };
}

/* ---------- File và chữ trong file ---------- */

function contractFolder_(type) { return childFolder_(childFolder_(rootFolder_(), CONTRACT_FOLDER), safeName_(type.ma_loai + '_' + type.ten_loai)); }

function archiveContractFiles_(ids) {
  if (!ids.length) return;
  var arch = childFolder_(childFolder_(rootFolder_(), CONTRACT_FOLDER), APP.ARCHIVE_FOLDER);
  ids.forEach(function (id) { try { DriveApp.getFileById(id).moveTo(arch); } catch (e) { console.error('archive fail', id, e); } });
}

function cleanText_(s) { return String(s || '').normalize('NFC').replace(/\r\n?/g, '\n').replace(/[ \t\u00a0]+/g, ' ').replace(/\n[ \n]*\n/g, '\n').trim(); }

function saveContractText_(contractId, fileId, text) {
  text = cleanText_(text).slice(0, MAX_TEXT);
  for (var i = 0; i * CELL_TEXT < text.length; i++) {
    // bỏ = + - @ ở đầu phần để Google Sheets không hiểu nhầm thành công thức
    T_('HopDongChu').insert({ hop_dong_id: contractId, file_id: fileId, phan: String(i + 1), noi_dung: text.slice(i * CELL_TEXT, (i + 1) * CELL_TEXT).replace(/^[=+\-@]+/, '') });
  }
}

/** Chữ của từng hợp đồng: { id: 'chữ các file, theo thứ tự' }. */
function contractTexts_(ids) {
  var by = {};
  T_('HopDongChu').all().forEach(function (r) { if (!ids || ids.indexOf(r.hop_dong_id) >= 0) (by[r.hop_dong_id] = by[r.hop_dong_id] || []).push(r); });
  var out = {};
  Object.keys(by).forEach(function (id) {
    var last = null;
    out[id] = by[id].map(function (r) { var sep = last !== null && last !== r.file_id ? '\n' : ''; last = r.file_id; return sep + r.noi_dung; }).join('');
  });
  return out;
}

function hGetContractFile_(u, p) {
  mustSeeContracts_(u);
  var fid = String(p.fileId || ''), meta = null;
  T_('HopDong').all().forEach(function (d) { if (d.hieu_luc !== DELETED) parseFiles_(d.files).forEach(function (f) { if (f.id === fid) meta = f; }); });
  if (!meta) fail_('Không tìm thấy file.', 'NOT_FOUND');
  return fileOut_(fid, meta);
}

/* ---------- Lưu, thanh lý, xóa ---------- */

function fieldValue_(f, v) {
  v = str_(v).slice(0, 2000);
  if (!v) return '';
  if (f.kieu === 'ngay' && !isYmd_(v)) fail_('"' + f.ten + '" phải là ngày hợp lệ.');
  if (f.kieu === 'tien') { v = moneyDigits_(v); if (!v) fail_('"' + f.ten + '" phải là số tiền.'); }
  return v;
}

/** "1.250.000 đồng" -> "1250000"; giữ phần lẻ nếu có dạng 1.250,5 */
function moneyDigits_(s) {
  var m = /\d[\d.,\s]*/.exec(String(s || ''));
  if (!m) return '';
  var n = m[0].replace(/\s/g, '').replace(/[.,]+$/, '');
  var dec = /^(.*)[.,](\d{1,2})$/.exec(n);
  if (dec) return dec[1].replace(/[.,]/g, '') + '.' + dec[2];
  return n.replace(/[.,]/g, '');
}

function hSaveContract_(u, p) {
  mustEditContracts_(u);
  var tbl = T_('HopDong'), types = contractTypesMap_(), today = today_(), th = contractThreshold_(), now = nowIso_();
  var isNew = !p.id;
  var guiId = str_(p.ma_gui).slice(0, 60);
  if (isNew && guiId) {
    // Gửi lại do mạng chập chờn: lần trước đã lưu xong thì trả về bản đó, không tạo bản trùng
    var dup = tbl.find(function (x) { return x.ma_gui === guiId && x.hieu_luc !== DELETED; });
    if (dup) return contractOut_(dup, types, today, th);
  }
  var d = isNew ? null : contractById_(p.id);
  if (d && d.hieu_luc === REPLACED) fail_('Bản này đã được thay bằng bản gia hạn, không sửa được.');
  var type = types[String(p.ma_loai || '')];
  if (!type) fail_('Chọn loại hợp đồng.');
  if (type.trang_thai === STOPPED && (isNew || d.ma_loai !== type.ma_loai)) fail_('Loại hợp đồng này đã ngừng sử dụng.');

  var v = {};
  ['so_hop_dong', 'ten', 'doi_tac', 'mst', 'lien_he', 'ngay_ky', 'ngay_hieu_luc', 'ngay_het_han', 'nguoi_phu_trach', 'ghi_chu'].forEach(function (k) { v[k] = str_(p[k]).slice(0, 2000); });
  if (!v.doi_tac) fail_('Nhập tên đối tác.');
  if (!v.ten && !v.so_hop_dong) fail_('Nhập tên hoặc số hợp đồng.');
  [['ngay_ky', 'Ngày ký'], ['ngay_hieu_luc', 'Ngày hiệu lực'], ['ngay_het_han', 'Ngày hết hạn']].forEach(function (k) { if (v[k[0]] && !isYmd_(v[k[0]])) fail_(k[1] + ' không hợp lệ.'); });
  if (!v.ngay_het_han && !p.khong_thoi_han) fail_('Nhập ngày hết hạn, hoặc chọn "Không thời hạn".');
  if (p.khong_thoi_han) v.ngay_het_han = '';
  var start = v.ngay_hieu_luc || v.ngay_ky;
  if (start && v.ngay_het_han && v.ngay_het_han < start) fail_('Ngày hết hạn phải sau ngày hiệu lực.');
  v.gia_tri = str_(p.gia_tri) ? moneyDigits_(p.gia_tri) : '';
  if (str_(p.gia_tri) && !v.gia_tri) fail_('Giá trị hợp đồng phải là số.');
  if (v.nguoi_phu_trach) {
    var pt = T_('NguoiDung').by('username', v.nguoi_phu_trach);
    if (!pt || !contractRight_(pt)) fail_('Người phụ trách phải là tài khoản được xem hợp đồng.');
  }
  // Giữ giá trị của mục không còn trong danh sách của loại này, phòng khi quản trị viên bỏ nhầm
  var vals = d ? parseJson_(d.truong, {}) : {}, given = p.truong || {};
  type.truong.forEach(function (f) { vals[f.key] = fieldValue_(f, given[f.key]); });

  var replaced = null;
  if (isNew && p.thay_the_id) {
    replaced = contractById_(p.thay_the_id);
    if (replaced.hieu_luc === REPLACED) fail_('Hợp đồng này đã được gia hạn trước đó. Hãy tải lại danh sách.');
  }
  var uploads = p.uploads || [], removeIds = (p.removeFileIds || []).map(String);
  var old = d ? parseFiles_(d.files) : [];
  var keep = old.filter(function (f) { return removeIds.indexOf(f.id) < 0; });
  var removed = old.filter(function (f) { return removeIds.indexOf(f.id) >= 0; });
  if (!keep.length && !uploads.length) fail_('Hãy đính kèm ít nhất một file hợp đồng.');

  var base = [v.so_hop_dong || v.ten, v.doi_tac, v.ngay_ky || today].join('_').slice(0, 65);
  var saved = storeUploads_(contractFolder_(type), uploads, CONTRACT_MIME, 'Chỉ nhận PDF, Word hoặc ảnh', function (i) { return base + '_p' + (keep.length + i + 1); });

  if (isNew) d = { id: shortId_('HD'), hieu_luc: CURRENT, thay_the_boi: '', tao_boi: u.username, tao_luc: now, ma_gui: guiId };
  Object.keys(v).forEach(function (k) { d[k] = v[k]; });
  d.ma_loai = type.ma_loai; d.truong = JSON.stringify(vals); d.tu_doc = '';
  d.files = JSON.stringify(keep.concat(saved)); d.sua_boi = u.username; d.sua_luc = now;
  if (isNew) d = tbl.insert(d); else tbl.update(d);
  uploads.forEach(function (f, i) { if (f.text) saveContractText_(d.id, saved[i].id, f.text); });
  if (removed.length) {
    T_('HopDongChu').removeWhere(function (r) { return r.hop_dong_id === d.id && removeIds.indexOf(r.file_id) >= 0; });
    archiveContractFiles_(removed.map(function (f) { return f.id; }));
  }
  if (replaced) { replaced.hieu_luc = REPLACED; replaced.thay_the_boi = d.id; replaced.sua_boi = u.username; replaced.sua_luc = now; tbl.update(replaced); }
  logAction_(u, replaced ? 'gia_han_hop_dong' : isNew ? 'them_hop_dong' : 'sua_hop_dong', d.id, contractName_(d) + ' · ' + d.doi_tac + (replaced ? ' (thay ' + replaced.id + ')' : ''));
  return contractOut_(d, types, today, th);
}

/** Thanh lý (ngừng nhắc hạn) hoặc mở lại. */
function hEndContract_(u, p) {
  mustEditContracts_(u);
  var d = contractById_(p.id);
  if (d.hieu_luc === REPLACED) fail_('Bản này đã được thay bằng bản gia hạn.');
  d.hieu_luc = p.mo_lai ? CURRENT : ENDED; d.sua_boi = u.username; d.sua_luc = nowIso_();
  T_('HopDong').update(d);
  logAction_(u, p.mo_lai ? 'mo_lai_hop_dong' : 'thanh_ly_hop_dong', d.id, contractName_(d) + ' · ' + d.doi_tac);
  return true;
}

function hDeleteContract_(u, p) {
  var tbl = T_('HopDong'), d = contractById_(p.id), now = nowIso_();
  if (d.hieu_luc === REPLACED) fail_('Hãy xóa bản gia hạn mới nhất trước.');
  d.hieu_luc = DELETED; d.sua_boi = u.username; d.sua_luc = now;
  tbl.update(d);
  archiveContractFiles_(parseFiles_(d.files).map(function (f) { return f.id; }));
  // Xóa nhầm bản gia hạn: bản trước đó trở lại hiện hành
  tbl.filter(function (x) { return x.thay_the_boi === d.id && x.hieu_luc === REPLACED; }).forEach(function (x) {
    x.hieu_luc = CURRENT; x.thay_the_boi = ''; x.sua_boi = u.username; x.sua_luc = now; tbl.update(x);
  });
  logAction_(u, 'xoa_hop_dong', d.id, contractName_(d) + ' · ' + d.doi_tac);
  return true;
}

/* ---------- Loại hợp đồng và mục cần đọc ---------- */

function hSaveContractType_(u, p) {
  var tbl = T_('LoaiHopDong');
  var ten = str_(p.ten_loai);
  if (!ten) fail_('Nhập tên loại hợp đồng.');
  var rec = p.ma_loai ? tbl.by('ma_loai', String(p.ma_loai)) : null;
  if (p.ma_loai && !rec) fail_('Không tìm thấy loại hợp đồng.', 'NOT_FOUND');
  var isNew = !rec;
  if (isNew) {
    var base = slug_(ten), ma = base, n = 2;
    if (!base) fail_('Tên loại hợp đồng không hợp lệ.');
    while (tbl.by('ma_loai', ma)) ma = base + '_' + (n++);
    rec = { ma_loai: ma };
  }
  var used = {}, names = {}, given = (p.truong || []).filter(function (f) { return f && (str_(f.ten) || str_(f.tu_khoa)); });
  if (given.length > 40) fail_('Mỗi loại hợp đồng tối đa 40 mục cần đọc.');
  given.forEach(function (f) { if (f.key) used[String(f.key)] = true; });
  rec.truong = JSON.stringify(given.map(function (f) {
    var name = str_(f.ten).slice(0, 80);
    if (!name) fail_('Có mục cần đọc chưa đặt tên.');
    if (names[name.toLowerCase()]) fail_('Mục "' + name + '" bị lặp.');
    names[name.toLowerCase()] = true;
    var key = str_(f.key);
    if (!key) { var b = slug_(name).toLowerCase() || 'muc', k = 2; key = b; while (used[key]) key = b + '_' + (k++); used[key] = true; }
    var kw = (Array.isArray(f.tu_khoa) ? f.tu_khoa : String(f.tu_khoa || '').split(/[,;\n]+/)).map(str_).filter(String).slice(0, 15);
    return { key: key, ten: name, kieu: FIELD_KINDS[f.kieu] ? f.kieu : 'chu', tu_khoa: kw };
  }));
  rec.ten_loai = ten;
  rec.moc_nhac = String(p.moc_nhac || '').split(/[,;\s]+/).map(function (x) { return parseInt(x, 10); }).filter(function (x) { return x > 0 && x < 1000; }).join(',');
  rec.thu_tu = String(int_(p.thu_tu, tbl.all().length + 1));
  rec.trang_thai = p.trang_thai === STOPPED ? STOPPED : ACTIVE;
  if (isNew) tbl.insert(rec); else tbl.update(rec);
  logAction_(u, isNew ? 'them_loai_hop_dong' : 'sua_loai_hop_dong', rec.ma_loai, ten);
  // Vừa thêm mục mới: đọc lại chữ đã lưu của các hợp đồng cũ để điền các ô còn trống
  var filled = isNew ? 0 : rescanContracts_(rec.ma_loai, u);
  return { types: contractTypes_(), filled: filled };
}

/** Điền các mục còn trống của hợp đồng thuộc loại này từ chữ đã lưu. Không ghi đè giá trị đã có. */
function rescanContracts_(maLoai, u) {
  var type = contractTypesMap_()[maLoai];
  if (!type || !type.truong.length) return 0;
  var list = T_('HopDong').filter(function (d) { return d.ma_loai === maLoai && d.hieu_luc !== DELETED; });
  if (!list.length) return 0;
  var texts = contractTexts_(list.map(function (d) { return d.id; })), n = 0;
  list.forEach(function (d) { if (texts[d.id] && fillFields_(d, type, texts[d.id])) { d.sua_boi = u.username; d.sua_luc = nowIso_(); T_('HopDong').update(d); n++; } });
  return n;
}

function fillFields_(d, type, text) {
  var vals = parseJson_(d.truong, {}), auto = String(d.tu_doc || '').split(',').filter(String), got = false;
  var need = type.truong.filter(function (f) { return !vals[f.key]; });
  if (!need.length) return false;
  var found = readFields_(text, need);
  need.forEach(function (f) { if (found[f.key]) { vals[f.key] = found[f.key]; if (auto.indexOf(f.key) < 0) auto.push(f.key); got = true; } });
  if (got) { d.truong = JSON.stringify(vals); d.tu_doc = auto.join(','); }
  return got;
}

/** Đọc lại chữ từ các file đã lưu của một hợp đồng (khi lúc tải lên chưa đọc được), rồi điền ô trống. */
function hRereadContract_(u, p) {
  mustEditContracts_(u);
  var id = contractById_(p.id).id;
  var files = parseFiles_(contractById_(id).files), read = [], errors = [];
  // Nhận dạng chữ mất thời gian: làm ngoài khóa để không chặn người khác lưu
  files.forEach(function (f) {
    try {
      if (!OCR_MIME.test(f.mime)) fail_('không đọc được loại file này');
      var bytes = DriveApp.getFileById(f.id).getBlob().getBytes();
      if (bytes.length > OCR_MAX_BYTES) fail_('file lớn hơn 10 MB');
      read.push({ id: f.id, text: ocrText_(bytes, f.mime, f.name) });
    } catch (e) { errors.push(f.name + ': ' + (e && e.message ? e.message : e)); }
  });
  return withLock_(function () {
    resetCtx_();
    var d = contractById_(id), live = parseFiles_(d.files).map(function (f) { return f.id; });
    read = read.filter(function (r) { return cleanText_(r.text) && live.indexOf(r.id) >= 0; });
    var ids = read.map(function (r) { return r.id; });
    if (ids.length) T_('HopDongChu').removeWhere(function (r) { return r.hop_dong_id === id && ids.indexOf(r.file_id) >= 0; });
    read.forEach(function (r) { saveContractText_(id, r.id, r.text); });
    var type = contractTypesMap_()[d.ma_loai], text = contractTexts_([id])[id] || '';
    var got = !!(type && text && fillFields_(d, type, text));
    if (got) { d.sua_boi = u.username; d.sua_luc = nowIso_(); T_('HopDong').update(d); }
    return { read: read.length, total: files.length, filled: got, errors: errors };
  });
}

/* ---------- Tìm trong nội dung ---------- */

/** Bỏ dấu cả chuỗi một lần (nhanh cho văn bản dài). Chuỗi đã chuẩn hóa NFC thì giữ nguyên độ dài. */
function foldText_(s) { return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase(); }

function hSearchContracts_(u, p) {
  mustSeeContracts_(u);
  var words = foldText_(str_(p.q).slice(0, 100)).split(/\s+/).filter(String);
  if (!words.length || words.join('').length < 2) return [];
  var live = {}; T_('HopDong').all().forEach(function (d) { if (d.hieu_luc !== DELETED && d.hieu_luc !== REPLACED) live[d.id] = true; });
  var texts = contractTexts_(null), out = [];
  Object.keys(texts).forEach(function (id) {
    if (!live[id]) return;
    var raw = texts[id].replace(/\s/g, ' '), f = foldText_(raw), src = f.length === raw.length ? raw : f;
    // ưu tiên đúng cụm từ; nếu không có thì các từ phải nằm gần nhau
    var at = f.indexOf(words.join(' ')), len = words.join(' ').length;
    for (var i = f.indexOf(words[0]), n = 0; at < 0 && i >= 0 && n < 500; i = f.indexOf(words[0], i + 1), n++) {
      var win = f.slice(Math.max(0, i - 120), i + 200);
      if (words.every(function (w) { return win.indexOf(w) >= 0; })) { at = i; len = words[0].length; }
    }
    if (at < 0) return;
    var a = Math.max(0, at - 70), b = Math.min(src.length, at + len + 110);
    out.push({ id: id, truoc: (a ? '…' : '') + src.slice(a, at), khop: src.slice(at, at + len), sau: src.slice(at + len, b) + (b < src.length ? '…' : '') });
  });
  return out.slice(0, 200);
}

/* ---------- Tự đọc nội dung hợp đồng ---------- */

/** p.text: chữ có sẵn trong PDF; p.file: ảnh/PDF scan/Word để Google Drive đọc. Trả về chữ và các ô đoán được. */
function hReadContract_(u, p) {
  mustEditContracts_(u);
  var text = String(p.text || '').slice(0, MAX_TEXT), source = 'text';
  if (p.file && p.file.data) {
    var mime = String(p.file.mime || '');
    if (!OCR_MIME.test(mime)) fail_('Chỉ tự đọc được PDF, Word và ảnh JPG/PNG.');
    var bytes = Utilities.base64Decode(p.file.data);
    if (bytes.length > OCR_MAX_BYTES) fail_('File quá lớn để đọc tự động (tối đa 10 MB).');
    text = ocrText_(bytes, mime, p.file.name || 'hop-dong').slice(0, MAX_TEXT); source = 'ocr';
  }
  text = cleanText_(text);
  return { source: source, text: text, found: parseContract_(text, today_(), str_(config_().ten_cong_ty)) };
}

/** Đọc các mục riêng của một loại hợp đồng từ chữ đã có (khi đổi loại hoặc sau khi đọc file). */
function hReadContractFields_(u, p) {
  mustEditContracts_(u);
  var type = contractTypesMap_()[String(p.ma_loai || '')];
  return type ? readFields_(cleanText_(String(p.text || '').slice(0, MAX_TEXT)), type.truong) : {};
}

function kwRegex_(kw) { return foldText_(cleanText_(kw)).replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&').replace(/\s+/g, '\\s+'); }

/** Tìm giá trị đứng sau từ khóa. Ưu tiên chỗ có dấu ":" ngay sau từ khóa. */
function readFields_(text, fields) {
  var f = foldVi_(text), out = {};
  fields.forEach(function (fd) {
    var kws = (fd.tu_khoa && fd.tu_khoa.length ? fd.tu_khoa : [fd.ten]);
    for (var colon = 1; colon >= 0 && !out[fd.key]; colon--) {
      for (var k = 0; k < kws.length && !out[fd.key]; k++) {
        var src = kwRegex_(kws[k]); if (!src) continue;
        var re = new RegExp('(^|[^a-z0-9])' + src + (colon ? '\\s*(?:\\([^)\\n]{0,60}\\))?\\s*:' : '(?![a-z0-9])'), 'g'), m, n = 0;
        while ((m = re.exec(f)) && n++ < 30 && !out[fd.key]) {
          var v = valueAfter_(text, f, m.index + m[0].length, fd.kieu);
          if (v) out[fd.key] = v;
        }
      }
    }
  });
  return out;
}

function valueAfter_(text, f, at, kind) {
  if (kind === 'ngay') { var ds = findDates_(f.slice(at, at + 120)); return ds.length ? ds[0].ymd : ''; }
  if (kind === 'tien') return moneyIn_(f.slice(at, at + 160));
  var rest = text.slice(at, at + 600).replace(/^[\s:\-–.]+/, '');
  var line = rest.split('\n')[0].trim();
  // câu dài bị ngắt dòng trong PDF: nối tiếp tới hết câu
  var more = rest.split('\n').slice(1);
  while (more.length && line.length < 300 && !/[.;:]$/.test(line) && /^[a-zà-ỹđ(]/.test(more[0].trim())) line += ' ' + more.shift().trim();
  return line.slice(0, 400).replace(/[;,\s]+$/, '');
}

/** Số tiền đầu tiên: có dấu ngăn nghìn, hoặc có đơn vị tiền đi kèm. */
function moneyIn_(f) {
  var m = /\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?(?!\d)/.exec(f), n = /(\d+(?:[.,]\d+)?)\s*(ty|trieu|nghin|dong|vnd|d)(?![a-z])/.exec(f);
  if (m && /^\s*(?:usd|us\$|do la|eur)/.test(f.slice(m.index + m[0].length))) return ''; // ngoại tệ: để người dùng tự nhập
  if (m && (!n || m.index <= n.index)) return moneyDigits_(m[0]);
  if (!n) return '';
  var mul = { ty: 1e9, trieu: 1e6, nghin: 1e3 }[n[2]] || 1;
  return mul === 1 ? moneyDigits_(n[1]) : String(Math.round(parseFloat(n[1].replace(',', '.')) * mul));
}

function parseContract_(text, today, ownNames) {
  var f = foldVi_(text), out = { so_hop_dong: '', ten: '', doi_tac: '', mst: '', gia_tri: '', ngay_ky: '', ngay_hieu_luc: '', ngay_het_han: '', cach_tinh_han: '' };
  if (!text) return out;
  var m;
  // Số hợp đồng: "Số: 12/2026/HĐDV" ở phần đầu
  m = /(?:^|\n)[^\n]{0,40}?(?:hop dong so|so hop dong|hd so|so)\s*[:.]?\s*([a-z0-9][a-z0-9\/\-_.&]{2,40})/.exec(f.slice(0, 3000));
  if (m && /\d/.test(m[1])) { var s0 = m.index + m[0].length - m[1].length; out.so_hop_dong = text.substr(s0, m[1].length).replace(/[.\-\/_]+$/, ''); }
  // Tên: dòng đầu bắt đầu bằng "HỢP ĐỒNG …" (viết hoa)
  text.slice(0, 3000).split('\n').some(function (l) {
    l = l.trim();
    if (!/^HỢP ĐỒNG(\s|$)/.test(l) || l !== l.toUpperCase() || /\d{2,}/.test(l)) return false;
    out.ten = l.charAt(0) + l.slice(1, 150).toLowerCase(); return true;
  });
  // Đối tác: tên đứng sau "Bên A/B/…" mà không phải công ty mình
  var own = String(ownNames || '').split(/[,;]+/).map(function (x) { return foldText_(x).trim(); }).filter(String);
  var isOwn = function (x) { x = foldText_(x).replace(/\s+/g, ' '); return own.some(function (o) { return x.indexOf(o) >= 0; }); };
  var pos = -1, head = f.slice(0, 8000), pre = /(?:^|\n)\s*(?:[ivx\d]+[.)]\s*)?(?:ben\s+(?:[abc]|ban|mua|thue|cho thue|cung cap|su dung|giao|nhan|dai ly)(?![a-z])[^:\n]{0,40}:?|(?:ten\s+)?(?:cong ty|don vi|doanh nghiep)\s*:)\s*/g;
  var names = [];
  while ((m = pre.exec(head))) {
    var at = m.index + m[0].length, line = text.slice(at, at + 200).split('\n')[0].replace(/^[\s:\-–]+/, '').trim();
    // "BÊN A: (Bên thuê)" hoặc tên nằm trước dấu ":" -> lấy lại phần có chữ "công ty"
    var whole = text.slice(m.index, at + 200).replace(/^\n/, '').split('\n').slice(0, 2).join(' ');
    var c = /((?:c[oô]ng ty|doanh nghi[eệ]p|h[oộ] kinh doanh|h[oợ]p t[aá]c x[aã]|ng[aâ]n h[aà]ng|kh[aá]ch s[aạ]n|chi nh[aá]nh)\s[^:;\n]{3,150})/i.exec(whole);
    var name = c ? c[1] : line;
    names.push({ name: name, at: at });
    pre.lastIndex = Math.max(pre.lastIndex, m.index + 1);
  }
  names.some(function (n) {
    var clean = n.name.replace(/\s*(?:\(|,|–| - |địa chỉ|mã số thuế|đại diện|sau đây).*$/i, '').replace(/[.;:\s]+$/, '').trim();
    if (clean.length < 4 || isOwn(n.name) || /^(dia chi|dien thoai|dai dien|ma so)/.test(foldText_(clean))) return false;
    out.doi_tac = clean; pos = n.at; return true;
  });
  if (pos >= 0) {
    m = /(?:ma so thue|mst|ma so doanh nghiep)[^\d\n]{0,20}(\d{10}(?:\s?-\s?\d{3})?)/.exec(f.slice(pos, pos + 1200));
    if (m) out.mst = m[1].replace(/\s/g, '');
  }
  // Giá trị
  ['tong gia tri hop dong', 'gia tri hop dong', 'tong gia tri', 'tong cong', 'gia thue', 'tong tien'].some(function (k) {
    var re = new RegExp(k.replace(/ /g, '\\s+'), 'g'), x;
    while ((x = re.exec(f))) { var v = moneyIn_(f.slice(x.index + x[0].length, x.index + x[0].length + 160)); if (v) { out.gia_tri = v; return true; } }
    return false;
  });
  // Ngày ký, hiệu lực, hết hạn
  var dates = findDates_(f);
  var firstAfter = function (re, win) {
    var x; re.lastIndex = 0;
    while ((x = re.exec(f))) {
      var end = x.index + x[0].length;
      var d = dates.filter(function (y) { return y.idx + 4 >= end && y.idx - end <= win; })[0];
      if (d) return d.ymd;
    }
    return '';
  };
  out.ngay_ky = firstAfter(/hom nay,?\s*(?=ngay)|ngay ky(?: hop dong)?\s*:?|(?:ky|lap) ngay|duoc (?:ky|lap)[^\n]{0,30}?(?=ngay)/g, 12);
  var RANGE = /(?:hieu luc|thoi han|thoi gian)[^\n]{0,80}?(?:tu|ke tu)\s*(?=ngay|\d)/g, r;
  while ((r = RANGE.exec(f)) && !out.ngay_het_han) {
    var e = r.index + r[0].length;
    for (var i = 0; i + 1 < dates.length; i++) {
      if (dates[i].idx < e - 1 || dates[i].idx > e + 10) continue;
      if (/^[\s,]*(?:cho )?(?:den|toi|-)\s*(?:het)?\s*(?:ngay)?\s*$/.test(f.slice(dates[i].idx + dates[i].len, dates[i + 1].idx)) && dates[i + 1].ymd > dates[i].ymd) { out.ngay_hieu_luc = dates[i].ymd; out.ngay_het_han = dates[i + 1].ymd; }
      break;
    }
  }
  if (!out.ngay_hieu_luc) out.ngay_hieu_luc = firstAfter(/(?:co )?hieu luc (?:ke )?tu\s*(?=ngay|\d)|ngay (?:co )?hieu luc\s*:?/g, 12);
  if (!out.ngay_het_han) out.ngay_het_han = firstAfter(/ngay het han(?: hop dong)?\s*:?|het hieu luc(?: vao)?\s*(?=ngay|\d)|(?:hieu luc|gia tri|thoi han)[^\n.]{0,60}?den (?:het )?(?=ngay|\d)/g, 12);
  if (!out.ngay_het_han) {
    m = /thoi (?:han|gian)[^\n]{0,80}?(\d{1,3})\s*(?:\([^)]{0,30}\)\s*)?(thang|nam|ngay)(?![a-z])[^\n]{0,20}?ke\s+tu/.exec(f);
    var from = out.ngay_hieu_luc || out.ngay_ky;
    if (m && from && +m[1] > 0) {
      var p = from.split('-').map(Number), k = +m[1], mon = m[2] === 'nam' ? k * 12 : k;
      var t = m[2] === 'ngay' ? new Date(Date.UTC(p[0], p[1] - 1, p[2] + k)) : new Date(Date.UTC(p[0], p[1] - 1 + mon, p[2]));
      if (m[2] !== 'ngay' && t.getUTCDate() !== p[2]) t = new Date(Date.UTC(p[0], p[1] + mon, 0));
      out.ngay_het_han = t.toISOString().slice(0, 10);
      out.cach_tinh_han = k + ' ' + { thang: 'tháng', nam: 'năm', ngay: 'ngày' }[m[2]] + ' kể từ ' + fmtVn_(from);
    }
  }
  var base = out.ngay_hieu_luc || out.ngay_ky;
  if (base && out.ngay_het_han && out.ngay_het_han < base) { out.ngay_het_han = ''; out.cach_tinh_han = ''; }
  return out;
}

/* ============================================================
 * NHẮC HẠN (trigger hằng ngày)
 * ============================================================ */

function dailyReminders() {
  resetCtx_();
  try { return runReminders_(); } catch (e) { console.error('dailyReminders', e && e.stack ? e.stack : e); throw e; }
}

/**
 * Xác định giấy nào cần nhắc hôm nay.
 * - Trước hạn: khi số ngày còn lại vừa chạm mốc (60/30/15/7...), mỗi mốc nhắc một lần.
 * - Hết hạn: nhắc ngày hết hạn, sau đó cứ mỗi N ngày (nhac_qua_han_moi_ngay).
 */
function buildReminders_() {
  var cfg = config_();
  var today = today_();
  var threshold = int_(cfg.nguong_sap_het_han, 30);
  var every = Math.max(1, int_(cfg.nhac_qua_han_moi_ngay, 7));
  var defMoc = String(cfg.moc_nhac_mac_dinh || '60,30,15,7').split(',').map(Number).filter(function (x) { return x > 0; }).sort(function (a, b) { return a - b; });
  var types = typesMap_();
  var ships = {};
  T_('Tau').all().forEach(function (s) { if (s.trang_thai !== STOPPED) ships[s.ma_tau] = s; });
  var sent = {};
  T_('NhatKyNhac').all().forEach(function (r) { sent[r.key + '|' + r.kenh] = true; });
  var items = [];
  var consider = function (d, t, ship, isContract) {
    var moc = t.moc_nhac ? String(t.moc_nhac).split(',').map(Number).filter(function (x) { return x > 0; }).sort(function (a, b) { return a - b; }) : defMoc;
    var days = daysBetween_(today, d.ngay_het_han);
    var key = null, label = '';
    if (days <= 0) {
      var k = Math.floor(-days / every);
      key = (d.ma_nhac || d.id) + '|HH' + k; label = days === 0 ? 'Hết hạn hôm nay' : 'Đã hết hạn ' + (-days) + ' ngày';
    } else {
      var hit = moc.filter(function (m) { return days <= m; })[0];
      if (hit === undefined) return;
      key = (d.ma_nhac || d.id) + '|M' + hit; label = 'Còn ' + days + ' ngày (mốc ' + hit + ' ngày)';
    }
    items.push({ key: key, doc: d, ship: ship, type: t, days: days, label: label, hop_dong: !!isContract });
  };
  T_('HoSo').all().forEach(function (d) {
    if (!isLive_(d) || !d.ngay_het_han || !ships[d.ma_tau]) return;
    var t = types[d.ma_loai] || { ten_loai: d.ma_loai };
    deadlines_(d).forEach(function (h) {
      if (!h.ten) return consider(d, t, ships[d.ma_tau]);
      // mỗi hạn nhắc riêng; mã nhắc có ngày để sau khi kiểm tra và sửa ngày mới thì kỳ sau vẫn nhắc
      consider({ id: d.id, ma_nhac: d.id + '@' + h.ngay, ma_tau: d.ma_tau, so_hieu: d.so_hieu, ngay_het_han: h.ngay }, { ten_loai: hanLabel_(t.ten_loai, h), moc_nhac: t.moc_nhac }, ships[d.ma_tau]);
    });
  });
  // Hợp đồng đi chung bản nhắc: cột "tàu" là đối tác, người phụ trách hợp đồng nhận tin
  var cTypes = contractTypesMap_();
  T_('HopDong').all().forEach(function (d) {
    if (d.hieu_luc !== CURRENT || !d.ngay_het_han) return;
    consider({ id: d.id, ma_tau: '', so_hieu: d.so_hop_dong, ngay_het_han: d.ngay_het_han },
      { ten_loai: contractName_(d), moc_nhac: (cTypes[d.ma_loai] || {}).moc_nhac },
      { ma_tau: '', ten_tau: d.doi_tac, nguoi_phu_trach: d.nguoi_phu_trach, hop_dong: true }, true);
  });
  items.sort(function (a, b) { return a.days - b.days; });
  return {
    today: today, items: items, sent: sent,
    summary: {
      today: today,
      items: items.map(function (x) { return { hop_dong: x.hop_dong, ten_tau: x.ship.ten_tau, ten_loai: x.type.ten_loai, ngay_het_han: x.doc.ngay_het_han, days: x.days, label: x.label, da_gui: !!sent[x.key + '|email'], nguoi_nhan: recipientsFor_(x.ship).map(function (r) { return r.email; }).filter(String), da_gui_zalo: !!sent[x.key + '|zalo_bot'], nguoi_nhan_zalo: recipientsFor_(x.ship).filter(function (r) { return r.zalo_id; }).map(function (r) { return r.ho_ten || r.username; }) }; })
    }
  };
}

function recipientsFor_(ship) {
  var users = T_('NguoiDung').filter(function (u) { return u.trang_thai === ACTIVE; });
  var out = [];
  var add = function (u) { if (!out.some(function (x) { return x.username === u.username; })) out.push(u); };
  users.forEach(function (u) { if (u.vai_tro === 'admin') add(u); });
  if (ship.nguoi_phu_trach) { var pt = users.filter(function (u) { return u.username === ship.nguoi_phu_trach && (!ship.hop_dong || contractRight_(u)); })[0]; if (pt) add(pt); }
  return out;
}

function runReminders_() {
  var built = buildReminders_();
  var cfg = config_();
  var name = cfg.ten_he_thong || APP.NAME;
  var appUrl = frontUrl_();
  var notSent = function (kenh) { return built.items.filter(function (x) { return !built.sent[x.key + '|' + kenh]; }); };
  var useZns = bool_(cfg.zalo_bat), useBot = zaloBotOn_();
  var pending = notSent('email');
  var anyPending = built.items.filter(function (x) {
    return !built.sent[x.key + '|email'] || (useZns && !x.hop_dong && !built.sent[x.key + '|zalo']) || (useBot && !built.sent[x.key + '|zalo_bot']);
  });
  var res = { today: built.today, checked: built.items.length, emails: 0, zalo: 0, items: anyPending.length, errors: [] };
  if (!anyPending.length) return res;

  // Gom theo email người nhận
  var byEmail = {};
  pending.forEach(function (x) {
    recipientsFor_(x.ship).forEach(function (u) { if (u.email) (byEmail[u.email.toLowerCase()] = byEmail[u.email.toLowerCase()] || []).push(x); });
  });
  if (pending.length) String(cfg.email_nhan_them || '').split(/[,;\s]+/).filter(function (e) { return /@/.test(e); }).forEach(function (e) {
    // người nhận thêm nhận mọi giấy tờ tàu; hợp đồng thì chỉ gửi người được cấp quyền
    var mine = byEmail[e.toLowerCase()] || [];
    var all = pending.filter(function (x) { return !x.hop_dong || mine.indexOf(x) >= 0; });
    if (all.length) byEmail[e.toLowerCase()] = all;
  });

  var log = T_('NhatKyNhac');
  var delivered = {};
  Object.keys(byEmail).forEach(function (email) {
    var list = byEmail[email];
    try {
      if (MailApp.getRemainingDailyQuota() < 1) { res.errors.push('Hết hạn mức email hôm nay, chưa gửi cho ' + email); return; }
      var expired = list.filter(function (x) { return x.days <= 0; }).length;
      var subject = '[' + name + '] ' + (expired ? expired + ' giấy tờ đã hết hạn, ' : '') + (list.length - expired) + ' giấy tờ sắp hết hạn';
      MailApp.sendEmail({ to: email, subject: subject, htmlBody: reminderEmail_(list, appUrl, name), name: name });
      res.emails++;
      list.forEach(function (x) { (delivered[x.key] = delivered[x.key] || []).push(email); });
    } catch (e) { res.errors.push('Gửi ' + email + ' lỗi: ' + e.message); }
  });
  Object.keys(delivered).forEach(function (key) {
    var x = pending.filter(function (i) { return i.key === key; })[0];
    log.insert({ key: key, ngay: built.today, ho_so_id: x.doc.id, ma_tau: x.doc.ma_tau, moc: x.label, kenh: 'email', nguoi_nhan: delivered[key].join(', ') });
  });

  if (useBot) {
    try { zaloBotSync_(); } catch (e) { /* chỉ để cập nhật người mới nhắn bot */ }
    var byUser = {};
    notSent('zalo_bot').forEach(function (x) {
      recipientsFor_(x.ship).forEach(function (u) { if (u.zalo_id) (byUser[u.username] = byUser[u.username] || { u: u, list: [] }).list.push(x); });
    });
    var viaBot = {};
    Object.keys(byUser).forEach(function (k) {
      var g = byUser[k];
      try {
        zaloChunks_(zaloReminderText_(g.list, appUrl, name)).forEach(function (t) { zaloBotCall_('sendMessage', { chat_id: g.u.zalo_id, text: t }); });
        res.zalo++;
        g.list.forEach(function (x) { (viaBot[x.key] = viaBot[x.key] || []).push(g.u.ho_ten || g.u.username); });
      } catch (e) { res.errors.push('Zalo ' + (g.u.ho_ten || k) + ': ' + e.message); }
    });
    Object.keys(viaBot).forEach(function (key) {
      var x = built.items.filter(function (i) { return i.key === key; })[0];
      log.insert({ key: key, ngay: built.today, ho_so_id: x.doc.id, ma_tau: x.doc.ma_tau, moc: x.label, kenh: 'zalo_bot', nguoi_nhan: viaBot[key].join(', ') });
    });
  }

  if (useZns) {
    notSent('zalo').filter(function (x) { return !x.hop_dong; }).forEach(function (x) { // mẫu ZNS đã duyệt chỉ dành cho giấy tờ tàu
      var phones = recipientsFor_(x.ship).map(function (u) { return u.sdt; }).filter(String);
      var ok = [];
      phones.forEach(function (ph) {
        try { sendZns_(ph, x); ok.push(ph); res.zalo++; } catch (e) { res.errors.push('Zalo ' + ph + ': ' + e.message); }
      });
      if (ok.length) log.insert({ key: x.key, ngay: built.today, ho_so_id: x.doc.id, ma_tau: x.doc.ma_tau, moc: x.label, kenh: 'zalo', nguoi_nhan: ok.join(', ') });
    });
  }
  logAction_(null, 'nhac_han', '', res.items + ' giấy, ' + res.emails + ' email, ' + res.zalo + ' Zalo' + (res.errors.length ? ', lỗi: ' + res.errors.join('; ') : ''));
  return res;
}

function emailShell_(title, inner) {
  return '<div style="font-family:Arial,Helvetica,sans-serif;max-width:680px;margin:0 auto;color:#222">' +
    '<div style="background:#8B1E2E;color:#fff;padding:16px 20px;border-radius:8px 8px 0 0"><div style="font-size:12px;letter-spacing:2px">BIEN NGOC CRUISES</div><div style="font-size:18px;font-weight:bold;margin-top:4px">' + escHtml_(title) + '</div></div>' +
    '<div style="border:1px solid #e5d5d8;border-top:0;padding:16px 20px;border-radius:0 0 8px 8px">' + inner + '</div>' +
    '<p style="font-size:11px;color:#888;margin-top:12px">Email tự động từ hệ thống quản lý hồ sơ tàu. Gia hạn giấy tờ (hoặc gia hạn, thanh lý hợp đồng) trong hệ thống để dừng nhắc.</p></div>';
}

function reminderEmail_(list, appUrl, name) {
  var rows = list.map(function (x) {
    var color = x.days <= 0 ? '#b3261e' : '#a15c00';
    var link = appUrl ? '<a href="' + escHtml_(appUrl + (x.hop_dong ? '?hd=' + encodeURIComponent(x.doc.id) : '?tau=' + encodeURIComponent(x.ship.ma_tau))) + '" style="color:#8B1E2E">Mở</a>' : '';
    return '<tr><td style="padding:8px;border-bottom:1px solid #eee"><b>' + escHtml_(x.ship.ten_tau) + '</b><br><span style="color:#888;font-size:12px">' + escHtml_(x.hop_dong ? 'Hợp đồng' : x.ship.ma_tau) + '</span></td>' +
      '<td style="padding:8px;border-bottom:1px solid #eee">' + escHtml_(x.type.ten_loai) + (x.doc.so_hieu ? '<br><span style="color:#888;font-size:12px">Số ' + escHtml_(x.doc.so_hieu) + '</span>' : '') + '</td>' +
      '<td style="padding:8px;border-bottom:1px solid #eee">' + fmtVn_(x.doc.ngay_het_han) + '</td>' +
      '<td style="padding:8px;border-bottom:1px solid #eee;color:' + color + ';font-weight:bold">' + escHtml_(x.label) + '</td>' +
      '<td style="padding:8px;border-bottom:1px solid #eee">' + link + '</td></tr>';
  }).join('');
  var inner = '<p>Các giấy tờ, hợp đồng dưới đây cần được gia hạn:</p>' +
    '<table style="border-collapse:collapse;width:100%;font-size:14px"><thead><tr style="background:#f7eef0;text-align:left">' +
    '<th style="padding:8px">Tàu / Đối tác</th><th style="padding:8px">Giấy tờ / Hợp đồng</th><th style="padding:8px">Hết hạn</th><th style="padding:8px">Tình trạng</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>' +
    (appUrl ? '<p style="margin-top:16px"><a href="' + escHtml_(appUrl) + '" style="background:#8B1E2E;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">Mở hệ thống hồ sơ</a></p>' : '');
  return emailShell_('Nhắc hạn giấy tờ tàu', inner);
}

/* ---------- Zalo Bot (miễn phí, khuyên dùng) ----------
 * Tạo bot trong Zalo: tìm OA "Zalo Bot Manager" → Tạo bot. Zalo gửi Bot Token về tin nhắn.
 * Nhập token vào Cấu hình (ZALO_BOT_TOKEN) và bật zalo_bot_bat.
 * Nhân viên nhắn một tin bất kỳ cho bot → quản trị viên chọn đúng người trong mục Người dùng → Zalo.
 * Bot chỉ nhắn được cho người đã từng nhắn cho bot.
 */
var ZALO_BOT_API = 'https://bot-api.zaloplatforms.com/bot';
var ZALO_MAX_TEXT = 2000;

function zaloBotOn_() { return bool_(config_().zalo_bot_bat) && !!prop_('ZALO_BOT_TOKEN'); }

function zaloBotCall_(method, payload) {
  var token = prop_('ZALO_BOT_TOKEN');
  if (!token) fail_('Chưa nhập ZALO_BOT_TOKEN trong Quản trị → Cấu hình.');
  var resp = UrlFetchApp.fetch(ZALO_BOT_API + token + '/' + method, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify(payload || {})
  });
  var j = {}; try { j = JSON.parse(resp.getContentText() || '{}'); } catch (e) { /* */ }
  // getUpdates: Zalo trả 408 khi không có tin mới trong thời gian chờ — không phải lỗi
  if (method === 'getUpdates' && j.ok !== true && (String(j.error_code) === '408' || resp.getResponseCode() === 408)) return null;
  if (j.ok !== true) {
    var code = j.error_code || resp.getResponseCode();
    var why = j.description || j.message || '';
    if (code === 401 || code === 404 || /unauthori|invalid token|not found/i.test(why)) why = 'Bot Token không đúng (' + (why || code) + ').';
    fail_('Zalo Bot báo lỗi ' + code + (why ? ': ' + why : ''));
  }
  return j.result;
}

function zaloPendingList_() { try { var a = JSON.parse(prop_('ZALO_BOT_CHO') || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function zaloPendingSave_(list) { props_().setProperty('ZALO_BOT_CHO', JSON.stringify(list.slice(-30))); }

/** Đọc tin mới gửi tới bot: người chưa liên kết vào danh sách chờ, bot trả lời hướng dẫn. */
function zaloSeen_() { try { var a = JSON.parse(prop_('ZALO_BOT_DA_DOC') || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }

/* Nhận tin qua webhook: Zalo gửi mỗi tin tới doPost của ứng dụng web này ngay khi có người nhắn bot.
 * Link webhook kèm mã bí mật (?zalo_hook=…) vì Apps Script không đọc được header. */
function zaloHookSecret_() {
  var k = prop_('ZALO_BOT_HOOK');
  if (!k) { k = randomToken_().slice(0, 40); props_().setProperty('ZALO_BOT_HOOK', k); }
  return k;
}

function zaloSetWebhook_() {
  var base = '';
  try { base = ScriptApp.getService().getUrl() || ''; } catch (e) { base = ''; }
  if (!/\/exec$/.test(base)) fail_('Không lấy được link ứng dụng web (/exec). Hãy mở hệ thống qua link đã triển khai rồi thử lại.');
  var url = base + '?zalo_hook=' + zaloHookSecret_();
  zaloBotCall_('setWebhook', { url: url, secret_token: zaloHookSecret_() });
  props_().setProperty('ZALO_BOT_HOOK_URL', url);
  return url;
}

/** doPost gọi khi Zalo đẩy tin tới. */
function zaloWebhook_(e) {
  var key = prop_('ZALO_BOT_HOOK');
  if (!key || e.parameter.zalo_hook !== key) return;
  resetCtx_();
  var body = {}; try { body = JSON.parse((e.postData && e.postData.contents) || '{}'); } catch (x) { return; }
  var up = body && body.result && body.result.message ? body.result : body;
  withLock_(function () { zaloProcessUpdates_([up]); });
}

/** Đọc tin bằng getUpdates (chỉ dùng khi chưa đặt được webhook). */
function zaloPollUpdates_() {
  var seen = zaloSeen_();
  // Zalo trả mỗi lần một tin; đọc lần lượt tới khi hết tin mới (408) hoặc gặp lại tin đã đọc
  var ups = [], got = [];
  for (var i = 0; i < 30; i++) {
    var r = zaloBotCall_('getUpdates', { timeout: '2' });
    var batch = Array.isArray(r) ? r : (r ? [r] : []);
    if (!batch.length) break;
    var fresh = batch.filter(function (up) {
      var m = up && (up.message || (up.result && up.result.message));
      var id = m && String(m.message_id || (m.chat && m.chat.id) + '|' + m.date);
      if (!m || seen.indexOf(id) >= 0 || got.indexOf(id) >= 0) return false;
      got.push(id); return true;
    });
    ups = ups.concat(batch);
    if (!fresh.length) break;
  }
  return ups;
}

function zaloBotSync_() {
  if (prop_('ZALO_BOT_HOOK_URL')) return zaloPendingList_(); // tin đã về qua webhook
  return zaloProcessUpdates_(zaloPollUpdates_());
}

function zaloProcessUpdates_(ups) {
  var seen = zaloSeen_();
  var cho = zaloPendingList_();
  var users = T_('NguoiDung');
  var name = config_().ten_he_thong || APP.NAME;
  var changed = false;
  ups.forEach(function (up) {
    var m = up && (up.message || (up.result && up.result.message));
    if (!m || !m.chat || m.chat.id === undefined) return;
    var chatId = String(m.chat.id);
    var mid = String(m.message_id || chatId + '|' + m.date);
    if (seen.indexOf(mid) >= 0) return;
    seen.push(mid); changed = true;
    if (m.from && m.from.is_bot) return;
    var linked = users.by('zalo_id', chatId);
    var reply = '';
    if (linked) {
      reply = 'Zalo này đã liên kết với tài khoản "' + linked.username + '". Bạn sẽ nhận nhắc hạn giấy tờ tàu tại đây.';
    } else {
      var ten = (m.from && m.from.display_name) || m.chat.display_name || 'Không tên';
      var nhom = !!(m.chat.chat_type && String(m.chat.chat_type).toUpperCase() !== 'PRIVATE');
      var old = cho.filter(function (c) { return c.id === chatId; })[0];
      if (!old) reply = 'Chào ' + ten + '! Đã nhận tin của bạn. Quản trị viên ' + name + ' sẽ xác nhận để bạn nhận nhắc hạn giấy tờ tàu qua Zalo.';
      cho = cho.filter(function (c) { return c.id !== chatId; });
      cho.push({ id: chatId, ten: ten, nhom: nhom, luc: nowIso_(), tin: String(m.text || '').slice(0, 60) });
    }
    if (reply) { try { zaloBotCall_('sendMessage', { chat_id: chatId, text: reply }); } catch (e) { /* trả lời là phụ */ } }
  });
  if (changed) {
    props_().setProperty('ZALO_BOT_DA_DOC', JSON.stringify(seen.slice(-300)));
    zaloPendingSave_(cho);
  }
  return cho;
}

/** Trigger mỗi giờ (chỉ cài khi đã bật Zalo Bot). */
function zaloBotSync() {
  resetCtx_();
  if (!zaloBotOn_()) return [];
  try { return withLock_(zaloBotSync_); } catch (e) { console.error('zaloBotSync', e && e.message ? e.message : e); return []; }
}

function hZaloPending_() {
  var err = '';
  if (prop_('ZALO_BOT_TOKEN')) {
    if (!prop_('ZALO_BOT_HOOK_URL')) {
      try { zaloSetWebhook_(); } catch (e) {
        try { zaloBotSync_(); } catch (e2) { err = e2.message; }
        if (!err && !zaloPendingList_().length) err = 'Chưa đặt được webhook Zalo: ' + e.message;
      }
    }
  }
  else err = 'Chưa nhập ZALO_BOT_TOKEN trong Quản trị → Cấu hình.';
  var linked = {}; T_('NguoiDung').all().forEach(function (u) { if (u.zalo_id) linked[u.zalo_id] = u.username; });
  return { cho: zaloPendingList_().filter(function (c) { return !linked[c.id]; }).reverse(), loi: err };
}

function hTestZalo_(u) {
  var me = zaloBotCall_('getMe', {}) || {};
  var bot = me.display_name || me.account_name || me.name || me.username || 'bot';
  if (!u.zalo_id) return { bot: bot, sent: false };
  zaloBotCall_('sendMessage', { chat_id: u.zalo_id, text: '✅ Tin thử từ ' + (config_().ten_he_thong || APP.NAME) + ': Zalo Bot gửi nhắc hạn hoạt động bình thường.' });
  return { bot: bot, sent: true };
}

function zaloReminderText_(list, appUrl, name) {
  var expired = list.filter(function (x) { return x.days <= 0; }).length;
  var lines = ['🔔 ' + name + ' – nhắc hạn giấy tờ', (expired ? expired + ' giấy đã hết hạn, ' : '') + (list.length - expired) + ' giấy sắp hết hạn:', ''];
  list.forEach(function (x, i) {
    lines.push((i + 1) + '. ' + x.ship.ten_tau + ' – ' + x.type.ten_loai + (x.doc.so_hieu ? ' (số ' + x.doc.so_hieu + ')' : ''));
    lines.push('   Hết hạn ' + fmtVn_(x.doc.ngay_het_han) + ' · ' + (x.days <= 0 ? '⚠️ ' : '') + x.label);
  });
  if (appUrl) lines.push('', 'Mở hệ thống: ' + appUrl);
  return lines.join('\n');
}

/** Chia tin dài thành nhiều tin ≤ 2000 ký tự, cắt theo dòng. */
function zaloChunks_(text) {
  var out = [], cur = '';
  text.split('\n').forEach(function (line) {
    while (line.length > ZALO_MAX_TEXT) { if (cur) { out.push(cur); cur = ''; } out.push(line.slice(0, ZALO_MAX_TEXT)); line = line.slice(ZALO_MAX_TEXT); }
    var next = cur ? cur + '\n' + line : line;
    if (next.length > ZALO_MAX_TEXT) { out.push(cur); cur = line; } else cur = next;
  });
  if (cur.trim()) out.push(cur);
  return out;
}

/* ---------- Zalo ZNS (tùy chọn) ----------
 * Cần: Zalo OA đã xác thực, mẫu ZNS đã duyệt với các tham số:
 *   ten_tau, loai_giay, ngay_het_han, tinh_trang
 * Cấu hình: zalo_bat=TRUE, zalo_template_id, zalo_app_id; khóa bí mật nhập trong màn hình Cấu hình.
 */
function zaloToken_() {
  var p = props_();
  var at = p.getProperty('ZALO_ACCESS_TOKEN');
  var ts = int_(p.getProperty('ZALO_TOKEN_AT'), 0);
  var rt = p.getProperty('ZALO_REFRESH_TOKEN');
  if (at && Date.now() - ts < 20 * 3600 * 1000) return at;
  if (!rt) { if (at) return at; fail_('Chưa có refresh token Zalo.'); }
  var resp = UrlFetchApp.fetch('https://oauth.zaloapp.com/v4/oa/access_token', {
    method: 'post', muteHttpExceptions: true,
    headers: { secret_key: p.getProperty('ZALO_SECRET_KEY') || '' },
    payload: { refresh_token: rt, app_id: config_().zalo_app_id, grant_type: 'refresh_token' }
  });
  var j = JSON.parse(resp.getContentText() || '{}');
  if (!j.access_token) fail_('Không làm mới được token Zalo: ' + resp.getContentText().slice(0, 200));
  p.setProperty('ZALO_ACCESS_TOKEN', j.access_token);
  if (j.refresh_token) p.setProperty('ZALO_REFRESH_TOKEN', j.refresh_token);
  p.setProperty('ZALO_TOKEN_AT', String(Date.now()));
  return j.access_token;
}

function zaloPhone_(ph) { ph = String(ph).replace(/[^0-9]/g, ''); return ph.charAt(0) === '0' ? '84' + ph.slice(1) : ph; }

function sendZns_(phone, x) {
  var tpl = config_().zalo_template_id;
  if (!tpl) fail_('Chưa nhập mã mẫu ZNS.');
  var resp = UrlFetchApp.fetch('https://business.openapi.zalo.me/message/template', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { access_token: zaloToken_() },
    payload: JSON.stringify({ phone: zaloPhone_(phone), template_id: tpl, template_data: { ten_tau: x.ship.ten_tau, loai_giay: x.type.ten_loai, ngay_het_han: fmtVn_(x.doc.ngay_het_han), tinh_trang: x.label }, tracking_id: x.key.replace(/[^A-Za-z0-9]/g, '').slice(0, 40) })
  });
  var j = {}; try { j = JSON.parse(resp.getContentText()); } catch (e) { /* */ }
  if (j.error !== 0) fail_('ZNS lỗi ' + j.error + ': ' + (j.message || resp.getContentText().slice(0, 150)));
  return j;
}

/* ============================================================
 * SAO LƯU (trigger hằng tuần)
 * ============================================================ */

function weeklyBackup() {
  resetCtx_();
  var root = rootFolder_();
  var folder = childFolder_(root, APP.BACKUP_FOLDER);
  var name = APP.DB_NAME + '_saoluu_' + Utilities.formatDate(new Date(), APP.TZ, 'yyyy-MM-dd');
  DriveApp.getFileById(prop_('DB_ID')).makeCopy(name, folder);
  var files = [];
  var it = folder.getFiles();
  while (it.hasNext()) files.push(it.next());
  files.sort(function (a, b) { return b.getName().localeCompare(a.getName()); });
  files.slice(12).forEach(function (f) { f.setTrashed(true); });
  logAction_(null, 'sao_luu', name, 'Giữ 12 bản gần nhất');
  return name;
}
