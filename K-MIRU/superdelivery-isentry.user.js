// ==UserScript==
// @name         슈퍼딜리버리 → IS-ENTRY 주소 자동입력
// @namespace    platform-logi
// @version      3.0
// @description  出荷連絡 목록 각 주문에 [IS-ENTRY 입력] 버튼 → 클릭 한 번으로 福山 is-2 エントリー에 배송지 자동 입력 (AutoHotkey 세트)
// @match        https://www.superdelivery.com/l/management/sales/preshipping/*
// @grant        GM_setClipboard
// @grant        GM_addStyle
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  /* ===================== 설정 ===================== */
  const ZENKAKU = true;      // 주소·이름을 전각으로 변환 (IS-ENTRY 표시 형식에 맞춤). 오류 나면 false
  const NAME2_SUFFIX = '';   // 이름2(담당자) 뒤에 붙일 말. 예: ' 様'
  const MARKER = '#ISENTRY'; // AutoHotkey 인식용 (바꾸지 마세요)
  /* ================================================ */

  GM_addStyle(`
    .ie-btn{margin-left:10px;padding:5px 12px;background:#e8380d;color:#fff;border:none;
      border-radius:4px;font-size:13px;font-weight:bold;cursor:pointer;vertical-align:middle}
    .ie-btn:hover{background:#c22c06}
    .ie-btn.done{background:#2e8b57}
    #ie-toast{position:fixed;left:50%;bottom:30px;transform:translateX(-50%);z-index:99999;
      background:#333;color:#fff;padding:10px 18px;border-radius:6px;font-size:14px;
      box-shadow:0 3px 10px rgba(0,0,0,.3);white-space:pre-line;text-align:center}
  `);

  const clean = s => (s || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  const half = s => (s || '').replace(/[０-９－ー]/g, c => c === '－' || c === 'ー' ? '-' : String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
  const zen = s => !ZENKAKU ? s : (s || '')
    .replace(/[!-~]/g, c => String.fromCharCode(c.charCodeAt(0) + 0xFEE0))
    .replace(/ /g, '　');

  // 배송지 표 읽기 (td.content_01 = 라벨, 옆 칸 = 값)
  function readShipTo(box) {
    const d = {};
    box.querySelectorAll('td.content_01').forEach(td => {
      const val = td.nextElementSibling;
      if (val) d[clean(td.textContent)] = clean(val.textContent);
    });
    // 전화번호 3분할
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

  function toast(msg) {
    let t = document.getElementById('ie-toast');
    if (!t) { t = document.createElement('div'); t.id = 'ie-toast'; document.body.appendChild(t); }
    t.textContent = msg;
    clearTimeout(t._h);
    t._h = setTimeout(() => t.remove(), 4000);
  }

  function addButtons() {
    document.querySelectorAll('table[id^="box_"]').forEach(box => {
      if (box.dataset.ieDone) return;
      const head = Array.from(box.querySelectorAll('b')).find(b => b.textContent.includes('配送先'));
      if (!head) return;
      box.dataset.ieDone = '1';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ie-btn';
      btn.textContent = '📦 IS-ENTRY 입력';
      btn.addEventListener('click', e => {
        e.preventDefault(); e.stopPropagation();
        const v = readShipTo(box);
        const out = [MARKER, ...Object.entries(v).map(([k, x]) => `${k}=${x}`)].join('\r\n');
        GM_setClipboard(out, 'text');
        btn.textContent = '✔ 전송됨 (다시 누르면 재입력)';
        btn.classList.add('done');
        toast(`${v.name1}  〒${v.zip1}-${v.zip2}\n${v.addr1}${v.addr2}${v.addr3}\n→ IS-ENTRY 자동 입력`);
      });
      head.parentNode.appendChild(btn);
    });
  }

  addButtons();
  new MutationObserver(addButtons).observe(document.body, { childList: true, subtree: true });
})();