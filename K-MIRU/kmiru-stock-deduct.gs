/**
 * K-MIRU在庫（物流チーム） 자동 차감 API  v1.0
 *
 * 설치: 이 시트에서 [확장 프로그램] → [Apps Script] → 이 코드를 전부 붙여넣고 저장
 *       → [배포] → [새 배포] → 유형: 웹 앱
 *          · 다음 사용자 인증 정보로 실행: 나(asics67@platform.co.jp)
 *          · 액세스 권한이 있는 사용자: 모든 사용자
 *       → 맨 위 TOKEN에 아무 긴 문자열을 넣은 뒤 배포, 웹 앱 URL과 TOKEN을
 *         K-MIRU 출하 상세 화면 오른쪽 아래 패널 [⚙ 설정]에 입력
 *
 * 하는 일
 *  - stock  : JAN 목록의 로케이션별 현재 수량 조회 (읽기만)
 *  - status : 이 출하가 이미 차감됐는지 확인
 *  - deduct : 로케이션×JAN 수량 차감 + 引落ログ 기록 (전부 맞을 때만 한꺼번에, 같은 출하 두 번 차감 불가)
 *  - cancel : 차감 취소 (원래 기록은 지우지 않고 「取消」 줄을 추가해 되돌림)
 */

const TOKEN = ''; // ← 아무 긴 문자열(영문·숫자 20자 이상)을 넣고 저장. 템퍼몽키 [⚙ 설정]에도 같은 값을 넣음. 공개 저장소에는 비워서 올릴 것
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
    if (!TOKEN || TOKEN.length < 12) return out_({ ok: false, error: 'Apps Script의 TOKEN이 비어 있습니다 (12자 이상 넣고 다시 배포)' });
    if (p.token !== TOKEN) return out_({ ok: false, error: '토큰이 맞지 않습니다 (템퍼몽키 설정 확인)' });
    switch (p.action) {
      case 'ping': return out_({ ok: true });
      case 'stock': return out_(getStock_(p));
      case 'status': return out_(getStatus_(String(p.shipId || '')));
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
function netByShip_(shipId) {
  const { sh, idx } = logSheet_();
  const last = sh.getLastRow();
  const net = {};
  let lastRow = null;
  if (last < 2 || !shipId) return { net, lastRow };
  const vals = sh.getRange(2, 1, last - 1, sh.getLastColumn()).getDisplayValues();
  vals.forEach((r) => {
    if (norm_(r[idx['K-MIRU出荷ID']]) !== shipId) return;
    const st = norm_(r[idx['状態']]);
    if (st !== '引落' && st !== '取消') return;
    const k = key_(r[idx['ロケーション']], r[idx['JAN']]);
    if (!net[k]) net[k] = { loc: norm_(r[idx['ロケーション']]), jan: norm_(r[idx['JAN']]), code: norm_(r[idx['商品コード']]), qty: 0 };
    net[k].qty += Number(String(r[idx['数量']]).replace(/,/g, '')) || 0;
    lastRow = { at: r[idx['日時']], state: st, tracking: r[idx['送り状']], user: r[idx['処理者']] };
  });
  return { net, lastRow };
}

function getStatus_(shipId) {
  const { net, lastRow } = netByShip_(shipId);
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
  const st = getStatus_(shipId);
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
  const errors = [];
  list.forEach((w) => {
    const s = map[key_(w.loc, w.jan)];
    if (!Number.isInteger(w.qty) || w.qty <= 0) errors.push(`${w.loc} ${w.jan}: 수량이 이상합니다 (${w.qty})`);
    else if (!s) errors.push(`${w.loc} ${w.jan}: 시트에 이 로케이션·JAN 줄이 없습니다`);
    else if (s.qty < w.qty) errors.push(`${w.loc} ${w.jan}: 시트 재고 ${s.qty}개 < 차감 ${w.qty}개`);
  });
  if (errors.length) return { ok: false, errors };

  const at = now_(), day = today_();
  const user = 'K-MIRU出荷' + (norm_(p.user) ? '（' + norm_(p.user) + '）' : '');
  const logs = [];
  const results = [];
  list.forEach((w) => {
    const s = map[key_(w.loc, w.jan)];
    const after = s.qty - w.qty;
    sh.getRange(s.row, c.qty + 1).setValue(after);
    sh.getRange(s.row, c.upd + 1).setValue(day);
    results.push({ loc: w.loc, jan: w.jan, before: s.qty, after });
    logs.push({
      '日時': at, 'SD受付番号': p.sdNo ? "'" + norm_(p.sdNo) : '', '出荷先': norm_(p.dest),
      'ロケーション': w.loc, '商品コード': s.code || w.code, 'JAN': "'" + w.jan, '数量': w.qty,
      '引落前': s.qty, '引落後': after, '処理者': user, '状態': '引落',
      'メモ': `送り状 ${norm_(p.tracking)}`,
      'K-MIRU出荷番号': norm_(p.shipNo), 'K-MIRU出荷ID': shipId, '送り状': "'" + norm_(p.tracking),
    });
  });
  appendLog_(logs);
  return { ok: true, at, results };
}

// ---------------------------------------------------------------- 취소
function cancel_(p) {
  const shipId = norm_(p.shipId);
  const reason = norm_(p.reason);
  if (!shipId) return { ok: false, error: '출하ID가 없습니다' };
  if (!reason) return { ok: false, error: '취소 이유를 넣어 주세요' };
  const st = getStatus_(shipId);
  const back = st.lines.filter((x) => x.qty > 0);
  if (!back.length) return { ok: false, error: '차감된 기록이 없습니다' };

  const { sh, c, rows } = readStock_();
  const map = {};
  rows.forEach((x) => { map[key_(x.loc, x.jan)] = x; });
  const at = now_(), day = today_();
  const user = 'K-MIRU出荷' + (norm_(p.user) ? '（' + norm_(p.user) + '）' : '');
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
