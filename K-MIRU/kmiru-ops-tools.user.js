// ==UserScript==
// @name         K-MIRU 業務システム 물류 보조 (피킹리스트·IS-ENTRY·시트 차감)
// @namespace    platform-logi
// @version      1.3
// @description  수입팀 K-MIRU 業務システム(Cloud Run)에서 ① 출하 목록에서 체크한 건이 있으면 「ピッキングリスト(未完了すべて)」 대신 체크한 건만 열리게 ② 출하 상세·피킹리스트 화면의 届け先에 [📦 IS-ENTRY 입력] 버튼 ③ 출하 상세에서 送り状를 넣고 「出荷完了」를 누르면 물류팀 시트 K-MIRU在庫（物流チーム）에서 로케이션별로 먼저 차감(引落ログ 기록)한 뒤 出荷完了 진행. v1.1: ③ 추가. v1.2: 웹 앱 URL을 패널 [⚙ 설정]에 저장. v1.3: 토큰 없앰(웹 앱을 회사 계정 전용으로 배포), URL은 아래 SHEET_WEBAPP_URL에 넣으면 PC 설정 불필요
// @match        https://kmiru-ops-130011924217.asia-northeast1.run.app/*
// @grant        GM_setClipboard
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @connect      zipcloud.ibsnet.co.jp
// @connect      script.google.com
// @connect      script.googleusercontent.com
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/asics67-lab/tampermonkey-scripts/main/K-MIRU/kmiru-ops-tools.user.js
// @downloadURL  https://raw.githubusercontent.com/asics67-lab/tampermonkey-scripts/main/K-MIRU/kmiru-ops-tools.user.js
// ==/UserScript==

