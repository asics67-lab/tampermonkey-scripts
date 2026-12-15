// ==UserScript==
// @name         [입고] 트래킹넘버 모달 통합 (마스터패치본 + 회원명고정 + 하이픈표시 + JAN강조)
// @namespace    https://github.com/asics67-lab/tampermonkey-scripts
// @version      1.5.6
// @description  입고 처리 모달(trackingno) + 송장번호 검증(잘못된 바코드 입고 방지) 및 라벨 인쇄(locationlabel) 화면 통합본. 원본: A-1-13(베이스) + A-1-2(회원명 고정) + A-1-3(하이픈 표시) + A-1-12 중 입고 JAN강조 발췌
// @author       물류팀
// @match        https://platform.aispel.com/admin/store/trackingno*
// @match        https://www.platform.co.jp/admin/store/trackingno*
// @match        https://platform.co.jp/admin/store/trackingno*
// @match        *://platform.aispel.com/admin/print/locationlabel/*
// @match        *://www.platform.co.jp/admin/print/locationlabel/*
// @match        *://platform.co.jp/admin/print/locationlabel/*
// @require      https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js
// @updateURL    https://raw.githubusercontent.com/asics67-lab/tampermonkey-scripts/main/입고/01-tracking-modal.user.js
// @downloadURL  https://raw.githubusercontent.com/asics67-lab/tampermonkey-scripts/main/입고/01-tracking-modal.user.js
// @grant        none
// @run-at       document-start
// ==/UserScript==
// [www 없는 주소 대응] platform.co.jp(www 없이) 로 접속해도 동작하도록 @match 추가, 사이트 내부 요청 주소를 현재 접속 주소 기준(location.origin)으로 변경

/*
 * ============================================================
 *  통합 안내
 *  - 이 파일은 아래 4개 원본 스크립트를 하나로 합친 것입니다.
 *    1) A-1-13 "입고 관리 통합 도구 - 마스터 최종 패치본" v72.61 (베이스)
 *    2) A-1-2  "[입고] 회원번호 고정 (특수문자 제거형)" v12.0
 *    3) A-1-3  "입고처리 - 하이픈 구분" v2.0
 *    4) A-1-12 "[통합] 플랫폼 포장 및 입고 업무 마스터 툴" v7.2 중 입고 JAN강조 부분만 발췌
 *  - 제외됨: A-1-4(라벨 QR 자동복구형 — A-1-13과 충돌하여 폐기),
 *            A-1-5(회원명 고정 — A-1-2와 중복, match 오탈자 있어 폐기)
 *  - 각 블록은 원본 로직을 그대로 유지했으며, 서로 다른 DOM/이벤트를 다루므로
 *    기능적으로 독립 실행됩니다. 실제 배포 전 화면에서 반드시 재검증하세요.
 *
 *  v1.0.1 수정 사항 (2026-09-03, 이후 v1.1.0에서 원인 재파악 후 재수정됨)
 *  - executeScanSubmit()에서 targetLoc 우선순위를 record.location 우선으로
 *    바꿨었으나, 이는 원인 오진이었음(아래 v1.1.0 참고). v1.1.0에서 근본
 *    원인을 반영한 방식으로 재작성됨.
 *
 *  v1.1.0 수정 사항 (2026-09-04) — 실제 원인 파악 및 근본 수정
 *  - [근본 원인] 입고(ajax_save_trackingno) 시 서버는 사이즈 구분 없이 순서
 *    대로 로케이션을 자동 배정함(record.location). 화면의 대형/60사이즈/
 *    서류/MSD 버튼으로 고른 로케이션(selectedLocList)은 지금까지 라벨/화면
 *    표시에만 쓰였을 뿐, 서버로 전송되어 실제 위치를 바꾸는 로직 자체가
 *    아예 없었음. 그래서 화면(위치추적 페이지 등)의 실제 로케이션과 라벨이
 *    항상 서버 기본 배정값(=변경 전 로케이션)을 따라갈 수밖에 없었음.
 *  - [해결] 개발자도구로 확인한 실제 로케이션 변경 API
 *    (POST /admin/store/change-trackingno-location,
 *     payload: location_trackingno_id, location)를 새로 추가한
 *    updateTrackingLocation() 함수로 감싸서, 스캔 저장 직후
 *    selectedLocList에 값이 있는 항목에 한해 자동으로 호출하도록 함.
 *    성공 시 그 값을, 실패 시 기존 record.location을 라벨/화면에 사용.
 *    이제 실제 DB 로케이션과 라벨 인쇄가 항상 일치함.
 *
 *  v1.3.0 수정 사항 (2026-09-28)
 *  - 목록의 "Print"(라벨 재출력)를 눌러도 인쇄가 안 되던 문제 수정.
 *    원인: 이 스크립트가 원본 라벨 페이지(/admin/print/locationlabel/)를 무조건 차단·종료함.
 *    해결: 목록 Print 클릭을 가로채서 해당 행 정보로 55x45 커스텀 라벨을 만들어 인쇄.
 *
 *  v1.4.3 수정 사항 (2026-10-16)
 *  - 합배송인데 라벨에 출고번호가 찍히던 문제 재수정 (예: LH284528278).
 *    원인: 포장목록 한 줄에는 첫 상품의 트래킹 1개만 표시됨 → 상품별로 트래킹이 다른 합배송을
 *          트래킹 1개짜리 단독 출고로 판단.
 *    해결: 출고건 상세(ajax_get_packing)의 상품별 트래킹을 모두 확인해서 2개 이상이면 출고번호를 비움.
 *          스캔 입고 라벨, 목록 Print(재출력) 라벨 모두 적용. 상세 조회 실패 시에도 출고번호를 비움.
 *
 *  v1.4.2 수정 사항 (2026-10-15)
 *  - 엔드유저 업체 추가: 1240 cherry tree
 *
 *  v1.4.1 수정 사항 (2026-10-14)
 *  - 출고번호(LH/LS/OH)가 찍히는 라벨에는 END USER 워터마크·업체명 표시를 넣지 않음.
 *
 *  v1.4.0 수정 사항 (2026-10-14)
 *  - 엔드유저 발송 업체(END_USER_COMPANIES 목록) 회원 라벨에 "END USER" 워터마크 추가.
 *    흑백 프린터용으로 속이 빈 테두리 글씨를 라벨 뒤에 비스듬히 깔고, 업체명을 작게 함께 표시.
 *    스캔 입고 라벨과 목록 Print(재출력) 라벨 모두 적용. QR 부분은 흰 바탕이라 인식에 영향 없음.
 *    업체 추가/삭제는 아래 END_USER_COMPANIES 목록만 고치면 됨.
 *
 *  v1.5.6 수정 사항 (2026-12-15)
 *  - 목록 View(세부사항) 창에서 "Location변경"을 누르면 라벨이 안 나오던 문제 수정.
 *    원인: 사이트는 로케이션 변경 후 원본 라벨 페이지(/admin/print/locationlabel/)를 새 창으로 여는데,
 *          이 스크립트가 그 페이지를 열리자마자 무조건 닫아버림(입고 때 라벨 중복 출력 방지용 옛 처리).
 *    해결: 입고 화면에서 사이트가 원본 라벨 창을 열려고 하면 가로채서, 바뀐 로케이션(NEW LOCATION 값)으로
 *          목록 Print와 똑같은 55mm x 45mm 커스텀 라벨을 대신 인쇄함.
 *          (출고번호 매칭·분리발송·商品代·END USER 처리도 목록 Print와 동일)
 *
 *  v1.5.5 수정 사항 (2026-11-16)
 *  - 엔드유저 업체(END_USER_COMPANIES)의 분리발송 건에 한해 라벨에 출고번호가 찍히도록 변경.
 *    분리발송 = 트래킹 1개(상자 1개)에 수취인별 출고번호(LH/LS/OH)가 여러 개 걸린 건.
 *    기존: 출고번호가 2개 이상이면 무조건 비움(바쁜 오전에 분리 작업으로 시간이 오래 걸리는 것 방지).
 *    변경: 엔드유저 업체이고, 각 출고번호가 이 트래킹 1개로만 이루어진 경우(다른 상자와 합배송 아님)
 *          → 출고번호마다 라벨을 1장씩 출력. 라벨에 수취인명과 "분리 1/3"을 표시해 어느 상품에 붙일지 구분.
 *    엔드유저가 아닌 업체, 합배송이 섞인 건, 상세 조회 실패 시에는 기존처럼 출고번호를 비움.
 *    스캔 입고 라벨, 목록 Print(재출력) 라벨 모두 적용.
 *
 *  v1.5.4 수정 사항 (2026-11-16)
 *  - 라벨 인쇄 창(라벨 일괄 인쇄)이 인쇄 후에도 남아 있어, 연속 입고 때마다 창을 직접 닫아야 하던 문제 수정.
 *    인쇄가 끝나면(인쇄·취소 모두) 창이 자동으로 닫히고 입고창으로 포커스가 돌아감.
 *    스캔 입고 라벨, 목록 Print(재출력) 라벨 모두 적용.
 *
 *  v1.5.3 수정 사항 (2026-11-13)
 *  - [블록 5] Japan Post(우체국) 선택 시 숫자 10자리 미만은 무조건 입고 불가.
 *    우체국 송장에는 바코드가 여러 개라 짧은 바코드를 잘못 찍는 일이 많음 → 같은 값 재스캔으로도 통과 안 됨.
 *
 *  v1.5.2 수정 사항 (2026-11-13)
 *  - [블록 5] 마스다 다이즈미 건 형식(회원번호4자리 + MDM + 숫자4자리, 예: 2937MDM1029)은
 *    배송회사와 상관없이 검사하지 않고 통과.
 *
 *  v1.5.1 수정 사항 (2026-11-13)
 *  - [블록 5] 사입처(도매처)를 선택한 입고는 송장번호 대신 영문·품번을 적을 수밖에 없으므로,
 *    문자가 섞인 값은 검사하지 않고 통과. 숫자만으로 된 값은 계속 검사(JAN·상품 바코드 오스캔 방지).
 *
 *  v1.5.0 수정 사항 (2026-11-13)
 *  - [블록 5] 송장번호 검증 추가: 선택한 배송회사의 송장 형식(자릿수·체크디지트)과 맞지 않는 값을
 *    스캔하면 입고를 막고 빨간 경고 + 경고음. 같은 값을 한 번 더 스캔하면 그대로 입고.
 *    (JAN코드·상품 바코드 오스캔, 배송회사 선택 실수 방지)
 *
 *  v1.4.4 수정 사항 (2026-11-10)
 *  - 입고창 🗑 삭제 시 "서버와 통신하지 못했습니다"로 실패하던 문제 수정.
 *    원인: 2026-11-09 사이트 업데이트로 삭제 서버(ajax_delete_trackingno)가
 *          id 외에 tracking_no도 필수로 요구 → 스크립트는 id만 보내 422 오류.
 *    해결: 줄의 트래킹번호를 함께 전송. 실패 시 상태코드·서버 메시지를 표시.
 *
 *  v1.3.3 수정 사항 (2026-10-07)
 *  - 합배송(트래킹 2개 이상이 한 출고번호로 묶인 건)인데도 라벨에 출고번호가 찍히던 문제 수정.
 *    원인: 트래킹 개수를 포장목록의 "한 줄" 안에서만 셌음. 합배송이 트래킹별로 여러 줄로
 *          나뉘어 나오거나 한 줄에 트래킹이 1개만 적혀 있으면 1개로 판단 → 출고번호 출력.
 *    해결: 포장목록 전체에서 같은 출고번호(LH/LS/OH)에 묶인 트래킹을 모두 모아서 셈.
 *          2개 이상이면 합배송으로 보고 출고번호를 비움(라벨엔 "미출고 / 일반입고" 표시).
 *
 *  v1.3.2 수정 사항 (2026-09-30)
 *  - 입고창 🗑 삭제 요청이 서버 오류로 실패해도 화면 줄을 지워버려, 삭제된 것처럼 보이던
 *    문제 수정. 이제 실패하면 줄을 남기고 "삭제 실패" 안내를 띄움.
 * ============================================================
 */

