// Đưa code trong dist/apps-script lên Apps Script và cập nhật bản triển khai ứng dụng web (giữ nguyên URL).
// Dùng Apps Script API trực tiếp, không cần clasp.
//
// Biến môi trường (đặt trong GitHub > Settings > Secrets and variables > Actions):
//   GAS_CREDENTIALS   JSON {"client_id","client_secret","refresh_token"} (tạo bằng scripts/authorize.js)
//   GAS_SCRIPT_ID     (tùy chọn) ID dự án Apps Script; mặc định lấy từ apps-script/deploy.json
//   GAS_DEPLOYMENT_ID (tùy chọn) ID bản triển khai ứng dụng web. Bỏ trống: tự tìm bản triển khai web duy nhất.
const fs = require('fs');
const path = require('path');

const API = 'https://script.googleapis.com/v1';
const DIST = path.join(__dirname, '..', 'dist', 'apps-script');

async function token(cred) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: cred.client_id, client_secret: cred.client_secret, refresh_token: cred.refresh_token, grant_type: 'refresh_token' })
  });
  const j = await r.json();
  if (!r.ok) throw new Error('Không lấy được quyền Google (' + r.status + '): ' + (j.error_description || j.error || JSON.stringify(j)) + '. Có thể cần cấp quyền lại bằng scripts/authorize.js.');
  return j.access_token;
}

function client(at) {
  return async (method, url, body) => {
    const r = await fetch(API + url, { method, headers: { authorization: 'Bearer ' + at, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const t = await r.text();
    const j = t ? JSON.parse(t) : {};
    if (!r.ok) {
      const msg = (j.error && j.error.message) || t;
      if (/has not been used|is disabled|User has not enabled the Apps Script API/i.test(msg)) throw new Error('Chưa bật Apps Script API: mở https://script.google.com/home/usersettings và bật "Google Apps Script API". Chi tiết: ' + msg);
      throw new Error(method + ' ' + url + ' -> ' + r.status + ': ' + msg);
    }
    return j;
  };
}

function localFiles() {
  const files = [];
  for (const f of fs.readdirSync(DIST).sort()) {
    const ext = path.extname(f), name = path.basename(f, ext);
    const type = ext === '.gs' ? 'SERVER_JS' : ext === '.html' ? 'HTML' : ext === '.json' && name === 'appsscript' ? 'JSON' : null;
    if (!type) continue;
    files.push({ name, type, source: fs.readFileSync(path.join(DIST, f), 'utf8') });
  }
  if (!files.some((f) => f.name === 'Code') || !files.some((f) => f.name === 'appsscript')) throw new Error('Thiếu dist/apps-script. Hãy chạy "npm run build" trước.');
  return files;
}

const norm = (s) => String(s).replace(/\r\n/g, '\n').replace(/\s+$/, '');
function same(remote, local) {
  if (!remote || remote.length !== local.length) return false;
  const m = {}; remote.forEach((f) => { m[f.name + '|' + f.type] = f.source; });
  return local.every((f) => m[f.name + '|' + f.type] !== undefined && norm(m[f.name + '|' + f.type]) === norm(f.source));
}

async function main() {
  let fileId = '';
  try { fileId = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'deploy.json'), 'utf8')).scriptId || ''; } catch (e) { fileId = ''; }
  const raw = process.env.GAS_CREDENTIALS, scriptId = (process.env.GAS_SCRIPT_ID || fileId).trim();
  if (!raw || !scriptId) {
    console.log('::notice::Chưa có secret GAS_CREDENTIALS (hoặc ID dự án) nên bỏ qua bước đưa code lên Apps Script.');
    return;
  }
  const cred = JSON.parse(raw);
  const call = client(await token(cred));
  const local = localFiles();
  const force = process.env.GAS_FORCE === '1';

  const current = await call('GET', '/projects/' + scriptId + '/content');
  const deps = (await call('GET', '/projects/' + scriptId + '/deployments?pageSize=50')).deployments || [];
  const web = deps.filter((d) => d.deploymentConfig && d.deploymentConfig.versionNumber && (d.entryPoints || []).some((e) => e.entryPointType === 'WEB_APP'));
  let dep;
  const want = (process.env.GAS_DEPLOYMENT_ID || '').trim();
  if (want) {
    dep = deps.find((d) => d.deploymentId === want);
    if (!dep) throw new Error('Không thấy bản triển khai ' + want);
  } else if (web.length === 1) dep = web[0];
  else throw new Error('Có ' + web.length + ' bản triển khai ứng dụng web; hãy đặt GAS_DEPLOYMENT_ID. Danh sách:\n' + web.map((d) => d.deploymentId + '  v' + d.deploymentConfig.versionNumber + '  ' + (d.deploymentConfig.description || '')).join('\n'));
  const webEntry = (dep.entryPoints || []).find((e) => e.entryPointType === 'WEB_APP');
  const url = webEntry && webEntry.webApp && webEntry.webApp.url;

  // Chỉ tạo phiên bản mới khi code thật sự thay đổi (Apps Script giới hạn 200 phiên bản mỗi dự án).
  let versionNumber = dep.deploymentConfig.versionNumber;
  let liveSame = false;
  try { liveSame = same((await call('GET', '/projects/' + scriptId + '/content?versionNumber=' + versionNumber)).files, local); } catch (e) { liveSame = false; }
  if (liveSame && !force) {
    console.log('Bản triển khai v' + versionNumber + ' đã trùng code trong kho, không cần cập nhật.');
  } else {
    if (!same(current.files, local)) {
      await call('PUT', '/projects/' + scriptId + '/content', { scriptId, files: local });
      console.log('Đã cập nhật code (' + local.map((f) => f.name).join(', ') + ').');
    }
    const sha = (process.env.GITHUB_SHA || '').slice(0, 7);
    const desc = ('GitHub ' + (sha || new Date().toISOString().slice(0, 16))).slice(0, 100);
    const v = await call('POST', '/projects/' + scriptId + '/versions', { description: desc });
    versionNumber = v.versionNumber;
    await call('PUT', '/projects/' + scriptId + '/deployments/' + dep.deploymentId, {
      deploymentConfig: { scriptId, versionNumber, manifestFileName: 'appsscript', description: dep.deploymentConfig.description || desc }
    });
    console.log('Đã triển khai phiên bản ' + versionNumber + ' (giữ nguyên link ứng dụng web).');
  }

  // Kiểm tra API thật sự trả lời (doPost)
  if (url && process.env.GAS_SKIP_CHECK !== '1') {
    let ok = false, last = '';
    for (let i = 0; i < 5 && !ok; i++) {
      if (i) await new Promise((r) => setTimeout(r, 4000));
      try {
        const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'publicShip', payload: { token: 'kiemtrakiemtrakiemtra' } }), redirect: 'follow' });
        last = await r.text();
        const j = JSON.parse(last);
        ok = j.ok === false && !!j.code;
      } catch (e) { last = String(e.message || e).slice(0, 200) + ' ' + last.slice(0, 200); }
    }
    if (!ok) throw new Error('Đã triển khai nhưng API chưa trả lời đúng: ' + last.slice(0, 300));
    console.log('API Apps Script hoạt động: ' + url);
  }
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '### Apps Script\nPhiên bản ' + versionNumber + (url ? '\n\nAPI: ' + url : '') + '\n');
}

main().catch((e) => { console.error('::error::' + e.message); process.exit(1); });