(function () {
  'use strict';

  /* ===================== 설정 ===================== */
  const ZENKAKU = true;      // 주소·이름 전각 변환 (superdelivery-isentry와 같게)
  const NAME2_SUFFIX = '';   // 担当者名 뒤에 붙일 말. 예: ' 様'
  const MARKER = '#ISENTRY'; // 오토핫키 인식용 (바꾸지 마세요)
  // 물류팀 시트 차감 웹 앱 주소 (kmiru-stock-deduct.gs 배포 URL).
  // 웹 앱은 「platform.co.jp 내 모든 사용자」로 배포하므로 주소가 공개돼도 회사 계정이 아니면 못 씀.
  // 비워 두면 출하 상세 화면 패널의 [⚙ 설정]에서 PC마다 넣을 수 있음
  const SHEET_WEBAPP_URL = '';
  /* ================================================ */

  const PREFS = '北海道|青森県|岩手県|宮城県|秋田県|山形県|福島県|茨城県|栃木県|群馬県|埼玉県|千葉県|東京都|神奈川県|新潟県|富山県|石川県|福井県|山梨県|長野県|岐阜県|静岡県|愛知県|三重県|滋賀県|京都府|大阪府|兵庫県|奈良県|和歌山県|鳥取県|島根県|岡山県|広島県|山口県|徳島県|香川県|愛媛県|高知県|福岡県|佐賀県|長崎県|熊本県|大分県|宮崎県|鹿児島県|沖縄県';
  const PREF_RE = new RegExp('(' + PREFS + ')');

  const clean = (s) => (s || '').replace(/\u00a0/g, ' ').replace(/[ \t　]+/g, ' ').trim();
  // 한 글자씩 바꾸므로 길이가 그대로 → 위치 계산에 그대로 쓸 수 있음
  const half = (s) => (s || '').replace(/[０-９－‐―ー：（）]/g, (c) => {
    if ('－‐―ー'.includes(c)) return '-';
    if (c === '：') return ':';
    if (c === '（') return '(';
    if (c === '）') return ')';
    return String.fromCharCode(c.charCodeAt(0) - 0xFEE0);
  });
  const zen = (s) => !ZENKAKU ? (s || '') : (s || '')
    .replace(/[!-~]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xFEE0))
    .replace(/ /g, '　');
  const prefOf = (s) => { const m = (s || '').match(PREF_RE); return m ? m[1] : ''; };
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------------------------------------------------------------------------
  // 스타일·토스트
  // ---------------------------------------------------------------------------
  function ensureStyle() {
    if (document.getElementById('km-style')) return;
    const st = document.createElement('style');
    st.id = 'km-style';
    st.textContent = `
      .km-btn{margin:4px 0 0 8px;padding:5px 12px;background:#e8380d;color:#fff;border:none;border-radius:6px;
        font-size:13px;font-weight:bold;cursor:pointer;white-space:nowrap;vertical-align:middle}
      .km-btn:hover{background:#c22c06}
      .km-btn.done{background:#2e8b57}
      .km-sel{padding:6px 14px;background:#0b5cad;color:#fff;border:none;border-radius:6px;font-size:13px;
        font-weight:bold;cursor:pointer;margin-left:8px}
      .km-dim{opacity:.35}
      #km-toast{position:fixed;left:50%;bottom:30px;transform:translateX(-50%);z-index:100000;background:#333;color:#fff;
        padding:10px 18px;border-radius:6px;font-size:14px;box-shadow:0 3px 10px rgba(0,0,0,.3);white-space:pre-line;
        text-align:center;max-width:80vw}
      #km-toast.err{background:#b00020}
      #km-modal{position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:99999;display:flex;align-items:center;justify-content:center}
      #km-modal .box{background:#fff;border-radius:10px;padding:18px 20px;width:560px;max-width:94vw;max-height:92vh;overflow:auto;
        font-size:13px;box-shadow:0 8px 30px rgba(0,0,0,.3)}
      #km-modal h3{margin:0 0 10px;font-size:16px}
      #km-modal .raw{background:#f4f5f7;border-radius:6px;padding:8px 10px;white-space:pre-wrap;margin-bottom:10px;color:#333}
      #km-modal .row{display:flex;align-items:center;gap:6px;margin:5px 0}
      #km-modal .row label{width:72px;color:#555;flex:none}
      #km-modal input{border:1px solid #b8c0c8;border-radius:4px;padding:5px 7px;font-size:14px}
      #km-modal input.w{flex:1}
      #km-modal .warn{background:#fff3cd;color:#7a4b00;border-radius:6px;padding:7px 10px;margin:8px 0;white-space:pre-line}
      #km-modal .bad{background:#fde2e1;color:#b00020}
      #km-modal .foot{display:flex;justify-content:flex-end;gap:8px;margin-top:14px}
      #km-modal .foot button{padding:8px 16px;border-radius:6px;border:none;font-size:14px;font-weight:bold;cursor:pointer}
      #km-modal .go{background:#e8380d;color:#fff}
      #km-modal .cancel{background:#e4e7eb;color:#333}
      #km-modal .box.wide{width:860px}
      #km-modal .km-tbl{width:100%;border-collapse:collapse;margin:8px 0}
      #km-modal .km-tbl th{text-align:left;border-bottom:2px solid #333;padding:4px;font-size:12px;white-space:nowrap}
      #km-modal .km-tbl td{border-bottom:1px solid #ddd;padding:4px;vertical-align:middle}
      #km-modal .km-tbl .nm{font-weight:bold}
      #km-modal .sub{font-size:11px;color:#666}
      #km-modal select{font-size:14px;padding:4px}
      #km-modal .mini{padding:2px 7px;border:1px solid #b8c0c8;background:#fff;border-radius:4px;cursor:pointer;margin-right:2px}
      #km-modal .st{font-size:12px;white-space:nowrap}
      #km-modal .st.ok{color:#1a7f37}#km-modal .st.ng{color:#b00020;font-weight:bold}#km-modal .st.wa{color:#9a6700}
      #km-modal .okline{color:#1a7f37;font-weight:bold;margin:4px 0}
      #km-modal .go:disabled{background:#bbb;cursor:not-allowed}
      #km-modal .skip{background:#fff;color:#555;border:1px solid #b8c0c8!important;font-weight:normal!important}
      #km-ded{position:fixed;right:16px;bottom:16px;z-index:9999;background:#fff;border:2px solid #0b5cad;border-radius:8px;
        padding:8px 12px;font-size:13px;box-shadow:0 3px 12px rgba(0,0,0,.18);max-width:420px}
      #km-ded .ok{color:#1a7f37;font-weight:bold}#km-ded .ng{color:#b00020;font-weight:bold}
      #km-ded .sub{font-size:11px;color:#666;margin-top:3px;white-space:pre-line}
      #km-ded button{margin-left:6px;padding:2px 8px;border:1px solid #b8c0c8;background:#f6f8fa;border-radius:4px;cursor:pointer;font-size:12px}
      @media print{.km-np,#km-modal,#km-toast,#km-ded{display:none!important}}`;
    document.head.appendChild(st);
  }

  function toast(msg, err) {
    let t = document.getElementById('km-toast');
    if (!t) { t = document.createElement('div'); t.id = 'km-toast'; document.body.appendChild(t); }
    t.textContent = msg;
    t.className = err ? 'err' : '';
    clearTimeout(t._h);
    t._h = setTimeout(() => t.remove(), err ? 7000 : 4000);
  }

  // ---------------------------------------------------------------------------
  // ① 출하 목록: 체크한 건이 있으면 「未完了すべて」 대신 체크한 건만
  // ---------------------------------------------------------------------------
  function setupShipmentList() {
    if (location.pathname !== '/shipments') return;
    const allLink = Array.from(document.querySelectorAll('a')).find((a) => /^ピッキングリスト\(未完了/.test(clean(a.textContent)));
    const form = document.getElementById('pick');
    if (!allLink || !form) return;
    const submit = form.querySelector('button[type=submit], button:not([type])');
    const boxes = () => Array.from(document.querySelectorAll('input[type=checkbox][name=id]'));
    const checkedCount = () => boxes().filter((b) => b.checked).length;

    if (!allLink.dataset.kmDone) {
      allLink.dataset.kmDone = '1';
      ensureStyle();
      const sel = document.createElement('button');
      sel.type = 'button';
      sel.className = 'km-sel km-np';
      sel.id = 'km-sel';
      sel.style.display = 'none';
      sel.addEventListener('click', () => submit && submit.click());
      allLink.insertAdjacentElement('afterend', sel);

      // 체크가 있는데 「未完了すべて」를 누르면 체크한 건만 열기
      allLink.addEventListener('click', (e) => {
        const n = checkedCount();
        if (!n || !submit) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        toast(`체크한 ${n}건만 엽니다.\n전부 보려면 체크를 모두 풀고 누르세요.`);
        submit.click();
      }, true);
    }

    const n = checkedCount();
    const sel = document.getElementById('km-sel');
    if (sel) {
      sel.style.display = n ? '' : 'none';
      sel.textContent = `✔ 체크한 ${n}건 피킹리스트`;
    }
    allLink.classList.toggle('km-dim', n > 0);
    allLink.title = n ? '체크한 건이 있어서 누르면 체크한 건만 열립니다' : '';
  }

  // ---------------------------------------------------------------------------
  // ② 届け先 → IS-ENTRY
  // ---------------------------------------------------------------------------
  function splitTel(raw) {
    const d = half(raw).replace(/[^\d-]/g, '');
    let tel = d.split('-').filter(Boolean);
    if (tel.length !== 3) {
      const n = d.replace(/-/g, '');
      if (!n) return ['', '', ''];
      tel = /^0[789]0/.test(n) ? [n.slice(0, 3), n.slice(3, 7), n.slice(7)]
        : [n.slice(0, n.length - 8), n.slice(-8, -4), n.slice(-4)];
    }
    return tel;
  }

  // 주소 한 줄을 20자 × 3칸으로 (띄어쓰기에서 먼저 나눔)
  function splitAddrLine(addr) {
    const parts = zen(addr).split(/　+/).filter(Boolean);
    const lines = [];
    parts.forEach((p) => { for (let i = 0; i < p.length; i += 20) lines.push(p.slice(i, i + 20)); });
    let merged = lines;
    if (lines.length > 3) {
      merged = [];
      lines.forEach((l) => {
        if (merged.length && merged[merged.length - 1].length + l.length <= 20) merged[merged.length - 1] += l;
        else merged.push(l);
      });
      while (merged.length > 3) merged[2] += merged.splice(3, 1)[0];
    }
    while (merged.length < 3) merged.push('');
    return merged;
  }

  const stripHonor = (s) => clean(s).replace(/\s*(様|さま|御中)$/, '').trim();

  // 届け先 글자 → 우편번호·주소·회사·담당자·전화
  function parseDest(raw) {
    let t = (raw || '').replace(/\r/g, '');
    const h = half(t);
    const cut = [];
    const zm = h.match(/〒?\s*(\d{3})\s*-?\s*(\d{4})(?!\d)/);
    const zip = zm ? zm[1] + zm[2] : '';
    if (zm) cut.push([zm.index, zm.index + zm[0].length]);
    const tm = h.match(/(?:TEL|ＴＥＬ|Tel|tel|電話(?:番号)?)\s*[:.]?\s*(0[\d\-() ]{8,16}\d)/)
      || h.match(/0\d{1,4}-\d{1,4}-\d{3,4}/);
    const telRaw = tm ? (tm[1] || tm[0]) : '';
    if (tm) cut.push([tm.index, tm.index + tm[0].length]);
    cut.sort((a, b) => b[0] - a[0]).forEach(([s, e]) => { t = t.slice(0, s) + ' ' + t.slice(e); });

    let addr = '', company = '', person = '';
    const lines = t.split('\n').map(clean).filter(Boolean);
    if (lines.length >= 2) {
      // 여러 줄: 주소 줄(都道府県市区町村郡) + 이어지는 건물 줄, 나머지는 이름
      let ai = lines.findIndex((l) => /[都道府県市区町村郡]/.test(l));
      if (ai < 0) ai = 0;
      const addrLines = [lines[ai]];
      let k = ai + 1;
      while (k < lines.length && /\d/.test(half(lines[k])) && !/(様|さま|御中)$/.test(lines[k])) addrLines.push(lines[k++]);
      addr = addrLines.join(' ');
      const rest = lines.filter((_, i) => i < ai || i >= k);
      const pi = rest.findIndex((l) => /(様|さま)$/.test(l));
      if (pi >= 0) person = stripHonor(rest.splice(pi, 1)[0]);
      company = stripHonor(rest.shift() || '');
      if (!person && rest.length) person = stripHonor(rest.join(' '));
    } else if (lines.length === 1) {
      // 한 줄: 숫자가 들어간 마지막 덩어리까지 주소, 그 뒤는 이름
      const tok = lines[0].split(' ');
      let end = -1;
      tok.forEach((x, i) => { if (/\d/.test(half(x))) end = i; });
      if (end < 0) end = 0;
      addr = tok.slice(0, end + 1).join(' ');
      const names = tok.slice(end + 1);
      let pi = names.findIndex((x) => x === '様' || x === 'さま');
      if (pi > 0) { person = names[pi - 1]; names.splice(pi - 1, 2); } else {
        pi = names.findIndex((x) => /(様|さま)$/.test(x));
        if (pi >= 0) { person = stripHonor(names[pi]); names.splice(pi, 1); }
      }
      company = stripHonor(names.join(' '));
    }
    if (!company && person) { company = person; person = ''; }
    return { zip, telRaw, addr, company, person };
  }

  function zipLookup(zip) {
    return new Promise((resolve) => {
      if (!/^\d{7}$/.test(zip)) { resolve(null); return; }
      GM_xmlhttpRequest({
        method: 'GET', url: 'https://zipcloud.ibsnet.co.jp/api/search?zipcode=' + zip, timeout: 8000,
        onload: (r) => {
          try {
            const j = JSON.parse(r.responseText);
            resolve(j.results && j.results[0] ? j.results[0] : { none: true });
          } catch (e) { resolve(null); }
        },
        onerror: () => resolve(null), ontimeout: () => resolve(null),
      });
    });
  }

  async function openEntry(raw, title, btn) {
    ensureStyle();
    const p = parseDest(raw);
    const warns = [];
    let bad = false;
    let addr = p.addr;
    const z = await zipLookup(p.zip);
    if (!p.zip) { warns.push({ t: '우편번호를 찾지 못했습니다.', bad: true }); bad = true; } else if (z && z.none) {
      warns.push({ t: `우편번호 ${p.zip} 가 존재하지 않습니다. 届け先를 확인해 주세요.`, bad: true }); bad = true;
    } else if (z) {
      const ap = prefOf(addr);
      if (!ap) {
        addr = z.address1 + addr;
        warns.push({ t: `주소에 都道府県가 없어 우편번호 기준으로 「${z.address1}」를 붙였습니다.` });
      } else if (ap !== z.address1) {
        warns.push({ t: `⚠ 주소는 「${ap}」인데 우편번호 ${p.zip} 는 「${z.address1}${z.address2}」입니다.\n오배송 위험 — 수입팀에 확인 후 보내 주세요.`, bad: true });
        bad = true;
      }
    } else {
      warns.push({ t: '우편번호 확인 서버에 연결하지 못했습니다. 주소를 눈으로 확인해 주세요.' });
    }
    if (!p.telRaw) warns.push({ t: '전화번호를 찾지 못했습니다. 직접 입력해 주세요.' });

    const tel = splitTel(p.telRaw);
    const a = splitAddrLine(addr);
    const v = {
      tel1: tel[0] || '', tel2: tel[1] || '', tel3: tel[2] || '',
      zip1: p.zip.slice(0, 3), zip2: p.zip.slice(3, 7),
      addr1: a[0], addr2: a[1], addr3: a[2],
      name1: zen(p.company), name2: zen(p.person ? p.person + NAME2_SUFFIX : ''),
    };

    document.getElementById('km-modal')?.remove();
    const m = document.createElement('div');
    m.id = 'km-modal';
    m.className = 'km-np';
    const inp = (k, cls, w) => `<input data-k="${k}" class="${cls || ''}" ${w ? `style="width:${w}px"` : ''} value="${esc(v[k])}">`;
    m.innerHTML = `<div class="box">
      <h3>📦 IS-ENTRY 입력 — ${esc(title)}</h3>
      <div class="raw">${esc(clean(raw.replace(/\n+/g, ' / ')))}</div>
      ${warns.map((w) => `<div class="warn ${w.bad ? 'bad' : ''}">${esc(w.t)}</div>`).join('')}
      <div class="row"><label>전화</label>${inp('tel1', '', 70)}-${inp('tel2', '', 70)}-${inp('tel3', '', 70)}</div>
      <div class="row"><label>우편번호</label>${inp('zip1', '', 60)}-${inp('zip2', '', 70)}</div>
      <div class="row"><label>住所1</label>${inp('addr1', 'w')}</div>
      <div class="row"><label>住所2</label>${inp('addr2', 'w')}</div>
      <div class="row"><label>住所3</label>${inp('addr3', 'w')}</div>
      <div class="row"><label>이름1(회사)</label>${inp('name1', 'w')}</div>
      <div class="row"><label>이름2(담당)</label>${inp('name2', 'w')}</div>
      <div class="foot"><button class="cancel" type="button">닫기</button>
        <button class="go" type="button">${bad ? '확인했음 — ' : ''}IS-ENTRY로 보내기</button></div>
    </div>`;
    document.body.appendChild(m);
    const close = () => m.remove();
    m.addEventListener('click', (e) => { if (e.target === m) close(); });
    m.querySelector('.cancel').addEventListener('click', close);
    m.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    m.querySelector('.go').addEventListener('click', () => {
      const out = {};
      m.querySelectorAll('input[data-k]').forEach((i) => { out[i.dataset.k] = clean(i.value); });
      if (!out.zip1 || !out.addr1 || !out.name1) { toast('우편번호·住所1·이름1은 비울 수 없습니다.', true); return; }
      const text = [MARKER, ...Object.entries(out).map(([k, x]) => `${k}=${x}`)].join('\r\n');
      GM_setClipboard(text, 'text');
      close();
      if (btn) { btn.classList.add('done'); btn.textContent = '✔ 전송됨 (다시 누르면 재입력)'; }
      toast(`【${prefOf(out.addr1) || '?'}】 ${out.name1}  ${out.name2}\n〒${out.zip1}-${out.zip2}  ${out.tel1}-${out.tel2}-${out.tel3}\n${out.addr1}${out.addr2}${out.addr3}\n→ IS-ENTRY 자동 입력`);
    });
    m.querySelector('.go').focus();
  }

  // 화면의 納品書番号 찾기 (토스트·창 제목용)
  function shipNoNear(el) {
    const scope = el.closest('section') || document.querySelector('main') || document.body;
    const m = clean(scope.textContent).match(/\b(SD-\d+-\d+|KM\d{2}-\d{3,})\b/);
    return m ? m[1] : '';
  }

  function addEntryButtons() {
    const labels = Array.from(document.querySelectorAll('main label, main td, main th, main dt, main span, main div'))
      .filter((e) => e.children.length === 0 && clean(e.textContent) === '届け先');
    labels.forEach((lab) => {
      const val = lab.nextElementSibling;
      if (!val || val.querySelector('.km-btn')) return;
      if (!val || /^(TEXTAREA|INPUT)$/.test(val.tagName) || val.querySelector('textarea,input')) return; // 수정 폼은 제외
      ensureStyle();
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'km-btn km-np no-print';
      btn.textContent = '📦 IS-ENTRY 입력';
      btn.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        const c = val.cloneNode(true);
        c.querySelectorAll('.km-btn').forEach((x) => x.remove());
        const raw = c.innerText || c.textContent;
        if (!clean(raw)) { toast('届け先가 비어 있습니다.', true); return; }
        openEntry(raw, shipNoNear(val), btn);
      });
      val.appendChild(btn);
    });
  }

  // ---------------------------------------------------------------------------
  // ③ 出荷完了 → 물류팀 시트(K-MIRU在庫（物流チーム）) 차감
  //    K-MIRU 숫자는 믿지 않고, 시트의 로케이션×JAN 수량을 기준으로 확인한 뒤 차감
  // ---------------------------------------------------------------------------
  const DED = { shipId: '', status: null, error: '', pass: false, loading: false };
  const cfg = () => ({ url: clean(GM_getValue('webappUrl', '')) || SHEET_WEBAPP_URL });
  const configured = () => !!cfg().url;

  function openSettings() {
    ensureStyle();
    const c = cfg();
    document.getElementById('km-modal')?.remove();
    const m = document.createElement('div');
    m.id = 'km-modal';
    m.className = 'km-np';
    m.innerHTML = `<div class="box"><h3>⚙ 물류 시트 차감 설정 (이 PC)</h3>
      <div class="warn">kmiru-stock-deduct.gs 를 웹 앱으로 배포한 URL을 붙여넣어 주세요.\n이 크롬이 회사 구글 계정(platform.co.jp)에 로그인되어 있어야 합니다.</div>
      <div class="row"><label>웹 앱 URL</label><input class="w" data-f="url" value="${esc(c.url)}" placeholder="https://script.google.com/macros/s/…/exec"></div>
      <div class="km-err"></div>
      <div class="foot"><button class="cancel" type="button">닫기</button><button class="go" type="button">연결 확인 후 저장</button></div></div>`;
    document.body.appendChild(m);
    m.querySelector('.cancel').addEventListener('click', () => m.remove());
    m.querySelector('.go').addEventListener('click', async (e) => {
      const url = clean(m.querySelector('[data-f=url]').value);
      if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(url)) { m.querySelector('.km-err').innerHTML = '<div class="warn bad">URL은 https://script.google.com/… /exec 형식이어야 합니다</div>'; return; }
      e.target.disabled = true;
      try {
        const r = await api({ action: 'ping' }, false, { url });
        if (!r.ok) throw new Error(r.error || '연결 실패');
        GM_setValue('webappUrl', url);
        m.remove();
        toast('✔ 연결 확인 — 저장했습니다');
        refreshStatus(true);
      } catch (err) {
        m.querySelector('.km-err').innerHTML = `<div class="warn bad">${esc(err.message)}</div>`;
        e.target.disabled = false;
      }
    });
  }

  function api(params, post, over) {
    return new Promise((resolve, reject) => {
      const c = over || cfg();
      if (!c.url) { reject(new Error('시트 차감 웹 앱 주소가 없습니다. 오른쪽 아래 패널의 [⚙ 설정]에서 넣어 주세요.')); return; }
      const body = Object.assign({}, params);
      const opt = post
        ? { method: 'POST', url: c.url, data: JSON.stringify(body), headers: { 'Content-Type': 'text/plain;charset=utf-8' } }
        : { method: 'GET', url: c.url + '?' + new URLSearchParams(body).toString() };
      GM_xmlhttpRequest(Object.assign(opt, {
        timeout: 40000,
        onload: (r) => {
          try { resolve(JSON.parse(r.responseText)); } catch (e) {
            const login = /accounts\.google\.com|ServiceLogin|ログイン|로그인|Sign in/i.test((r.finalUrl || '') + (r.responseText || '').slice(0, 3000));
            reject(new Error(login
              ? '구글 로그인이 필요합니다. 이 크롬에서 회사 구글 계정(platform.co.jp)으로 로그인한 뒤 다시 눌러 주세요.'
              : '시트 응답을 읽지 못했습니다. 웹 앱 배포(액세스: platform.co.jp 내 모든 사용자)를 확인해 주세요.\n' + clean((r.responseText || '').replace(/<[^>]+>/g, ' ')).slice(0, 120)));
          }
        },
        onerror: () => reject(new Error('시트 서버에 연결하지 못했습니다')),
        ontimeout: () => reject(new Error('시트 서버 응답이 없습니다 (40초)')),
      }));
    });
  }

  const detailShipId = () => (location.pathname.match(/^\/shipments\/([0-9a-f-]{36})$/) || [])[1] || '';

  // React가 관리하는 입력칸에 값 넣기
  function setReactValue(input, v) {
    const proto = input.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(input, v);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function findCompleteButton() {
    return Array.from(document.querySelectorAll('main button')).find((b) => clean(b.textContent) === '出荷完了') || null;
  }
  // K-MIRU의 送り状 입력칸 (placeholder 「例: 福山通運 …」)
  function trackingInputFor(btn) {
    const all = Array.from(document.querySelectorAll('main input:not([type]), main input[type=text]'));
    const byPh = all.find((x) => /送り状|福山通運/.test(x.placeholder || ''));
    if (byPh) return byPh;
    let el = btn && btn.parentElement;
    for (let i = 0; i < 4 && el; i++, el = el.parentElement) {
      const inp = Array.from(el.querySelectorAll('input:not([type]), input[type=text]')).find((x) => !/取消/.test(x.placeholder || ''));
      if (inp) return inp;
    }
    return null;
  }

  // 상세 화면에서 출하 정보·명세 읽기
  function readShipment() {
    const main = document.querySelector('main');
    const lines0 = (main.innerText || '').split('\n').map(clean).filter(Boolean);
    let no = '', partner = '';
    for (const l of lines0.slice(0, 8)) {
      const m = l.match(/^(SD-\d+-\d+|KM\d{2}-\d{3,}|[A-Z]{1,4}\d{2}-\d{3,})\s*(.*)$/);
      if (m) { no = m[1]; partner = m[2]; break; }
    }
    const sdNo = (no.match(/^SD-(\d+)/) || [])[1] || '';
    // 届け先 (보기용 DIV)
    let dest = '';
    const lab = Array.from(main.querySelectorAll('label')).find((e) => clean(e.textContent) === '届け先' && e.nextElementSibling && !/^(TEXTAREA|INPUT)$/.test(e.nextElementSibling.tagName));
    if (lab) {
      const c = lab.nextElementSibling.cloneNode(true);
      c.querySelectorAll('.km-btn').forEach((x) => x.remove());
      dest = parseDest(c.innerText || c.textContent).company;
    }
    // 명세 표
    const tbl = Array.from(main.querySelectorAll('table')).find((t) => /LOCATION/.test((t.querySelector('thead') || t).textContent));
    if (!tbl) throw new Error('출하 명세 표를 찾지 못했습니다');
    const heads = Array.from(tbl.querySelectorAll('thead th')).map((t) => clean(t.textContent));
    const ix = (n) => heads.indexOf(n);
    const iCode = ix('商品コード'), iName = ix('商品名'), iJan = ix('JAN'), iLoc = ix('LOCATION'), iQty = ix('数量');
    if ([iCode, iJan, iLoc, iQty].some((i) => i < 0)) throw new Error('명세 표의 칸 이름이 바뀌었습니다 (商品コード/JAN/LOCATION/数量)');
    const agg = {};
    const expected = {};
    tbl.querySelectorAll('tbody tr').forEach((tr) => {
      const td = tr.children;
      if (td.length < heads.length) return;
      const jan = clean(td[iJan].textContent).replace(/\s/g, '');
      if (!/^\d{8,14}$/.test(jan)) return;
      const code = clean(td[iCode].textContent);
      const nameCell = td[iName] ? (td[iName].innerText || '').split('\n').map(clean).filter(Boolean)[0] || '' : '';
      const total = Number(clean(td[iQty].textContent).replace(/,/g, '')) || 0;
      expected[jan] = (expected[jan] || 0) + total;
      const locText = (td[iLoc].innerText || td[iLoc].textContent).replace(/変更/g, ' ');
      const allocs = Array.from(locText.matchAll(/(\S+?)\s*×\s*([\d,]+)/g)).map((m) => ({ loc: m[1], qty: Number(m[2].replace(/,/g, '')) }));
      let rest = total - allocs.reduce((a, b) => a + b.qty, 0);
      if (!allocs.length || rest > 0) allocs.push({ loc: '', qty: allocs.length ? rest : total });
      allocs.forEach((a) => {
        if (!a.qty) return;
        const k = a.loc + '\t' + jan;
        if (!agg[k]) agg[k] = { code, name: nameCell, jan, kloc: a.loc, qty: 0 };
        agg[k].qty += a.qty;
      });
    });
    const items = Object.values(agg);
    if (!items.length) throw new Error('차감할 상품 줄이 없습니다');
    return { shipId: detailShipId(), no, sdNo, partner, dest: dest || partner, items, expected };
  }

  async function refreshStatus(force) {
    const id = detailShipId();
    if (!id || !configured()) return;
    if (!force && DED.shipId === id && (DED.status || DED.loading)) return;
    DED.shipId = id; DED.loading = true; DED.error = ''; DED.status = null;
    renderPanel();
    try {
      const r = await api({ action: 'status', shipId: id });
      if (DED.shipId !== id) return;
      if (!r.ok) throw new Error(r.error || '확인 실패');
      DED.status = r;
    } catch (e) { DED.error = e.message; }
    DED.loading = false;
    renderPanel();
  }

  function renderPanel() {
    const id = detailShipId();
    let p = document.getElementById('km-ded');
    if (!id) { if (p) p.remove(); return; }
    ensureStyle();
    if (!p) {
      p = document.createElement('div');
      p.id = 'km-ded';
      p.className = 'km-np';
      document.body.appendChild(p);
    }
    let html;
    if (!configured()) html = '<b>물류 시트</b> <span class="ng">차감 미설정</span> <button data-a="set">⚙ 설정</button><div class="sub">웹 앱 주소가 없습니다</div>';
    else if (DED.loading) html = '<b>물류 시트</b> ⏳ 확인 중…';
    else if (DED.error) html = `<b>물류 시트</b> <span class="ng">확인 실패</span> <button data-a="re">다시</button> <button data-a="set">⚙</button><div class="sub">${esc(DED.error)}</div>`;
    else if (DED.status && DED.status.deducted) {
      const l = DED.status.last || {};
      html = `<b>물류 시트</b> <span class="ok">✔ 차감 완료</span> <button data-a="cancel">차감 취소</button>
        <div class="sub">${esc(l.at || '')} · 送り状 ${esc(String(l.tracking || '').replace(/^'/, ''))} · ${esc(l.user || '')}</div>`;
    } else {
      const canceled = DED.status && DED.status.last && DED.status.last.state === '取消';
      html = `<b>물류 시트</b> <span class="ng">미차감</span>${canceled ? ' (취소됨)' : ''} <button data-a="only">시트만 차감</button> <button data-a="set" title="설정">⚙</button>
        <div class="sub">送り状를 넣고 「出荷完了」를 누르면 먼저 시트에서 차감합니다</div>`;
    }
    if (p.dataset.html !== html) {
      p.dataset.html = html;
      p.innerHTML = html;
      p.querySelectorAll('button[data-a]').forEach((b) => b.addEventListener('click', () => {
        const a = b.dataset.a;
        if (a === 're') refreshStatus(true);
        if (a === 'only') openDeduct('only', null);
        if (a === 'cancel') openCancel();
        if (a === 'set') openSettings();
      }));
    }
  }

  async function openDeduct(mode, completeBtn) {
    ensureStyle();
    let ship;
    try { ship = readShipment(); } catch (e) { toast(e.message, true); return; }
    const kInput = trackingInputFor(completeBtn || findCompleteButton());
    const tracking0 = kInput ? clean(kInput.value) : '';
    document.getElementById('km-modal')?.remove();
    const m = document.createElement('div');
    m.id = 'km-modal';
    m.className = 'km-np';
    m.innerHTML = '<div class="box wide"><h3>📦 물류 시트 재고 확인 중…</h3></div>';
    document.body.appendChild(m);
    const close = () => m.remove();
    m.addEventListener('click', (e) => { if (e.target === m) close(); });

    let stock;
    try {
      const jans = Array.from(new Set(ship.items.map((x) => x.jan)));
      const r = await api({ action: 'stock', jans: jans.join(',') });
      if (!r.ok) throw new Error(r.error || '재고 조회 실패');
      stock = r.rows;
    } catch (e) {
      m.querySelector('.box').innerHTML = `<h3>물류 시트 조회 실패</h3><div class="warn bad">${esc(e.message)}</div>
        <div class="foot"><button class="cancel" type="button">닫기</button></div>`;
      m.querySelector('.cancel').addEventListener('click', close);
      return;
    }
    const byJan = {};
    stock.forEach((s) => { (byJan[s.jan] = byJan[s.jan] || []).push(s); });
    const rows = ship.items.map((it) => {
      const opts = byJan[it.jan] || [];
      let loc = '';
      if (it.kloc && opts.some((o) => o.loc === it.kloc)) loc = it.kloc;
      else if (opts.length === 1) loc = opts[0].loc;
      return Object.assign({}, it, { loc });
    });

    const box = m.querySelector('.box');
    box.innerHTML = `
      <h3>📦 ${mode === 'complete' ? '시트 차감 후 出荷完了' : '물류 시트 차감'} — ${esc(ship.no)} ${esc(ship.dest)}</h3>
      <div class="row"><label>送り状</label><input class="w" data-f="tracking" value="${esc(tracking0)}" placeholder="운송장번호 스캔"></div>
      <table class="km-tbl"><thead><tr><th>상품</th><th>K-MIRU</th><th>시트 로케이션 (현재수)</th><th>수량</th><th></th><th>확인</th></tr></thead><tbody></tbody></table>
      <div class="km-sum"></div>
      <div class="km-err"></div>
      <div class="row"><label>담당</label><input data-f="user" style="width:140px" value="${esc(GM_getValue('worker', ''))}" placeholder="이름"></div>
      <div class="foot">
        <button class="cancel" type="button">닫기</button>
        ${mode === 'complete' ? '<button class="skip" type="button" title="이미 손으로 시트를 고친 경우 등">차감 없이 出荷完了만</button>' : ''}
        <button class="go" type="button">${mode === 'complete' ? '시트 차감 → 出荷完了' : '시트 차감'}</button>
      </div>`;
    const tbody = box.querySelector('tbody');
    const goBtn = box.querySelector('.go');

    function draw() {
      tbody.innerHTML = '';
      rows.forEach((r, i) => {
        const opts = byJan[r.jan] || [];
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td><div class="nm">${esc(r.name || r.code)}</div><div class="sub">${esc(r.code)} · ${esc(r.jan)}</div></td>
          <td>${esc(r.kloc || '—')}</td>
          <td><select data-i="${i}"><option value="">— 선택 —</option>${opts.map((o) => `<option value="${esc(o.loc)}" ${o.loc === r.loc ? 'selected' : ''}>${esc(o.loc)} (${o.qty})</option>`).join('')}</select></td>
          <td><input type="number" min="0" step="1" data-q="${i}" value="${r.qty}" style="width:64px"></td>
          <td><button type="button" class="mini" data-split="${i}" title="다른 로케이션으로 나누기">＋</button>${r.split ? `<button type="button" class="mini" data-del="${i}">×</button>` : ''}</td>
          <td class="st"></td>`;
        tbody.appendChild(tr);
      });
      tbody.querySelectorAll('select[data-i]').forEach((s) => s.addEventListener('change', () => { rows[+s.dataset.i].loc = s.value; check(); }));
      tbody.querySelectorAll('input[data-q]').forEach((q) => q.addEventListener('input', () => { rows[+q.dataset.q].qty = Number(q.value); check(); }));
      tbody.querySelectorAll('[data-split]').forEach((b) => b.addEventListener('click', () => {
        const i = +b.dataset.split;
        rows.splice(i + 1, 0, Object.assign({}, rows[i], { qty: 0, loc: '', split: true }));
        draw();
      }));
      tbody.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => { rows.splice(+b.dataset.del, 1); draw(); }));
      check();
    }

    function check() {
      const use = {};
      rows.forEach((r) => { if (r.loc && r.qty > 0) { const k = r.loc + '\t' + r.jan; use[k] = (use[k] || 0) + r.qty; } });
      const have = (loc, jan) => { const o = (byJan[jan] || []).find((x) => x.loc === loc); return o ? o.qty : null; };
      let ok = true;
      const sts = tbody.querySelectorAll('td.st');
      rows.forEach((r, i) => {
        let t = '', cls = 'ok';
        if (!(byJan[r.jan] || []).length) { t = '✖ 시트에 이 JAN 없음'; cls = 'ng'; ok = false; }
        else if (!Number.isInteger(r.qty) || r.qty < 0) { t = '✖ 수량'; cls = 'ng'; ok = false; }
        else if (r.qty > 0 && !r.loc) { t = '✖ 로케이션 선택'; cls = 'ng'; ok = false; }
        else if (r.qty > 0 && use[r.loc + '\t' + r.jan] > have(r.loc, r.jan)) { t = `✖ 부족 (시트 ${have(r.loc, r.jan)})`; cls = 'ng'; ok = false; }
        else if (r.qty > 0 && r.kloc && r.loc !== r.kloc) { t = '⚠ K-MIRU와 다른 로케이션'; cls = 'wa'; }
        else if (r.qty > 0) t = '✔';
        sts[i].textContent = t;
        sts[i].className = 'st ' + cls;
      });
      // JAN별 합계가 출하 수량과 같은지
      const sum = {};
      rows.forEach((r) => { sum[r.jan] = (sum[r.jan] || 0) + (Number(r.qty) || 0); });
      const diff = Object.keys(ship.expected).filter((j) => sum[j] !== ship.expected[j]);
      const tot = Object.values(sum).reduce((a, b) => a + b, 0);
      const exp = Object.values(ship.expected).reduce((a, b) => a + b, 0);
      box.querySelector('.km-sum').innerHTML = diff.length
        ? `<div class="warn bad">출하 수량과 맞지 않는 JAN이 있습니다: ${diff.map((j) => `${esc(j)} (차감 ${sum[j] || 0} / 출하 ${ship.expected[j]})`).join(', ')}</div>`
        : `<div class="okline">차감 합계 ${tot}개 = 출하 수량 ${exp}개</div>`;
      if (diff.length) ok = false;
      if (!clean(box.querySelector('[data-f=tracking]').value)) ok = false;
      goBtn.disabled = !ok;
      return ok;
    }
    box.querySelector('[data-f=tracking]').addEventListener('input', check);
    draw();

    box.querySelector('.cancel').addEventListener('click', close);
    const skip = box.querySelector('.skip');
    if (skip) skip.addEventListener('click', () => {
      close();
      toast('시트 차감 없이 出荷完了를 진행합니다.\n시트는 따로 고쳐 주세요.', true);
      DED.pass = true;
      completeBtn.click();
    });

    goBtn.addEventListener('click', async () => {
      if (!check()) return;
      const tracking = clean(box.querySelector('[data-f=tracking]').value);
      const user = clean(box.querySelector('[data-f=user]').value);
      GM_setValue('worker', user);
      goBtn.disabled = true;
      goBtn.textContent = '⏳ 차감 중…';
      box.querySelector('.km-err').innerHTML = '';
      try {
        const r = await api({
          action: 'deduct', shipId: ship.shipId, shipNo: ship.no, sdNo: ship.sdNo, dest: ship.dest, tracking, user,
          lines: rows.filter((x) => x.loc && x.qty > 0).map((x) => ({ loc: x.loc, jan: x.jan, code: x.code, name: x.name, qty: x.qty })),
        }, true);
        if (!r.ok) {
          const msg = r.errors ? r.errors.join('\n') : (r.error || '차감 실패');
          box.querySelector('.km-err').innerHTML = `<div class="warn bad">차감하지 않았습니다\n${esc(msg)}</div>`;
          goBtn.textContent = mode === 'complete' ? '시트 차감 → 出荷完了' : '시트 차감';
          if (r.already) { await refreshStatus(true); }
          check();
          return;
        }
        close();
        toast(`✔ 물류 시트 차감 완료 (${r.results.length}줄)\n` + r.results.map((x) => `${x.loc} ${x.before}→${x.after}`).join('\n'));
        await refreshStatus(true);
        if (mode === 'complete' && completeBtn) {
          if (kInput && clean(kInput.value) !== tracking) setReactValue(kInput, tracking);
          setTimeout(() => { DED.pass = true; completeBtn.click(); }, 300);
        }
      } catch (e) {
        box.querySelector('.km-err').innerHTML = `<div class="warn bad">${esc(e.message)}\n차감이 됐는지 모르니 패널의 상태를 확인한 뒤 다시 눌러 주세요.</div>`;
        goBtn.textContent = '다시 시도';
        goBtn.disabled = false;
        refreshStatus(true);
      }
    });
  }

  function openCancel() {
    ensureStyle();
    let ship = {};
    try { ship = readShipment(); } catch (e) { ship = { shipId: detailShipId() }; }
    document.getElementById('km-modal')?.remove();
    const m = document.createElement('div');
    m.id = 'km-modal';
    m.className = 'km-np';
    m.innerHTML = `<div class="box"><h3>물류 시트 차감 취소 — ${esc(ship.no || '')}</h3>
      <div class="warn">차감한 수량을 같은 로케이션에 되돌립니다. 원래 기록은 남고 引落ログ에 「取消」 줄이 추가됩니다.</div>
      <div class="row"><label>취소 이유</label><input class="w" data-f="reason" placeholder="예: 포장 실수로 다시 포장"></div>
      <div class="km-err"></div>
      <div class="foot"><button class="cancel" type="button">닫기</button><button class="go" type="button">차감 취소</button></div></div>`;
    document.body.appendChild(m);
    const close = () => m.remove();
    m.querySelector('.cancel').addEventListener('click', close);
    m.querySelector('.go').addEventListener('click', async (e) => {
      const reason = clean(m.querySelector('[data-f=reason]').value);
      if (!reason) { toast('취소 이유를 넣어 주세요.', true); return; }
      e.target.disabled = true;
      try {
        const r = await api({ action: 'cancel', shipId: ship.shipId, shipNo: ship.no, sdNo: ship.sdNo, dest: ship.dest, reason, user: GM_getValue('worker', '') }, true);
        if (!r.ok) throw new Error(r.error || '취소 실패');
        close();
        toast(`차감을 취소했습니다 (${r.count}줄 되돌림)`);
        refreshStatus(true);
      } catch (err) {
        m.querySelector('.km-err').innerHTML = `<div class="warn bad">${esc(err.message)}</div>`;
        e.target.disabled = false;
      }
    });
  }

  // 「出荷完了」를 누르면 먼저 시트 차감
  document.addEventListener('click', (e) => {
    const btn = e.target.closest && e.target.closest('main button');
    if (!btn || clean(btn.textContent) !== '出荷完了' || !detailShipId()) return;
    if (DED.pass) { DED.pass = false; return; }       // 차감 끝나고 다시 누른 것
    if (!configured()) { toast('시트 차감이 설정되지 않아 出荷完了만 진행합니다. 패널의 [⚙ 설정]을 확인해 주세요.', true); return; }
    const inp = trackingInputFor(btn);
    if (!inp || !clean(inp.value)) {
      e.preventDefault(); e.stopImmediatePropagation();
      toast('送り状(운송장번호)를 먼저 넣어 주세요.', true);
      return;
    }
    if (DED.status && DED.status.deducted && DED.shipId === detailShipId()) return; // 이미 차감됨 → 그대로 진행
    e.preventDefault(); e.stopImmediatePropagation();
    if (DED.loading) { toast('시트 상태를 확인하는 중입니다. 잠시 후 다시 눌러 주세요.'); return; }
    openDeduct('complete', btn);
  }, true);

  // ---------------------------------------------------------------------------
  // 실행: 화면이 Next.js로 다시 그려지므로 주기적으로 확인
  // ---------------------------------------------------------------------------
  setInterval(() => {
    try {
      setupShipmentList();
      addEntryButtons();
      if (detailShipId()) refreshStatus(false); else renderPanel();
    } catch (e) { console.warn('[K-MIRU 보조]', e); }
  }, 800);
})();
