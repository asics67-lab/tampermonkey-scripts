// ==UserScript==
// @name         슈퍼딜리버리 → IS-ENTRY 주소 자동입력
// @namespace    platform-logi
// @version      4.2
// @description  [IS-ENTRY 입력] 버튼 → 배송지를 #ISENTRY 형식으로 복사해 오토핫키(isentry-auto.ahk)가 福山 is-2 エントリー에 자동 입력. ① 슈퍼딜리버리 出荷連絡・出荷準備 화면 ② 物流・入出荷管理ポータル SD出荷 카드(SD受付番号로 슈퍼딜리버리에서 배송지 조회) ③ 포털 出荷登録(卸売) 카드(주소 칩 + 顧客マスタ)
// @match        https://www.superdelivery.com/l/management/sales/preshipping/*
// @match        https://www.superdelivery.com/l/management/sales/juchuu/*
// @match        https://*.googleusercontent.com/*
// @match        https://script.google.com/a/macros/platform.co.jp/s/*
// @grant        GM_xmlhttpRequest
// @grant        GM_setClipboard
// @connect      www.superdelivery.com
// @connect      docs.google.com
// @connect      googleusercontent.com
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/asics67-lab/tampermonkey-scripts/main/K-MIRU/superdelivery-isentry.user.js
// @downloadURL  https://raw.githubusercontent.com/asics67-lab/tampermonkey-scripts/main/K-MIRU/superdelivery-isentry.user.js
// ==/UserScript==

