/**
 * K-MIRU在庫（物流チーム） 자동 차감 API  v1.3 (토큰 없음 — 회사 계정 전용 배포)
 *  v1.3: 포장 완료 때 되는 만큼 다 차감 — 시트에 없는 줄·모자란 수량은 막지 않고 引落ログ에 「未引落」으로 남김
 *  v1.2: 손으로 뺀 기록(K-MIRU出荷ID 없이 出荷番号·SD受付番号만 적은 引落ログ 줄)도 같은 출하로 보고 이중 차감을 막음
 *
 * 설치: 이 시트에서 [확장 프로그램] → [Apps Script] → 이 코드를 전부 붙여넣고 저장
 *       → [배포] → [새 배포] → 유형: 웹 앱
 *          · 다음 사용자 인증 정보로 실행: 나(asics67@platform.co.jp)
 *          · 액세스 권한이 있는 사용자: platform.co.jp 내 모든 사용자  (회사 계정만 쓸 수 있음 → 토큰 불필요)
 *       → 나온 웹 앱 URL을 템퍼몽키 kmiru-ops-tools.user.js 의 SHEET_WEBAPP_URL 에 넣기
 *         (또는 출하 상세 화면 패널 [⚙ 설정]에 붙여넣기)
 *
 * 하는 일
 *  - stock  : JAN 목록의 로케이션별 현재 수량 조회 (읽기만)
 *  - status : 이 출하가 이미 차감됐는지 확인
 *  - deduct : 로케이션×JAN 수량 차감 + 引落ログ 기록 (전부 맞을 때만 한꺼번에, 같은 출하 두 번 차감 불가)
 *  - cancel : 차감 취소 (원래 기록은 지우지 않고 「取消」 줄을 추가해 되돌림)
 */

const SHEET_STOCK = '在庫';
const SHEET_LOG = '引落ログ';
const TZ = 'Asia/Tokyo';
// 引落ログ 뒤에 붙이는 칸 (없으면 자동으로 만듦)
const EXTRA_LOG_HEADS = ['K-MIRU出荷番号', 'K-MIRU出荷ID', '送り状'];

function doGet(e) { return handle_(e && e.parameter ? e.parameter : {}); }
function doPost(e) {
  let p = {};
  try { p = JSON.parse(e.postData.contents); } catch (x) { /* 빈 값 */ }
  return handle_(p);
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function handle_(p) {
  try {
    switch (p.action) {
      case 'ping': return out_({ ok: true });
      case 'stock': return out_(getStock_(p));
      case 'status': return out_(getStatus_(String(p.shipId || ''), String(p.shipNo || '')));
      case 'deduct': return out_(withLock_(() => deduct_(p)));
      case 'cancel': return out_(withLock_(() => cancel_(p)));
      default: return out_({ ok: false, error: '알 수 없는 요청: ' + p.action });
    }
  } catch (err) {
    return out_({ ok: false, error: String((err && err.message) || err) });
  }
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: '다른 차감이 진행 중입니다. 잠시 후 다시 눌러 주세요.' };
  try { return fn(); } finally { lock.releaseLock(); }
}

// 누른 사람의 회사 계정 (같은 도메인이면 보임, 안 보이면 빈칸)
const caller_ = () => { try { const e = Session.getActiveUser().getEmail(); return e ? ' ' + e.split('@')[0] : ''; } catch (x) { return ''; } };
const now_ = () => Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm');
const today_ = () => Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
const norm_ = (s) => String(s == null ? '' : s).replace(/\u00a0/g, ' ').trim();
const key_ = (loc, jan) => norm_(loc) + '\t' + norm_(jan);

// ---------------------------------------------------------------- 在庫 읽기
function readStock_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_STOCK);
  if (!sh) throw new Error(`「${SHEET_STOCK}」 탭이 없습니다`);
  const range = sh.getDataRange();
  const disp = range.getDisplayValues();
  const vals = range.getValues();
  const h = disp[0].map(norm_);
  const col = (name) => { const i = h.indexOf(name); if (i < 0) throw new Error(`「${SHEET_STOCK}」에 「${name}」 칸이 없습니다`); return i; };
  const c = { loc: col('ロケーション'), code: col('商品コード'), jan: col('JAN'), name: col('商品名'), qty: col('数量'), upd: col('最終更新') };
  const rows = [];
  for (let r = 1; r < disp.length; r++) {
    const jan = norm_(disp[r][c.jan]);
    if (!jan) continue;
    rows.push({
      row: r + 1, loc: norm_(disp[r][c.loc]), code: norm_(disp[r][c.code]), jan,
      name: norm_(disp[r][c.name]), qty: Number(vals[r][c.qty]) || 0,
    });
  }
  return { sh, c, rows };
}

function getStock_(p) {
  const jans = String(p.jans || '').split(',').map(norm_).filter(Boolean);
  const { rows } = readStock_();
  const want = new Set(jans);
  return { ok: true, rows: rows.filter((x) => want.has(x.jan)).map(({ loc, code, jan, name, qty }) => ({ loc, code, jan, name, qty })) };
}

