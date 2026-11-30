// ==UserScript==
// @name         슈퍼딜리버리 → 후쿠야마(iSTAR-2) 송장 CSV
// @namespace    platform-logistics
// @version      1.0.0
// @description  슈퍼딜리버리 出荷準備 화면의 배송지를 후쿠야마 통운 iSTAR-2 「CSVエントリー」 형식(Shift_JIS, 26열)으로 저장합니다.
// @match        https://www.superdelivery.com/l/management/sales/juchuu/list.do*
// @require      https://cdn.jsdelivr.net/npm/encoding-japanese@2.2.0/encoding.min.js
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_setClipboard
// ==/UserScript==

/* global Encoding */
(function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // 설정 (패널에서 바꾸면 브라우저에 저장됨)
  // ---------------------------------------------------------------------------
  const DEFAULTS = {
    shipperCode: '',   // 荷送人コード(ご依頼主コード) — iSTAR-2에 등록된 우리 회사 코드
    itemName: '雑貨',  // 品名記事1
    pieces: 1,         // 個数 기본값
    header: false,     // CSV 첫 줄에 열 이름 넣기 (iSTAR-2 취입이 안 되면 끄기)
  };
  const cfg = {};
  Object.keys(DEFAULTS).forEach((k) => { cfg[k] = GM_getValue(k, DEFAULTS[k]); });
  const save = (k, v) => { cfg[k] = v; GM_setValue(k, v); };

  const MAX = 20; // iSTAR-2: 주소·이름 칸당 20자

  // ---------------------------------------------------------------------------
  // 문자 처리
  // ---------------------------------------------------------------------------
  // 반각 영숫자·기호 → 전각 (iSTAR-2도 자동 변환하지만, 20자 계산을 정확히 하려고 미리 변환)
  const toZenkaku = (s) => String(s || '')
    .replace(/[!-~]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0))
    .replace(/ /g, '　');

  // CSV를 깨뜨리는 문자 제거 (쉼표·따옴표·줄바꿈)
  const clean = (s) => String(s || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[,，]/g, '、')
    .replace(/["']/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const chunk = (s, n) => {
    const out = [];
    const arr = Array.from(s);
    for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n).join(''));
    return out;
  };
  const len = (s) => Array.from(s).length;

  // 주소 파트들을 20자 × 3칸에 나눠 담기 (가능하면 원래 구분을 유지)
  function splitAddress(parts) {
    const tokens = [];
    parts.map((p) => toZenkaku(clean(p))).filter(Boolean)
      .forEach((p) => chunk(p, MAX).forEach((c) => tokens.push(c)));
    const slots = [];
    tokens.forEach((t) => {
      const last = slots.length - 1;
      if (last >= 0 && len(slots[last]) + len(t) <= MAX) slots[last] += t;
      else slots.push(t);
    });
    let truncated = false;
    let lines = slots;
    if (slots.length > 3) {
      lines = chunk(slots.join(''), MAX);
      truncated = lines.length > 3;
      lines = lines.slice(0, 3);
    }
    while (lines.length < 3) lines.push('');
    return { lines, truncated };
  }

  // 店舗名 → 名前, 担当者名 → 名前2 (각 20자)
  function splitName(store, person) {
    const s = toZenkaku(clean(store));
    const p = toZenkaku(clean(person));
    if (!s) return { lines: [p.slice(0, MAX), ''], truncated: len(p) > MAX };
    if (len(s) <= MAX) {
      return { lines: [s, Array.from(p).slice(0, MAX).join('')], truncated: len(p) > MAX };
    }
    const rest = Array.from(s).slice(MAX).join('') + (p ? '　' + p : '');
    return {
      lines: [Array.from(s).slice(0, MAX).join(''), Array.from(rest).slice(0, MAX).join('')],
      truncated: len(rest) > MAX,
    };
  }

  const digitsHyphen = (s) => String(s || '')
    .replace(/[０-９－ー‐]/g, (c) => (c === 'ー' || c === '‐' || c === '－') ? '-' : String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[^0-9-]/g, '');

  const today = () => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
  };

  // Shift_JIS로 바꿀 수 없는 글자 찾기 (①, 髙 등)
  function unconvertible(s) {
    const bad = [];
    Array.from(s).forEach((c) => {
      const sj = Encoding.convert(Encoding.stringToCode(c), { to: 'SJIS', from: 'UNICODE' });
      const back = Encoding.codeToString(Encoding.convert(sj, { to: 'UNICODE', from: 'SJIS' }));
      if (back !== c && !bad.includes(c)) bad.push(c);
    });
    return bad;
  }

  // ---------------------------------------------------------------------------
  // 出荷準備 화면에서 배송지 읽기
  // ---------------------------------------------------------------------------
  const val = (id) => {
    const el = document.getElementById(id);
    return el ? (el.value !== undefined ? el.value : el.textContent).trim() : '';
  };

  function readShipment(no) {
    const prefSel = document.getElementById(`prefecture_code_input_${no}`);
    const pref = prefSel && prefSel.selectedIndex >= 0
      ? prefSel.options[prefSel.selectedIndex].text.trim()
      : val(`prefecture_code_view_${no}`);
    return {
      no,
      store: val(`company_name_input_${no}`),
      person: val(`contact_person_name_input_${no}`),
      zip: val(`zip_code_input_${no}`),
      pref,
      a1: val(`address_one_input_${no}`),
      a2: val(`address_two_input_${no}`),
      a3: val(`address_three_input_${no}`),
      tel: val(`telephone_number_input_${no}`),
    };
  }

  // iSTAR-2 CSVエントリーフォーマット(記事3行) 26열
  const HEADER = ['荷受人コード', '電話番号', '住所', '住所2', '住所3', '名前', '名前2', '郵便番号',
    '特殊計', '着店コード', '荷送人コード', '個数', '才数', '重量', '輸送商品1', '輸送商品2',
    '品名記事1', '品名記事2', '品名記事3', '配達指定日', 'お客様管理番号', '予備', '元払区分',
    '保険金額', '出荷日付', '登録日付'];

  function toRow(s, pieces) {
    const addr = splitAddress([s.pref + s.a1, s.a2, s.a3]);
    const name = splitName(s.store, s.person);
    const tel = digitsHyphen(s.tel).slice(0, 17);
    const zip = digitsHyphen(s.zip).replace(/^(\d{3})(\d{4})$/, '$1-$2');
    const row = [
      '', tel, addr.lines[0], addr.lines[1], addr.lines[2], name.lines[0], name.lines[1], zip,
      '', '', cfg.shipperCode, String(pieces), '0', '0', '', '',
      clean(cfg.itemName), '', '', '', s.no, '', '1',
      '', today(), '',
    ];
    const warn = [];
    if (!tel) warn.push('전화번호 없음');
    if (!/^\d{3}-?\d{4}$/.test(zip)) warn.push('우편번호 확인');
    if (addr.truncated) warn.push('주소 60자 초과(잘림)');
    if (name.truncated) warn.push('이름 잘림');
    const bad = unconvertible(row.join(''));
    if (bad.length) warn.push(`인쇄 안 되는 글자: ${bad.join(' ')}`);
    return { row, warn, addr, name };
  }

  function downloadCsv(rows) {
    const lines = (cfg.header ? [HEADER] : []).concat(rows).map((r) => r.join(','));
    const text = lines.join('\r\n') + '\r\n';
    const sjis = Encoding.convert(Encoding.stringToCode(text), { to: 'SJIS', from: 'UNICODE' });
    const blob = new Blob([new Uint8Array(sjis)], { type: 'text/csv' });
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `fukutsu_${today()}_${p(d.getHours())}${p(d.getMinutes())}.csv`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  // ---------------------------------------------------------------------------
  // 화면 UI
  // ---------------------------------------------------------------------------
  const boxes = Array.from(document.querySelectorAll('table[id^="box_"]'))
    .map((el) => ({ el, no: el.id.replace('box_', '') }))
    .filter((b) => /^\d+$/.test(b.no));
  if (!boxes.length) return;

  const css = document.createElement('style');
  css.textContent = `
    .fk-bar{display:inline-flex;gap:8px;align-items:center;margin:4px 8px 4px 0;padding:4px 8px;
      background:#fff4e5;border:1px solid #f08300;border-radius:6px;font-size:12px;color:#333}
    .fk-bar input[type=number]{width:44px}
    .fk-bar button,.fk-panel button{cursor:pointer;border:1px solid #f08300;background:#fff;border-radius:4px;padding:2px 8px}
    .fk-warn{color:#c00;font-weight:bold}
    .fk-panel{position:fixed;top:80px;right:16px;z-index:99999;width:300px;background:#fff;border:2px solid #f08300;
      border-radius:8px;padding:10px;font-size:12px;box-shadow:0 2px 8px rgba(0,0,0,.2);color:#333}
    .fk-panel h4{margin:0 0 6px;font-size:13px;color:#f08300}
    .fk-panel label{display:block;margin:4px 0}
    .fk-panel input[type=text]{width:150px}
    .fk-panel .fk-main{width:100%;margin-top:8px;padding:6px;background:#f08300;color:#fff;font-weight:bold}
    .fk-panel .fk-min{float:right;border:none;background:none;padding:0 4px}
    .fk-panel.min .fk-body{display:none}
  `;
  document.head.appendChild(css);

  boxes.forEach((b) => {
    const s = readShipment(b.no);
    const { warn } = toRow(s, cfg.pieces);
    const bar = document.createElement('span');
    bar.className = 'fk-bar';
    bar.innerHTML = `
      <label><input type="checkbox" class="fk-chk" data-no="${b.no}" checked> 후쿠야마 라벨</label>
      <label>개수 <input type="number" class="fk-pcs" data-no="${b.no}" min="1" max="99" value="${cfg.pieces}"></label>
      <button type="button" class="fk-copy">주소 복사</button>
      <span class="fk-warn">${warn.join(' / ')}</span>`;
    bar.querySelector('.fk-copy').addEventListener('click', () => {
      const r = readShipment(b.no);
      GM_setClipboard([
        `〒${r.zip}`, `${r.pref}${r.a1}`, r.a2, r.a3, r.store, `${r.person} 様`, `TEL ${r.tel}`, `出荷番号 ${r.no}`,
      ].filter((x) => x && x.trim()).join('\n'));
      bar.querySelector('.fk-copy').textContent = '복사됨';
      setTimeout(() => { bar.querySelector('.fk-copy').textContent = '주소 복사'; }, 1500);
    });
    const firstCell = b.el.querySelector('td');
    (firstCell || b.el).prepend(bar);
  });

  const panel = document.createElement('div');
  panel.className = 'fk-panel';
  panel.innerHTML = `
    <button type="button" class="fk-min" title="접기">－</button>
    <h4>후쿠야마 송장 CSV (iSTAR-2)</h4>
    <div class="fk-body">
      <label>荷送人コード <input type="text" id="fk-shipper" value="${cfg.shipperCode}" placeholder="iSTAR-2 ご依頼主コード"></label>
      <label>品名 <input type="text" id="fk-item" value="${cfg.itemName}"></label>
      <label>기본 개수 <input type="number" id="fk-pcs" min="1" max="99" value="${cfg.pieces}" style="width:50px"></label>
      <label><input type="checkbox" id="fk-header" ${cfg.header ? 'checked' : ''}> 첫 줄에 열 이름 넣기</label>
      <div>
        <button type="button" id="fk-all">전체 선택</button>
        <button type="button" id="fk-none">전체 해제</button>
      </div>
      <button type="button" class="fk-main" id="fk-dl">선택 주문 CSV 저장</button>
      <div id="fk-msg" style="margin-top:6px"></div>
    </div>`;
  document.body.appendChild(panel);

  const $ = (id) => panel.querySelector('#' + id);
  panel.querySelector('.fk-min').addEventListener('click', () => panel.classList.toggle('min'));
  $('fk-shipper').addEventListener('change', (e) => save('shipperCode', e.target.value.trim()));
  $('fk-item').addEventListener('change', (e) => save('itemName', e.target.value.trim()));
  $('fk-pcs').addEventListener('change', (e) => save('pieces', Math.max(1, Math.min(99, Number(e.target.value) || 1))));
  $('fk-header').addEventListener('change', (e) => save('header', e.target.checked));
  $('fk-all').addEventListener('click', () => document.querySelectorAll('.fk-chk').forEach((c) => { c.checked = true; }));
  $('fk-none').addEventListener('click', () => document.querySelectorAll('.fk-chk').forEach((c) => { c.checked = false; }));

  $('fk-dl').addEventListener('click', () => {
    const msg = $('fk-msg');
    if (!cfg.shipperCode) {
      msg.innerHTML = '<span class="fk-warn">荷送人コード를 먼저 입력하세요.</span>';
      return;
    }
    const picked = Array.from(document.querySelectorAll('.fk-chk:checked')).map((c) => c.dataset.no);
    if (!picked.length) { msg.textContent = '선택된 주문이 없습니다.'; return; }
    const rows = [];
    const warns = [];
    picked.forEach((no) => {
      const pcsEl = document.querySelector(`.fk-pcs[data-no="${no}"]`);
      const pcs = Math.max(1, Math.min(99, Number(pcsEl && pcsEl.value) || 1));
      const r = toRow(readShipment(no), pcs);
      rows.push(r.row);
      if (r.warn.length) warns.push(`${no}: ${r.warn.join(', ')}`);
    });
    downloadCsv(rows);
    msg.innerHTML = `${rows.length}건 저장했습니다.` +
      (warns.length ? `<div class="fk-warn" style="margin-top:4px">확인 필요<br>${warns.join('<br>')}</div>` : '');
  });
})();