(function () {
  'use strict';

  /* ===================== 설정 ===================== */
  const ZENKAKU = true;      // 주소·이름 전각 변환
  const NAME2_SUFFIX = '';   // 担当者名 뒤에 붙일 말. 예: ' 様'
  const MARKER = '#ISENTRY'; // 오토핫키 인식용 (바꾸지 마세요)
  // 배송지를 찾을 슈퍼딜리버리 화면 (출하연락 → 출하준비 순서로 찾음)
  const SD_PAGES = [
    'https://www.superdelivery.com/l/management/sales/preshipping/list.do',
    'https://www.superdelivery.com/l/management/sales/juchuu/list.do',
  ];
  /* ================================================ */

  const clean = (s) => (s || '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
  const half = (s) => (s || '').replace(/[０-９－ー]/g, (c) => (c === '－' || c === 'ー') ? '-' : String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
  const zen = (s) => !ZENKAKU ? s : (s || '')
    .replace(/[!-~]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xFEE0))
    .replace(/ /g, '　');

  // ---------------------------------------------------------------------------
  // 슈퍼딜리버리에서 배송지 가져오기
  // ---------------------------------------------------------------------------
  function getPage(url) {
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method: 'GET', url, timeout: 20000,
        onload: (r) => resolve({ url: r.finalUrl || url, text: r.responseText }),
        onerror: () => reject(new Error('슈퍼딜리버리에 연결하지 못했습니다')),
        ontimeout: () => reject(new Error('슈퍼딜리버리 응답이 없습니다')),
      });
    });
  }

  // 값 칸 읽기 (出荷準備 화면은 보기용 span + 숨은 입력칸이 같이 있음)
  function cellValue(td) {
    const view = td.querySelector('span[id*="_view_"]');
    if (view) return clean(view.textContent);
    const c = td.cloneNode(true);
    c.querySelectorAll('select,option,input,script,style').forEach((e) => e.remove());
    return clean(c.textContent);
  }

  function findBox(doc, uketsuke) {
    const hit = Array.from(doc.querySelectorAll('td,span,div,a'))
      .find((e) => e.children.length === 0 && clean(e.textContent) === uketsuke)
      || Array.from(doc.querySelectorAll('td')).find((e) => clean(e.textContent).includes(uketsuke));
    if (!hit) return null;
    let box = hit.closest('table[id^="box_"]');
    if (box) return box;
    const list = hit.closest('[id^="sales_list_"]');
    if (list) box = doc.getElementById('box_' + list.id.replace('sales_list_', ''));
    return box;
  }

  function readShipTo(box) {
    const d = {};
    box.querySelectorAll('td.content_01').forEach((td) => {
      const v = td.nextElementSibling;
      if (v) d[clean(td.textContent)] = cellValue(v);
    });
    if (!d['郵便番号'] && !d['住所1']) return null;
    const telDigits = half(d['電話番号']).replace(/[^\d-]/g, '');
    let tel = telDigits.split('-').filter(Boolean);
    if (tel.length !== 3) {
      const n = telDigits.replace(/-/g, '');
      tel = /^0[789]0/.test(n) ? [n.slice(0, 3), n.slice(3, 7), n.slice(7)]
        : [n.slice(0, n.length - 8), n.slice(-8, -4), n.slice(-4)];
    }
    const zip = half(d['郵便番号']).replace(/[^\d]/g, '');
    return {
      tel1: tel[0] || '', tel2: tel[1] || '', tel3: tel[2] || '',
      zip1: zip.slice(0, 3), zip2: zip.slice(3, 7),
      addr1: zen((d['都道府県'] || '') + (d['住所1'] || '')),
      addr2: zen(d['住所2'] || ''),
      addr3: zen(d['住所3'] || ''),
      name1: zen(d['店舗名'] || ''),
      name2: zen((d['担当者名'] || '') + (d['担当者名'] ? NAME2_SUFFIX : '')),
    };
  }

  async function fetchShipTo(uketsukeList) {
    for (const url of SD_PAGES) {
      const page = await getPage(url);
      if (/authentication|ログイン/.test(page.url) || /<title>[^<]*ログイン/.test(page.text)) {
        throw new Error('슈퍼딜리버리에 로그인되어 있지 않습니다.\n같은 브라우저에서 슈퍼딜리버리 관리화면에 로그인해 주세요.');
      }
      const doc = new DOMParser().parseFromString(page.text, 'text/html');
      for (const no of uketsukeList) {
        const box = findBox(doc, no);
        if (box) {
          const v = readShipTo(box);
          if (v) return v;
        }
      }
    }
    throw new Error(`슈퍼딜리버리 出荷準備・出荷連絡에서 受付番号 ${uketsukeList.join(', ')} 를 찾지 못했습니다.\n이미 출하 처리된 주문일 수 있습니다.`);
  }

  // ---------------------------------------------------------------------------
  // 포털 화면 (Apps Script는 iframe 안에 있어서 같은 출처의 하위 프레임까지 찾음)
  // ---------------------------------------------------------------------------
  function allDocs(root, out = []) {
    out.push(root);
    root.querySelectorAll('iframe').forEach((f) => {
      try { if (f.contentDocument && f.contentDocument.body) allDocs(f.contentDocument, out); } catch (e) { /* 다른 출처 */ }
    });
    return out;
  }

  function ensureStyle(doc) {
    if (doc.getElementById('ie-style')) return;
    const st = doc.createElement('style');
    st.id = 'ie-style';
    st.textContent = `
      .ie-btn{margin-left:8px;padding:6px 12px;background:#e8380d;color:#fff;border:none;
        border-radius:6px;font-size:13px;font-weight:bold;cursor:pointer;vertical-align:middle;white-space:nowrap}
      .ie-btn:hover{background:#c22c06}
      .ie-btn.done{background:#2e8b57}
      .ie-btn.wait{background:#999;cursor:wait}
      #ie-toast{position:fixed;left:50%;bottom:30px;transform:translateX(-50%);z-index:99999;
        background:#333;color:#fff;padding:10px 18px;border-radius:6px;font-size:14px;
        box-shadow:0 3px 10px rgba(0,0,0,.3);white-space:pre-line;text-align:center;max-width:80vw}
      #ie-toast.err{background:#b00020}`;
    doc.head.appendChild(st);
  }

  function toast(doc, msg, err) {
    let t = doc.getElementById('ie-toast');
    if (!t) { t = doc.createElement('div'); t.id = 'ie-toast'; doc.body.appendChild(t); }
    t.textContent = msg;
    t.className = err ? 'err' : '';
    clearTimeout(t._h);
    t._h = setTimeout(() => t.remove(), err ? 8000 : 4000);
  }

  // 카드 안의 SD受付番号 모으기
  function receiptNumbers(card) {
    const nums = [];
    card.querySelectorAll('table').forEach((tbl) => {
      const heads = Array.from(tbl.querySelectorAll('th, thead td')).map((h) => clean(h.textContent));
      const idx = heads.findIndex((h) => h.includes('受付番号'));
      if (idx < 0) return;
      tbl.querySelectorAll('tbody tr').forEach((tr) => {
        const cell = tr.children[idx];
        const m = cell && clean(cell.textContent).match(/\d{6,10}/);
        if (m && !nums.includes(m[0])) nums.push(m[0]);
      });
    });
    if (!nums.length) {
      (card.textContent.match(/(?<!\d)\d{8}(?!\d)/g) || []).forEach((n) => { if (!nums.includes(n)) nums.push(n); });
    }
    return nums;
  }

  function cardOf(btn) {
    let el = btn.parentElement;
    for (let i = 0; i < 12 && el; i++, el = el.parentElement) {
      if (el.textContent.includes('受付番号') && el.querySelector('table')) return el;
    }
    return null;
  }

  function addButtons(doc) {
    if (!doc.body || !doc.body.textContent.includes('SD納品書DL')) return;
    const targets = Array.from(doc.querySelectorAll('button, a'))
      .filter((b) => clean(b.textContent).includes('SD納品書DL') && !b.dataset.ieDone);
    if (!targets.length) return;
    ensureStyle(doc);
    targets.forEach((dl) => {
      dl.dataset.ieDone = '1';
      const card = cardOf(dl);
      if (!card) return;
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'ie-btn';
      btn.textContent = '📦 IS-ENTRY 입력';
      btn.addEventListener('click', async (e) => {
        e.preventDefault(); e.stopPropagation();
        const nums = receiptNumbers(card);
        if (!nums.length) { toast(doc, 'SD受付番号를 찾지 못했습니다.', true); return; }
        btn.classList.add('wait');
        btn.textContent = '⏳ 슈퍼딜리버리 확인 중…';
        try {
          const v = await fetchShipTo(nums);
          sendToEntry(doc, btn, v);
        } catch (err) {
          btn.classList.remove('wait');
          btn.textContent = '📦 IS-ENTRY 입력';
          toast(doc, err.message, true);
        }
      });
      dl.insertAdjacentElement('afterend', btn);
    });
  }

  // ---------------------------------------------------------------------------
  // ③ 포털 出荷登録(卸売) 카드: 주소 칩 + 顧客マスタ로 배송지 만들기
  // ---------------------------------------------------------------------------
  const CUSTOMER_CSV = 'https://docs.google.com/spreadsheets/d/1XhPkoHH45VTqrWDpSYmTuIMDpauDRcuS_O0CyN94O5Q/gviz/tq?tqx=out:csv&sheet=' + encodeURIComponent('顧客マスタ');
  let customerCache = null;

  const normName = (s) => clean(s).replace(/株式会社|有限会社|合同会社|\(株\)|（株）|御中|様|店|\s|　/g, '');

  function splitTel(raw) {
    const telDigits = half(raw).replace(/[^\d-]/g, '');
    let tel = telDigits.split('-').filter(Boolean);
    if (tel.length !== 3) {
      const n = telDigits.replace(/-/g, '');
      tel = /^0[789]0/.test(n) ? [n.slice(0, 3), n.slice(3, 7), n.slice(7)]
        : [n.slice(0, n.length - 8), n.slice(-8, -4), n.slice(-4)];
    }
    return tel;
  }

  function parseCsv(text) {
    const rows = []; let row = []; let cur = ''; let q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(cur); cur = ''; } else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; } else if (c !== '\r') cur += c;
    }
    if (cur || row.length) { row.push(cur); rows.push(row); }
    return rows;
  }

  // 顧客マスタ (会社名・担当者・住所・電話番号) — 읽기만 함
  async function loadCustomers() {
    if (customerCache) return customerCache;
    const page = await getPage(CUSTOMER_CSV);
    const rows = parseCsv(page.text);
    const head = rows.findIndex((r) => r.some((c) => c.includes('会社名')));
    if (head < 0) throw new Error('顧客マスタ를 읽지 못했습니다 (시트 열람 권한 확인)');
    const h = rows[head].map(clean);
    const col = (name) => h.findIndex((c) => c.includes(name));
    const iName = col('会社名'), iPerson = col('担当'), iAddr = col('住所'), iTel = col('電話');
    customerCache = rows.slice(head + 1).filter((r) => r[iName]).map((r) => ({
      name: clean(r[iName]), person: clean(r[iPerson] || ''), addr: clean(r[iAddr] || ''), tel: clean((r[iTel] || '').split(/\n/)[0]),
    }));
    return customerCache;
  }

  function findCustomer(list, cardName) {
    const key = normName(cardName);
    if (!key) return null;
    return list.find((c) => normName(c.name) === key)
      || list.find((c) => normName(c.name).includes(key) || key.includes(normName(c.name)));
  }

  // 주소 칩 글자 나누기: 〒우편번호 / 주소 / 회사명 / 담당자 / TEL …
  function parseChip(text) {
    const t = clean(text).replace(/^[📍\s]+/u, '');
    const out = { zip: '', addr: '', company: '', person: '', tel: '', cut: /…|\.\.\./.test(t) };
    const z = half(t).match(/〒?\s*(\d{3})-?(\d{4})/);
    if (z) out.zip = z[1] + z[2];
    const tel = half(t).match(/0\d{1,4}-\d{1,4}-\d{3,4}/);
    if (tel) out.tel = tel[0];
    t.split(/\s*[\/／]\s*/).forEach((seg) => {
      let s = seg.replace(/〒?\s*\d{3}-?\d{4}/, '').replace(/(TEL|電話)[:：]?\s*[\d\-－]+/i, '').trim();
      if (out.tel) s = s.replace(out.tel, '').trim();
      if (!s || /^[…\.]+$/.test(s)) return;
      s = s.replace(/[…]+$/, '').trim();
      if (!out.addr && /[都道府県市区町村郡]/.test(s) && /\d/.test(s)) out.addr = s;
      else if (/様$/.test(s) || /^担当/.test(s)) out.person = out.person || s;
      else if (!out.company) out.company = s;
      else if (!out.person) out.person = s;
    });
    return out;
  }

  // 주소 한 줄을 20자 × 3칸으로 (건물명 앞의 띄어쓰기에서 먼저 나눔)
  function splitAddrLine(addr) {
    const z = zen(addr).replace(/^〒?\s*[０-９\d]{3}[－-]?[０-９\d]{4}\s*/, '');
    const parts = z.split(/　+/).filter(Boolean);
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

  function wholesaleCardOf(btn) {
    let el = btn.parentElement;
    for (let i = 0; i < 10 && el; i++, el = el.parentElement) {
      if (el.querySelector('table') && /〒/.test(el.textContent)) return el;
    }
    return null;
  }

  function chipText(card) {
    const els = Array.from(card.querySelectorAll('*')).filter((e) => /〒\s*\d{3}/.test(e.textContent) && e.textContent.length < 300);
    els.sort((a, b) => a.textContent.length - b.textContent.length);
    const el = els[0];
    if (!el) return '';
    return el.getAttribute('title') || el.parentElement.getAttribute('title') || el.textContent;
  }

  function cardTitle(card, chip) {
    const head = card.textContent;
    const m = clean(head).match(/^[\s\S]*?(?=選択|\d+品目|〒)/);
    return clean((m ? m[0] : '').replace(chip, '')).replace(/^[^\p{L}\p{N}]+/u, '');
  }

  // 주소 오배송 방지: 都道府県과 지점명이 맞는지 확인
  const PREFS = '北海道|青森|岩手|宮城|秋田|山形|福島|茨城|栃木|群馬|埼玉|千葉|東京|神奈川|新潟|富山|石川|福井|山梨|長野|岐阜|静岡|愛知|三重|滋賀|京都|大阪|兵庫|奈良|和歌山|鳥取|島根|岡山|広島|山口|徳島|香川|愛媛|高知|福岡|佐賀|長崎|熊本|大分|宮崎|鹿児島|沖縄';
  const CITY_PREF = { 札幌: '北海道', 仙台: '宮城', 横浜: '神奈川', 川崎: '神奈川', 名古屋: '愛知', 神戸: '兵庫', 博多: '福岡', 北九州: '福岡', 梅田: '大阪', 心斎橋: '大阪', 難波: '大阪', 渋谷: '東京', 新宿: '東京', 池袋: '東京', 原宿: '東京' };
  const prefOf = (addr) => { const m = zen(addr).replace(/[０-９]/g, '').match(new RegExp('(' + PREFS + ')')); return m ? m[1] : ''; };
  const placeOf = (name) => {
    const n = clean(name);
    const m = n.match(new RegExp('(' + PREFS + ')'));
    if (m) return m[1];
    const c = Object.keys(CITY_PREF).find((k) => n.includes(k));
    return c ? CITY_PREF[c] : '';
  };

  async function buildWholesaleEntry(card) {
    const chip = chipText(card);
    const p = parseChip(chip);
    const title = cardTitle(card, chip);
    let cust = null;
    try { cust = findCustomer(await loadCustomers(), title || p.company); } catch (e) { console.warn('[IS-ENTRY]', e); }
    // 칩 글자가 「…」로 잘려 있으면 顧客マスタ 주소를 우선 (우편번호도 같은 곳에서)
    const useMaster = !!(p.cut && cust && cust.addr);
    const addr = useMaster ? cust.addr : (p.addr || (cust && cust.addr) || '');
    const masterZip = (half(cust ? cust.addr : '').match(/(\d{3})-?(\d{4})/) || []).slice(1).join('');
    const zip = useMaster ? (masterZip || p.zip) : (p.zip || masterZip);
    const telRaw = p.tel || (cust && cust.tel) || '';
    const company = (cust && cust.name) || p.company || title;
    const person = (p.person || (cust && cust.person) || '').split(/[、,]/)[0].replace(/\s*様$/, '').trim();
    if (!zip || !addr) throw new Error(`주소를 읽지 못했습니다.\n칩 내용: ${chip || '(없음)'}`);

    // ── 오배송 방지 확인 ──
    const addrPref = prefOf(addr);
    const problems = [];
    const namePlace = placeOf(title) || placeOf(company);
    if (namePlace && addrPref && namePlace !== addrPref) {
      problems.push(`받는 곳 이름은 「${namePlace}」인데 주소는 「${addrPref}」입니다.`);
    }
    if (cust && cust.addr && prefOf(cust.addr) && addrPref && prefOf(cust.addr) !== addrPref) {
      problems.push(`포털 주소(${addrPref})와 顧客マスタ 주소(${prefOf(cust.addr)})가 다릅니다.`);
    }
    if (problems.length) {
      throw new Error('⚠ 주소 확인 필요 — 입력하지 않았습니다\n' + problems.join('\n')
        + `\n\n받는 곳: ${title || company}`
        + `\n포털 주소: ${p.addr || '(없음)'}`
        + `\n顧客マスタ: ${cust ? cust.name + ' / ' + cust.addr : '(찾지 못함)'}`
        + '\n\n맞는 주소를 확인한 뒤 IS-ENTRY에 직접 입력해 주세요.');
    }

    const tel = splitTel(telRaw);
    const a = splitAddrLine(addr);
    const v = {
      tel1: tel[0] || '', tel2: tel[1] || '', tel3: tel[2] || '',
      zip1: zip.slice(0, 3), zip2: zip.slice(3, 7),
      addr1: a[0], addr2: a[1], addr3: a[2],
      name1: zen(company), name2: zen(person ? person + NAME2_SUFFIX : ''),
    };
    return { v, warn: telRaw ? '' : '전화번호를 찾지 못했습니다. IS-ENTRY에서 직접 입력해 주세요.' };
  }

  function addWholesaleButtons(doc) {
    if (!doc.body || !doc.body.textContent.includes('ピッキングリストDL')) return;
    const targets = Array.from(doc.querySelectorAll('button, a'))
      .filter((b) => clean(b.textContent).includes('ピッキングリストDL') && !b.dataset.ieDone);
    if (!targets.length) return;
    ensureStyle(doc);
    targets.forEach((dl) => {
      dl.dataset.ieDone = '1';
      const card = wholesaleCardOf(dl);
      if (!card || card.textContent.includes('SD納品書DL')) return; // SD 카드는 ②에서 처리
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'ie-btn';
      btn.textContent = '📦 IS-ENTRY 입력';
      btn.addEventListener('click', async (e) => {
        e.preventDefault(); e.stopPropagation();
        btn.classList.add('wait');
        btn.textContent = '⏳ 주소 확인 중…';
        try {
          const { v, warn } = await buildWholesaleEntry(card);
          sendToEntry(doc, btn, v);
          if (warn) setTimeout(() => toast(doc, warn, true), 1500);
        } catch (err) {
          btn.classList.remove('wait');
          btn.textContent = '📦 IS-ENTRY 입력';
          toast(doc, err.message, true);
        }
      });
      dl.insertAdjacentElement('afterend', btn);
    });
  }

  // ---------------------------------------------------------------------------
  // ① 슈퍼딜리버리 出荷連絡・出荷準備 화면: 배송지 표 옆에 버튼
  // ---------------------------------------------------------------------------
  function addSdButtons() {
    const boxes = Array.from(document.querySelectorAll('table[id^="box_"]')).filter((b) => !b.dataset.ieDone);
    if (!boxes.length) return;
    ensureStyle(document);
    boxes.forEach((box) => {
      const head = Array.from(box.querySelectorAll('b')).find((b) => b.textContent.includes('配送先'));
      if (!head) return;
      box.dataset.ieDone = '1';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ie-btn';
      btn.textContent = '📦 IS-ENTRY 입력';
      btn.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        const v = readShipTo(box);
        if (!v) { toast(document, '배송지를 읽지 못했습니다.', true); return; }
        sendToEntry(document, btn, v);
      });
      head.parentNode.appendChild(btn);
    });
  }

  function sendToEntry(doc, btn, v) {
    const out = [MARKER, ...Object.entries(v).map(([k, x]) => `${k}=${x}`)].join('\r\n');
    GM_setClipboard(out, 'text');
    btn.classList.remove('wait'); btn.classList.add('done');
    btn.textContent = '✔ 전송됨 (다시 누르면 재입력)';
    toast(doc, `【${prefOf(v.addr1) || '?'}】 ${v.name1}  ${v.name2}\n〒${v.zip1}-${v.zip2}  ${v.tel1}-${v.tel2}-${v.tel3}\n${v.addr1}${v.addr2}${v.addr3}\n→ IS-ENTRY 자동 입력`);
  }

  // ---------------------------------------------------------------------------
  // 실행: 화면이 다시 그려지는 경우가 있어 주기적으로 확인
  // ---------------------------------------------------------------------------
  const onSd = location.hostname === 'www.superdelivery.com';
  console.info('[IS-ENTRY] 스크립트 실행됨:', location.href);
  setInterval(() => {
    try {
      if (onSd) addSdButtons();
      else allDocs(document).forEach((d) => { addButtons(d); addWholesaleButtons(d); });
    } catch (e) { console.warn('[IS-ENTRY]', e); }
  }, 1000);
})();