// ---------------------------------------------------------------- 引落ログ
function logSheet_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_LOG);
  if (!sh) throw new Error(`「${SHEET_LOG}」 탭이 없습니다`);
  const lastCol = Math.max(sh.getLastColumn(), 12);
  const head = sh.getRange(1, 1, 1, lastCol).getDisplayValues()[0].map(norm_);
  const idx = {};
  ['日時', 'SD受付番号', '出荷先', 'ロケーション', '商品コード', 'JAN', '数量', '引落前', '引落後', '処理者', '状態', 'メモ'].forEach((n) => {
    idx[n] = head.indexOf(n);
    if (idx[n] < 0) throw new Error(`「${SHEET_LOG}」에 「${n}」 칸이 없습니다`);
  });
  let width = head.filter(Boolean).length;
  EXTRA_LOG_HEADS.forEach((n) => {
    let i = head.indexOf(n);
    if (i < 0) {
      i = width++;
      sh.getRange(1, i + 1).setValue(n);
      head[i] = n;
    }
    idx[n] = i;
  });
  return { sh, idx, width };
}

// 출하ID별 로케이션×JAN 순 차감량 (引落 − 取消)
// 출하ID가 비어 있는 줄(손으로 뺀 기록)은 K-MIRU出荷番号 또는 SD受付番号가 이 출하번호와 같으면 같은 출하로 봄
function netByShip_(shipId, shipNo) {
  shipNo = norm_(shipNo);
  const { sh, idx } = logSheet_();
  const last = sh.getLastRow();
  const net = {};
  let lastRow = null;
  if (last < 2 || !shipId) return { net, lastRow };
  const vals = sh.getRange(2, 1, last - 1, sh.getLastColumn()).getDisplayValues();
  vals.forEach((r) => {
    const rid = norm_(r[idx['K-MIRU出荷ID']]);
    if (rid) { if (rid !== shipId) return; }
    else {
      if (!shipNo) return;
      const no = norm_(r[idx['K-MIRU出荷番号']]).replace(/^'/, '');
      const sd = norm_(r[idx['SD受付番号']]).replace(/^'/, '');
      if (!(no === shipNo || sd === shipNo || (sd && 'SD-' + sd === shipNo))) return;
    }
    const st = norm_(r[idx['状態']]);
    if (st !== '引落' && st !== '取消') return;
    const k = key_(r[idx['ロケーション']], r[idx['JAN']]);
    if (!net[k]) net[k] = { loc: norm_(r[idx['ロケーション']]), jan: norm_(r[idx['JAN']]), code: norm_(r[idx['商品コード']]), qty: 0 };
    net[k].qty += Number(String(r[idx['数量']]).replace(/,/g, '')) || 0;
    lastRow = { at: r[idx['日時']], state: st, tracking: r[idx['送り状']], user: r[idx['処理者']] };
  });
  return { net, lastRow };
}

function getStatus_(shipId, shipNo) {
  const { net, lastRow } = netByShip_(shipId, shipNo);
  const lines = Object.values(net).filter((x) => x.qty !== 0);
  return { ok: true, deducted: lines.some((x) => x.qty > 0), lines, last: lastRow };
}

function appendLog_(rowsArr) {
  if (!rowsArr.length) return;
  const { sh, idx, width } = logSheet_();
  const data = rowsArr.map((o) => {
    const r = new Array(width).fill('');
    Object.keys(o).forEach((k) => { if (idx[k] != null) r[idx[k]] = o[k]; });
    return r;
  });
  sh.getRange(sh.getLastRow() + 1, 1, data.length, width).setValues(data);
}

// ---------------------------------------------------------------- 차감
function deduct_(p) {
  const shipId = norm_(p.shipId);
  if (!shipId) return { ok: false, error: '출하ID가 없습니다' };
  if (!norm_(p.tracking)) return { ok: false, error: '送り状(운송장번호)가 없습니다' };
  const st = getStatus_(shipId, p.shipNo);
  if (st.deducted) return { ok: false, already: true, error: `이미 차감된 출하입니다 (${st.last ? st.last.at : ''})`, status: st };

  // 같은 로케이션×JAN은 합침
  const want = {};
  (p.lines || []).forEach((l) => {
    const q = Number(l.qty);
    if (!norm_(l.loc) || !norm_(l.jan) || !q) return;
    const k = key_(l.loc, l.jan);
    if (!want[k]) want[k] = { loc: norm_(l.loc), jan: norm_(l.jan), code: norm_(l.code), name: norm_(l.name), qty: 0 };
    want[k].qty += q;
  });
  const list = Object.values(want);
  if (!list.length) return { ok: false, error: '차감할 줄이 없습니다' };

  const { sh, c, rows } = readStock_();
  const map = {};
  rows.forEach((x) => { map[key_(x.loc, x.jan)] = x; });

  // v1.3: 포장 완료되면 되는 만큼 다 뺌. 시트에 없는 줄·모자란 수량은 「未引落」으로 기록만 남김
  const at = now_(), day = today_();
  const user = 'K-MIRU出荷' + (norm_(p.user) ? '（' + norm_(p.user) + '）' : '') + caller_();
  const base = {
    '日時': at, 'SD受付番号': p.sdNo ? "'" + norm_(p.sdNo) : '', '出荷先': norm_(p.dest), '処理者': user,
    'K-MIRU出荷番号': norm_(p.shipNo), 'K-MIRU出荷ID': shipId, '送り状': "'" + norm_(p.tracking),
  };
  const logs = [], results = [], skipped = [];
  const skip = (w, qty, why, s) => {
    skipped.push({ loc: w.loc, jan: w.jan, qty, why });
    logs.push(Object.assign({}, base, {
      'ロケーション': w.loc || '', '商品コード': (s && s.code) || w.code, 'JAN': "'" + w.jan, '数量': 0,
      '引落前': s ? s.qty : '', '引落後': s ? s.qty : '', '状態': '未引落',
      'メモ': `送り状 ${norm_(p.tracking)}／未引落 ${qty}個：${why}`,
    }));
  };
  list.forEach((w) => {
    const s = map[key_(w.loc, w.jan)];
    if (!Number.isInteger(w.qty) || w.qty <= 0) return skip(w, w.qty, '数量が不正', s);
    if (!s) return skip(w, w.qty, 'シートにこのロケーション・JANなし', null);
    const take = Math.min(w.qty, Math.max(0, s.qty));
    if (take > 0) {
      const before = s.qty, after = before - take;
      sh.getRange(s.row, c.qty + 1).setValue(after);
      sh.getRange(s.row, c.upd + 1).setValue(day);
      s.qty = after;
      results.push({ loc: w.loc, jan: w.jan, before, after, qty: take });
      logs.push(Object.assign({}, base, {
        'ロケーション': w.loc, '商品コード': s.code || w.code, 'JAN': "'" + w.jan, '数量': take,
        '引落前': before, '引落後': after, '状態': '引落',
        'メモ': `送り状 ${norm_(p.tracking)}` + (take < w.qty ? `／出荷${w.qty}個中${take}個のみ（在庫不足）` : ''),
      }));
    }
    if (take < w.qty) skip(w, w.qty - take, `在庫不足（シート${take + 0}個まで引落）`, s);
  });
  // 로케이션을 못 정한 줄(시트에 JAN 없음 등)은 화면에서 넘겨받아 기록만
  (p.skipped || []).forEach((l) => {
    const q = Number(l.qty) || 0;
    if (!norm_(l.jan) || !q) return;
    skip({ loc: norm_(l.loc), jan: norm_(l.jan), code: norm_(l.code) }, q, norm_(l.why) || 'ロケーション未設定', null);
  });
  if (!logs.length) return { ok: false, error: '차감할 줄이 없습니다' };
  appendLog_(logs);
  return { ok: true, at, results, skipped };
}

// ---------------------------------------------------------------- 취소
function cancel_(p) {
  const shipId = norm_(p.shipId);
  const reason = norm_(p.reason);
  if (!shipId) return { ok: false, error: '출하ID가 없습니다' };
  if (!reason) return { ok: false, error: '취소 이유를 넣어 주세요' };
  const st = getStatus_(shipId, p.shipNo);
  const back = st.lines.filter((x) => x.qty > 0);
  if (!back.length) return { ok: false, error: '차감된 기록이 없습니다' };

  const { sh, c, rows } = readStock_();
  const map = {};
  rows.forEach((x) => { map[key_(x.loc, x.jan)] = x; });
  const at = now_(), day = today_();
  const user = 'K-MIRU出荷' + (norm_(p.user) ? '（' + norm_(p.user) + '）' : '') + caller_();
  const logs = [];
  back.forEach((b) => {
    let s = map[key_(b.loc, b.jan)];
    let before = 0;
    if (s) {
      before = s.qty;
      sh.getRange(s.row, c.qty + 1).setValue(s.qty + b.qty);
      sh.getRange(s.row, c.upd + 1).setValue(day);
    } else {
      // 줄이 지워졌으면 새 줄로 되살림
      const r = new Array(sh.getLastColumn()).fill('');
      r[c.loc] = b.loc; r[c.code] = b.code; r[c.jan] = "'" + b.jan; r[c.qty] = b.qty; r[c.upd] = day;
      sh.appendRow(r);
    }
    logs.push({
      '日時': at, 'SD受付番号': p.sdNo ? "'" + norm_(p.sdNo) : '', '出荷先': norm_(p.dest),
      'ロケーション': b.loc, '商品コード': b.code, 'JAN': "'" + b.jan, '数量': -b.qty,
      '引落前': before, '引落後': before + b.qty, '処理者': user, '状態': '取消',
      'メモ': '引落取消: ' + reason,
      'K-MIRU出荷番号': norm_(p.shipNo), 'K-MIRU出荷ID': shipId, '送り状': '',
    });
  });
  appendLog_(logs);
  return { ok: true, at, count: logs.length };
}