(function() {
    'use strict';

    /* ------------------------------------------------------------
     * [설정] 엔드유저 발송 업체 목록 (v1.4.0)
     * 여기 적힌 회원번호의 입고 라벨에는 "END USER" 워터마크가 찍힙니다.
     * 업체를 추가할 때는 '회원번호': '업체명', 형식으로 한 줄 추가하면 됩니다.
     * ------------------------------------------------------------ */
    const END_USER_COMPANIES = {
        '1005': 'MAIDO',          // 마이도
        '1008': 'TOKYOSTORE',     // 도쿄상점
        '1032': 'COUNTRY HOUSE',  // 컨츄리하우스
        '1240': 'cherry tree',    // 체리트리 (v1.4.2 추가)
        '1041': 'KIM ILJI',       // 김일지
        '1320': 'TOKYO MONKEY',   // 도쿄몽키
        '1532': 'CAPTAINARCADE',  // 캡틴오락실
        '1783': 'bonbon shop',    // 봉봉쇼퍼
        '2246': 'COCO TOKYO',     // 코코도쿄스타일
    };
    function getEndUserCompanyName(userNo) {
        const key = String(userNo || '').replace(/[^0-9]/g, '');
        return END_USER_COMPANIES[key] || '';
    }

    /* ------------------------------------------------------------
     * [블록 1] A-1-13 마스터 로직
     * - LH(출고번호) 매칭 DB 동기화, 로케이션 실시간 동기화,
     *   커스텀 라벨(55mm x 45mm) 생성 + QR 자체 삽입 + 인쇄,
     *   운송장 하이픈 포맷(라벨 생성용, 화면표시용과는 별개)
     * ------------------------------------------------------------ */
    (function masterPatch() {
        let shippingDatabase = [];
        let realtimeEmptyLocations = [];
        let isLocationSyncing = false;
        let selectedLocList = [];
        let isStoreModalScanning = false;
        let isKeyDownCaptureBound = false;
        let allPagesCache = [];
        let isAllPagesCaching = false;
        let shippingSyncPromise = null;

        if (window.location.href.indexOf('/admin/print/locationlabel/') !== -1 || window.location.pathname.includes('locationlabel')) {
            window.print = function() {
                console.log("[Tampermonkey] 원본 라벨의 프린터 호출 가동을 차단했습니다.");
                return false;
            };
            window.stop();
            try { window.close(); } catch(e) {}
            document.addEventListener("DOMContentLoaded", function() {
                document.documentElement.innerHTML = '<body style="background:#fff; font-family:sans-serif;"><h3 style="text-align:center; margin-top:20%; color:#666;">커스텀 가로 라벨 변환 완료 (원본 제어 성공)</h3></body>';
                try { window.close(); } catch(e) {}
                const killTimer = setInterval(() => {
                    try { window.close(); if (window.closed) clearInterval(killTimer); } catch(e) {}
                }, 10);
                setTimeout(() => { clearInterval(killTimer); }, 400);
            });
            return;
        }

        async function isDeliveryFullyEntered(lhNo, trackingNo) {
            if (!lhNo) return false;
            try {
                if (!shippingDatabase || shippingDatabase.length === 0) return true;
                const cleanLH = cleanStr(lhNo);
                const matches = shippingDatabase.filter(item => cleanStr(item.delivery_no) === cleanLH);
                if (matches.length === 0) return true;
                const allTrackings = matches[0].all_trackings || [];
                if (allTrackings.length <= 1) return true;
                return true;
            } catch (e) {
                console.error("[Tampermonkey] isDeliveryFullyEntered 검증 세이프가드 통과:", e);
                return true;
            }
        }

        function initShippingSync() {
            console.log("[Tampermonkey] 세션 우회형 출고 매칭 DB 동기화 엔진 가동...");
            return new Promise(async (resolve, reject) => {
                try {
                    const [html1, html2] = await Promise.all([
                        fetch(window.location.origin + '/admin/shipping/packing?pagesize=1000&s_status=1&country=').then(r => r.text()).catch(() => ""),
                        fetch(window.location.origin + '/admin/shipping/packing?pagesize=1000&s_status=2&country=').then(r => r.text()).catch(() => "")
                    ]);
                    let tempDb = [];
                    const parser = new DOMParser();
                    [html1, html2].forEach(html => {
                        if (!html) return;
                        const doc = parser.parseFromString(html, 'text/html');
                        const rows = doc.querySelectorAll('#packingListTbody tr');
                        rows.forEach(row => {
                            const chk = row.querySelector('.sub_checkbox');
                            let trackingNos = [];
                            const packingId = chk ? chk.getAttribute('data-id') : "";
                            const packingType = chk ? chk.getAttribute('data-type') : "delivery";
                            if (chk) {
                                let trackingNoAttr = String(chk.getAttribute('data-trackingno') || '').trim();
                                if (trackingNoAttr) {
                                    trackingNoAttr.split(/[\s,]+/).forEach(t => { if (t.trim()) trackingNos.push(t.trim()); });
                                }
                            }
                            const trackingLinks = row.querySelectorAll('.show_tracking_page');
                            trackingLinks.forEach(link => {
                                const txt = link.innerText.trim();
                                if (txt && !trackingNos.includes(txt)) trackingNos.push(txt);
                            });
                            const uniqueTrackingsInRow = [...new Set(trackingNos)];
                            let deliveryNo = "";
                            const cells = row.querySelectorAll('td');
                            for (let cell of cells) {
                                const text = cell.innerText || "";
                                const matchLH = text.match(/(LH|LS|OH)\d+/i);
                                if (matchLH) { deliveryNo = matchLH[0].toUpperCase(); break; }
                            }
                            let userId = "";
                            let recipient = "";
                            const userLink = row.querySelector('.show-tooltip');
                            if (userLink) {
                                const userText = userLink.innerText.trim();
                                const match = userText.match(/\d+/);
                                if (match) userId = match[0];
                                // [v1.5.5] 같은 칸의 두 번째 줄 = 수취인명 (분리발송 라벨 표시용)
                                const userCell = userLink.closest('td');
                                if (userCell) {
                                    const lines = (userCell.innerText || '').split('\n').map(l => l.trim()).filter(Boolean);
                                    recipient = lines.find(l => l !== userText) || '';
                                }
                            }
                            if (deliveryNo && uniqueTrackingsInRow.length > 0) {
                                uniqueTrackingsInRow.forEach(tNo => {
                                    tempDb.push({ id: packingId, type: packingType, tracking_no: tNo, delivery_no: deliveryNo, user_id: userId, all_trackings: uniqueTrackingsInRow, recipient: recipient });
                                });
                            }
                        });
                    });
                    // [v1.3.3] 같은 출고번호에 묶인 트래킹을 목록 전체에서 합쳐서 셈 (합배송 판정용)
                    const trackingsByLH = {};
                    tempDb.forEach(item => {
                        const key = cleanStr(item.delivery_no);
                        if (!trackingsByLH[key]) trackingsByLH[key] = new Set();
                        (item.all_trackings || []).concat(item.tracking_no).forEach(t => {
                            const c = cleanStr(t);
                            if (c) trackingsByLH[key].add(c);
                        });
                    });
                    tempDb.forEach(item => {
                        item.all_trackings = [...trackingsByLH[cleanStr(item.delivery_no)]];
                    });
                    shippingDatabase = tempDb;
                    console.log("[Tampermonkey] 우회 매칭 DB 수립 성공! 활성화 데이터 수:", shippingDatabase.length);
                    resolve();
                } catch (e) {
                    console.error("[Tampermonkey] 출고 명세서 수집 중 에러:", e);
                    resolve();
                }
            });
        }

        function getTodayDate() {
            const now = new Date();
            return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
        }
        function cleanStr(str) { return String(str || '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase().trim(); }
        function getCsrfToken() {
            const meta = document.querySelector('meta[name="csrf-token"]');
            return meta ? meta.getAttribute('content') : '';
        }
        function formatTextWithHyphenForLabel(cleanText, companyId) {
            let id = parseInt(companyId);
            let clean = String(cleanText || '').replace(/[^A-Za-z0-9]/g, '');
            if (id >= 1 && id <= 3) {
                if (clean.length <= 4) return clean;
                if (clean.length <= 8) return clean.replace(/^([A-Za-z0-9]{4})([A-Za-z0-9]{1,4})/, '$1-$2');
                return clean.replace(/^([A-Za-z0-9]{4})([A-Za-z0-9]{4})([A-Za-z0-9]{1,12})/, '$1-$2-$3');
            } else if (id === 4 || id === 5) {
                if (clean.length <= 3) return clean;
                if (clean.length <= 6) return clean.replace(/^([A-Za-z0-9]{3})([A-Za-z0-9]{1,3})/, '$1-$2');
                return clean.replace(/^([A-Za-z0-9]{3})([A-Za-z0-9]{3})([A-Za-z0-9]{1,12})/, '$1-$2-$3');
            }
            return cleanText;
        }
        function hasShouhinda(trackingNo, record) {
            try {
                const cleanT = cleanStr(trackingNo);
                if (!cleanT) return false;
                const pageRows = Array.from(document.querySelectorAll('table tbody tr'));
                for (let row of pageRows) {
                    const tLink = row.querySelector('.show_tracking_page');
                    if (tLink && cleanStr(tLink.innerText) === cleanT) {
                        const memoText = row.cells[9]?.innerText || "";
                        if (memoText.includes("商品代")) return true;
                    }
                }
                if (record) {
                    const recordMemo = record.memo || record.remark || record.comment || record.content || record.note || "";
                    if (String(recordMemo).includes("商品代")) return true;
                }
                if (allPagesCache && allPagesCache.length > 0) {
                    const cached = allPagesCache.find(item => cleanStr(item.no) === cleanT);
                    if (cached && String(cached.memo || "").includes("商品代")) return true;
                }
                return false;
            } catch (e) { return false; }
        }
        function getMatchedLHNumber(trackingNo) {
            if (!shippingDatabase || shippingDatabase.length === 0) return '';
            const cleanT = cleanStr(trackingNo);
            const matchedItems = shippingDatabase.filter(item => cleanStr(item.tracking_no) === cleanT);
            if (matchedItems.length === 0) return '';
            // [v1.3.3] 이 트래킹이 속한 출고번호 중 하나라도 트래킹이 2개 이상(합배송)이면 출고번호를 비움
            const isCombined = matchedItems.some(item => (item.all_trackings || []).length > 1);
            const lhSet = [...new Set(matchedItems.map(item => item.delivery_no))];
            if (isCombined || lhSet.length > 1) {
                console.log('[Tampermonkey] 합배송 건 → 라벨에 출고번호 미표시:', trackingNo, lhSet, matchedItems[0].all_trackings);
                return '';
            }
            return matchedItems[0].delivery_no || '';
        }
        /* [v1.4.3] 포장목록 행에는 첫 상품의 트래킹 1개만 보여서, 상품이 여러 트래킹으로 나뉜 합배송을
         * 단독 출고로 오판했음 (예: LH284528278 — 행에는 1개, 실제로는 트래킹 4개).
         * 출고건 상세(ajax_get_packing)의 상품별 트래킹을 모두 모아서, 2개 이상이면 출고번호를 비움.
         * 상세 조회에 실패하면 잘못된 출고번호가 찍히지 않도록 안전하게 비움. */
        const packingDetailCache = {};
        async function fetchPackingTrackings(type, id) {
            const key = type + ':' + id;
            if (packingDetailCache[key]) return packingDetailCache[key];
            const res = await fetch(window.location.origin + '/admin/shipping/ajax_get_packing', {
                method: 'POST',
                headers: {
                    'X-CSRF-TOKEN': getCsrfToken(),
                    'X-Requested-With': 'XMLHttpRequest',
                    'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8'
                },
                body: 'type=' + encodeURIComponent(type || 'delivery') + '&id=' + encodeURIComponent(id)
            });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const json = await res.json();
            const packing = (json && json.packing) || {};
            const set = new Set();
            (packing.order_form_delivery_details || []).forEach(d => {
                const c = cleanStr(d && d.tracking_no);
                if (c) set.add(c);
            });
            const list = [...set];
            packingDetailCache[key] = list;
            return list;
        }
        async function getMatchedLHNumberChecked(trackingNo) {
            const lh = getMatchedLHNumber(trackingNo);
            if (!lh) return '';
            const cleanT = cleanStr(trackingNo);
            const item = shippingDatabase.find(it => cleanStr(it.tracking_no) === cleanT && it.id);
            if (!item) return lh;
            try {
                const trackings = await fetchPackingTrackings(item.type, item.id);
                if (trackings.length > 1) {
                    console.log('[Tampermonkey] 합배송(상세 기준) → 라벨에 출고번호 미표시:', trackingNo, lh, trackings);
                    return '';
                }
                return lh;
            } catch (e) {
                console.error('[Tampermonkey] 출고 상세 조회 실패 → 안전하게 출고번호 미표시:', trackingNo, lh, e);
                return '';
            }
        }
        /* [v1.5.5] 엔드유저 분리발송 판정
         * 트래킹 1개에 출고번호가 2개 이상 걸려 있고, 각 출고번호가 이 트래킹 1개로만 이루어져 있으면
         * [{ lh, recipient }, ...] 를 돌려줌. 조건이 하나라도 안 맞으면 null (= 기존처럼 출고번호 비움). */
        async function getSplitDeliveryNos(trackingNo, userNo) {
            if (!getEndUserCompanyName(userNo)) return null;
            if (!shippingDatabase || shippingDatabase.length === 0) return null;
            const cleanT = cleanStr(trackingNo);
            const cleanUser = String(userNo || '').replace(/[^0-9]/g, '');
            const matched = shippingDatabase.filter(item => cleanStr(item.tracking_no) === cleanT);
            const byLH = {};
            matched.forEach(item => { if (!byLH[item.delivery_no]) byLH[item.delivery_no] = item; });
            const items = Object.values(byLH);
            if (items.length < 2) return null;
            // 다른 회원 출고건이 섞여 있으면 안전하게 제외
            if (items.some(it => it.user_id && cleanUser && it.user_id !== cleanUser)) return null;
            // 목록 기준 합배송(다른 트래킹과 묶임)이 하나라도 있으면 제외
            if (items.some(it => (it.all_trackings || []).length > 1)) return null;
            try {
                for (const it of items) {
                    if (!it.id) return null;
                    const trackings = await fetchPackingTrackings(it.type, it.id);
                    if (trackings.length > 1 || (trackings.length === 1 && trackings[0] !== cleanT)) return null;
                }
            } catch (e) {
                console.error('[Tampermonkey] 분리발송 상세 조회 실패 → 출고번호 미표시:', trackingNo, e);
                return null;
            }
            const result = items
                .map(it => ({ lh: it.delivery_no, recipient: it.recipient || '' }))
                .sort((a, b) => a.lh.localeCompare(b.lh));
            console.log('[Tampermonkey] 엔드유저 분리발송 → 출고번호별 라벨 출력:', trackingNo, result);
            return result;
        }
        function DB_Sync_Test(str) { return str && str !== "undefined" && str !== "null" && str.length > 2; }

        /* [v1.1.0 추가] 화면에서 고른 로케이션을 실제로 서버에 반영하는 API 호출
         * 개발자도구로 확인한 실제 요청: POST /admin/store/change-trackingno-location
         * payload: location_trackingno_id (트래킹 DB row id, = record.id), location (새 로케이션 값)
         * 응답: { status: "success", tracking_no, msg, print_url } */
        function updateTrackingLocation(locationTrackingnoId, newLocation) {
            return new Promise((resolve) => {
                if (!locationTrackingnoId || !newLocation) { resolve(false); return; }
                $.ajax({
                    type: 'POST',
                    url: window.location.origin + '/admin/store/change-trackingno-location',
                    data: { location_trackingno_id: locationTrackingnoId, location: newLocation },
                    dataType: 'json',
                    headers: { 'X-CSRF-TOKEN': getCsrfToken() }
                }).done(function(json) {
                    if (json && json.status === 'success') {
                        resolve(true);
                    } else {
                        console.error('[Tampermonkey] 로케이션 변경 실패 응답:', json);
                        resolve(false);
                    }
                }).fail(function(xhr) {
                    console.error('[Tampermonkey] 로케이션 변경 API 통신 오류:', xhr);
                    resolve(false);
                });
            });
        }

        function escapeLabelText(t) {
            return String(t || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        }
        function generateCustomLabelHTML(labels, trackingNo) {
            let labelsHTML = '';
            let qrScripts = '';
            labels.forEach((label, i) => {
                const lh = String(label.deliveryNoRaw || "").trim();
                const isOcean = /OH/i.test(lh);
                const finalLocationToPrint = label.location || 'N/A';
                const trNo = label.trackingNo || trackingNo || "";
                const isShouhinda = lh === "商品代";
                const lhText = lh || '미출고 / 일반입고';
                const lhStyle = (lh && !isShouhinda) ? '' : 'font-size: 20px !important; font-weight: 900 !important; white-space: nowrap !important; letter-spacing: -0.5px !important; word-break: keep-all !important; display: inline-block !important; text-align: center !important; width: 100% !important;';
                const lhGroupStyle = (lh && !isShouhinda) ? '' : 'width: 100% !important; text-align: center !important; justify-content: center !important; align-items: center !important; max-width: 100% !important;';
                // [v1.4.1] 출고번호(LH/LS/OH)가 찍히는 라벨은 END USER 표시 생략 (미출고/일반입고·商品代 일 때만 표시)
                const hasDeliveryNo = !!lh && !isShouhinda;
                const endUserName = hasDeliveryNo ? '' : getEndUserCompanyName(label.userNo);
                const endUserMark = endUserName
                    ? `<div class="eu-mark"><div class="eu-mark-inner"><span class="eu-text">END USER</span></div></div>`
                    : '';
                labelsHTML += `
                    <div class="page">
                        <div class="container${endUserName ? ' is-enduser' : ''}">
                            ${endUserMark}
                            <div class="header-sec">
                                <div class="lh-info-group" style="${lhGroupStyle}">
                                    <span class="lh-no" style="${lhStyle}">${lhText}</span>
                                    ${isOcean ? '<span class="ocean-tag">(OCEAN)</span>' : ''}
                                </div>
                                ${(lh && !isShouhinda) ? `<div id="qr_lh_${i}" class="qr-small"></div>` : ''}
                            </div>
                            <div class="loc-sec">${finalLocationToPrint}</div>
                            <div class="bottom-sec">
                                <div class="bottom-left">
                                    <div class="track-info">
                                        <div class="track-no-group">
                                            <span class="track-main">${trNo.length > 4 ? trNo.slice(0, -4) : ''}</span>
                                            <span class="track-bold">${trNo.slice(-4)}</span>
                                        </div>
                                        <span class="box-num">(${label.boxIndex || (i + 1) + '/' + labels.length})</span>${endUserName ? `<span class="eu-name">${endUserName}</span>` : ''}
                                    </div>
                                    ${label.splitInfo ? `<div class="split-info"><span class="split-tag">${label.splitInfo}</span>${label.recipient ? `<span class="split-name">${escapeLabelText(label.recipient)}</span>` : ''}</div>` : ''}
                                    <div class="footer-info" style="margin-top: ${label.splitInfo ? '0' : '1mm'};">
                                        <span style="font-size: ${label.splitInfo ? '14px' : '18px'}; font-weight: 900; color: #000; display: block; line-height: 1;">ID: ${label.userNo}</span>
                                    </div>
                                </div>
                                <div class="bottom-right">
                                    <div id="qr_tr_${i}" class="qr-big"></div>
                                    <div class="date-info" style="font-size: 11px; font-weight: 500; color: #666; margin-top: 1px; white-space: nowrap;">(${label.stockDate})</div>
                                </div>
                            </div>
                        </div>
                    </div>`;
                if (lh && lh !== "undefined" && DB_Sync_Test(lh) && !isShouhinda) {
                    qrScripts += 'try { new QRCode(document.getElementById("qr_lh_' + i + '"), { text: "' + lh + '", width: 45, height: 45, correctLevel: 1 }); } catch(e){} ';
                }
                if (trNo) {
                    qrScripts += 'try { new QRCode(document.getElementById("qr_tr_' + i + '"), { text: "' + trNo + '", width: 45, height: 45, correctLevel: 1 }); } catch(e){} ';
                }
            });
            return `
                <!DOCTYPE html>
                <html lang="ko">
                <head>
                    <meta charset="UTF-8">
                    <title>라벨 일괄 인쇄</title>
                    <script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"></script>
                    <style>
                        body { margin: 0; padding: 0; font-family: "Malgun Gothic", sans-serif; background: #fff; }
                        .page { page-break-after: always; width: 100%; display: flex; flex-direction: column; align-items: center; padding: 1mm 0; }
                        .container { width: 55mm; height: 45mm; border: 1.5px solid #000; box-sizing: border-box; display: flex; flex-direction: column; justify-content: space-between; position: relative; overflow: hidden; background-color: #fff; }
                        .header-sec { height: 14mm; display: flex; align-items: center; justify-content: space-between; padding: 0 2mm; border-bottom: 1.5px solid #000; position: relative; box-sizing: border-box; }
                        .lh-info-group { display: flex; flex-direction: column; justify-content: center; text-align: left; max-width: 38mm; white-space: nowrap !important; }
                        .lh-no { font-size: 18px; font-weight: 900; letter-spacing: -0.3px; line-height: 1.1; word-break: break-all; color: #000; }
                        .ocean-tag { font-size: 8px; font-weight: 900; color: #1f2937; margin-top: 1px; font-family: "Arial Black", sans-serif; }
                        .qr-small { width: 12mm; height: 12mm; display: flex; align-items: center; justify-content: center; background: #fff; }
                        .loc-sec { height: 8mm; background: #f1f3f5; border-bottom: 1.5px solid #000; display: flex; align-items: center; justify-content: center; font-size: 22px; font-weight: 900; box-sizing: border-box; text-align: center; }
                        .bottom-sec { height: 23mm; display: flex; justify-content: space-between; padding: 1mm 2mm; box-sizing: border-box; }
                        .bottom-left { display: flex; flex-direction: column; justify-content: space-between; height: 100%; max-width: 36mm; text-align: left; }
                        .track-no-group { display: flex; align-items: baseline; justify-content: flex-start; }
                        .track-main { font-size: 14px; font-weight: bold; color: #333; }
                        .track-bold { font-size: 23px; font-weight: 900; text-decoration: underline; margin: 0 3px; }
                        .box-num { font-size: 16px; color: blue; font-weight: bold; }
                        .bottom-right { display: flex; flex-direction: column; justify-content: space-between; align-items: center; width: 14mm; height: 100%; }
                        .qr-big { width: 12mm; height: 12mm; display: flex; align-items: center; justify-content: center; background: #fff; }
                        /* [v1.4.0] END USER 워터마크 — 흑백 프린터용 테두리 글씨, 내용 뒤에 깔림 */
                        .eu-mark { position: absolute; inset: 0; z-index: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; }
                        .eu-mark-inner { transform: translateX(-3mm) rotate(-18deg); line-height: 1; }
                        .eu-text { font-family: "Arial Black", "Arial", sans-serif; font-size: 7.5mm; font-weight: 900; white-space: nowrap; color: transparent; -webkit-text-stroke: 0.22mm #000; letter-spacing: 0.3mm; }
                        .eu-name { font-size: 9px; letter-spacing: -0.2px; font-weight: 900; color: #fff; background: #000; padding: 1px 3px; margin-left: 3px; border-radius: 2px; vertical-align: 2px; white-space: nowrap; }
                        /* [v1.5.5] 분리발송 라벨 — 분리 순번 + 수취인명 */
                        .split-info { display: flex; align-items: center; gap: 2px; max-width: 36mm; overflow: hidden; white-space: nowrap; line-height: 1.1; }
                        .split-tag { font-size: 10px; font-weight: 900; color: #fff; background: #000; padding: 1px 3px; border-radius: 2px; flex-shrink: 0; }
                        .split-name { font-size: 12px; font-weight: 900; color: #000; overflow: hidden; text-overflow: ellipsis; }
                        .container > .header-sec, .container > .loc-sec, .container > .bottom-sec { position: relative; z-index: 1; }
                        .is-enduser .loc-sec { background: transparent; }
                        .is-enduser .qr-small, .is-enduser .qr-big { position: relative; z-index: 2; }
                        @media print { .no-print { display: none; } .page { padding: 0; } * { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
                    </style>
                </head>
                <body>
                    <div class="no-print" style="text-align:center;margin:10px;"><button onclick="window.print()" style="padding:10px 30px; font-weight:bold; cursor:pointer;">인쇄하기</button></div>
                    ${labelsHTML}
                    <script>
                        /* [v1.5.4] 인쇄가 끝나면(인쇄/취소 모두) 이 창을 자동으로 닫고 입고창으로 포커스를 돌려줌 */
                        var __closing = false;
                        function closeLabelWindow() {
                            if (__closing) return;
                            __closing = true;
                            setTimeout(function() {
                                try { if (window.opener && !window.opener.closed) window.opener.focus(); } catch(e) {}
                                try { window.close(); } catch(e) {}
                            }, 300);
                        }
                        window.onafterprint = closeLabelWindow;
                        window.onload = function() {
                            ${qrScripts}
                            setTimeout(function() { window.print(); closeLabelWindow(); }, 400);
                        };
                    </script>
                </body>
                </html>`;
        }

        function addRowToModalTable(record, finalLoc) {
            let rowCount = $("#scan-tbody tr").length + 1;
            const companyId = $('#modal_delivery_company').val() || '';
            const formattedTracking = formatTextWithHyphenForLabel(record.tracking_no, companyId);
            let tr = $('<tr>')
                .attr('data-trackingno', record.tracking_no)
                .data('trackingno', record.tracking_no)
                .append(`
                    <td>${rowCount}</td>
                    <td>${record.user_name || '-'}</td>
                    <td>${record.stock_date || getTodayDate()}</td>
                    <td>${record.stock_end_date || '-'}</td>
                    <td>${formattedTracking}</td>
                    <td>1</td>
                    <td style="font-weight:bold; color:#28a745;">${finalLoc}</td>
                    <td>${record.delivery_company || '-'}</td>
                    <td><button class="btn btn-danger btn-sm btn-delete btn-delete-temp-${record.id}" data-id="${record.id}"><i class="fa fa-trash"></i></button></td>
                `);
            $("#scan-tbody").append(tr);
        }

        function bindCustomDeleteHandler() {
            const scanTbody = $('#scan-tbody');
            if (!scanTbody.length) return;
            scanTbody.off('click', '.btn-delete');
            scanTbody.on('click', '.btn-delete', function(e) {
                e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
                const $btn = $(this);
                const id = $btn.attr('data-id') || $btn.data('id');
                if (!id) return;
                // [v1.4.4] 2026-11-09 사이트 업데이트 후 서버가 id와 함께 tracking_no도 필수로 요구함
                //          (없으면 422 오류 → 삭제 실패). 줄에 저장된 트래킹번호를 같이 보냄.
                const $tr = $btn.closest('tr');
                let trackingNo = $tr.data('trackingno') || $tr.attr('data-trackingno') || '';
                if (!trackingNo) trackingNo = ($tr.find('td').eq(4).text() || '').replace(/[^A-Za-z0-9]/g, '');
                if (!trackingNo) { alert('삭제 실패: 이 줄의 Tracking No.를 찾지 못했습니다. 화면을 새로고침한 뒤 다시 시도하세요.'); return; }
                if (!confirm('削除しますか？')) return;
                const csrfToken = getCsrfToken();
                $.ajax({
                    type: 'POST', url: window.location.origin + '/admin/store/ajax_delete_trackingno',
                    data: { id: id, tracking_no: String(trackingNo), _token: csrfToken }, dataType: 'json',
                    headers: { 'X-CSRF-TOKEN': csrfToken }
                }).done(function(json) {
                    if (json && (!json.error_msg || json.error_msg === "")) {
                        $tr.remove();
                        initLocationTrackingSync();
                    } else { alert((json && json.error_msg) || "삭제 실패"); }
                }).fail(function(jqXHR) {
                    // [v1.3.2] 서버 삭제가 실패했는데 화면 줄만 지우면 "지워진 줄 알았는데 데이터는 남아 있는"
                    // 상태가 되므로, 줄은 그대로 두고 알립니다.
                    // [v1.4.4] 원인 파악이 쉽도록 서버가 돌려준 상태코드·메시지를 함께 표시.
                    const status = jqXHR && jqXHR.status;
                    let detail = '';
                    try {
                        const j = jqXHR.responseJSON || JSON.parse(jqXHR.responseText || '{}');
                        if (j.errors) detail = Object.values(j.errors).flat().join(' / ');
                        else if (j.message) detail = j.message;
                    } catch (_) {}
                    let msg;
                    if (!status) msg = '서버와 통신하지 못했습니다 (인터넷 연결 확인).';
                    else if (status === 419) msg = '로그인 세션이 만료되었습니다. 화면을 새로고침(F5)한 뒤 다시 시도하세요.';
                    else msg = `서버 오류 (${status})` + (detail ? `: ${detail}` : '');
                    alert('삭제 실패: ' + msg + '\n입고 데이터는 아직 남아 있습니다.');
                });
            });
        }

        function injectLocationUIIntoStoreModal() {
            if ($('#custom_loc_integration_area').length) return;
            const uiHtml = `
                <div id="custom_loc_integration_area" class="col-lg-12 mb-3 mt-2">
                    <div class="location-picker-container" style="padding: 10px !important; background: #f8fbff; border: 2px solid #e1f0ff; border-radius: 12px;">
                        <div class="picker-header" style="margin-bottom: 5px !important; display: flex; justify-content: space-between; align-items: center;">
                            <span style="font-weight: bold; color: #343a40; font-size: 13px;">지정 로케이션 상태</span>
                            <button id="btn-refresh-store-locs" class="btn btn-outline-primary btn-sm" style="font-weight: 700; border-radius: 8px; padding: 2px 10px; font-size: 11px;" type="button">🔄 업데이트</button>
                        </div>
                        <div class="d-flex align-items-center gap-2 mt-2" style="border-top:1px solid #eee; padding-top:10px;">
                            <strong style="font-size:12px; color:#495057;">선택된 대기열:</strong>
                            <div id="selected_queue_area" style="display:flex; gap:5px; flex-wrap:wrap;">
                                <span style="color:#aaa; font-size:11px;">선택 항목 없음</span>
                            </div>
                            <button type="button" id="btn_reset_all" class="btn btn-link btn-xs ms-auto" style="color:#dc3545; font-weight:bold; font-size:11px; padding: 0; text-decoration:none;">[초기화]</button>
                        </div>
                        <div class="d-flex gap-2 align-items-center mt-2" style="border-top:1px solid #eee; padding-top:10px;">
                            <button id="btn_c62_fixed_modal" class="btn btn-success btn-sm flex-fill" style="font-weight: bold; font-size: 12px;" type="button">서류 (0)</button>
                            <button id="btn_size60_modal" class="btn btn-primary btn-sm flex-fill" style="font-weight: bold; font-size: 12px;" type="button">60사이즈 (0)</button>
                            <button id="btn_large_modal" class="btn btn-warning btn-sm flex-fill" style="font-weight: bold; font-size: 12px;" type="button">대형 (0)</button>
                            <button id="btn_msd_modal" class="btn btn-info btn-sm flex-fill" style="font-weight: bold; font-size: 12px;" type="button">MSD (0)</button>
                        </div>
                        <div id="dynamic-loc-picker-section" style="display:none;"></div>
                    </div>
                </div>
            `;
            $('#modal-input-area').prepend(uiHtml);
            $('#btn-refresh-store-locs').on('click', function() { initLocationTrackingSync(true); });
            $('#btn_reset_all').on('click', resetAllSelectionStore);
            renderDynamicLocationPickerStore();
            initLocationTrackingSync();
        }

        function renderMsdList() {
            const $targetSection = $('#dynamic-loc-picker-section');
            if (!$targetSection.length) return;
            $targetSection.empty();
            let msdPool = [];
            realtimeEmptyLocations.forEach(loc => {
                if (selectedLocList.includes(loc)) return;
                if (loc.startsWith('MSD')) msdPool.push(loc);
            });
            if (msdPool.length === 0) {
                $targetSection.html('<div style="padding: 10px; color: #dc3545; font-size: 12px; font-weight: bold; text-align: center;">사용 가능한 MSD 로케이션이 없습니다.</div>');
                return;
            }
            let msdHtml = `<div style="margin-top: 12px; padding: 12px; background: #e3f2fd; border: 1.5px solid #90caf9; border-radius: 10px;">
                <div style="font-weight: bold; font-size: 12px; color: #0d47a1; margin-bottom: 8px;">📌 MSD 빈 로케이션 목록 (클릭 지정)</div>
                <div style="display: flex; flex-wrap: wrap; gap: 6px; max-height: 150px; overflow-y: auto;">`;
            msdPool.forEach(loc => {
                msdHtml += `<button type="button" class="btn btn-outline-info btn-xs btn-msd-select-item" data-loc="${loc}" style="padding: 4px 10px; font-size: 11px; font-weight: bold; margin: 2px 0;">${loc}</button>`;
            });
            msdHtml += `</div></div>`;
            $targetSection.html(msdHtml);
            $targetSection.off('click', '.btn-msd-select-item').on('click', '.btn-msd-select-item', function(e) {
                e.preventDefault(); e.stopPropagation();
                const clickedLoc = $(this).data('loc');
                const boxCount = parseInt($('input[name="quantity"]').val()) || 1;
                if (selectedLocList.length >= boxCount) { alert("이미 지정이 완료되었습니다."); return; }
                selectedLocList.push(clickedLoc);
                renderQueueUIStore();
                renderDynamicLocationPickerStore();
                $('#scan_tracking_no').focus();
            });
        }

        function renderDynamicLocationPickerStore() {
            let c62Pool = [], size60Pool = [], largePool = [], msdPool = [];
            realtimeEmptyLocations.forEach(loc => {
                if (selectedLocList.includes(loc)) return;
                const parts = loc.split('-');
                const zonePrefix = parts[0];
                const floor = parts[1];
                if (zonePrefix === 'C6' && floor === '2') c62Pool.push(loc);
                if (['C4', 'C5', 'C6'].includes(zonePrefix) && !(zonePrefix === 'C6' && ['2', '4'].includes(floor))) size60Pool.push(loc);
                if (['F4', 'F5', 'F6'].includes(zonePrefix)) largePool.push(loc);
                if (zonePrefix === 'MSD') msdPool.push(loc);
            });
            $('#btn_c62_fixed_modal').text(`서류 (${c62Pool.length})`);
            $('#btn_size60_modal').text(`60사이즈 (${size60Pool.length})`);
            $('#btn_large_modal').text(`대형 (${largePool.length})`);
            $('#btn_msd_modal').text(`MSD (${msdPool.length})`);
        }

        function pickRandomStore(pool, poolName) {
            if (!pool || pool.length === 0) { alert(`${poolName}에 빈 자리가 없습니다.`); return; }
            const boxCount = parseInt($('input[name="quantity"]').val()) || 1;
            const remainingNeeded = boxCount - selectedLocList.length;
            if (remainingNeeded <= 0) { alert("이미 지정이 완료되었습니다."); return; }
            let localPool = pool.filter(l => !selectedLocList.includes(l));
            for (let i = 0; i < remainingNeeded; i++) {
                if (localPool.length === 0) break;
                const randIdx = Math.floor(Math.random() * localPool.length);
                selectedLocList.push(localPool.splice(randIdx, 1)[0]);
            }
            renderQueueUIStore();
            renderDynamicLocationPickerStore();
        }

        function renderQueueUIStore() {
            const area = $('#selected_queue_area').empty();
            selectedLocList.forEach((loc, i) => {
                area.append(`<span style="padding:2px 8px; background:#28a745; color:#fff; border-radius:4px; font-size:11px; font-weight:bold;">${i+1}번: ${loc}</span>`);
            });
            if (selectedLocList.length === 0) area.append('<span style="color:#aaa; font-size:11px;">선택 항목 없음</span>');
        }

        function resetAllSelectionStore() {
            selectedLocList = [];
            renderQueueUIStore();
            $('#dynamic-loc-picker-section').hide().empty();
            initLocationTrackingSync();
        }

        async function initLocationTrackingSync(force = false) {
            renderDynamicLocationPickerStore();
            if (!force && isLocationSyncing) return;
            isLocationSyncing = true;
            const targetUrl = window.location.origin + '/admin/store/location-tracking?pagesize=1000';
            try {
                const response = await fetch(targetUrl);
                const html = await response.text();
                const parser = new DOMParser();
                const doc = parser.parseFromString(html, 'text/html');
                const rows = doc.querySelectorAll('table tbody tr');
                let emptyLocs = [];
                rows.forEach(row => {
                    if (row.cells && row.cells.length >= 5) {
                        const locName = row.cells[1]?.innerText.trim().toUpperCase() || "";
                        const trackingNo = row.cells[2]?.innerText.trim() || "";
                        const statusCell = row.cells[4];
                        if (/^[A-Z][A-Z0-9]*-\d+/.test(locName)) {
                            const isTrEmpty = ["", "-", "0", "0건", "なし"].includes(trackingNo);
                            const hasCircleIcon = statusCell && (statusCell.querySelector('.fa-circle, .fa-regular, i') !== null);
                            if (isTrEmpty && !hasCircleIcon) emptyLocs.push(locName);
                        }
                    }
                });
                realtimeEmptyLocations = emptyLocs;
                renderDynamicLocationPickerStore();
            } catch (err) {
                console.error("로케이션 동기화 에러:", err);
            } finally {
                isLocationSyncing = false;
            }
        }

        // [테스트] 입고 완료 하트 팝업 - 화면 전면에 하트가 커지며 나타났다가 사라짐
        function showSuccessHeartPopup() {
            if (!document.getElementById('heart-popup-style')) {
                const style = document.createElement('style');
                style.id = 'heart-popup-style';
                style.innerHTML = `
                    @keyframes heartPopIn {
                        0%   { transform: scale(0) rotate(-15deg); opacity: 0; }
                        55%  { transform: scale(1.25) rotate(6deg); opacity: 1; }
                        75%  { transform: scale(0.95) rotate(-3deg); opacity: 1; }
                        100% { transform: scale(1.05) rotate(0deg); opacity: 1; }
                    }
                    @keyframes heartFadeOut {
                        0%   { transform: scale(1.05); opacity: 1; }
                        100% { transform: scale(1.3); opacity: 0; }
                    }
                    #heart-popup-overlay {
                        position: fixed;
                        inset: 0;
                        z-index: 2147483647;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        pointer-events: none;
                    }
                    #heart-popup-overlay .heart-shape {
                        font-size: 220px;
                        line-height: 1;
                        color: #ff4d6d;
                        filter: drop-shadow(0 6px 18px rgba(255, 77, 109, 0.55));
                        animation: heartPopIn 0.45s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
                    }
                    #heart-popup-overlay .heart-shape.fade-out {
                        animation: heartFadeOut 0.35s ease-in forwards;
                    }
                `;
                document.head.appendChild(style);
            }

            document.querySelectorAll('#heart-popup-overlay').forEach(el => el.remove());

            const overlay = document.createElement('div');
            overlay.id = 'heart-popup-overlay';
            overlay.innerHTML = '<div class="heart-shape">❤️</div>';
            document.body.appendChild(overlay);

            const heartEl = overlay.querySelector('.heart-shape');
            setTimeout(() => {
                heartEl.classList.add('fade-out');
                setTimeout(() => overlay.remove(), 400);
            }, 550);
        }

        async function executeScanSubmit($input) {
            let tracking_no = $input.val().trim();
            if (!tracking_no) return;
            const boxCount = parseInt($('input[name="quantity"]').val()) || 1;
            const delivery_company = $('#modal_delivery_company').val();
            isStoreModalScanning = true;
            if (parseInt(delivery_company) === 5) tracking_no = tracking_no.substring(0, 11);
            const requestData = {
                tracking_no: tracking_no, quantity: boxCount, delivery_company: delivery_company,
                user_id: $('#modal_search_user').val(), supplier_id: $('#modal_search_supplier').val(),
                purchase_price: $('input[name="purchase_price"]').val(),
                domestic_shipping: $('input[name="domestic_shipping"]').val(), _token: getCsrfToken()
            };
            const win = window.open('about:blank', '_blank', 'width=600,height=550');
            if (win) win.document.write("<html><body style='text-align:center;font-family:sans-serif;padding-top:20%;'><h3>라벨 데이터 구성 중...</h3></body></html>");

            $.ajax({ type: 'POST', url: window.location.origin + "/admin/store/ajax_save_trackingno", data: requestData, dataType: 'json' })
            .done(async function (json) {
                try {
                    if (json.error_msg) { alert(json.error_msg); if (win) win.close(); isStoreModalScanning = false; return; }
                    const recordsRaw = json.records || json.record;
                    if (!recordsRaw) { if (win) win.close(); $input.val('').focus(); resetAllSelectionStore(); isStoreModalScanning = false; return; }
                    let records = Array.isArray(recordsRaw) ? recordsRaw : [recordsRaw];
                    let labelsDataStack = [];
                    for (let index = 0; index < records.length; index++) {
                        const record = records[index];
                        // [v1.1.0] 화면에서 미리 골라둔 로케이션(selectedLocList)이 있으면
                        // change-trackingno-location API로 실제 위치를 변경하고, 성공한 값을 사용.
                        // 선택이 없거나 변경이 실패하면 서버가 기본 배정한 record.location을 그대로 사용.
                        const desiredLoc = selectedLocList[index];
                        let targetLoc = record.location;
                        if (desiredLoc && record.id) {
                            const changed = await updateTrackingLocation(record.id, desiredLoc);
                            if (changed) {
                                targetLoc = desiredLoc;
                            } else {
                                alert(`[로케이션 변경 실패] ${record.tracking_no || tracking_no}\n선택한 로케이션(${desiredLoc})으로 변경하지 못해, 기존 배정 로케이션(${record.location})으로 라벨이 출력됩니다.`);
                            }
                        }
                        const scanUserNo = $('#modal_search_user').val() || '1219';
                        const isShouhindaRec = hasShouhinda(tracking_no, record);
                        // [v1.5.5] 엔드유저 분리발송이면 출고번호마다 라벨 1장씩
                        const splitList = isShouhindaRec ? null : await getSplitDeliveryNos(tracking_no, scanUserNo);
                        if (splitList) {
                            splitList.forEach((sp, si) => {
                                labelsDataStack.push({
                                    location: targetLoc, userNo: scanUserNo,
                                    stockDate: getTodayDate(), trackingNo: tracking_no,
                                    boxIndex: `${index + 1}/${records.length}`, deliveryNoRaw: sp.lh,
                                    splitInfo: `분리 ${si + 1}/${splitList.length}`, recipient: sp.recipient
                                });
                            });
                        } else {
                            let lhNo = await getMatchedLHNumberChecked(tracking_no);
                            if (isShouhindaRec) lhNo = "商品代";
                            labelsDataStack.push({
                                location: targetLoc, userNo: scanUserNo,
                                stockDate: getTodayDate(), trackingNo: tracking_no,
                                boxIndex: `${index + 1}/${records.length}`, deliveryNoRaw: lhNo
                            });
                        }
                        addRowToModalTable(record, targetLoc);
                    }
                    if (labelsDataStack.length > 0 && win) {
                        const labelHtmlSource = generateCustomLabelHTML(labelsDataStack, tracking_no);
                        win.document.open(); win.document.write(labelHtmlSource); win.document.close();
                    } else if (win) { win.close(); }
                    // [테스트] 입고 완료 시 화면 전면에 하트 팝업 표시
                    showSuccessHeartPopup();
                    $input.val('').focus();
                    resetAllSelectionStore();
                    isStoreModalScanning = false;
                } catch (err) {
                    if (win) win.close();
                    alert("처리 중 오류 발생: " + err.message);
                    isStoreModalScanning = false;
                }
            }).fail(function() {
                if (win) win.close();
                alert("서버 통신 오류가 발생했습니다.");
                isStoreModalScanning = false;
            });
        }

        if (document.body) {
            shippingSyncPromise = initShippingSync();
            initLocationTrackingSync();
        } else {
            document.addEventListener('DOMContentLoaded', () => {
                shippingSyncPromise = initShippingSync();
                initLocationTrackingSync();
            });
        }

        const initJQueryBindings = () => {
            if (window.$) {
                $(document).ready(function() {
                    bindCustomDeleteHandler();
                    $('#storeModal').on('shown.bs.modal', function() {
                        injectLocationUIIntoStoreModal();
                        bindCustomDeleteHandler();
                    });
                    $(document).off('click', '#btn_c62_fixed_modal').on('click', '#btn_c62_fixed_modal', function(e) {
                        e.preventDefault();
                        let c62Pool = realtimeEmptyLocations.filter(loc => loc.startsWith('C6-2'));
                        pickRandomStore(c62Pool, "서류 전용 (C6-2층)");
                    });
                    $(document).off('click', '#btn_size60_modal').on('click', '#btn_size60_modal', function(e) {
                        e.preventDefault();
                        let size60Pool = realtimeEmptyLocations.filter(loc => ['C4', 'C5', 'C6'].some(z => loc.startsWith(z)) && !loc.startsWith('C6-2') && !loc.startsWith('C6-4'));
                        pickRandomStore(size60Pool, "60사이즈");
                    });
                    $(document).off('click', '#btn_large_modal').on('click', '#btn_large_modal', function(e) {
                        e.preventDefault();
                        let largePool = realtimeEmptyLocations.filter(loc => ['F4', 'F5', 'F6'].some(z => loc.startsWith(z)));
                        pickRandomStore(largePool, "대형 (F구역)");
                    });
                    $(document).off('click', '#btn_msd_modal').on('click', '#btn_msd_modal', function(e) {
                        e.preventDefault();
                        const $targetSection = $('#dynamic-loc-picker-section');
                        if ($targetSection.is(':visible')) { $targetSection.slideUp().empty(); }
                        else { renderMsdList(); $targetSection.slideDown(); }
                    });
                    if (!isKeyDownCaptureBound) {
                        document.addEventListener('keydown', function(event) {
                            if (event.key === "Enter") {
                                const activeModal = document.querySelector('.modal.show, .modal[style*="display: block"]');
                                if (activeModal) {
                                    const scanInput = document.getElementById('scan_tracking_no');
                                    if (scanInput && document.activeElement === scanInput) {
                                        event.preventDefault();
                                        event.stopPropagation();
                                        executeScanSubmit($(scanInput));
                                    }
                                }
                            }
                        }, true);
                        isKeyDownCaptureBound = true;
                    }
                });
            } else {
                setTimeout(initJQueryBindings, 50);
            }
        };
        /* [v1.3.0 추가] 목록의 "Print"(라벨 재출력) 버튼 처리
         * 기존에는 이 스크립트가 /admin/print/locationlabel/ 페이지를 무조건 차단하고 바로 닫아서
         * (입고 스캔 때 원본 라벨이 중복 출력되는 것을 막으려던 옛 로직) 목록에서 Print를 눌러도
         * 아무것도 인쇄되지 않았음.
         * → 목록의 Print 클릭을 가로채서, 그 행의 정보(회원번호·로케이션·운송장·입고일)로
         *   스캔 때와 똑같은 55mm x 45mm 커스텀 라벨을 새 창에 만들어 인쇄함. */
        function findHeaderIndex(table, keywords) {
            const ths = Array.from(table.querySelectorAll('thead tr:first-child th'));
            return ths.findIndex(th => {
                const t = th.innerText.replace(/\s+/g, '').toUpperCase();
                return keywords.some(k => t.includes(k));
            });
        }
        function readRowForReprint(row) {
            const table = row.closest('table');
            const tLink = row.querySelector('.show_tracking_page');
            const trackingNo = String((tLink ? tLink.innerText : '') || '').replace(/[^A-Za-z0-9]/g, '');
            const cell = (keys) => {
                const idx = findHeaderIndex(table, keys);
                return idx >= 0 && row.cells[idx] ? row.cells[idx].innerText.trim() : '';
            };
            const member = cell(['회원사명', '회원', '会員']);
            const location = cell(['LOCATION']);
            const dateText = cell(['입고일자', '入庫日', 'STOCK']);
            const stockDate = (dateText.match(/\d{4}-\d{2}-\d{2}/) || [getTodayDate()])[0];
            const userNo = (member.split(/[-\s]/)[0] || '').trim();
            return { trackingNo, location, userNo, stockDate };
        }
        document.addEventListener('click', function(e) {
            const btn = e.target.closest && e.target.closest('a, button');
            if (!btn || btn.innerText.trim().toUpperCase() !== 'PRINT') return;
            const row = btn.closest('tr');
            if (!row || !row.querySelector('.show_tracking_page')) return; // 목록 행의 Print만 처리
            if (btn.closest('.modal')) return;

            e.preventDefault();
            e.stopImmediatePropagation();

            const info = readRowForReprint(row);
            if (!info.trackingNo || !info.location) {
                alert('[라벨 재출력] 이 행에서 운송장번호/로케이션을 읽지 못했습니다. 화면을 새로고침 후 다시 시도해 주세요.');
                return;
            }
            // 팝업 차단을 피하려고 클릭 순간에 창을 먼저 연다
            const win = window.open('about:blank', '_blank', 'width=600,height=550');
            if (!win) { alert('팝업이 차단되었습니다. 브라우저 주소창 오른쪽에서 팝업을 허용해 주세요.'); return; }
            win.document.write("<html><body style='text-align:center;font-family:sans-serif;padding-top:20%;'><h3>라벨 재출력 준비 중...</h3></body></html>");
            writeReprintLabel(win, info);
        }, true);

        // [v1.5.6] 목록 Print·View 로케이션 변경 공용: 행 정보(info)로 커스텀 라벨을 만들어 win에 출력
        function writeReprintLabel(win, info) {
            const waitDb = shippingSyncPromise
                ? Promise.race([shippingSyncPromise.catch(() => {}), new Promise(r => setTimeout(r, 3000))])
                : Promise.resolve();
            waitDb.then(async () => {
                const isShouhindaRow = hasShouhinda(info.trackingNo, null);
                // [v1.5.5] 엔드유저 분리발송이면 출고번호마다 라벨 1장씩
                const splitList = isShouhindaRow ? null : await getSplitDeliveryNos(info.trackingNo, info.userNo);
                let labelList;
                if (splitList) {
                    labelList = splitList.map((sp, si) => ({
                        location: info.location, userNo: info.userNo || '-',
                        stockDate: info.stockDate, trackingNo: info.trackingNo,
                        boxIndex: '1/1', deliveryNoRaw: sp.lh,
                        splitInfo: `분리 ${si + 1}/${splitList.length}`, recipient: sp.recipient
                    }));
                } else {
                    let lhNo = await getMatchedLHNumberChecked(info.trackingNo);
                    if (isShouhindaRow) lhNo = "商品代";
                    labelList = [{
                        location: info.location, userNo: info.userNo || '-',
                        stockDate: info.stockDate, trackingNo: info.trackingNo,
                        boxIndex: '1/1', deliveryNoRaw: lhNo
                    }];
                }
                const html = generateCustomLabelHTML(labelList, info.trackingNo);
                win.document.open(); win.document.write(html); win.document.close();
                console.log('[라벨 재출력] 인쇄 창을 열었습니다:', info);
            });
        }

        /* [v1.5.6] View(세부사항) 창 "Location변경" 후 사이트가 여는 원본 라벨 창을 커스텀 라벨로 대체
         * 사이트: change-trackingno-location 성공 → window.open(print_url) (원본 라벨 페이지)
         * 원본 라벨 페이지는 이 스크립트가 바로 닫으므로 그동안 라벨이 안 나왔음.
         * → 입고 화면에서 locationlabel 주소로 여는 창은 빈 창으로 열고, 바뀐 로케이션으로 커스텀 라벨을 출력. */
        function findListRowByTracking(trackingNo) {
            const cleanT = String(trackingNo || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
            if (!cleanT) return null;
            const links = document.querySelectorAll('.show_tracking_page');
            for (const a of links) {
                if (a.closest('.modal')) continue;
                if (String(a.innerText || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase() === cleanT) return a.closest('tr');
            }
            return null;
        }
        // View 창이 닫히며 입력칸이 비워질 수 있어, 버튼을 누르는 순간의 NEW LOCATION 값을 기억해 둠
        let lastDetailNewLocation = '';
        document.addEventListener('click', function(e) {
            if (e.target.closest && e.target.closest('#change-location-btn')) {
                const el = document.getElementById('new_location');
                lastDetailNewLocation = String(el ? el.value : '').trim().toUpperCase();
            }
        }, true);
        const originalWindowOpen = window.open;
        window.open = function(url, target, features) {
            const u = String(url || '');
            if (u.indexOf('/admin/print/locationlabel/') === -1) {
                return originalWindowOpen.apply(window, arguments);
            }
            try {
                const pathPart = u.split('?')[0].split('#')[0].replace(/\/+$/, '');
                let trackingNo = decodeURIComponent(pathPart.substring(pathPart.lastIndexOf('/') + 1)).replace(/[^A-Za-z0-9]/g, '');
                const newLoc = lastDetailNewLocation || String($('#new_location').val() || '').trim().toUpperCase();
                lastDetailNewLocation = '';
                const row = findListRowByTracking(trackingNo);
                const base = row ? readRowForReprint(row) : { trackingNo, location: '', userNo: '', stockDate: getTodayDate() };
                const info = {
                    trackingNo: base.trackingNo || trackingNo,
                    location: newLoc || base.location,
                    userNo: base.userNo,
                    stockDate: base.stockDate || getTodayDate()
                };
                if (!info.trackingNo || !info.location) {
                    console.warn('[v1.5.6] 라벨 정보를 읽지 못해 원본 라벨 창을 엽니다:', u);
                    return originalWindowOpen.apply(window, arguments);
                }
                const win = originalWindowOpen.call(window, 'about:blank', '_blank', 'width=600,height=550');
                if (!win) { alert('팝업이 차단되었습니다. 브라우저 주소창 오른쪽에서 팝업을 허용해 주세요.'); return null; }
                win.document.write("<html><body style='text-align:center;font-family:sans-serif;padding-top:20%;'><h3>로케이션 변경 라벨 준비 중...</h3></body></html>");
                console.log('[v1.5.6] 로케이션 변경 라벨을 커스텀 라벨로 출력:', info);
                writeReprintLabel(win, info);
                return win;
            } catch (err) {
                console.error('[v1.5.6] 로케이션 변경 라벨 처리 오류, 원본 라벨 창으로 대체:', err);
                return originalWindowOpen.apply(window, arguments);
            }
        };

        initJQueryBindings();
    })();

    /* ------------------------------------------------------------
     * [블록 5] 송장번호 검증 (v1.5.0) — 잘못된 바코드 입고 방지
     * 입고창 스캔칸에서 Enter가 들어오면 블록 1의 입고 처리보다 먼저 검사.
     * 선택한 배송회사의 송장 형식과 맞지 않으면 입고를 막고 빨간 경고 + 경고음.
     * 같은 값을 60초 안에 한 번 더 스캔하면 확인한 것으로 보고 그대로 입고.
     *
     * 배송회사별 규칙 (2026-11-13, 실제 입고 데이터 260건으로 확인)
     *  (체크디지트 = 마지막 자리가 "나머지 자리 ÷ 7의 나머지"와 같은지)
     *  1 Yamato / 2 Sagawa / 8 ecohai / 9 yomiuri : 숫자 12자리 + 체크디지트
     *  3 Japan Post : 숫자 12자리 + 체크디지트, 또는 숫자 11자리
     *  4 Seino      : 숫자 10~11자리
     *  5 Fukuyama   : 숫자 11자리 (예외 번호가 있어 체크디지트는 검사 안 함)
     *  7 Amazon     : DA + 숫자 10자리
     *  그 외 회사   : 숫자 6~14자리 / 배송회사 미선택 : 검사 안 함
     *  사입처(도매처) 선택 시 : 문자가 섞인 값(영문 품번 등)은 검사 안 함 (v1.5.1)
     *  마스다 다이즈미 건(○○○○MDM○○○○) : 검사 안 함 (v1.5.2)
     *  Japan Post 숫자 10자리 미만 : 무조건 입고 불가, 재스캔으로도 통과 안 됨 (v1.5.3)
     * ------------------------------------------------------------ */
    (function trackingValidatorBlock() {

        const CONFIRM_WINDOW_MS = 60 * 1000; // 같은 값 재스캔 인정 시간
        const COMPANY_NAMES = {
            '1': 'Yamato', '2': 'Sagawa', '3': 'Japan Post', '4': 'Seino', '5': 'Fukuyama',
            '6': 'pickgo', '7': 'Amazon', '8': 'ecohai', '9': 'yomiuri'
        };

        /* ---------------- 검증 로직 ---------------- */
        function normalize(raw) {
            return String(raw || '')
                .replace(/[０-９Ａ-Ｚａ-ｚ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)) // 전각 → 반각
                .replace(/[\s\-‐－ー]/g, '')
                .toUpperCase();
        }
        function mod7ok(n) {
            if (!/^\d{2,}$/.test(n)) return false;
            let r = 0;
            const body = n.slice(0, -1);
            for (const ch of body) r = (r * 10 + (ch.charCodeAt(0) - 48)) % 7;
            return r === Number(n.slice(-1));
        }
        const is12Mod7 = n => /^\d{12}$/.test(n) && mod7ok(n);

        // 값만 보고 어느 택배사 송장처럼 보이는지 추정 (경고 문구용)
        function guessCarrier(v) {
            if (/^DA\d{10}$/.test(v)) return 'Amazon';
            if (is12Mod7(v)) return 'Yamato·Sagawa·Japan Post 등 (12자리)';
            return '';
        }

        /** @returns {{ok:boolean, reason?:string}} */
        function validateTracking(companyId, raw, hasSupplier) {
            const id = String(companyId || '');
            if (!id) return { ok: true };
            let v = normalize(raw);
            if (id === '5' && /^\d{12,}$/.test(v)) v = v.substring(0, 11);
            if (!v) return { ok: true };
            // [v1.5.1] 사입처(도매처)를 고른 입고는 송장 대신 영문·품번을 직접 적는 경우가 있음
            //          → 숫자만으로 된 값(송장·JAN 오스캔 가능성)만 검사하고, 문자가 섞인 값은 통과
            if (hasSupplier && !/^\d+$/.test(v)) return { ok: true };
            // [v1.5.2] 마스다 다이즈미 건: 회원번호4자리 + MDM + 숫자4자리 (예: 2937MDM1029) — 배송회사와 상관없이 통과
            if (/^\d{4}MDM\d{4}$/.test(v)) return { ok: true };
            // [v1.5.3] 우체국은 송장에 바코드가 여러 개 붙어 있음 → 숫자 10자리 미만은 무조건 입고 불가 (재스캔으로도 통과 안 됨)
            if (id === '3' && /^\d{1,9}$/.test(v)) {
                return { ok: false, hard: true, value: v,
                    reason: `Japan Post 송장번호가 아닙니다 (숫자 ${v.length}자리).\n우체국 송장에는 바코드가 여러 개 있습니다. 송장번호 바코드를 스캔하세요.` };
            }

            let ok;
            let expect;
            switch (id) {
                case '1': case '2': case '8': case '9':
                    ok = is12Mod7(v); expect = '숫자 12자리'; break;
                case '3':
                    ok = is12Mod7(v) || /^\d{11}$/.test(v); expect = '숫자 11~12자리'; break;
                case '4':
                    ok = /^\d{10,11}$/.test(v); expect = '숫자 10~11자리'; break;
                case '5':
                    ok = /^\d{11}$/.test(v); expect = '숫자 11자리'; break;
                case '7':
                    ok = /^DA\d{10}$/.test(v); expect = 'DA + 숫자 10자리'; break;
                default:
                    ok = /^\d{6,14}$/.test(v); expect = '숫자 6~14자리'; break;
            }
            if (ok) return { ok: true };

            const companyName = COMPANY_NAMES[id] || ('배송회사 ' + id);
            let reason;
            if (/^\d{13}$/.test(v) && /^4[59]/.test(v)) {
                reason = '상품 JAN코드(13자리)를 스캔한 것 같습니다.';
            } else if (/^\d{12}$/.test(v) && ['1', '2', '3', '8', '9'].includes(id)) {
                reason = '12자리지만 송장번호 규칙(체크디지트)에 맞지 않습니다.\n상품 바코드 등 다른 바코드일 수 있습니다.';
            } else {
                const g = guessCarrier(v);
                reason = g
                    ? `선택한 배송회사(${companyName})의 송장 형식이 아닙니다.\n${g} 송장으로 보입니다. 배송회사 선택을 확인하세요.`
                    : `${companyName} 송장 형식(${expect})이 아닙니다.`;
            }
            return { ok: false, reason, value: v };
        }


        /* ---------------- 화면 처리 ---------------- */
        let pendingValue = '';
        let pendingAt = 0;
        let overlayTimer = null;

        function beep() {
            try {
                const Ctx = window.AudioContext || window.webkitAudioContext;
                if (!Ctx) return;
                const ctx = new Ctx();
                [0, 0.25, 0.5].forEach(t => {
                    const o = ctx.createOscillator();
                    const g = ctx.createGain();
                    o.type = 'square';
                    o.frequency.value = 880;
                    g.gain.value = 0.15;
                    o.connect(g); g.connect(ctx.destination);
                    o.start(ctx.currentTime + t);
                    o.stop(ctx.currentTime + t + 0.18);
                });
                setTimeout(() => { try { ctx.close(); } catch (e) {} }, 1200);
            } catch (e) {}
        }

        function hideOverlay() {
            const el = document.getElementById('tm-trk-validator-overlay');
            if (el) el.remove();
            if (overlayTimer) { clearTimeout(overlayTimer); overlayTimer = null; }
        }

        function showOverlay(kind, title, body, scanned) {
            hideOverlay();
            const el = document.createElement('div');
            el.id = 'tm-trk-validator-overlay';
            const bg = kind === 'error' ? 'rgba(200,0,0,0.93)' : 'rgba(230,140,0,0.93)';
            el.style.cssText = `position:fixed;inset:0;z-index:2147483647;background:${bg};color:#fff;` +
                'display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;' +
                'font-family:sans-serif;pointer-events:none;padding:40px;';
            const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
            el.innerHTML =
                `<div style="font-size:64px;font-weight:900;margin-bottom:20px;">${esc(title)}</div>` +
                `<div style="font-size:30px;font-weight:700;background:rgba(0,0,0,0.25);padding:10px 24px;border-radius:8px;margin-bottom:24px;word-break:break-all;">${esc(scanned)}</div>` +
                `<div style="font-size:28px;line-height:1.5;white-space:pre-line;">${esc(body)}</div>`;
            document.body.appendChild(el);
            overlayTimer = setTimeout(hideOverlay, kind === 'error' ? 5000 : 1500);
        }

        function isStoreModalOpen() {
            return !!document.querySelector('.modal.show, .modal[style*="display: block"]');
        }

        // window 캡처 단계에 등록 → 01-tracking-modal(document 캡처)보다 먼저 실행됨
        window.addEventListener('keydown', function (event) {
            if (event.key !== 'Enter') return;
            const input = document.getElementById('scan_tracking_no');
            if (!input || document.activeElement !== input || !isStoreModalOpen()) return;

            const raw = String(input.value || '').trim();
            if (!raw) return;
            const sel = document.getElementById('modal_delivery_company');
            const companyId = sel ? sel.value : '';

            const supSel = document.getElementById('modal_search_supplier');
            const hasSupplier = !!(supSel && supSel.value);
            const result = validateTracking(companyId, raw, hasSupplier);
            if (result.ok) { pendingValue = ''; return; }

            const key = normalize(raw);
            if (!result.hard && pendingValue === key && Date.now() - pendingAt < CONFIRM_WINDOW_MS) {
                // 같은 값을 다시 스캔 → 확인한 것으로 보고 통과
                pendingValue = '';
                console.log('[송장검증] 재스캔 확인으로 입고 진행:', raw, result.reason);
                showOverlay('confirm', '확인 입고', '같은 값을 다시 스캔해서 그대로 입고합니다.', raw);
                return;
            }

            // 입고 차단
            event.preventDefault();
            event.stopImmediatePropagation();
            pendingValue = result.hard ? '' : key;
            pendingAt = Date.now();
            console.warn('[송장검증] 입고 차단:', raw, result.reason);
            beep();
            showOverlay('error', '⛔ 입고 중지',
                result.reason + (result.hard
                    ? '\n\n이 값은 입고할 수 없습니다.'
                    : '\n\n송장 바코드를 다시 스캔하세요.\n(이 값이 맞다면 같은 값을 한 번 더 스캔하면 입고됩니다)'), raw);
            input.value = '';
            input.focus();
        }, true);

        // 다른 키를 누르면 경고 화면 닫기
        window.addEventListener('keydown', function (e) {
            if (e.key !== 'Enter' && document.getElementById('tm-trk-validator-overlay')) hideOverlay();
        }, true);
    })();

    /* ------------------------------------------------------------
     * [블록 2] A-1-2 회원번호 고정 (특수문자 제거형)
     * - 상단에 선택된 회원 정보를 스캔 테이블 각 행에 자동 주입
     * ------------------------------------------------------------ */
    (function memberFixBlock() {
        let lastFullMember = "";

        function captureMember() {
            const display = document.querySelector('#select2-modal_search_user-container') ||
                            document.querySelector('.select2-selection__rendered');
            if (display) {
                let text = display.innerText.trim();
                if (text && !text.includes('선택') && /\d+\s*:\s*/.test(text)) {
                    text = text.replace(/[×x]/g, '').replace(/\n/g, ' ').trim();
                    lastFullMember = text;
                }
            }
        }

        function injectToRow(row) {
            if (!lastFullMember || !row || row.dataset.fixed === "true") return;
            const nameCell = row.cells[1];
            if (nameCell) {
                nameCell.innerText = lastFullMember;
                nameCell.style.cssText = "background-color: #fff9c4 !important; font-weight: bold !important; color: #000 !important; white-space: nowrap;";
                row.dataset.fixed = "true";
            }
        }

        document.addEventListener('mousedown', () => setTimeout(captureMember, 150), true);
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                captureMember();
                setTimeout(() => {
                    const rows = document.querySelectorAll('#scan-tbody tr');
                    rows.forEach(injectToRow);
                }, 200);
            }
        }, true);

        const observer = new MutationObserver((mutations) => {
            mutations.forEach(mutation => {
                mutation.addedNodes.forEach(node => {
                    if (node.nodeName === 'TR') {
                        captureMember();
                        injectToRow(node);
                        setTimeout(() => injectToRow(node), 500);
                    }
                });
            });
        });

        function init() {
            const targetTbody = document.getElementById('scan-tbody') || document.querySelector('.table tbody');
            if (targetTbody && !targetTbody.dataset.isWatchedMemberFix) {
                observer.observe(targetTbody, { childList: true });
                targetTbody.dataset.isWatchedMemberFix = "true";
            }
            captureMember();
        }
        setInterval(init, 1500);
    })();

    /* ------------------------------------------------------------
     * [블록 3] A-1-3 하이픈 구분 (화면 표시용)
     * - 스캔 테이블에 표시되는 운송장 번호에 배송사별 하이픈 포맷 적용
     * ------------------------------------------------------------ */
    (function hyphenDisplayBlock() {
        function formatTextWithHyphen(cleanText, companyId) {
            let id = parseInt(companyId);
            if (id >= 1 && id <= 3) {
                if (cleanText.length <= 4) return cleanText;
                if (cleanText.length <= 8) return cleanText.replace(/^([A-Za-z0-9]{4})([A-Za-z0-9]{1,4})/, '$1-$2');
                return cleanText.replace(/^([A-Za-z0-9]{4})([A-Za-z0-9]{4})([A-Za-z0-9]{1,12})/, '$1-$2-$3');
            } else if (id === 4 || id === 5) {
                if (cleanText.length <= 3) return cleanText;
                if (cleanText.length <= 6) return cleanText.replace(/^([A-Za-z0-9]{3})([A-Za-z0-9]{1,3})/, '$1-$2');
                return cleanText.replace(/^([A-Za-z0-9]{3})([A-Za-z0-9]{3})([A-Za-z0-9]{1,12})/, '$1-$2-$3');
            }
            return cleanText;
        }

        function processRow(tr) {
            if (tr.dataset.hyphenApplied === "true") return;
            const companySelect = document.getElementById('modal_delivery_company');
            if (!companySelect) return;
            const currentCompanyId = companySelect.value;
            const tds = tr.getElementsByTagName('td');
            if (tds.length >= 5) {
                const targetTd = tds[4];
                const originalText = targetTd.textContent.trim();
                const cleanText = originalText.replace(/[^A-Za-z0-9]/g, '');
                if (cleanText.length > 0) {
                    targetTd.textContent = formatTextWithHyphen(cleanText, currentCompanyId);
                    tr.dataset.hyphenApplied = "true";
                }
            }
        }

        function startTableObserver() {
            const tbody = document.getElementById('scan-tbody');
            if (!tbody) return;
            const existingRows = tbody.getElementsByTagName('tr');
            for (let tr of existingRows) processRow(tr);
            const tableObserver = new MutationObserver((mutations) => {
                for (let mutation of mutations) {
                    if (mutation.type === 'childList') {
                        mutation.addedNodes.forEach((node) => {
                            if (node.nodeType === Node.ELEMENT_NODE && node.tagName === 'TR') {
                                setTimeout(() => processRow(node), 50);
                            }
                        });
                    }
                }
            });
            tableObserver.observe(tbody, { childList: true });
        }

        const pageObserver = new MutationObserver((mutations, obs) => {
            const tbody = document.getElementById('scan-tbody');
            if (tbody) { startTableObserver(); obs.disconnect(); }
        });
        pageObserver.observe(document.body, { childList: true, subtree: true });
    })();

    /* ------------------------------------------------------------
     * [블록 4] A-1-12 발췌 — 입고 화면 JAN코드 강조 표시
     * - 원본 A-1-12는 포장 기능도 포함하므로, 입고 관련 부분만 발췌함
     * ------------------------------------------------------------ */
    (function janHighlightBlock() {
        const highlightJanText = (element) => {
            if (!element || element.dataset.janHighlighted === "true") return;
            const targetNode = element.querySelector('a') || element;
            const fullText = targetNode.innerText.trim();
            if (fullText.length >= 10 && /^\d+$/.test(fullText)) {
                const head = fullText.slice(0, -6);
                const tail = fullText.slice(-6);
                targetNode.innerHTML = `${head}<span style="
                    color: #d32f2f !important;
                    background-color: #ffeb3b !important;
                    font-weight: 900 !important;
                    font-size: 1.35em !important;
                    padding: 0 3px !important;
                    border-radius: 3px !important;
                    letter-spacing: 1px !important;
                    display: inline-block !important;
                    line-height: 1.1 !important;
                ">${tail}</span>`;
                element.dataset.janHighlighted = "true";
            }
        };

        const processInboundJanCodes = () => {
            const mainRows = document.querySelectorAll('.content-wrapper table tbody tr');
            mainRows.forEach(row => {
                const janCell = row.cells[3];
                if (janCell) highlightJanText(janCell);
            });
            const modalRows = document.querySelectorAll('#scan-tbody tr');
            modalRows.forEach(row => {
                const janCell = row.cells[2];
                if (janCell) highlightJanText(janCell);
            });
        };

        processInboundJanCodes();
        const observer = new MutationObserver(() => processInboundJanCodes());
        observer.observe(document.body, { childList: true, subtree: true });
    })();

})();