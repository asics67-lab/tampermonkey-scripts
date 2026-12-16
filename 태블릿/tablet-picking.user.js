// ==UserScript==
// @name         [피킹] 태블릿 피킹 (タブレットピッキング)
// @namespace    https://github.com/asics67-lab/tampermonkey-scripts
// @version      1.23.0
// @description  피킹리스트를 인쇄하지 않고 태블릿에서 바로 보면서 피킹. 출고건 선택 → 로케이션 순서로 합친 피킹 화면 → 탭/JAN 스캔으로 체크 → 완료 후 출고건별 仕分けリスト 인쇄.
// @author       물류팀
// @match        https://www.platform.co.jp/admin/shipping/packing*
// @match        https://platform.co.jp/admin/shipping/packing*
// @match        https://platform.aispel.com/admin/shipping/packing*
// @match        https://www.platform.co.jp/admin/*
// @match        https://platform.co.jp/admin/*
// @grant        none
// @updateURL    https://raw.githubusercontent.com/asics67-lab/tampermonkey-scripts/main/태블릿/tablet-picking.user.js
// @downloadURL  https://raw.githubusercontent.com/asics67-lab/tampermonkey-scripts/main/태블릿/tablet-picking.user.js
// ==/UserScript==

/*
 * ============================================================
 *  태블릿 피킹 v1.0.0 (2026-10-14)
 *
 *  [사용 순서]
 *  1) 출고관리(포장) 화면에서 피킹할 출고건을 체크 → "📱 タブレットピッキング" 버튼
 *  2) 고른 출고건의 상품을 "로케이션 + 상품" 기준으로 합쳐서 로케이션 순서로 보여줌
 *     각 줄 아래에 어느 출고건에 몇 개가 가는지 표시
 *  3) 체크 방법
 *     - 줄을 탭하면 +1 (−1 버튼, 全部 버튼 있음)
 *     - 블루투스 바코드 스캐너로 JAN을 찍으면 해당 상품 +1 (입력칸을 누르지 않아도 됨)
 *     - 📷 버튼: 태블릿 카메라로 JAN 스캔
 *  4) 完了 → 출고건별 仕分けリスト(어느 상품이 어느 출고요청건으로 가는지) 인쇄
 *     덜 집은 상품은 欠品으로 표시됨
 *
 *  - 진행 상황은 이 태블릿(브라우저)에 저장되므로 화면을 닫거나 새로고침해도 "再開"로 이어서 진행 가능
 *  - 출고건 데이터는 관리팀 피킹리스트 스크립트와 같은 방식(ajax_get_packing)으로 읽음
 *  - 시스템의 원래 PICKING LIST 버튼도 눌러서(PDF 창은 막음) 시스템상 "Picking..." 상태가 되게 함
 *    → 관리 PC의 피킹현황 카운터와 같은 기준 유지
 *  - 피킹 담당자용 화면이라 화면 문구는 일본어
 *
 *  v1.1.0 (2026-10-14) — 여러 명 동시 피킹 + 블루투스 프린터
 *  - 시작하면 바로 시스템 상태를 "Picking..."(PICKING LIST 인쇄됨)으로 바꿈 (새 탭/PDF 없이)
 *  - 시작 직전에 최신 목록을 다시 읽어서, 이미 다른 사람이 Picking... 중인 출고건은 제외하고 시작
 *  - "🆓 未ピッキングのみ" 버튼: 아직 아무도 안 가져간 출고건만 보기 (검색조건 PICKING LIST=미인쇄)
 *  - 피킹 화면 "✖ 取消": 시스템 Picking 상태를 풀어서(PICKING취소와 같은 처리) 다른 사람이 가져갈 수 있게 함
 *  - 完了 시 용지 선택: A4 / 80mm·58mm 롤지(블루투스 모바일 프린터용 세로 긴 레이아웃). 마지막 선택을 기억
 *
 *  v1.2.0 (2026-10-14)
 *  - 仕分けリスト에서 상품 리스트를 빼고 출고건 정보(출고번호·QR·수취인·점수·요청사항)만 인쇄.
 *    덜 집은 상품이 있을 때만 그 상품을 "欠品"으로 표시.
 *
 *  v1.3.0 (2026-10-16) — 태블릿에 이 스크립트 하나만 설치해서 쓰기
 *  - 보고: "태블릿에서 피킹시작 버튼 등 아무것도 나오지 않는다"
 *  - 원인: 버튼을 사이트 PICKING LIST 버튼 옆에만 넣었는데, 태블릿 화면 배치에서는 그 자리가
 *    안 보이거나 늦게 그려져서(20초만 재시도) 버튼이 안 나올 수 있었음.
 *  - 수정: 화면 아래에 항상 떠 있는 피킹 바 추가 (위치 상관없이 보임)
 *      [📱 피킹 시작 (선택 n件)] [🆓 未ピッキングのみ] + "タブレットピッキング ON" 표시
 *  - 버튼이 사라져도 계속 다시 넣음(재시도 제한 없음)
 *  - 관리자 페이지 어디서든 동작: 포장 화면이 아니면 [📱 피킹 화면으로] 버튼으로 바로 이동
 *  - 다른 스크립트 없이 이 파일 하나만으로 동작 (원래도 다른 스크립트에 의존하지 않음)
 *  - v1.3.1: GitHub 위치를 태블릿/ 폴더로 변경 (태블릿에만 설치하는 스크립트라 피킹리스트 등과 섞이지 않게)
 *
 *  v1.4.0 (2026-10-16) — 테스트 기간용 한국어 화면
 *  - 요청: "테스트가 끝날 때까지 화면 메시지·인쇄물을 전부 한국어로" (완성 후 전체 일본어로 다시 변경 예정)
 *  - 피킹 바·버튼·안내창·토스트·카메라 안내·仕分けリスト(→ 분류 리스트) 인쇄물 문구를 모두 한국어로 변경
 *    (欠品 → 결품, 点 → 개, 件 → 건 등). 인쇄 글꼴은 맑은 고딕을 우선 사용
 *  - @name 은 그대로 둠 (이름을 바꾸면 Tampermonkey가 다른 스크립트로 보고 새로 설치함)
 *
 *  v1.5.0 (2026-10-16) — 피킹 화면을 포장 화면처럼 출고건별로
 *  - 요청: "PICKING 화면이 포장화면처럼 나와야 실수가 없다. 특히 세트수량은 예민한 부분"
 *  - 여러 출고건을 로케이션으로 합쳐 보여주던 방식 → 출고건 하나씩 (위쪽 출고건 탭 / ◀ ▶ 로 이동)
 *    출고건 머리: 출고번호·수취인·요청사항(무검품 출하·완충재 추가 등)·추가요청 메모·OCEAN
 *    상품 줄: No · 이미지 · 상품명 · 잔코드(+옵션) · 수량 · 로케이션(로케이션별 개수)·Tracking · 집은 수
 *  - 합산·정렬·번호는 관리팀 피킹리스트와 같은 기준 (Tracking+잔코드+상품명+옵션 합산, Tracking→로케이션→쿠지 메인 순)
 *  - 아타리쿠지 세트수 (피킹리스트와 같은 기준)
 *      메인 잔코드(S숫자): 노란 줄 + 수량칸 "(n set)", 서브 등급은 1-1, 1-2 번호와 └ 표시
 *      메인 잔코드가 없으면 세트 기준표(KUJI_SETS / 태블릿 임시 등록)로 "n세트" 배너 + 기준등급 줄에 (n set)
 *  - 옵션 PCS(-H 등): 파란 줄 + "×20pcs = 실제 개수", PCS를 못 찾으면 "하프 · 개수 확인"
 *  - 스캔: 지금 출고건 안에서만 찾음. 실물 바코드(13자리 JAN)로 찍어도 잔코드(JAN-1, JAN-A …)와 맞춤.
 *    같은 JAN에 등급이 여러 개면 화면에서 골라서 +1. 다른 출고건 상품이면 알려 주고 이동 버튼 표시
 *  - 한 출고건을 다 집으면 자동으로 다음 출고건으로 이동
 *  - 결품 계산이 출고건별로 정확해짐 (예전엔 합친 줄을 앞 출고건부터 채워서 결품이 뒤 출고건으로 몰렸음)
 *  - 용지에 100mm 롤지 추가 (프린터 구매 후 실제 폭에 맞춰 조정 예정)
 *  - 진행 저장 키를 v2로 변경 (예전 버전에서 하던 진행 데이터는 이어지지 않음)
 *
 *  v1.6.0 (2026-10-16)
 *  - 아타리쿠지 세트 기준을 구글시트(아타리쿠지_세트기준)에서 읽음 — 관리팀 피킹리스트와 같은 시트라 한 곳만 고치면 됨
 *    (5분마다 다시 읽음, 미등록 배너에 [📋 시트에 등록] [🔄 다시 읽기] 버튼. 시트를 못 읽으면 경고 표시 후 스크립트 기준·임시 등록만 사용)
 *  - 분류 리스트 인쇄에서 상품 정보(결품 상품 목록) 제거 → 출고번호·QR·수취인·개수·결품 개수·요청사항만 인쇄
 *
 *  v1.7.0 (2026-10-16) — 배송대행은 Tracking 단위
 *  - 요청: "배송대행은 상품 갯수를 체크할 필요 없이 Tracking 번호만 1개 체크해서 가져가면 된다"
 *  - 배송대행 출고건은 상품 정보를 보여주지 않고 Tracking 줄(Tracking 번호 + 로케이션)만 표시, 1개씩 체크
 *    (Tracking 바코드를 스캔하거나 [체크] 버튼). 개수 표시는 "n / n Tracking", 덜 가져간 것은 "미확인"
 *  - Tracking이 비어 있는 상품만 예외로 상품 줄로 표시
 *
 *  v1.8.0 (2026-10-16) — 세트 개수 표시 (회사 시스템 데이터 확인 후)
 *  - 요청: "세트 수량 자세한 내용이 안 나온다. 몇 PCS인지 나와야 반카톤/한카톤 확인 가능"
 *  - 원인: 옵션을 option1부터 읽었는데 option1은 대부분 JAN이라, 세트 정보가 있는 option2가 안 나왔음
 *  - 포장 화면처럼 옵션1 / 옵션2를 표시 (옵션1이 JAN과 같으면 생략)
 *  - 수량칸: "1봉지 × 40개입 = 총 40개", "5P SET × 2세트" (상품명의 nP SET), "6pcs" 등
 *  - SET 상품인데 개수 정보가 없으면 "⚠ 세트 개수 미기재" (담당자 기재 누락)
 *  - 로케이션별 수량은 회사 시스템의 location_breakdown을 그대로 사용
 *  - 상품명 앞에 브랜드 표시 (포장 화면과 같게)
 *
 *  v1.9.0 (2026-10-16)
 *  - 배송대행 출고건 머리 오른쪽 위에 "📦 Tracking n개"를 크게 표시 (아래에 체크 진행 p / n)
 *
 *  v1.10.0 (2026-10-16) — 배송대행은 박스 수 기준
 *  - 요청: "Tracking 수가 아니라 박스 수가 나와야 한다. 멀티박스는 2박스라서 확인이 어렵다"
 *  - 입고 처리 목록(/admin/store/trackingno)에서 Tracking별 입고 기록(박스 1개 = 1줄)의 박스 수를 읽음
 *    (그 출고번호가 메모에 붙은 줄만 셈. 못 읽으면 로케이션 개수로 대신 표시하고 ＊ 표시)
 *  - Tracking 줄에 "n 박스", 체크도 박스마다 1개씩 (Tracking 라벨을 박스마다 스캔하거나 [전부])
 *  - 오른쪽 위: "📦 박스 N개" (아래에 Tracking 개수·체크 진행)
 *
 *  v1.11.0 (2026-10-16)
 *  - 박스 수를 입고 처리 목록에서 따로 읽지 않고, 포장 데이터의 로케이션 개수로 계산 (추가 조회 없음 → 빠름)
 *    (실제 배송대행 28개 Tracking에서 로케이션 개수 = 입고 박스 수 일치 확인)
 *
 *  v1.12.0 (2026-10-19) — 2차 TEST 피드백: 이동하면서 잘 보이게
 *  - 피드백: "이미지와 글자가 한쪽으로 치우쳐서 너무 작게 나온다"
 *  - 원인: 카드 칸 폭이 작은 고정값이라 넓은 태블릿 화면에서 한쪽에 몰리고 작게 보였음
 *  - 카드를 화면 폭 전체를 쓰는 격자로 변경, 이미지(약 190px)·로케이션(36px)·수량(70px)·JAN 끝 4자리(40px)·버튼 크게
 *  - 입력칸 옆 [A−][A＋]로 글자·이미지 배율 조절 (70~160%, 태블릿마다 기억)
 *  - 화면 폭이 좁으면(세로 등) 상품 정보 윗줄 / 수량·로케이션·체크 아랫줄로 자동 배치
 *
 *  v1.13.0 (2026-10-20) — 3차 TEST 피드백: 전체 목록 한눈에 보기
 *  - 위쪽 [📋 전체 목록] 버튼 → 종이 피킹리스트처럼 모든 출고건·상품을 한 화면에 표시
 *  - 피킹 끝난 줄은 ✓ 체크 + 회색, 일부만 한 줄은 노란색(◐), 남은 줄은 □
 *  - [전체] / [남은 것만] 전환, 줄을 누르면 그 상품 카드로, 출고건 제목을 누르면 그 출고건으로 이동
 *
 *  v1.17.0 (2026-10-22) — 몇 개입 등록과 세트 입고 체크를 따로
 *  - 몇 개입 없이 세트 입고만 체크된 발주도 보라 "세트 · 수량=세트 수"로 표시. 둘 다 있으면 "(=n개, 1세트 m개입)"까지
 *
 *  v1.16.0 (2026-10-22) — 낱개 입고 / 세트 입고 구분
 *  - 입고 화면 [セット入庫]로 세트 단위 입고된 발주(시트 "S발주번호-잔코드")를 로케이션으로 찾아서
 *    낱개 = 파랑 "= n세트 · 수량=낱개", 세트 = 보라 "세트 (=n개) · 수량=세트 수", 판단 불가 = 주황 "⚠ 낱개? 세트?"
 *
 *  v1.15.1 (2026-10-22)
 *  - 세트 낱개수 계산을 구매대행(section=purchase) 줄에만 적용. SHOP 구매 줄은 수량이 이미 판매 단위(세트)라서 제외
 *    (예: 4570117930522 10개입은 SHOP 구매로 1세트 단위 입고·출고)
 *
 *  v1.15.0 (2026-10-21) — 세트 낱개수 표시 (입고 때 등록)
 *  - 요청: "겉면 8종류인데 실제 16개 든 세트상품을 2세트로 착각해 출고한다" → 피킹리스트·포장화면과 같은 기능을 태블릿에도
 *  - 입고 담당자가 등록한 1세트 낱개수(구글시트 아타리쿠지_세트기준 파일의 '세트낱개수' 탭)를 읽어서
 *    수량칸에 "= 1세트 (1세트 16개입)"를 크게 표시 (파란 줄). 세트 배수가 아니면 빨간 "⚠ 나머지 ○개"
 *  - -H(하프)는 수량 자체가 세트 수 → "× 20개입 = 총 40개"
 *  - 전체 목록 화면에도 같은 내용 표시. 피킹 화면을 열 때마다 시트를 다시 읽음(1분 안 중복 생략)
 *  - 쿠지(KUJI) 상품은 기존 쿠지 세트 계산 그대로
 *
 *  v1.14.0 (2026-10-20) — 전체 목록에서 바로 체크
 *  - 전체 목록 왼쪽 □ 버튼을 누르면 1개씩 체크 (크고 한 개씩 집는 상품용)
 *  - 다 체크된 ✓ 를 누르면 「1개 빼기 / 전부 해제」 선택
 *  - 줄의 나머지 부분을 누르면 지금처럼 그 상품 카드로 이동
 *
 *  v1.19.0 (2026-12-08) — 태블릿 2대 동시 피킹 대비
 *  - 시작 버튼을 누른 순간 한 번 더 서버 목록을 확인하고, 그 사이 다른 태블릿이 가져간 출고건은 자동으로 뺌
 *  - 「피킹 중」으로 바꾼 뒤 서버에서 실제로 바뀌었는지 확인. 안 바뀐 건은 한 번 더 시도하고, 그래도 안 되면 빼고 시작
 *  - 「피킹 중」 변경에 실패하면 그냥 시작하지 않고 [다시 시도 / 취소] 선택 (예전엔 경고만 띄우고 시작해서 중복 위험)
 *  - 불러오기 실패한 출고건은 「피킹 중」을 자동으로 풀어 줌 (예전엔 아무도 안 하는데 계속 피킹 중으로 남았음)
 *  - [버리고 새로 시작] 하면 이전 피킹의 「피킹 중」도 같이 풀어 줌
 *  - 이어하기 할 때 시스템에서 이미 풀린 출고건(다른 사람이 PICKING취소·포장)이 있으면 알려 줌
 *  - 같은 태블릿에서 창을 두 개 열어 진행 상황이 서로 덮어쓰는 것 방지 (다른 창에서 바뀌면 최신으로 다시 읽음)
 *  - 다른 사람이 피킹 중인지 판단할 때 서버 목록을 우선 (방금 내가 푼 건을 화면만 보고 「다른 사람이 피킹 중」으로 잘못 막던 문제)
 *
 *  [v1.19.0] 출고건 1건을 태블릿 2대가 나눠서 피킹 (큰 출고건용)
 *  - 1번: 출고건 1건으로 시작 → 피킹 화면 위쪽 [👥 둘이 나누기] → 로케이션 순서로 앞쪽 절반만 남음
 *  - 2번: 같은 출고건 선택 → 「다른 사람이 피킹 중」 창에서 [👥 같이 피킹 (뒤쪽 담당)] → 뒤쪽 절반만 보임
 *  - 나누는 기준은 두 태블릿이 같은 데이터로 똑같이 계산 (로케이션 순서로 수량 절반). 쿠지 같은 세트는 한쪽에 몰아 줌
 *  - 상대 몫 상품을 스캔하면 「○번 담당 몫」이라고 알려 줌. 분류 리스트에 「👥 나눠 피킹 1/2」 표시 → 두 장 합쳐서 포장
 *  - 나눈 피킹의 [취소]는 「내 몫만 그만두기」(피킹 중 유지) / 「둘 다 그만두기」(피킹 중 풀기) 중 선택
 *
 *  v1.20.0 (2026-12-15) — 화면·인쇄물 일본어화
 *  - 피킹 화면, 버튼, 안내창, 토스트, 분류 리스트(인쇄물)를 전부 일본어로 변경
 *  - 시스템 데이터와 맞춰 보는 부분(세트 표기 인식, 시트 이름, 발주번호 헤더 등)은 한국어도 그대로 인식
 *  - 「무검품 출하」「완충재 추가」 태그도 「無検品出荷」「緩衝材追加」로 표시
 *  - 콘솔 로그와 주석은 한국어 그대로 (현장에서는 안 보임)
 *
 *  v1.21.0 (2026-12-15) — 상품 이미지 크게 보기
 *  - 상품 카드의 이미지를 누르면 화면 가득 크게 보임 (상품명·JAN·로케이션 함께 표시). 아무 데나 누르면 닫힘
 *  - 이미지를 눌러도 피킹 수량은 올라가지 않음 (예전엔 이미지도 카드의 일부라 +1이 됐음)
 *  - 큰 화면은 원본 이미지(image_url)를 우선 사용, 없으면 썸네일
 *
 *  v1.22.0 (2026-12-16) — 입력칸을 누르지 않아도 바코드 스캔
 *  - 스캔 입력칸을 항상 잡아 두고(포커스 유지) 화면 키보드는 뜨지 않게 함 (inputmode="none")
 *    → 카드·버튼·안내창을 누른 뒤에도 바로 스캔 가능
 *  - 손으로 입력할 때만 ⌨ 버튼을 누르면 키보드가 뜸 (입력칸을 벗어나면 다시 숨김)
 *  - 입력칸 밖에서 들어오는 스캔도 받는 예비 처리 강화: 글자 간격 80ms → 200ms,
 *    Android에서 글자가 Unidentified로 오는 경우 키 코드로 읽기, Tab으로 끝나는 스캐너도 인식
 *  - 다른 버튼에 포커스가 있을 때 스캐너의 Enter가 그 버튼을 눌러 버리던 문제 방지
 *
 *  v1.23.0 (2026-12-16) — 피킹 도중에 2번이 합류 (QR 넘겨주기)
 *  - 1번이 피킹하다가 아무 때나 [👥 2人で分担] → 아직 하나도 안 집은 줄 중 로케이션 뒤쪽 절반을 2번 몫으로 떼어 QR로 표시
 *    (이미 집은 줄·일부만 집은 줄은 1번에 남음 → 겹칠 일 없음)
 *  - 2번은 출고관리 화면 [👥 分担を受け取る] → 스캐너나 카메라로 QR을 찍으면 자기 몫만 바로 뜸
 *  - QR 내용: TPH-출고ID-종류-전체줄수-넘긴줄번호 (영숫자와 - . 만 써서 블루투스 스캐너로도 읽힘)
 *  - 2번에서 만든 줄 수가 1번과 다르면(그 사이 출고건 내용이 바뀜) 시작하지 않고 알려 줌
 *  - 1번은 나눈 뒤 같은 버튼으로 QR을 다시 띄울 수 있음
 *  - 예전 방식(처음부터 앞/뒤 절반 자동 계산, [一緒にピッキング])은 QR 방식으로 바꿈
 * ============================================================
 */

(function () {
    'use strict';

    const STORE_KEY = 'tmTabletPicking.batch.v2'; // [v1.5.0] 출고건별 구조로 바뀌어 v2 (옛 진행 데이터와 섞이지 않게)
    const ZXING_URL = 'https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js';
    const QR_URL = 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js';

    /* ==========================================================
     * 공용 도구
     * ========================================================== */
    const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const normJan = (s) => String(s || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
    const locCompare = (a, b) => {
        const ua = a === '未指定', ub = b === '未指定';
        if (ua !== ub) return ua ? 1 : -1;
        return a.localeCompare(b, 'ja', { numeric: true, sensitivity: 'base' });
    };

    function loadBatch() {
        try { const raw = localStorage.getItem(STORE_KEY); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
    }
    function saveBatch(b) {
        try { localStorage.setItem(STORE_KEY, JSON.stringify(b)); } catch (e) { console.error('[태블릿피킹] 저장 실패', e); }
    }
    function clearBatch() {
        try { localStorage.removeItem(STORE_KEY); } catch (e) {}
    }

    function loadScript(url) {
        return new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = url; s.onload = resolve; s.onerror = () => reject(new Error('読み込み失敗: ' + url));
            document.head.appendChild(s);
        });
    }

    async function runLimited(list, limit, fn) {
        const out = new Array(list.length);
        let i = 0;
        const worker = async () => { while (i < list.length) { const k = i++; out[k] = await fn(list[k], k); } };
        await Promise.all(Array.from({ length: Math.min(limit, list.length) }, worker));
        return out;
    }

    /* ---------- 효과음 (스캔 성공/실패) ---------- */
    let audioCtx = null;
    function beep(ok) {
        try {
            audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
            const o = audioCtx.createOscillator(), g = audioCtx.createGain();
            o.type = ok ? 'sine' : 'square';
            o.frequency.value = ok ? 1320 : 220;
            g.gain.value = 0.15;
            o.connect(g); g.connect(audioCtx.destination);
            o.start(); o.stop(audioCtx.currentTime + (ok ? 0.08 : 0.35));
        } catch (e) {}
        try { if (navigator.vibrate) navigator.vibrate(ok ? 40 : [120, 60, 120]); } catch (e) {}
    }

    /* ==========================================================
     * 출고건 데이터 읽기 (관리/05-피킹리스트 picking-list-tools 와 같은 방식)
     * ========================================================== */
    function optionToText(v) {
        if (v == null) return '';
        if (Array.isArray(v)) return v.map(optionToText).filter(Boolean).join(' / ');
        if (typeof v === 'object') return Object.values(v).map(optionToText).filter(Boolean).join(' / ');
        return String(v).replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
    }
    function findPcsText(obj, depth) {
        if (!obj || typeof obj !== 'object' || depth > 4) return '';
        for (const k in obj) {
            // 로케이션("Q19 : 2個")·수량 칸을 옵션으로 잘못 읽지 않도록 제외
            if (/image|url|img|loc|qty|quantity|stock|tracking/i.test(k)) continue;
            const v = obj[k];
            if (typeof v === 'string' || typeof v === 'number') {
                const t = optionToText(v);
                if (/\d+\s*(PCS|PC|個|入)/i.test(t) && t.length <= 60) return t;
            } else if (v && typeof v === 'object') {
                const r = findPcsText(v, depth + 1);
                if (r) return r;
            }
        }
        return '';
    }
    /* [v1.8.0] 세트 정보: 회사 시스템 포장 화면과 같은 칸(옵션1 / 옵션2)을 읽음
     *  - 옵션2에 세트 정보: "1봉지40개입", "1BOX 4PCS", "6pcs", "48PCS" …
     *  - 옵션1은 대부분 JAN과 같은 값이라, JAN과 같으면 표시하지 않음 (예전엔 이 JAN을 옵션으로 읽어서 세트 정보가 안 나왔음)
     *  - 상품명에 "5P SET"처럼 적힌 세트는 수량(quantity)=낱개 수, display_quantity=세트 수 */
    function packOptionText(it, jan) {
        const o1 = optionToText(it.option1), o2 = optionToText(it.option2);
        const same = (x) => normJan(x) === normJan(jan) || normJan(x) === normJan(String(jan).replace(/-H$/i, ''));
        const parts = [o1 && !same(o1) ? o1 : '', o2 && !same(o2) ? o2 : ''].filter(x => x && x !== '-' && x.toLowerCase() !== 'null');
        return parts.join(' / ');
    }
    function setInfoOf(it, jan, option, qty) {
        const info = { pcs: 0, unit: '', pset: 0, sets: 0 };
        const m = String(option || '').match(/(\d+)\s*(봉지|봉|BOX|박스|카톤|ケース|箱|袋|세트|セット)\s*(\d+)\s*(개입|PCS|PC|入|個|개)/i);
        if (m) { info.pcs = parseInt(m[3], 10); info.unit = m[2]; }
        else {
            const m2 = String(option || '').match(/(\d+)\s*(PCS|PC|개입|個入|入|個|개)(?![a-z])/i);
            if (m2) info.pcs = parseInt(m2[1], 10);
        }
        const t = String(it.display_title || it.title || '');
        const m3 = t.match(/(\d+)\s*P\s*SET/i);
        if (m3) {
            info.pset = parseInt(m3[1], 10);
            const dq = parseInt(it.display_quantity, 10);
            info.sets = (dq > 0 && dq * info.pset === qty) ? dq : (qty % info.pset === 0 ? qty / info.pset : 0);
        }
        return info;
    }
    function extractOption(it) {
        const keys = ['option', 'option_name', 'options', 'item_option', 'option_str', 'option_text', 'option_value', 'opt', 'variation', 'spec'];
        for (const k of keys) {
            const t = optionToText(it[k]);
            if (t && t !== '-' && t.toLowerCase() !== 'null') return t;
        }
        for (const k in it) {
            if (!/option/i.test(k)) continue;
            const t = optionToText(it[k]);
            if (t && t !== '-' && t.toLowerCase() !== 'null') return t;
        }
        return findPcsText(it, 0) || '';
    }
    function findPcsByJan(root, jan) {
        let found = '';
        const base = String(jan).replace(/-H$/i, '');
        const walk = (o, d) => {
            if (found || !o || typeof o !== 'object' || d > 6) return;
            const vals = Object.values(o);
            if (vals.some(v => typeof v === 'string' && (v.trim() === jan || v.trim() === base))) {
                const t = findPcsText(o, 0); if (t) { found = t; return; }
            }
            vals.forEach(v => { if (v && typeof v === 'object') walk(v, d + 1); });
        };
        walk(root, 0);
        return found;
    }
    function extractPcs(optionText) {
        const m = String(optionText || '').match(/(\d+)\s*(PCS|PC|個|入|개)/i);
        return m ? parseInt(m[1], 10) : 0;
    }

    // 상품 1개의 로케이션을 [{name, qty}] 로 (picking-list-tools 의 extractLocationWithQty 와 같은 규칙)
    function extractLocEntries(it, totalQty) {
        // [v1.8.0] 회사 시스템의 로케이션별 수량 (location_breakdown). 수량이 비어 있으면(배송대행) 이름만 사용
        if (Array.isArray(it.location_breakdown) && it.location_breakdown.length) {
            const lb = it.location_breakdown.map(r => ({ name: String(r.location || '未指定').trim() || '未指定', qty: r.quantity == null ? null : parseInt(r.quantity, 10) }));
            if (lb.every(r => r.qty != null && !isNaN(r.qty))) return lb;
            if (lb.length === 1) return [{ name: lb[0].name, qty: totalQty }];
        }
        const subList = it.locations || it.location_details || it.stock_locations || it.locations_info;
        if (Array.isArray(subList) && subList.length > 0) {
            return subList.map(s => ({ name: String(s.location || s.location_name || s.name || '未指定').trim(), qty: parseInt(s.qty || s.quantity || s.count || 1) }));
        }
        const rawLoc = String(it.location_str || it.location || it.location_name || '').trim();
        if (/:\s*\d+\s*(개|個)/.test(rawLoc)) {
            return rawLoc.split(/<br\s*\/?>|\||\s*\/\s*|\n/i).map(x => x.trim()).filter(Boolean).map(line => {
                const m = line.match(/^(.*?)\s*:\s*(\d+)\s*(個|개)/);
                return m ? { name: m[1].trim(), qty: parseInt(m[2]) } : { name: line, qty: 0 };
            });
        }
        const parts = rawLoc.split(/[\n|\/]+/).map(s => s.trim()).filter(Boolean);
        if (parts.length > 1) {
            const qtyArr = it.location_qty || it.qtys || it.quantities;
            if (Array.isArray(qtyArr) && qtyArr.length === parts.length) return parts.map((p, i) => ({ name: p, qty: parseInt(qtyArr[i]) || 0 }));
            let remain = totalQty;
            return parts.map((p, i) => {
                if (i === parts.length - 1) return { name: p, qty: remain };
                const a = Math.max(1, Math.floor(totalQty / parts.length)); remain -= a; return { name: p, qty: a };
            });
        }
        if (parts.length === 1) return [{ name: parts[0], qty: totalQty }];
        return [{ name: '未指定', qty: totalQty }];
    }

    async function fetchOrder(task, csrf) {
        const fd = new FormData();
        fd.append('id', task.id);
        fd.append('type', task.type);
        if (csrf) fd.append('_token', csrf);
        const res = await fetch(location.origin + '/admin/shipping/ajax_get_packing', {
            method: 'POST', body: fd, credentials: 'include',
            headers: { 'X-Requested-With': 'XMLHttpRequest', 'X-CSRF-TOKEN': csrf || '' }
        });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        let json = JSON.parse(await res.text());
        if (typeof json === 'string') json = JSON.parse(json);

        let items = [];
        const findArray = (obj) => {
            if (!obj || typeof obj !== 'object') return;
            for (const k in obj) {
                if (Array.isArray(obj[k]) && obj[k].length > 0) { if (obj[k].length > items.length) items = obj[k]; }
                else if (typeof obj[k] === 'object') findArray(obj[k]);
            }
        };
        findArray(json);

        const out = items.map(it => {
            const jan = String(it.jancode || it.jan_code || it.item_id || '-').trim();
            let option = ('option1' in it || 'option2' in it) ? packOptionText(it, jan) : extractOption(it);
            const isHalf = /-H$/i.test(jan);
            if (isHalf && !extractPcs(option)) { const alt = findPcsByJan(json, jan); if (alt) option = alt; }
            const qty = parseInt(it.quantity || it.display_quantity || it.qty || '1') || 1;
            const si = setInfoOf(it, jan, option, qty);
            const title = String(it.title || it.item_name || it.product_name || '').trim();
            const brand = String(it.brand || '').trim();
            return {
                jan: jan,
                name: (brand && title.toUpperCase().indexOf(brand.toUpperCase()) < 0 ? brand + ' ' : '') + title,
                isSetName: /SET|セット|세트/i.test(title),
                section: String(it.section || ''),   // [v1.15.1] purchase=구매대행(낱개) / shop=SHOP구매(판매 단위)
                option: option,
                pcs: si.pcs, unit: si.unit, pset: si.pset, sets: si.sets,
                isHalf: isHalf,
                img: it.image_url_thumb || it.image_url || '',
                imgL: it.image_url || it.image_url_thumb || '',
                qty: qty,
                locs: extractLocEntries(it, qty),
                tracking: String(it.tracking_no || it.invoice_id || it.tracking || it.invoice_no || it.delivery_tracking_no || '').trim()
            };
        });

        const reqSet = new Set();
        const p = json.packing || {};
        if (parseInt(p.no_inspection) === 1) reqSet.add('無検品出荷');
        if (parseInt(p.add_material) === 1) reqSet.add('緩衝材追加');
        ['put_sticker_str', 'remove_price_str', 'take_picture_str', 'seperate_str'].forEach(k => {
            const v = json[k];
            if (v && typeof v === 'string') v.split(/No\d+\s*[:：]\s*/i).forEach(x => {
                const c = x.replace(/<br\s*\/?>/gi, ' ').replace(/\s+/g, ' ').trim();
                if (c.length > 1) reqSet.add(c);
            });
        });
        const reqMsg = String(json.requirement || p.requirement || '').trim().replace(/^\[?추가\s?요청\]?\s*/i, '');
        return { items: out, requests: Array.from(reqSet), requirementMsg: reqMsg };
    }

    /* ---------- [v1.5.0] 피킹 줄 만들기: 출고건별로 (포장 화면·피킹리스트와 같은 합산·정렬) ----------
     *  - 같은 출고건 안에서 Tracking + 잔코드 + 상품명 + 옵션이 같으면 한 줄로 합침
     *  - SHOP구매(배송대행 아님)의 쿠지는 Tracking이 달라도 잔코드+상품명+옵션이 같으면 합침
     *  - 정렬: Tracking → 로케이션 → 쿠지 메인(S숫자) 먼저
     *  - 번호: 메인 잔코드가 있는 쿠지 서브 등급은 1-1, 1-2 …  */
    const isKujiName = (n) => /KUJI/i.test(String(n || ''));
    // 잔코드 앞의 순수 JAN(8~14자리). "4550624971331-1", "4550624971331-A", "4550624971331S10", "4901234567890-H" → 4550624971331 / 4901234567890
    function janBaseOf(jan) {
        const m = String(jan || '').match(/^\s*(\d{8,14})/);
        return m ? m[1] : normJan(String(jan || '').replace(/-H$/i, ''));
    }
    function mergeLocInto(dst, src) {
        src.forEach(l => {
            const f = dst.find(x => x.name === l.name);
            if (f) f.qty += (l.qty || 0); else dst.push({ name: l.name, qty: l.qty || 0 });
        });
    }
    function buildLines(orders) {
        const lines = [];
        orders.forEach((o, oi) => {
            // [v1.7.0] 배송대행: 상품 개수는 확인하지 않고 Tracking(상자) 단위로 1개씩만 체크
            let trkCount = 0;
            if (String(o.type || '').includes('delivery')) {
                const tm = new Map(), rest = [];
                o.items.forEach(it => {
                    const t = String(it.tracking || '').trim();
                    if (!t) { rest.push(it); return; }   // Tracking이 없는 상품은 예외로 상품 줄로 보여 줌
                    if (!tm.has(t)) tm.set(t, { tracking: t, locs: [] });
                    const x = tm.get(t);
                    it.locs.forEach(l => { const nm = l.name || '未指定'; if (!x.locs.some(y => y.name === nm)) x.locs.push({ name: nm, qty: 0 }); });
                });
                const trks = Array.from(tm.values());
                trks.forEach(t => { if (!t.locs.length) t.locs.push({ name: '未指定', qty: 0 }); });
                trks.sort((a, b) => locCompare(a.locs[0].name, b.locs[0].name) || a.tracking.localeCompare(b.tracking));
                trks.forEach((t, i) => {
                    // [v1.11.0] 박스 수 = 포장 데이터의 로케이션 개수 (입고 때 박스마다 로케이션이 하나씩 붙음)
                    //  로케이션이 없으면(미입고 등) 1로 두고 ＊ 표시
                    const realLocs = t.locs.filter(x => x.name && x.name !== '未指定');
                    const boxes = Math.max(1, realLocs.length);
                    const locs = t.locs;
                    const ib = { boxes: realLocs.length };
                    lines.push({
                        key: 'O' + oi + 'T' + i, oi: oi, no: String(i + 1), isTrk: true,
                        loc: locs[0].name, locs: locs, boxKnown: !!(ib && ib.boxes > 0),
                        jan: t.tracking, janN: normJan(t.tracking), janBase: normJan(t.tracking),
                        name: '', option: '', pcs: 0, isHalf: false, img: '',
                        tracking: t.tracking, total: boxes,
                        alloc: [{ oi: oi, qty: boxes, tracking: t.tracking }],
                        isKuji: false, isMain: false, isSub: false, setDiv: 0
                    });
                });
                trkCount = trks.length;
                if (!rest.length) return;
                o = Object.assign({}, o, { items: rest });
            }
            const map = new Map();
            o.items.forEach(it => {
                const key = [it.tracking, it.jan, it.name, it.option].join('\u0001');
                if (!map.has(key)) map.set(key, Object.assign({}, it, { locs: it.locs.map(l => ({ name: l.name || '未指定', qty: l.qty || 0 })) }));
                else { const x = map.get(key); x.qty += it.qty; x.sets = (x.sets || 0) + (it.sets || 0); mergeLocInto(x.locs, it.locs); }
            });
            let items = Array.from(map.values());
            if (!String(o.type || '').includes('delivery')) {
                const km = new Map(), out = [];
                items.forEach(it => {
                    if (!isKujiName(it.name)) { out.push(it); return; }
                    const k = [it.jan, it.name, it.option].join('\u0001');
                    if (km.has(k)) { const x = km.get(k); x.qty += it.qty; x.sets = (x.sets || 0) + (it.sets || 0); mergeLocInto(x.locs, it.locs); }
                    else { km.set(k, it); out.push(it); }
                });
                items = out;
            }
            // 로케이션 개수 합이 상품 수량과 다르면(데이터 이상) 마지막 로케이션에서 맞춤
            items.forEach(it => {
                let locs = it.locs.filter(l => l.qty > 0);
                if (!locs.length) locs = [{ name: (it.locs[0] && it.locs[0].name) || '未指定', qty: 0 }];
                const sum = locs.reduce((a, l) => a + l.qty, 0);
                if (sum !== it.qty) locs[locs.length - 1].qty += (it.qty - sum);
                it.locs = locs.filter(l => l.qty > 0);
                if (!it.locs.length) it.locs = [{ name: '未指定', qty: it.qty }];
            });
            const isMain = (it) => isKujiName(it.name) && /S\d+/i.test(it.jan);
            const firstLoc = (it) => it.locs[0].name;
            items.sort((a, b) =>
                String(a.tracking || '').localeCompare(String(b.tracking || '')) ||
                locCompare(firstLoc(a), firstLoc(b)) ||
                (isMain(b) - isMain(a)));
            const mains = new Set(items.filter(isMain).map(it => janBaseOf(it.jan)));
            let mainNo = trkCount, subNo = 0;
            items.forEach((it, i) => {
                const kuji = isKujiName(it.name), main = kuji && /S\d+/i.test(it.jan);
                const base = janBaseOf(it.jan);
                const sub = kuji && !main && mains.has(base);
                let no;
                if (sub) { subNo++; no = mainNo + '-' + subNo; } else { mainNo++; subNo = 0; no = String(mainNo); }
                const sm = main ? String(it.jan).match(/S(\d+)/i) : null;
                lines.push({
                    key: 'O' + oi + 'L' + i, oi: oi, no: no,
                    loc: firstLoc(it), locs: it.locs,
                    jan: it.jan, janN: normJan(it.jan), janBase: base,
                    name: it.name, option: it.option, pcs: it.pcs, isHalf: it.isHalf, img: it.img, imgL: it.imgL || '',
                    unit: it.unit || '', pset: it.pset || 0, sets: it.sets || 0, isSetName: !!it.isSetName, section: it.section || '',
                    tracking: it.tracking, total: it.qty,
                    alloc: [{ oi: oi, qty: it.qty, tracking: it.tracking }],
                    isKuji: kuji, isMain: main, isSub: sub, setDiv: sm ? parseInt(sm[1], 10) : 0
                });
            });
        });
        return lines;
    }

    /* ---------- [v1.5.0] 아타리쿠지 세트 기준 (관리/05-피킹리스트 picking-list-tools 와 같은 기준) ----------
     *  메인 잔코드(S숫자)가 있으면: 메인 수량 ÷ S숫자 = 세트수 (내림)
     *  메인 잔코드가 없으면(통관불가 등): 아래 기준표의 "기준등급 n개 = 1세트"로 계산
     *  기준표에 없으면 화면에서 [이 태블릿에 임시 등록] (모든 태블릿에 쓰려면 여기 KUJI_SETS에 한 줄 추가) */
    const KUJI_SETS = {
        '4550624971331': { grade: '1', perSet: 2 }, // SANRIO ATARIKUJI BLANKET SET
    };
    const KUJI_LOCAL_KEY = 'kujiSetsLocal';
    /* [v1.6.0] 세트 기준 구글시트 (관리팀 피킹리스트와 같은 시트) — 시트에 한 줄 추가하면 모든 태블릿·PC에 반영
     *  시트 열: A 잔코드(메인 JAN) | B 기준등급 | C 1세트수량 | D~ 메모
     *  우선순위: 구글시트 > 위 KUJI_SETS > 이 태블릿 임시 등록 */
    const KUJI_SHEET_ID = '1dEuXsgKJsdsM4FFHEgnuSE3droNVPQawF5z8hQgO59Q';
    const KUJI_SHEET_CSV_URL = 'https://docs.google.com/spreadsheets/d/' + KUJI_SHEET_ID + '/gviz/tq?tqx=out:csv&sheet=' + encodeURIComponent('세트기준');
    const KUJI_SHEET_EDIT_URL = 'https://docs.google.com/spreadsheets/d/' + KUJI_SHEET_ID + '/edit';
    let kujiSheet = { sets: {}, error: '', at: 0, loading: null };
    function parseCsv(text) {
        const rows = [];
        let row = [], cur = '', q = false;
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (q) {
                if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; }
                else if (c === '"') q = false;
                else cur += c;
            } else if (c === '"') q = true;
            else if (c === ',') { row.push(cur); cur = ''; }
            else if (c === '\n' || c === '\r') {
                if (c === '\r' && text[i + 1] === '\n') i++;
                row.push(cur); rows.push(row); row = []; cur = '';
            } else cur += c;
        }
        if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
        return rows;
    }
    // 5분에 한 번만 다시 읽음 (force면 바로)
    function refreshKujiSheet(force) {
        if (kujiSheet.loading) return kujiSheet.loading;
        if (!force && kujiSheet.at && Date.now() - kujiSheet.at < 5 * 60 * 1000) return Promise.resolve();
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 10000);
        kujiSheet.loading = fetch(KUJI_SHEET_CSV_URL + '&_=' + Date.now(), { cache: 'no-store', signal: ctrl.signal })
            .then(res => { if (!res.ok) throw new Error('HTTP ' + res.status); return res.text(); })
            .then(text => {
                if (/^\s*</.test(text)) throw new Error('シートの共有設定を確認してください');
                const sets = {};
                parseCsv(text).forEach(r => {
                    const jan = String(r[0] || '').replace(/\s/g, '').replace(/\.0+$/, '');
                    let grade = String(r[1] || '').replace(/[-\s]/g, '').replace(/\.0+$/, '');
                    if (grade === '0') grade = ''; // 기준등급 빈칸/0 = 메인 잔코드
                    const per = parseInt(String(r[2] || '').replace(/[^\d]/g, ''), 10);
                    if (/^\d{8,14}$/.test(jan) && (grade === '' || /^[0-9A-Za-z]+$/.test(grade)) && per > 0) sets[jan] = { grade: grade, perSet: per };
                });
                kujiSheet = { sets: sets, error: '', at: Date.now(), loading: null };
            })
            .catch(e => {
                console.warn('[태블릿피킹] 세트 기준 시트 읽기 실패', e);
                kujiSheet = { sets: kujiSheet.sets, error: (e && e.name === 'AbortError') ? '応答なし' : String(e.message || e), at: Date.now(), loading: null };
            })
            .finally(() => { clearTimeout(timer); if (PK) render(); });
        return kujiSheet.loading;
    }
    function kujiSets() {
        let local = {};
        try { local = JSON.parse(localStorage.getItem(KUJI_LOCAL_KEY) || '{}') || {}; } catch (e) {}
        return Object.assign({}, local, KUJI_SETS, kujiSheet.sets);
    }
    const fmtSets = (n) => Number.isInteger(n) ? String(n) : n.toFixed(1);

    // ===== [v1.15.0] 세트 낱개수 (입고 담당자가 입고 화면에서 등록, 시트 '세트낱개수' 탭) =====
    const SETPCS_CSV_URL = 'https://docs.google.com/spreadsheets/d/' + KUJI_SHEET_ID + '/gviz/tq?tqx=out:csv&headers=1&sheet=' + encodeURIComponent('세트낱개수');
    const setPcsKey = (j) => String(j || '').replace(/\s+/g, '').toUpperCase();
    let setPcsSheet = { map: {}, marks: {}, error: '', at: 0, loading: null };
    /* [세트 입고 판단] 시트 '세트낱개수' 탭의 "S발주번호-잔코드" 줄 = 그 발주는 세트 단위로 입고됨 (입고 화면 [セット入庫])
     *  - 그 잔코드에 세트 입고 기록이 없으면: 낱개(piece)
     *  - 있으면: 입고 처리 목록(JAN코드)에서 그 잔코드의 입고 기록(로케이션·발주번호)을 읽어
     *    출고 상품의 로케이션에 있는 발주가 전부 세트 입고면 set, 전부 아니면 piece, 섞였거나 못 찾으면 unknown */
    const SetUnit = (function () {
        const recCache = {};
        const normLoc = (x) => String(x || '').replace(/\s*:\s*\d+\s*(個|개)\s*$/, '').replace(/\s+/g, '').toUpperCase();
        function splitRows(rows, keyFn) {
            const map = {}, marks = {};
            rows.forEach(r => {
                const key = keyFn(r[0]);
                const pcs = parseInt(String(r[1] || '').replace(/[^\d]/g, ''), 10);
                if (!key || !(pcs > 1)) return;
                const m = key.match(/^S([0-9A-Z]+)-(.+)$/);
                if (m) (marks[m[2]] = marks[m[2]] || new Set()).add(m[1]);
                else map[key] = pcs;
            });
            return { map: map, marks: marks };
        }
        async function recsOf(jan) {
            const c = recCache[jan];
            if (c && Date.now() - c.at < 60 * 1000) return c.promise;
            const promise = (async () => {
                try {
                    const url = location.origin + '/admin/store/jancode?pagesize=200&target=2&start=2025-01-01&keyword=' + encodeURIComponent(jan);
                    const res = await fetch(url, { credentials: 'include' });
                    if (!res.ok) throw new Error('HTTP ' + res.status);
                    const d = new DOMParser().parseFromString(await res.text(), 'text/html');
                    const table = d.querySelector('.content-wrapper table') || d.querySelector('table');
                    if (!table) throw new Error('入庫一覧の表がありません');
                    const ths = Array.from(table.querySelectorAll('thead th')).map(t => (t.textContent || '').replace(/\s+/g, ''));
                    let iLoc = ths.findIndex(t => /^LOCATION/i.test(t)); if (iLoc < 0) iLoc = 2;
                    let iJan = ths.findIndex(t => /^JANCODE/i.test(t)); if (iJan < 0) iJan = 3;
                    let iPo = ths.findIndex(t => /발주번호|発注番号|発注書番号/.test(t)); if (iPo < 0) iPo = 10;
                    const recs = [];
                    table.querySelectorAll('tbody tr').forEach(tr => {
                        const cells = tr.cells;
                        if (!cells || cells.length <= Math.max(iLoc, iJan, iPo)) return;
                        const j = (cells[iJan].textContent || '').replace(/\s+/g, '').toUpperCase();
                        if (j !== jan) return;
                        recs.push({ loc: normLoc(cells[iLoc].textContent), po: (cells[iPo].textContent || '').replace(/\s+/g, '').toUpperCase() });
                    });
                    return recs;
                } catch (e) {
                    console.warn('[세트입고] 입고 기록 읽기 실패', jan, e);
                    return null;
                }
            })();
            recCache[jan] = { at: Date.now(), promise: promise };
            return promise;
        }
        // locs: 출고 상품의 로케이션 이름 목록
        async function unitOf(jan, locs, marks) {
            const set = marks && marks[jan];
            if (!set || !set.size) return 'piece';
            const recs = await recsOf(jan);
            if (!recs) return 'unknown';
            const ln = (locs || []).map(normLoc).filter(x => x && x !== '未指定');
            const at = recs.filter(r => ln.indexOf(r.loc) >= 0);
            if (!at.length) return 'unknown';
            const n = at.filter(r => set.has(r.po)).length;
            return n === at.length ? 'set' : (n === 0 ? 'piece' : 'unknown');
        }
        return { splitRows: splitRows, unitOf: unitOf, normLoc: normLoc };
    })();

    const unitCache = new Map();   // [v1.16.0] 'jan|로케이션들' → piece / set / unknown / checking
    function refreshSetPcs(force) {
        if (setPcsSheet.loading) return setPcsSheet.loading;
        if (!force && setPcsSheet.at && Date.now() - setPcsSheet.at < 60 * 1000) return Promise.resolve();
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 10000);
        setPcsSheet.loading = fetch(SETPCS_CSV_URL + '&_=' + Date.now(), { cache: 'no-store', signal: ctrl.signal })
            .then(res => { if (!res.ok) throw new Error('HTTP ' + res.status); return res.text(); })
            .then(text => {
                if (/^\s*</.test(text)) throw new Error('シートの共有設定を確認してください');
                const rows = parseCsv(text);
                // 탭이 없으면 구글이 첫 번째 탭을 대신 돌려줌 → 머리글로 확인
                const sp = (rows.length && /낱개/.test(rows[0].join(',')))
                    ? SetUnit.splitRows(rows.slice(1), (x) => setPcsKey(x).replace(/\.0+$/, ''))
                    : { map: {}, marks: {} };
                setPcsSheet = { map: sp.map, marks: sp.marks, error: '', at: Date.now(), loading: null };
                unitCache.clear();
            })
            .catch(e => {
                console.warn('[태블릿피킹] 세트낱개수 시트 읽기 실패', e);
                setPcsSheet = { map: setPcsSheet.map, marks: setPcsSheet.marks, error: (e && e.name === 'AbortError') ? '応答なし' : String(e.message || e), at: Date.now(), loading: null };
            })
            .finally(() => { clearTimeout(timer); if (PK) render(); });
        return setPcsSheet.loading;
    }
    // 줄 하나의 세트 계산 (등록 안 됐거나 쿠지면 null)
    function setPcsOf(l) {
        if (!l || l.isTrk || l.isKuji) return null;
        if (l.section === 'shop') return null;   // [v1.15.1] SHOP 구매는 수량이 이미 세트(판매 단위)
        const jan = setPcsKey(l.jan);
        const pcs = setPcsSheet.map[jan] || 0;
        const hasMark = !!(setPcsSheet.marks && setPcsSheet.marks[jan]);
        if (!(pcs > 1) && !hasMark) return null;   // [v1.17.0] 몇 개입 등록 또는 세트 입고 기록 중 하나라도 있으면
        if (pcs > 1 && /-H$/i.test(String(l.jan))) return { pcs: pcs, half: true, unit: 'piece', sets: l.total, pieces: l.total * pcs, rem: 0 };
        // [v1.16.0] 입고 단위: 세트 입고 기록이 있는 잔코드만 로케이션으로 발주를 찾아 판단
        const locs = (l.locs || []).map(x => x.name);
        const ck = jan + '|' + locs.join(',');
        let unit = unitCache.get(ck);
        if (!unit) {
            const mk = setPcsSheet.marks || {};
            if (!mk[jan]) unit = 'piece';
            else {
                unit = 'checking';
                SetUnit.unitOf(jan, locs, mk).then(u => { unitCache.set(ck, u); if (PK) render(); });
            }
            unitCache.set(ck, unit);
        }
        if (!(pcs > 1) && unit === 'piece') return null;   // 몇 개입 없이 낱개 입고 → 표시 없음
        if (unit === 'set') return { pcs: pcs, half: false, unit: unit, sets: l.total, pieces: pcs > 1 ? l.total * pcs : 0, rem: 0 };
        return { pcs: pcs, half: false, unit: unit, sets: Math.floor(l.total / pcs), pieces: l.total, rem: l.total % pcs };
    }
    // 출고건 하나: 메인 잔코드가 없는 쿠지 묶음별 세트 계산
    function gLabel(gr) { return gr === '' ? 'メインJAN' : '-' + esc(gr); }
    function kujiInfoFor(b, oi) {
        const sets = kujiSets();
        const ls = b.lines.filter(l => l.oi === oi && l.isKuji);
        const mains = new Set(ls.filter(l => l.isMain).map(l => l.janBase));
        const subs = {};
        ls.forEach(l => {
            if (l.isMain) return;
            let m = String(l.jan).trim().match(/^(\d{8,14})\s*-\s*([0-9A-Za-z]+)$/);
            if (!m) { const pm = String(l.jan).trim().match(/^(\d{8,14})$/); if (pm) m = [pm[0], pm[1], '']; } // 접미사 없는 메인 잔코드
            if (!m) return;
            const s = subs[m[1]] = subs[m[1]] || { name: l.name, grades: {} };
            s.grades[m[2]] = (s.grades[m[2]] || 0) + l.total;
        });
        const res = {};
        Object.keys(subs).forEach(base => {
            if (mains.has(base)) return;
            const s = subs[base], conf = sets[base];
            if (Object.keys(s.grades).every(gk => gk === '')) return;
            const info = { base: base, name: s.name, grades: Object.keys(s.grades), conf: conf };
            if (!conf) info.status = 'unregistered';
            else if (s.grades[String(conf.grade)] === undefined) info.status = 'noref';
            else {
                info.refQty = s.grades[String(conf.grade)];
                info.sets = info.refQty / conf.perSet;
                info.status = Number.isInteger(info.sets) ? 'ok' : 'odd';
            }
            res[base] = info;
        });
        return res;
    }

    /* ==========================================================
     * 출고관리 화면: 버튼 추가 + 출고건 수집
     * ========================================================== */
    function injectButton() {
        if (document.querySelector('meta[name="tm-tablet-print"]')) return; // 인쇄용 새 창 제외
        if (document.getElementById('tm-tablet-pick-btn')) return;
        const origin = document.getElementById('btnDownloadPickingList');
        const area = origin || document.querySelector('.card-header .btn-group') || document.querySelector('.card-body .mb-3');
        if (!area) return;
        const btn = document.createElement('button');
        btn.id = 'tm-tablet-pick-btn';
        btn.type = 'button';
        btn.className = 'btn btn-sm';
        btn.textContent = '📱 タブレットピッキング';
        btn.style.cssText = 'background:#0f766e !important;color:#fff !important;margin:0 8px;border:none;padding:6px 16px;font-weight:bold;border-radius:4px;';
        btn.onclick = onStartClick;
        if (origin) origin.parentNode.insertBefore(btn, origin.nextSibling); else area.appendChild(btn);

        // [v1.1.0] 아직 아무도 피킹하지 않은 출고건만 보기 (검색조건 PICKING LIST = 미인쇄)
        const sel = document.querySelector('select[name="s_picking"]');
        const form = document.getElementById('search-form');
        if (sel && form) {
            const f = document.createElement('button');
            f.id = 'tm-tablet-pick-filter';
            f.type = 'button';
            f.className = 'btn btn-sm';
            const on = sel.value === '2';
            f.textContent = on ? '👀 全件表示' : '🆓 未ピッキングのみ';
            f.style.cssText = 'background:#fff !important;color:#0f766e !important;border:2px solid #0f766e;padding:4px 12px;font-weight:bold;border-radius:4px;';
            f.onclick = () => { sel.value = on ? '' : '2'; form.submit(); };
            btn.parentNode.insertBefore(f, btn.nextSibling);
        }
    }

    function injectResumeButton() {
        if (document.querySelector('meta[name="tm-tablet-print"]')) return; // 인쇄용 새 창 제외
        const b = loadBatch();
        let el = document.getElementById('tm-tablet-pick-resume');
        if (!b) { if (el) el.remove(); return; }
        if (!el) {
            el = document.createElement('button');
            el.id = 'tm-tablet-pick-resume';
            el.type = 'button';
            el.style.cssText = 'position:fixed;right:16px;bottom:96px;z-index:99998;background:#0f766e;color:#fff;border:none;border-radius:28px;padding:14px 22px;font-size:17px;font-weight:bold;box-shadow:0 6px 18px rgba(0,0,0,.3);';
            el.onclick = () => resumeBatch(loadBatch());
            document.body.appendChild(el);
        }
        const st = batchStats(b);
        el.textContent = `📱 ピッキング再開 (${st.picked}/${st.total})`;
    }

    function readSelectedTasks(boxes) {
        return boxes.map((box, i) => {
            const tr = box.closest('tr');
            const method = tr ? (tr.querySelector('td:nth-child(3)')?.innerText || '').toUpperCase() : '';
            return {
                id: box.getAttribute('data-id'),
                outNum: tr ? (tr.querySelector('td:nth-child(4)')?.innerText.trim() || 'N/A') : 'N/A',
                receiver: box.getAttribute('data-name') || '-',
                type: box.getAttribute('data-type') || (tr && (tr.innerText.includes('배송대행') || tr.innerText.includes('配送代行')) ? 'delivery' : 'shop'),
                isOcean: method.includes('OCEAN'),
                idx: i
            };
        });
    }

    function onStartClick() {
        const boxes = Array.from(document.querySelectorAll('input.sub_checkbox:checked'));
        if (boxes.length === 0) { toastMsg('出庫依頼を選択してください', false); return; }
        const cur = loadBatch();
        const go = async () => {
            const ov = overlayMsg('他の人のピッキング状況を確認中...');
            const taken = await findTakenIds(readSelectedTasks(boxes));
            ov.close();
            if (taken.size) {
                const takenBoxes = boxes.filter(b => taken.has(b.getAttribute('data-id') + ':' + b.getAttribute('data-type')));
                const names = takenBoxes.map(b => esc(b.closest('tr')?.querySelector('td:nth-child(4)')?.innerText.trim() || b.getAttribute('data-id'))).join(', ');
                const rest = boxes.filter(b => !takenBoxes.includes(b));
                modal(`次の出庫依頼はすでに<b style="color:#dc2626">他の人がピッキング中</b>です:<br><b>${names}</b>`, [
                    ...(rest.length ? [{ label: `除外して開始 (${rest.length}件)`, color: '#0f766e', fn: () => checkIssueAndStart(rest) }] : []),
                    ...(boxes.length === 1 ? [{ label: '👥 分担を受け取る (QR)', color: '#7c3aed', fn: () => openReceive() }] : []),
                    { label: 'キャンセル', color: '#6b7280', fn: () => location.reload() }
                ]);
                return;
            }
            checkIssueAndStart(boxes);
        };
        const checkIssueAndStart = (boxes) => {
            const issue = boxes.filter(b => {
                const a = b.closest('tr')?.querySelector('td:nth-child(6) a');
                return a && (a.classList.contains('text-warning') || a.classList.contains('text-danger'));
            });
            if (issue.length) {
                modal(`注意会員の出庫依頼が<b style="color:#dc2626">${issue.length}件</b>含まれています。`, [
                    { label: `除外して開始 (${boxes.length - issue.length}件)`, color: '#dc2626', fn: () => { const n = boxes.filter(b => !issue.includes(b)); if (n.length) startBatch(n); } },
                    { label: `全件で開始 (${boxes.length}件)`, color: '#2563eb', fn: () => startBatch(boxes) },
                    { label: 'キャンセル', color: '#6b7280' }
                ]);
            } else startBatch(boxes);
        };
        if (cur) {
            const st = batchStats(cur);
            modal(`途中のピッキングがあります (${st.picked}/${st.total})。<br>破棄して新しく始めますか？`, [
                { label: '続きから', color: '#0f766e', fn: () => resumeBatch(cur) },
                { label: '破棄して新規開始', color: '#dc2626', fn: async () => {
                    // [v1.19.0] 이전 피킹의 「피킹 중」을 풀어야 다른 사람이 가져갈 수 있음
                    const ov = overlayMsg('前回のピッキングの「ピッキング中」を解除中...');
                    const ok = await cancelSystemPicking(cur.orders);
                    ov.close();
                    if (!ok) {
                        const v = await ask(`前回のピッキング（出庫${cur.orders.length}件）の「ピッキング中」を解除できませんでした。<br><span style="font-size:14px;color:#475569">このままだと誰も作業していないのにピッキング中のまま残ります。出庫管理画面でピッキングを取り消してください。</span>`, [
                            { label: 'それでも新規開始', color: '#dc2626', v: 'go' },
                            { label: 'キャンセル', color: '#6b7280', v: 'stop' }
                        ]);
                        if (v !== 'go') return;
                    }
                    clearBatch(); injectResumeButton();
                    go();
                } },
                { label: 'キャンセル', color: '#6b7280' }
            ]);
        } else go();
    }

    /* ---------- [v1.1.0] 여러 명이 동시에 피킹할 때: 시스템 "Picking..." 상태 ----------
     * 시스템의 PICKING LIST 버튼은 download-pickinglist 로 POST 하면서 출고건을 "PICKING LIST 인쇄됨"
     * (목록에 빨간 Picking...) 상태로 바꿈. 태블릿에서는 새 탭(PDF) 없이 같은 요청만 보냄.
     * 시작 전에 최신 목록을 다시 읽어서, 이미 다른 사람이 Picking... 으로 가져간 출고건은 제외함. */
    function isRowPicking(tr) {
        return !!tr && Array.from(tr.querySelectorAll('small.text-danger, .text-danger')).some(el => el.textContent.trim() === 'Picking...');
    }
    // [v1.19.0] 서버 최신 목록에서 각 출고건의 상태: 'picking' / 'free' / 'gone'(목록에 없음). 서버를 못 읽으면 null
    async function fetchPickingState(tasks) {
        try {
            const res = await fetch(location.href, { credentials: 'include', cache: 'no-store' });
            if (!res.ok) return null;
            const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
            const st = new Map();
            tasks.forEach(t => {
                const box = doc.querySelector(`input.sub_checkbox[data-id="${t.id}"][data-type="${t.type}"]`);
                st.set(t.id + ':' + t.type, !box ? 'gone' : (isRowPicking(box.closest('tr')) ? 'picking' : 'free'));
            });
            return st;
        } catch (e) { console.warn('[태블릿피킹] 최신 상태 확인 실패', e); return null; }
    }
    async function findTakenIds(tasks) {
        const taken = new Set();
        const st = await fetchPickingState(tasks);
        if (st) {
            // 서버 최신 목록 기준 (다른 태블릿이 방금 시작한 건 포함)
            // 「미피킹만」 보기에서는 피킹 중인 건이 목록에서 사라지므로, 사라진 건도 가져간 것으로 봄
            const freeOnly = document.querySelector('select[name="s_picking"]')?.value === '2' || /[?&]s_picking=2(&|$)/.test(location.search);
            st.forEach((v, k) => { if (v === 'picking' || (freeOnly && v === 'gone')) taken.add(k); });
        } else {
            // 서버를 못 읽었을 때만 지금 화면 기준
            tasks.forEach(t => {
                const box = document.querySelector(`input.sub_checkbox[data-id="${t.id}"][data-type="${t.type}"]`);
                if (box && isRowPicking(box.closest('tr'))) taken.add(t.id + ':' + t.type);
            });
        }
        return taken;
    }
    const taskKey = (t) => t.id + ':' + t.type;
    const ask = (html, opts) => new Promise(res => modal(html, opts.map(o => ({ label: o.label, color: o.color, fn: () => res(o.v) }))));
    async function markSystemPicking(tasks) {
        try {
            const form = document.getElementById('search-form');
            const fd = form ? new FormData(form) : new FormData();
            fd.set('_token', document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '');
            fd.set('packings', JSON.stringify(tasks.map(t => ({ id: isNaN(t.id) ? t.id : Number(t.id), type: t.type }))));
            const res = await fetch(location.origin + '/admin/shipping/download-pickinglist', { method: 'POST', body: fd, credentials: 'include' });
            return res.ok;
        } catch (e) { console.error('[태블릿피킹] Picking 상태 변경 실패', e); return false; }
    }
    function cancelSystemPicking(orders) {
        return new Promise((resolve) => {
            const $ = window.jQuery;
            const packings = orders.filter(o => o.id).map(o => ({ id: o.id, type: o.type }));
            if (!$ || !packings.length) { resolve(false); return; }
            $.ajax({ type: 'POST', dataType: 'json', url: location.origin + '/admin/shipping/ajax_cancel_picking', data: { packings: packings } })
                .done(j => resolve(j && j.status === 'success'))
                .fail(() => resolve(false));
        });
    }

    /* ---------- [v1.19.0] 출고건 1건을 둘이 나눠 피킹 ----------
     *  두 태블릿이 같은 출고건 데이터로 똑같은 결과가 나오도록 계산 (서로 통신하지 않음)
     *  로케이션 순서로 줄을 세우고 수량 합이 절반이 될 때까지 = 1번(앞쪽), 나머지 = 2번(뒤쪽)
     *  쿠지는 같은 세트(같은 기본 JAN) 줄을 한쪽에 몰아 줌 */
    const PART_NAME = { 1: '1番', 2: '2番' };
    function splitPartOf(lines) {
        const groups = new Map();
        lines.forEach(l => {
            const g = l.isKuji ? 'K' + l.janBase : l.key;
            if (!groups.has(g)) groups.set(g, { loc: l.loc, keys: [], total: 0, first: l.key });
            const x = groups.get(g);
            x.keys.push(l.key); x.total += l.total;
            if (locCompare(l.loc, x.loc) < 0) x.loc = l.loc;
        });
        const arr = Array.from(groups.values()).sort((a, b) => locCompare(a.loc, b.loc) || a.first.localeCompare(b.first, 'en', { numeric: true }));
        const total = arr.reduce((a, g) => a + g.total, 0);
        const part = new Map();
        let cum = 0;
        arr.forEach(g => { const pt = cum < total / 2 ? 1 : 2; g.keys.forEach(k => part.set(k, pt)); cum += g.total; });
        return part;
    }
    function applySplit(batch, part) {
        if (batch.orders.length !== 1) return false;
        const all = batch.allLines || batch.lines;
        const pm = splitPartOf(all);
        const mine = all.filter(l => pm.get(l.key) === part);
        const other = all.filter(l => pm.get(l.key) !== part);
        if (!mine.length || !other.length) return false;
        batch.allLines = all;
        batch.lines = mine;
        batch.split = { part: part };
        const o = batch.orders[0];
        o.requests = [`👥 分担ピッキング ${part}/2 (${part === 1 ? '前半' : '後半'}) · もう1台の分と合わせて梱包`].concat((o.requests || []).filter(x => !/^👥 (나눠 피킹|分担ピッキング)/.test(x)));
        Object.keys(batch.picked).forEach(k => { if (!mine.some(l => l.key === k)) delete batch.picked[k]; });
        return true;
    }
    // [v1.21.0] 상품 이미지 크게 보기
    function showBigImage(src, key) {
        if (!src) return;
        const l = PK && PK.batch ? PK.batch.lines.find(x => x.key === key) : null;
        const ov = document.createElement('div');
        ov.style.cssText = 'position:fixed;inset:0;z-index:100001;background:rgba(15,23,42,.92);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;cursor:zoom-out';
        const info = l ? `<div style="color:#fff;font:700 18px/1.4 sans-serif;text-align:center;margin-bottom:12px;max-width:95vw">${l.no ? 'No.' + esc(l.no) + '　' : ''}${esc(l.name || '')}<div style="font-size:15px;font-weight:600;color:#cbd5e1;margin-top:4px">JAN ${esc(l.jan || '')}${l.loc ? '　📍 ' + esc(l.loc) : ''}</div></div>` : '';
        ov.innerHTML = info +
            `<img src="${esc(src)}" alt="" style="max-width:96vw;max-height:${l ? '78vh' : '88vh'};object-fit:contain;background:#fff;border-radius:12px">` +
            '<div style="color:#e2e8f0;font:600 15px sans-serif;margin-top:14px">画面をタップすると閉じます</div>';
        const im = ov.querySelector('img');
        // 원본 이미지를 못 불러오면 썸네일로
        if (l && l.img && l.img !== src) im.addEventListener('error', () => { im.src = l.img; }, { once: true });
        const close = () => { ov.remove(); document.removeEventListener('keydown', onKey, true); };
        const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
        ov.addEventListener('click', close);
        document.addEventListener('keydown', onKey, true);
        document.body.appendChild(ov);
    }

    // [v1.23.0] 피킹 도중 2번에게 넘겨주기 (QR)
    const HANDOFF_RE = /^TPH-(\d+)-([A-Za-z0-9_]+)-(\d+)-([\d.]+)$/;
    const lineIdx = (key) => parseInt(String(key).replace(/^O\d+L/, ''), 10);
    function handoffTag(o, part) {
        o.requests = [`👥 分担ピッキング ${part}/2 · もう1台の分と合わせて梱包`].concat((o.requests || []).filter(x => !/^👥 (나눠 피킹|分担ピッキング)/.test(x)));
    }
    async function showHandoffQR(b) {
        const code = b.split && b.split.code;
        if (!code) return;
        const qid = 'tmtp-hqr-' + Date.now();
        const n = (b.split.handed || []).length;
        modal(`<b>2番のタブレットでこのQRを読んでください</b><br>
            <div id="${qid}" style="display:flex;justify-content:center;margin:14px 0"></div>
            <span style="font-size:14px;color:#475569">2番: 出庫管理画面の [👥 分担を受け取る] → スキャナーかカメラでこのQRを読む<br>渡した分: ${n}行（このタブレットの画面からは消えています）</span>`,
            [{ label: '閉じる', color: '#6b7280' }]);
        try {
            if (!window.QRCode) await loadScript(QR_URL);
            const el = document.getElementById(qid);
            if (el) new window.QRCode(el, { text: code, width: 260, height: 260, correctLevel: 1 });
        } catch (e) {
            const el = document.getElementById(qid);
            if (el) el.textContent = code;
        }
    }
    function onSplitClick() {
        const b = PK.batch;
        if (b.split && b.split.part === 1 && b.split.code) { showHandoffQR(b); return; }
        if (b.split) {
            modal(`このピッキングは2人で分けたうちの<b>${PART_NAME[b.split.part]}</b>担当です。<br><span style="font-size:14px;color:#475569">相手のタブレットの分はこの画面に表示されません。</span>`, [{ label: 'OK', color: '#6b7280' }]);
            return;
        }
        if (b.orders.length !== 1) { modal('2人で分担は出庫依頼<b>1件</b>で始めたピッキングでのみ使えます。', [{ label: 'OK', color: '#6b7280' }]); return; }
        // 아직 하나도 안 집은 줄만 넘길 수 있음. 쿠지는 같은 세트 줄을 한 묶음으로
        const groups = new Map();
        b.lines.forEach(l => {
            const g = l.isKuji ? 'K' + l.janBase : l.key;
            if (!groups.has(g)) groups.set(g, { loc: l.loc, keys: [], total: 0, touched: false, first: l.key });
            const x = groups.get(g);
            x.keys.push(l.key); x.total += l.total;
            if ((b.picked[l.key] || 0) > 0) x.touched = true;
            if (locCompare(l.loc, x.loc) < 0) x.loc = l.loc;
        });
        const free = Array.from(groups.values()).filter(g => !g.touched)
            .sort((a, c) => locCompare(a.loc, c.loc) || a.first.localeCompare(c.first, 'en', { numeric: true }));
        if (free.length < 2) { modal('まだ取っていない行が少ないので分けられません。<br><span style="font-size:14px;color:#475569">このまま1人で続けてください。</span>', [{ label: 'OK', color: '#6b7280' }]); return; }
        const freeTotal = free.reduce((a, g) => a + g.total, 0);
        // 로케이션 뒤쪽부터 절반(수량 기준)을 2번 몫으로
        const give = [];
        let acc = 0;
        for (let k = free.length - 1; k > 0 && acc < freeTotal / 2; k--) { give.unshift(free[k]); acc += free[k].total; }
        const giveKeys = give.flatMap(g => g.keys);
        const keepFree = free.filter(g => !give.includes(g));
        const sumQ = (arr) => arr.reduce((a, g) => a + g.total, 0);
        const firstLoc = give.map(g => g.loc).sort(locCompare)[0];
        modal(`まだ取っていない行を2人で分けますか？<br><br>このタブレット: <b>${keepFree.length}行 · ${sumQ(keepFree)}個</b> (ロケーション前半)<br>2番に渡す: <b>${give.length}行 · ${sumQ(give)}個</b> (ロケーション ${esc(firstLoc)} から後ろ)<br><br><span style="font-size:14px;color:#475569">取り終わった行・途中の行はこのタブレットに残ります。<br>次の画面のQRを2番のタブレットで読んでもらってください。</span>`, [
            { label: '👥 分けてQRを表示', color: '#7c3aed', fn: () => {
                const all = b.allLines || b.lines;
                const o = b.orders[0];
                const code = `TPH-${o.id}-${o.type}-${all.length}-${giveKeys.map(lineIdx).sort((x, y) => x - y).join('.')}`;
                b.allLines = all;
                b.lines = b.lines.filter(l => !giveKeys.includes(l.key));
                b.split = { part: 1, handed: giveKeys, code: code };
                handoffTag(o, 1);
                saveBatch(b); PK.oi = 0; updateSplitUI(); render();
                showHandoffQR(b);
            } },
            { label: 'キャンセル', color: '#6b7280' }
        ]);
    }
    function updateSplitUI() {
        if (!PK) return;
        const b = PK.batch;
        const btn = PK.root.querySelector('[data-act="split"]');
        const ttl = PK.root.querySelector('.hd .ttl');
        if (btn) {
            btn.style.display = (b.orders.length === 1 || b.split) ? '' : 'none';
            btn.textContent = !b.split ? '👥 2人で分担' : (b.split.part === 1 && b.split.code ? '👥 QRを再表示' : `👥 ${PART_NAME[b.split.part]}`);
        }
        if (ttl) ttl.textContent = b.split ? `📱 ピッキング (${b.split.part}/2)` : '📱 ピッキング';
    }
    // [v1.23.0] 2번 태블릿: 1번이 띄운 QR을 읽어서 넘겨받은 줄만으로 시작 (「피킹 중」은 1번이 이미 걸어 둠)
    function openReceive() {
        const cur = loadBatch();
        if (cur) {
            modal('このタブレットに途中のピッキングがあります。<br><span style="font-size:14px;color:#475569">先に [📱 ピッキング再開] から完了か中断をしてください。</span>', [{ label: 'OK', color: '#6b7280' }]);
            return;
        }
        const iid = 'tmtp-recv-' + Date.now();
        modal(`<b>1番のタブレットに表示されたQRを読んでください</b><br>
            <input id="${iid}" type="text" inputmode="none" autocomplete="off" placeholder="ここでスキャン" style="width:100%;box-sizing:border-box;margin-top:12px;font-size:18px;padding:10px 12px;border:2px solid #7c3aed;border-radius:10px">`, [
            { label: '📷 カメラで読む', color: '#7c3aed', fn: () => openCamera((t) => { closeCamera(); receiveHandoff(t); }, '1番のQRを画面の中に合わせてください') },
            { label: 'キャンセル', color: '#6b7280' }
        ]);
        const inp = document.getElementById(iid);
        if (inp) {
            setTimeout(() => inp.focus(), 50);
            inp.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || (e.key === 'Tab' && inp.value.trim())) {
                    e.preventDefault();
                    const v = inp.value; inp.value = '';
                    const m = inp.closest('div[style*="position:fixed"]');
                    if (m) m.remove();
                    receiveHandoff(v);
                }
            });
        }
    }
    async function receiveHandoff(raw) {
        const m = HANDOFF_RE.exec(String(raw || '').trim());
        if (!m) { modal('分担用のQRではありません。<br><span style="font-size:14px;color:#475569">1番のタブレットの [👥 2人で分担] で表示されたQRを読んでください。</span>', [{ label: 'OK', color: '#6b7280' }]); return; }
        const id = m[1], type = m[2], n = parseInt(m[3], 10);
        const idxs = new Set(m[4].split('.').filter(Boolean).map(x => parseInt(x, 10)));
        const box = document.querySelector(`input.sub_checkbox[data-id="${id}"][data-type="${type}"]`) || document.querySelector(`input.sub_checkbox[data-id="${id}"]`);
        const t = box ? readSelectedTasks([box])[0] : { id: id, type: type, outNum: id, receiver: '-', isOcean: false };
        t.type = type;
        const csrf = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
        const ov = overlayMsg('データ読み込み中...');
        let d = null;
        try { d = await fetchOrder(t, csrf); } catch (e) { console.error('[태블릿피킹] 출고건 읽기 실패', t, e); }
        ov.close();
        if (!d || !d.items.length) { modal('商品データを読み込めませんでした。画面を再読み込みしてからもう一度お試しください。', [{ label: 'OK', color: '#6b7280' }]); return; }
        const order = { id: t.id, outNum: t.outNum, receiver: t.receiver, isOcean: t.isOcean, type: t.type, items: d.items, requests: d.requests, requirementMsg: d.requirementMsg };
        const all = buildLines([order]);
        if (all.length !== n) {
            modal(`1番のタブレットと出庫依頼の内容が合いません（${n}行 / ${all.length}行）。<br><span style="font-size:14px;color:#475569">その間に出庫依頼の内容が変わった可能性があります。1番で確認してください。</span>`, [{ label: 'OK', color: '#6b7280' }]);
            return;
        }
        const mine = all.filter(l => idxs.has(lineIdx(l.key)));
        if (!mine.length) { modal('渡された行が見つかりません。1番で確認してください。', [{ label: 'OK', color: '#6b7280' }]); return; }
        const batch = { id: 'B' + Date.now(), createdAt: new Date().toISOString(), orders: [order], lines: mine, allLines: all, picked: {}, failed: [], split: { part: 2 } };
        handoffTag(order, 2);
        saveBatch(batch);
        openPicker(batch);
        toastMsg(`👥 ${mine.length}行を受け取りました`, true);
    }

    async function startBatch(boxes) {
        let tasks = readSelectedTasks(boxes);
        const notes = [];
        // [v1.19.0] ① 시작 직전에 한 번 더 확인 (앞 확인과 이 사이에 다른 태블릿이 가져갔을 수 있음)
        const ov0 = overlayMsg('他のタブレットと重なっていないか再確認中...');
        const taken = await findTakenIds(tasks);
        ov0.close();
        if (taken.size) {
            const gone = tasks.filter(t => taken.has(taskKey(t)));
            tasks = tasks.filter(t => !taken.has(taskKey(t)));
            if (!tasks.length) {
                modal(`選んだ出庫依頼はたった今すべて他の人が開始しました。<br><b>${gone.map(t => esc(t.outNum)).join(', ')}</b>`, [{ label: '再読み込み', color: '#0f766e', fn: () => location.reload() }]);
                return;
            }
            notes.push(`他の人が先に開始したため外した出庫依頼: <b>${gone.map(t => esc(t.outNum)).join(', ')}</b>`);
        }
        // [v1.19.0] ② 「피킹 중」으로 변경. 실패하면 시작하지 않음 (다른 태블릿에 그대로 보여서 중복됨)
        for (;;) {
            const ovMark = overlayMsg('ピッキング中に変更中...');
            const ok = await markSystemPicking(tasks);
            ovMark.close();
            if (ok) break;
            const v = await ask('システムを「ピッキング中」に変更できませんでした。<br><span style="font-size:14px;color:#475569">このまま始めると他のタブレットにも同じ出庫依頼が表示され、重複してピッキングするおそれがあります。</span>', [
                { label: '再試行', color: '#0f766e', v: 'retry' },
                { label: 'キャンセル', color: '#6b7280', v: 'stop' }
            ]);
            if (v !== 'retry') return;
        }
        // [v1.19.0] ③ 서버에서 실제로 「피킹 중」이 됐는지 확인. 안 된 건은 한 번 더, 그래도 안 되면 뺌
        const ovChk = overlayMsg('「ピッキング中」の反映を確認中...');
        let st = await fetchPickingState(tasks);
        let notMarked = st ? tasks.filter(t => st.get(taskKey(t)) === 'free') : [];
        if (notMarked.length) {
            await markSystemPicking(notMarked);
            st = await fetchPickingState(notMarked);
            notMarked = st ? notMarked.filter(t => st.get(taskKey(t)) === 'free') : [];
        }
        ovChk.close();
        if (notMarked.length) {
            tasks = tasks.filter(t => !notMarked.includes(t));
            notes.push(`「ピッキング中」に変わらなかったため外した出庫依頼: <b>${notMarked.map(t => esc(t.outNum)).join(', ')}</b><br><span style="font-size:13px;color:#475569">（他の人と重なるおそれがあるため今回のピッキングから外しました）</span>`);
            if (!tasks.length) { modal(notes.join('<br><br>'), [{ label: '再読み込み', color: '#6b7280', fn: () => location.reload() }]); return; }
        }
        if (!st) notes.push('<span style="font-size:14px">サーバーの一覧を再取得できず、「ピッキング中」の反映は確認できませんでした。</span>');
        const csrf = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
        const ov = overlayMsg(`データ読み込み中... (0 / ${tasks.length})`);
        let done = 0;
        const failed = [];
        const failedTasks = [];
        const orders = await runLimited(tasks, 6, async (t) => {
            try {
                const d = await fetchOrder(t, csrf);
                return { id: t.id, outNum: t.outNum, receiver: t.receiver, isOcean: t.isOcean, type: t.type, items: d.items, requests: d.requests, requirementMsg: d.requirementMsg };
            } catch (e) {
                console.error('[태블릿피킹] 출고건 읽기 실패', t, e);
                failed.push(t.outNum);
                failedTasks.push(t);
                return null;
            } finally {
                done++; ov.set(`データ読み込み中... (${done} / ${tasks.length})`);
            }
        });
        ov.close();
        // [v1.19.0] 목록에 못 넣은 출고건(불러오기 실패·상품 0개)은 「피킹 중」을 풀어서 다른 사람이 할 수 있게
        orders.forEach((o, i) => { if (o && !o.items.length) failedTasks.push(tasks[i]); });
        const released = failedTasks.length ? await cancelSystemPicking(failedTasks) : true;
        const okOrders = orders.filter(o => o && o.items.length);
        if (!okOrders.length) { modal(`商品データを読み込めませんでした。画面を再読み込みしてからもう一度お試しください。${released ? '' : '<br><span style="font-size:14px;color:#dc2626">「ピッキング中」を解除できませんでした。出庫管理画面でピッキングを取り消してください。</span>'}`, [{ label: 'OK', color: '#6b7280' }]); return; }
        const batch = {
            id: 'B' + Date.now(),
            createdAt: new Date().toISOString(),
            orders: okOrders,
            lines: buildLines(okOrders),
            picked: {},
            failed: failed
        };
        saveBatch(batch);
        openPicker(batch);
        if (failedTasks.length) notes.push(`読み込めずリストに入れなかった出庫依頼: <b>${failedTasks.map(t => esc(t.outNum)).join(', ')}</b><br><span style="font-size:13px;color:${released ? '#475569' : '#dc2626'}">${released ? '「ピッキング中」は解除しておきました。' : '「ピッキング中」を解除できませんでした。出庫管理画面でピッキングを取り消してください。'}</span>`);
        if (notes.length) modal(notes.join('<br><br>'), [{ label: 'OK', color: '#6b7280' }]);
    }

    // [v1.19.0] 이어하기: 그 사이 시스템에서 「피킹 중」이 풀린 출고건(다른 사람이 PICKING취소·포장)이 있으면 알려 줌
    async function resumeBatch(b) {
        if (!b) { injectResumeButton(); return; }
        if (!isPackingList()) { openPicker(b); return; }
        const ov = overlayMsg('出庫依頼の状態を確認中...');
        const st = await fetchPickingState(b.orders.filter(o => o.id));
        ov.close();
        const freed = st ? b.orders.filter(o => o.id && st.get(taskKey(o)) === 'free') : [];
        if (!freed.length) { openPicker(b); return; }
        const v = await ask(`次の出庫依頼はシステム上で「ピッキング中」が<b style="color:#dc2626">解除されています</b>。<br><b>${freed.map(o => esc(o.outNum)).join(', ')}</b><br><span style="font-size:14px;color:#475569">誰かがピッキングを取り消したか、他の人が開始した可能性があります。確認してから続けてください。</span>`, [
            { label: 'もう一度「ピッキング中」にして続ける', color: '#0f766e', v: 'mark' },
            { label: 'そのまま続ける', color: '#6b7280', v: 'go' }
        ]);
        if (v === 'mark') await markSystemPicking(freed.map(o => ({ id: o.id, type: o.type })));
        openPicker(b);
    }

    // [v1.19.0] 같은 태블릿에서 창을 두 개 열었을 때: 다른 창에서 바뀌면 이 창도 최신으로
    window.addEventListener('storage', (e) => {
        if (e.key !== STORE_KEY) return;
        const nb = loadBatch();
        if (PK && PK.batch) {
            if (!nb || nb.id !== PK.batch.id) {
                closePicker(true);
                modal('別のウィンドウでこのピッキングが終了または変更されました。<br>ウィンドウは1つだけ使ってください。', [{ label: 'OK', color: '#6b7280', fn: () => injectResumeButton() }]);
                return;
            }
            PK.batch.picked = nb.picked;
            try { render(); } catch (err) {}
        }
        injectResumeButton();
    });

    function batchStats(b) {
        let total = 0, picked = 0, linesDone = 0;
        b.lines.forEach(l => {
            const p = Math.min(b.picked[l.key] || 0, l.total);
            total += l.total; picked += p; if (p >= l.total) linesDone++;
        });
        return { total, picked, linesDone, lines: b.lines.length };
    }

    /* ==========================================================
     * 피킹 화면 (태블릿 전체화면)
     * ========================================================== */
    const CSS = `
    #tmtp{position:fixed;inset:0;z-index:99999;background:#f1f5f9;font-family:"Malgun Gothic","Hiragino Sans","Meiryo",sans-serif;color:#0f172a;display:flex;flex-direction:column;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}
    #tmtp *{box-sizing:border-box}
    #tmtp .hd{background:#0f172a;color:#fff;padding:10px 14px;display:flex;flex-wrap:wrap;align-items:center;gap:10px}
    #tmtp .hd .ttl{font-weight:800;font-size:18px;white-space:nowrap}
    #tmtp .hd .prog{flex:1;min-width:180px}
    #tmtp .hd .ptxt{font-size:15px;font-weight:700;margin-bottom:4px}
    #tmtp .hd .ptxt b{font-size:22px}
    #tmtp .bar{height:10px;background:#334155;border-radius:5px;overflow:hidden}
    #tmtp .bar i{display:block;height:100%;background:#22c55e;transition:width .2s}
    #tmtp .hb{border:none;border-radius:10px;padding:12px 16px;font-size:16px;font-weight:800;color:#fff;background:#334155;min-height:48px}
    #tmtp .hb.done{background:#16a34a}
    #tmtp .hb.on{background:#0ea5e9}
    #tmtp .sub{background:#fff;border-bottom:1px solid #cbd5e1;padding:8px 14px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
    #tmtp .sub input{flex:1;min-width:160px;font-size:18px;padding:10px 12px;border:2px solid #94a3b8;border-radius:10px;-webkit-user-select:text;user-select:text}
    #tmtp .sub .sb{border:2px solid #0f172a;background:#fff;border-radius:10px;padding:9px 14px;font-size:15px;font-weight:800;min-height:46px}
    #tmtp .sub .sb.on{background:#0f172a;color:#fff}
    #tmtp .list{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:10px 12px 120px}
    #tmtp .locH{font-size:13px;font-weight:800;color:#475569;margin:14px 4px 6px;letter-spacing:.5px}
    #tmtp .card{background:#fff;border:2px solid #cbd5e1;border-radius:14px;margin-bottom:10px;display:flex;align-items:stretch;overflow:hidden;transition:background .15s,border-color .15s}
    #tmtp .card.part{border-color:#f59e0b;background:#fffbeb}
    #tmtp .card.full{border-color:#86efac;background:#f0fdf4;opacity:.62}
    #tmtp .card.flash{border-color:#22c55e;box-shadow:0 0 0 4px rgba(34,197,94,.45)}
    #tmtp .card.over{border-color:#dc2626;box-shadow:0 0 0 4px rgba(220,38,38,.4)}
    #tmtp .loc{width:118px;flex:none;background:#0f172a;color:#fff;display:flex;align-items:center;justify-content:center;text-align:center;font-size:24px;font-weight:900;padding:6px;word-break:break-all;line-height:1.1}
    #tmtp .card.full .loc{background:#16a34a}
    #tmtp .body{flex:1;min-width:0;padding:10px 12px;display:flex;gap:12px}
    #tmtp .img{width:72px;height:72px;flex:none;border-radius:8px;background:#f1f5f9;border:1px solid #e2e8f0;display:flex;align-items:center;justify-content:center;overflow:hidden}
    #tmtp .img img{max-width:100%;max-height:100%;object-fit:contain}
    #tmtp .info{flex:1;min-width:0}
    #tmtp .nm{font-size:16px;font-weight:700;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
    #tmtp .jan{font-size:14px;color:#475569;margin-top:3px;font-family:Consolas,monospace}
    #tmtp .jan b{font-size:20px;color:#0f172a}
    #tmtp .opt{display:inline-block;margin-top:4px;font-size:13px;font-weight:800;background:#fef3c7;border:1px solid #f59e0b;border-radius:6px;padding:1px 6px}
    #tmtp .alloc{margin-top:6px;display:flex;flex-wrap:wrap;gap:5px}
    #tmtp .chip{font-size:13px;font-weight:700;border:1.5px solid #94a3b8;border-radius:6px;padding:2px 7px;background:#fff;white-space:nowrap}
    #tmtp .chip b{font-size:15px}
    #tmtp .chip.oc{border-color:#0284c7;color:#0369a1}
    #tmtp .cnt{width:150px;flex:none;border-left:2px dashed #cbd5e1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:8px}
    #tmtp .num{font-size:34px;font-weight:900;line-height:1}
    #tmtp .num small{font-size:20px;color:#64748b}
    #tmtp .pcs{font-size:12px;font-weight:800;color:#b45309}
    #tmtp .btns{display:flex;gap:6px}
    #tmtp .mb{border:none;border-radius:8px;min-width:52px;min-height:40px;font-size:15px;font-weight:900;background:#e2e8f0;color:#0f172a}
    #tmtp .mb.all{background:#0f766e;color:#fff}
    #tmtp .empty{text-align:center;color:#16a34a;font-size:22px;font-weight:900;padding:60px 10px}
    #tmtp .toast{position:fixed;left:50%;top:18%;transform:translateX(-50%);z-index:100001;padding:16px 26px;border-radius:14px;font-size:22px;font-weight:900;color:#fff;box-shadow:0 10px 30px rgba(0,0,0,.35);pointer-events:none;max-width:90vw;text-align:center}
    #tmtp-cam{position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.92);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px}
    #tmtp-cam video{width:min(92vw,720px);max-height:62vh;border-radius:12px;background:#000;object-fit:cover}
    #tmtp-cam .cmsg{color:#fff;font-size:18px;font-weight:700;font-family:sans-serif}
    #tmtp-cam button{border:none;border-radius:12px;padding:14px 28px;font-size:18px;font-weight:900;background:#fff}
    @media (max-width:700px){#tmtp .loc{width:84px;font-size:18px}#tmtp .cnt{width:112px}#tmtp .num{font-size:26px}#tmtp .img{width:52px;height:52px}}
    
    #tmtp .tabs{background:#e2e8f0;padding:8px 12px;display:flex;gap:8px;overflow-x:auto;-webkit-overflow-scrolling:touch;align-items:center}
    #tmtp .tabs .nv{border:none;border-radius:10px;min-width:56px;min-height:48px;font-size:22px;font-weight:900;background:#0f172a;color:#fff;flex:none}
    #tmtp .oc{flex:none;border:2px solid #94a3b8;background:#fff;border-radius:10px;padding:6px 12px;font-size:16px;font-weight:900;min-height:48px;color:#0f172a}
    #tmtp .oc small{display:block;font-size:12px;font-weight:700;color:#475569}
    #tmtp .oc.cur{border-color:#0f766e;background:#0f766e;color:#fff}
    #tmtp .oc.cur small{color:#ccfbf1}
    #tmtp .oc.done{border-color:#16a34a;background:#dcfce7}
    #tmtp .oc.cur.done{background:#16a34a;color:#fff}
    #tmtp .obox{background:#fff;border:3px solid #0f172a;border-radius:14px;padding:10px 14px;margin-bottom:10px}
    #tmtp .obox.ocean{border-color:#0284c7}
    #tmtp .obox .r1{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
    #tmtp .obox .on{font-size:30px;font-weight:900;letter-spacing:1px}
    #tmtp .obox .rv{font-size:16px;font-weight:700;color:#334155}
    #tmtp .obox .op{margin-left:auto;font-size:20px;font-weight:900}
    #tmtp .obox .op.trkc{border:3px solid #0f172a;border-radius:10px;padding:4px 14px;font-size:24px;text-align:right;line-height:1.1}
    #tmtp .obox .op.trkc b{font-size:36px;color:#d00}
    #tmtp .obox .op.trkc small{display:block;font-size:14px;color:#475569}
    #tmtp .tag{display:inline-block;font-size:15px;font-weight:900;border-radius:6px;padding:2px 8px;margin:4px 6px 0 0;border:2px solid #0f172a}
    #tmtp .tag.red{background:#c62828;border-color:#c62828;color:#fff}
    #tmtp .tag.blue{border-color:#0284c7;color:#0369a1}
    #tmtp .memo{margin-top:6px;font-size:16px;font-weight:800;color:#c62828;white-space:pre-wrap;border-left:4px solid #c62828;padding-left:8px}
    #tmtp .kb{margin-top:8px;border:3px solid #d00;background:#fff4f4;border-radius:8px;padding:6px 10px;font-size:16px;font-weight:900;display:flex;flex-wrap:wrap;align-items:center;gap:8px}
    #tmtp .kb.warn{border-color:#e69500;background:#fff8e6}
    #tmtp .kb .big{font-size:26px;color:#d00}
    #tmtp .kb button{border:none;border-radius:8px;padding:8px 12px;font-size:14px;font-weight:900;background:#6b7280;color:#fff}
    #tmtp .card .no{width:58px;flex:none;display:flex;align-items:center;justify-content:center;font-size:20px;font-weight:900;background:#f1f5f9;border-right:1px solid #e2e8f0}
    #tmtp .card.main{background:#fff9c4;border-color:#e6b800}
    #tmtp .card.half{background:#e3f2fd;border-color:#64b5f6}
    #tmtp .card.ksub .nm,#tmtp .card.ksub .jan{color:#555;font-weight:500}
    #tmtp .card.ksub .jan b{color:#555}
    #tmtp .card .sb2{color:#ff3e1d;font-weight:900;margin-right:4px}
    #tmtp .qty{width:104px;flex:none;display:flex;flex-direction:column;align-items:center;justify-content:center;border-left:1px solid #e2e8f0;padding:4px}
    #tmtp .qty .q{font-size:32px;font-weight:900;color:#d00;line-height:1}
    #tmtp .qty .st{font-size:15px;font-weight:900;color:#ff3e1d;margin-top:2px}
    #tmtp .qty .pc{font-size:13px;font-weight:900;color:#1565c0;margin-top:2px;text-align:center}
    #tmtp .qty .sp{font-size:20px;font-weight:900;color:#fff;background:#1565c0;border-radius:6px;padding:1px 6px;margin-top:3px;white-space:nowrap}
    #tmtp .qty .sp.setin{background:#6a1b9a}
    #tmtp .qty .sp.unk{background:#e65100;font-size:15px}
    #tmtp .card.setin{background:#f3e5f5}
    #tmtp .card.unk{background:#fff3e0}
    #tmtp .qty .spw{font-size:12px;font-weight:900;color:#fff;background:#c62828;border-radius:4px;padding:1px 4px;margin-top:2px}
    #tmtp .qty .warn{font-size:12px;font-weight:900;color:#fff;background:#e69500;border-radius:4px;padding:1px 4px;margin-top:2px}
    #tmtp .lcs{width:150px;flex:none;display:flex;flex-direction:column;align-items:center;justify-content:center;border-left:1px solid #e2e8f0;padding:4px;text-align:center;font-size:17px;font-weight:900;line-height:1.3;word-break:break-all}
    #tmtp .lcs .tk{font-size:12px;font-weight:700;color:#3b82f6;margin-top:3px}
    #tmtp .card.full .lcs{background:#16a34a;color:#fff}
    #tmtp .card.full .lcs .tk{color:#dcfce7}
    #tmtp .card.trk .tkl{font-size:13px;font-weight:800;color:#64748b}
    #tmtp .card.trk .tkn{font-size:20px;font-family:Consolas,monospace;color:#334155;word-break:break-all}
    #tmtp .card.trk .tkn b{font-size:34px;color:#0f172a}
    #tmtp .card.trk .lcs{width:200px;font-size:24px}
        @media (max-width:900px){#tmtp .lcs{width:110px;font-size:15px}#tmtp .qty{width:84px}#tmtp .qty .q{font-size:26px}#tmtp .card .no{width:44px;font-size:16px}#tmtp .obox .on{font-size:24px}}
    
    /* ===== [v1.12.0] 큰 화면 레이아웃: 카드를 화면 폭 전체 격자로, 글자·이미지 크게 (A−/A+ 로 배율 조절: --z) ===== */
    #tmtp{--z:1}
    #tmtp .list{padding:calc(12px*var(--z)) calc(14px*var(--z)) 160px}
    #tmtp .card{display:grid;align-items:stretch;min-height:calc(170px*var(--z));margin-bottom:calc(14px*var(--z));border-width:3px;border-radius:16px;
        grid-template-columns:calc(66px*var(--z)) calc(190px*var(--z)) minmax(0,1fr) calc(160px*var(--z)) calc(230px*var(--z)) calc(200px*var(--z));
        grid-template-areas:"no img info qty lcs cnt"}
    #tmtp .card .body{display:contents}
    #tmtp .card .no{grid-area:no;width:auto;font-size:calc(30px*var(--z))}
    #tmtp .img[data-zimg]{cursor:zoom-in}
    #tmtp .card .img{grid-area:img;width:auto;height:auto;margin:calc(10px*var(--z));border-radius:12px;align-self:center;aspect-ratio:1/1}
    #tmtp .card .img img{width:100%;height:100%;object-fit:contain}
    #tmtp .card .info{grid-area:info;padding:calc(12px*var(--z)) calc(14px*var(--z));display:flex;flex-direction:column;justify-content:center;gap:calc(6px*var(--z))}
    #tmtp .card .nm{font-size:calc(24px*var(--z));line-height:1.25;-webkit-line-clamp:3}
    #tmtp .card .jan{font-size:calc(20px*var(--z));margin-top:0}
    #tmtp .card .jan b{font-size:calc(40px*var(--z));letter-spacing:1px}
    #tmtp .card .opt{font-size:calc(22px*var(--z));padding:2px 10px;border-width:2px;align-self:flex-start}
    #tmtp .card .qty{grid-area:qty;width:auto;border-left:2px solid #e2e8f0}
    #tmtp .card .qty .q{font-size:calc(70px*var(--z))}
    #tmtp .card .qty .st{font-size:calc(22px*var(--z))}
    #tmtp .card .qty .pc{font-size:calc(19px*var(--z));line-height:1.25}
    #tmtp .card .qty .warn{font-size:calc(17px*var(--z));padding:3px 6px}
    #tmtp .card .lcs{grid-area:lcs;width:auto;font-size:calc(36px*var(--z));line-height:1.2;border-left:2px solid #e2e8f0;background:#f8fafc;padding:calc(8px*var(--z))}
    #tmtp .card .lcs .tk{font-size:calc(18px*var(--z))}
    #tmtp .card .cnt{grid-area:cnt;width:auto;border-left:3px dashed #cbd5e1;gap:calc(10px*var(--z))}
    #tmtp .card .num{font-size:calc(56px*var(--z))}
    #tmtp .card .num small{font-size:calc(30px*var(--z))}
    #tmtp .card .mb{min-width:calc(78px*var(--z));min-height:calc(62px*var(--z));font-size:calc(22px*var(--z));border-radius:12px}
    /* 배송대행 Tracking 줄 (이미지 없음) */
    #tmtp .card.trk{grid-template-columns:calc(66px*var(--z)) minmax(0,1fr) calc(160px*var(--z)) calc(230px*var(--z)) calc(200px*var(--z));grid-template-areas:"no info qty lcs cnt"}
    #tmtp .card.trk .tkl{font-size:calc(18px*var(--z))}
    #tmtp .card.trk .tkn{font-size:calc(28px*var(--z))}
    #tmtp .card.trk .tkn b{font-size:calc(52px*var(--z))}
    #tmtp .card.trk .lcs{width:auto;font-size:calc(40px*var(--z))}
    /* 출고건 머리·탭·버튼 */
    #tmtp .obox{padding:calc(12px*var(--z)) calc(18px*var(--z));margin-bottom:calc(14px*var(--z))}
    #tmtp .obox .on{font-size:calc(42px*var(--z))}
    #tmtp .obox .rv{font-size:calc(22px*var(--z))}
    #tmtp .obox .op{font-size:calc(26px*var(--z))}
    #tmtp .obox .op.trkc{font-size:calc(28px*var(--z))}
    #tmtp .obox .op.trkc b{font-size:calc(52px*var(--z))}
    #tmtp .obox .op.trkc small{font-size:calc(16px*var(--z))}
    #tmtp .tag{font-size:calc(20px*var(--z));padding:3px 10px}
    #tmtp .memo{font-size:calc(22px*var(--z))}
    #tmtp .kb{font-size:calc(19px*var(--z))}
    #tmtp .kb .big{font-size:calc(32px*var(--z))}
    #tmtp .oc{font-size:calc(20px*var(--z));min-height:calc(56px*var(--z));padding:6px 16px}
    #tmtp .oc small{font-size:calc(14px*var(--z))}
    #tmtp .tabs .nv{min-width:calc(64px*var(--z));min-height:calc(56px*var(--z));font-size:calc(26px*var(--z))}
    #tmtp .sub input{font-size:calc(20px*var(--z));min-height:calc(52px*var(--z))}
    #tmtp .sub .zb{border:2px solid #0f172a;background:#fff;border-radius:10px;min-width:56px;min-height:46px;font-size:18px;font-weight:900}
    #tmtp .empty{font-size:calc(30px*var(--z))}
    /* 세로 화면 등 폭이 좁을 때: 상품 정보를 윗줄, 수량·로케이션·체크를 아랫줄로 */
    @media (max-width:1100px){
        #tmtp .card{grid-template-columns:calc(56px*var(--z)) calc(150px*var(--z)) minmax(0,1fr) minmax(0,1.2fr) minmax(0,1fr);
            grid-template-areas:"no img info info info" "no img qty lcs cnt"}
        #tmtp .card .qty,#tmtp .card .lcs,#tmtp .card .cnt{border-top:2px solid #e2e8f0}
        #tmtp .card.trk{grid-template-columns:calc(56px*var(--z)) minmax(0,1fr) minmax(0,1.2fr) minmax(0,1fr);grid-template-areas:"no info info info" "no qty lcs cnt"}
    }
    /* ===== [v1.13.0] 전체 목록 (종이 피킹리스트처럼) ===== */
    #tmtp-all{position:fixed;inset:0;z-index:100000;background:rgba(15,23,42,.55);display:flex;justify-content:center;align-items:stretch;padding:calc(10px*var(--z))}
    #tmtp-all .pan{background:#fff;border-radius:14px;width:100%;max-width:1500px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 10px 40px rgba(0,0,0,.4)}
    #tmtp-all .ah{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:calc(10px*var(--z)) 14px;background:#1e293b;color:#fff}
    #tmtp-all .ah .t{font-size:calc(22px*var(--z));font-weight:900}
    #tmtp-all .ah .s{font-size:calc(16px*var(--z));flex:1;min-width:180px}
    #tmtp-all .ah button{border:0;border-radius:10px;padding:calc(10px*var(--z)) calc(16px*var(--z));font-size:calc(17px*var(--z));font-weight:800;background:#475569;color:#fff;cursor:pointer}
    #tmtp-all .ah button.on{background:#0ea5e9}
    #tmtp-all .ah button.x{background:#dc2626}
    #tmtp-all .ab{overflow:auto;-webkit-overflow-scrolling:touch;padding:calc(10px*var(--z)) 12px 40px}
    #tmtp-all .os{margin-bottom:calc(14px*var(--z));border:2px solid #cbd5e1;border-radius:12px;overflow:hidden}
    #tmtp-all .os.cur{border-color:#0ea5e9;box-shadow:0 0 0 3px rgba(14,165,233,.25)}
    #tmtp-all .oh{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:calc(8px*var(--z)) 12px;background:#f1f5f9;cursor:pointer}
    #tmtp-all .os.done .oh{background:#dcfce7}
    #tmtp-all .oh .n{font-size:calc(22px*var(--z));font-weight:900;font-family:Consolas,monospace}
    #tmtp-all .oh .r{font-size:calc(17px*var(--z));font-weight:700;color:#334155}
    #tmtp-all .oh .p{margin-left:auto;font-size:calc(19px*var(--z));font-weight:900}
    #tmtp-all .oh .go{font-size:calc(14px*var(--z));color:#0369a1;font-weight:800}
    #tmtp-all table{width:100%;border-collapse:collapse;table-layout:fixed}
    #tmtp-all th{background:#e2e8f0;font-size:calc(14px*var(--z));padding:4px 6px;text-align:left;color:#334155}
    #tmtp-all td{border-top:1px solid #e2e8f0;padding:calc(7px*var(--z)) 6px;font-size:calc(17px*var(--z));vertical-align:middle;word-break:normal;overflow-wrap:anywhere}
    #tmtp-all tr.ln{cursor:pointer}
    #tmtp-all tr.ln:active td{background:#e0f2fe}
    #tmtp-all td.ck{text-align:center;font-size:calc(28px*var(--z));font-weight:900;color:#94a3b8}
    #tmtp-all tr.full td{background:#f8fafc;color:#94a3b8}
    #tmtp-all tr.full td.ck{color:#16a34a}
    #tmtp-all tr.full .nm{text-decoration:line-through}
    #tmtp-all tr.part td{background:#fef9c3}
    #tmtp-all tr.part td.ck{color:#ca8a04}
    #tmtp-all td.no{text-align:center;font-weight:800}
    #tmtp-all .nm{font-weight:700}
    #tmtp-all .jn{font-family:Consolas,monospace;color:#475569;font-size:calc(15px*var(--z))}
    #tmtp-all .jn b{font-size:calc(21px*var(--z));color:#0f172a}
    #tmtp-all tr.full .jn b{color:#94a3b8}
    #tmtp-all .op2{display:inline-block;margin-top:2px;padding:0 6px;border-radius:6px;background:#ede9fe;color:#5b21b6;font-size:calc(13px*var(--z));font-weight:700}
    #tmtp-all td.q{text-align:center;font-size:calc(24px*var(--z));font-weight:900}
    #tmtp-all td.q small{display:block;font-size:calc(13px*var(--z));font-weight:700;color:#7c3aed;line-height:1.25}
    #tmtp-all td.q small.w{color:#dc2626}
    #tmtp-all td.lc{font-weight:800;font-size:calc(18px*var(--z))}
    #tmtp-all td.pk{text-align:center;font-weight:900;font-size:calc(20px*var(--z))}
    #tmtp-all td.ck{padding:4px}
    #tmtp-all .ckb{width:calc(62px*var(--z));height:calc(62px*var(--z));border:3px solid #64748b;border-radius:12px;background:#fff;color:#64748b;font-size:calc(30px*var(--z));font-weight:900;line-height:1;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;margin:0 auto;padding:0}
    #tmtp-all .ckb small{font-size:calc(12px*var(--z));font-weight:800}
    #tmtp-all .ckb:active{transform:scale(.93)}
    #tmtp-all tr.part .ckb{border-color:#ca8a04;color:#a16207;background:#fef08a}
    #tmtp-all tr.full .ckb{border-color:#16a34a;background:#16a34a;color:#fff}
    #tmtp-all .hint{font-size:calc(13px*var(--z));color:#cbd5e1;width:100%}
    #tmtp-all .emp{text-align:center;padding:40px;font-size:calc(22px*var(--z));font-weight:800;color:#16a34a}
`;

    let PK = null; // 현재 열린 피킹 화면 상태

    function openPicker(batch) {
        if (!batch) return;
        closePicker(true);
        if (!document.getElementById('tmtp-css')) {
            const st = document.createElement('style'); st.id = 'tmtp-css'; st.textContent = CSS; document.head.appendChild(st);
        }
        const root = document.createElement('div');
        root.id = 'tmtp';
        root.innerHTML = `
            <div class="hd">
                <div class="ttl">📱 ピッキング</div>
                <div class="prog"><div class="ptxt"></div><div class="bar"><i></i></div></div>
                <button class="hb" data-act="all" style="background:#1d4ed8">📋 全体リスト</button>
                <button class="hb" data-act="split" style="background:#7c3aed">👥 2人で分担</button>
                <button class="hb" data-act="cam">📷 カメラ</button>
                <button class="hb" data-act="pause">⏸ 中断</button>
                <button class="hb" data-act="cancel" style="background:#7f1d1d">✖ キャンセル</button>
                <button class="hb done" data-act="finish">✅ 完了</button>
            </div>
            <div class="tabs"></div>
            <div class="sub">
                <input type="text" inputmode="none" placeholder="JAN · Tracking スキャン (⌨で手入力)" autocomplete="off" autocapitalize="off" spellcheck="false">
                <button class="zb" data-kbd="1" title="キーボードで入力">⌨</button>
                <button class="zb" data-zoom="-1" title="文字を小さく">A−</button>
                <button class="zb" data-zoom="1" title="文字を大きく">A＋</button>
                <button class="sb on" data-flt="todo">未完了</button>
                <button class="sb" data-flt="all">全体</button>
            </div>
            <div class="list"></div>`;
        document.body.appendChild(root);
        document.documentElement.style.overflow = 'hidden';

        PK = { batch: batch, root: root, filter: 'todo', keyBuf: '', keyAt: 0, oi: firstOpenOrder(batch, 0) };
        // [v1.12.0] 글자·이미지 배율 (태블릿마다 기억)
        let z0 = 1;
        // 저장된 배율이 없으면 화면 폭에 맞춰 시작 (넓은 화면일수록 크게)
        z0 = window.innerWidth >= 1700 ? 1.3 : (window.innerWidth >= 1400 ? 1.15 : 1);
        try { const sv = parseFloat(localStorage.getItem(ZOOM_KEY)); if (sv) z0 = sv; } catch (e) {}
        setZoom(z0, true);
        const input = root.querySelector('.sub input');

        // [v1.22.0] 스캔 입력칸 포커스 유지 (화면 키보드는 inputmode="none" 으로 숨김)
        const keepFocus = () => {
            if (!PK || PK.root !== root || !document.body.contains(input)) return;
            if (document.getElementById('tmtp-cam')) return;
            const ae = document.activeElement;
            if (ae === input) return;
            if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT' || ae.isContentEditable)) return;
            try { input.focus({ preventScroll: true }); } catch (err) { input.focus(); }
        };
        PK.keepFocus = keepFocus;
        PK.onAnyClick = () => setTimeout(keepFocus, 0);
        document.addEventListener('click', PK.onAnyClick, true);
        PK.onVis = () => { if (!document.hidden) setTimeout(keepFocus, 50); };
        document.addEventListener('visibilitychange', PK.onVis);
        input.addEventListener('blur', () => {
            if (input.inputMode !== 'none') input.inputMode = 'none';   // 손입력 끝나면 키보드 다시 숨김
        });

        root.addEventListener('click', (e) => {
            const kbd = e.target.closest('[data-kbd]');
            if (kbd) {
                e.stopPropagation();
                input.inputMode = 'numeric';
                input.blur();
                setTimeout(() => { input.focus(); }, 30);
                return;
            }
            const actBtn = e.target.closest('[data-act]');
            if (actBtn) {
                const a = actBtn.dataset.act;
                if (a === 'pause') closePicker();
                else if (a === 'finish') onFinish();
                else if (a === 'cam') openCamera();
                else if (a === 'all') openAllList();
                else if (a === 'cancel') onCancelBatch();
                else if (a === 'split') onSplitClick();
                return;
            }
            const zb = e.target.closest('[data-zoom]');
            if (zb) { setZoom(PK.zoom + parseInt(zb.dataset.zoom, 10) * 0.1); return; }
            const flt = e.target.closest('[data-flt]');
            if (flt) { PK.filter = flt.dataset.flt; render(); return; }
            const oc = e.target.closest('[data-oi]');
            if (oc) { PK.oi = parseInt(oc.dataset.oi, 10) || 0; render(); PK.root.querySelector('.list').scrollTop = 0; return; }
            const nv = e.target.closest('[data-nav]');
            if (nv) { moveOrder(parseInt(nv.dataset.nav, 10)); return; }
            const kr = e.target.closest('[data-kreg]');
            if (kr) { registerKujiLocal(kr.dataset.kreg, kr.dataset.grades || ''); return; }
            if (e.target.closest('[data-ksheet]')) { window.open(KUJI_SHEET_EDIT_URL, '_blank'); return; }
            if (e.target.closest('[data-kreload]')) { refreshKujiSheet(true); refreshSetPcs(true); toastMsg('セット基準シートを再読み込み中...', true); return; }
            const mb = e.target.closest('.mb');
            const card = e.target.closest('.card');
            // [v1.21.0] 이미지를 누르면 크게 보기 (피킹 수량은 올리지 않음)
            const zi = e.target.closest('[data-zimg]');
            if (zi && card) { showBigImage(zi.dataset.zimg, card.dataset.key); return; }
            if (!card) return;
            const key = card.dataset.key;
            if (mb) {
                if (mb.dataset.d === 'minus') addPick(key, -1);
                else if (mb.dataset.d === 'all') setPick(key, 'all');
                return;
            }
            addPick(key, +1);
        });

        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || (e.key === 'Tab' && input.value.trim())) { e.preventDefault(); const v = input.value; input.value = ''; handleScan(v); }
        });

        // 블루투스 스캐너: 입력칸을 누르지 않아도 빠르게 들어오는 숫자열 + Enter 를 스캔으로 처리
        // [v1.22.0] 글자 간격 200ms, Unidentified 키는 코드로 읽기, Enter/Tab 둘 다 끝으로 인식
        PK.onKey = (e) => {
            if (!PK || document.activeElement === input) return;
            if (document.getElementById('tmtp-cam')) return;
            const ae = document.activeElement;
            if (ae && ae !== input && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable)) return;
            const now = Date.now();
            if (now - (PK.keyAt || 0) > 200) PK.keyBuf = '';
            PK.keyAt = now;
            let ch = e.key;
            if (!ch || ch === 'Unidentified' || ch === 'Process') {
                const m = /^(?:Digit|Numpad)(\d)$/.exec(e.code || '') || /^Key([A-Z])$/.exec(e.code || '');
                ch = m ? m[1] : '';
            }
            if (ch === 'Enter' || ch === 'Tab' || e.keyCode === 13) {
                if ((PK.keyBuf || '').length >= 6) { e.preventDefault(); e.stopPropagation(); handleScan(PK.keyBuf); }
                PK.keyBuf = '';
            } else if (ch && ch.length === 1 && /[0-9A-Za-z\-]/.test(ch)) {
                PK.keyBuf = (PK.keyBuf || '') + ch;
            }
        };
        document.addEventListener('keydown', PK.onKey, true);

        updateSplitUI();
        render();
        injectResumeButton();
        setTimeout(keepFocus, 100);
        refreshKujiSheet(false);
        refreshSetPcs(true);   // [v1.15.0] 피킹 화면을 열 때마다 최신 세트 낱개수
    }

    const ZOOM_KEY = 'tmTabletPicking.zoom';
    function setZoom(z, silent) {
        z = Math.round(Math.min(1.6, Math.max(0.7, z)) * 10) / 10;
        if (PK) { PK.zoom = z; PK.root.style.setProperty('--z', String(z)); }
        try { localStorage.setItem(ZOOM_KEY, String(z)); } catch (e) {}
        if (PK && !silent) toastMsg('文字サイズ ' + Math.round(z * 100) + '%', true);
    }
    function closePicker(silent) {
        const r = document.getElementById('tmtp');
        if (r) r.remove();
        closeCamera();
        if (PK && PK.onKey) document.removeEventListener('keydown', PK.onKey, true);
        if (PK && PK.onAnyClick) document.removeEventListener('click', PK.onAnyClick, true);
        if (PK && PK.onVis) document.removeEventListener('visibilitychange', PK.onVis);
        PK = null;
        document.documentElement.style.overflow = '';
        if (!silent) injectResumeButton();
    }

    // [v1.7.0] 배송대행은 Tracking(상자) 단위, 그 외는 상품 개수
    const isDelivery = (o) => String((o && o.type) || '').includes('delivery');
    const unitOf = (o) => isDelivery(o) ? '箱' : '個';
    function orderStats(b, oi) {
        let t = 0, p = 0;
        b.lines.forEach(l => { if (l.oi !== oi) return; t += l.total; p += Math.min(b.picked[l.key] || 0, l.total); });
        return { t: t, p: p, done: t > 0 && p >= t };
    }
    function firstOpenOrder(b, from) {
        const n = b.orders.length;
        for (let k = 0; k < n; k++) { const oi = (from + k) % n; if (!orderStats(b, oi).done) return oi; }
        return Math.min(from, n - 1);
    }
    function moveOrder(d) {
        if (!PK) return;
        const n = PK.batch.orders.length;
        PK.oi = (PK.oi + d + n) % n;
        render();
        PK.root.querySelector('.list').scrollTop = 0;
    }
    function registerKujiLocal(base, gradesCsv) {
        const grades = String(gradesCsv || '').split(',').filter(Boolean).map(g => '-' + g).join(', ');
        let grade = prompt('[' + base + '] 基準になる等級を入力してください\n(リストにある等級: ' + grades + ')', '1');
        if (!grade) return;
        grade = grade.replace(/-/g, '').trim();
        const per = parseInt(prompt('-' + grade + ' 等級は1セットに何個ですか？', '2'), 10);
        if (!per || per < 1) return;
        try {
            const local = JSON.parse(localStorage.getItem(KUJI_LOCAL_KEY) || '{}') || {};
            local[base] = { grade: grade, perSet: per };
            localStorage.setItem(KUJI_LOCAL_KEY, JSON.stringify(local));
        } catch (e) { toastMsg('保存失敗', false); return; }
        render();
    }

    function kujiBannerHtml(map) {
        return Object.keys(map).map(base => {
            const k = map[base];
            let cls = 'kb warn', body = '';
            if (k.status === 'ok') { cls = 'kb'; body = `<span class="big">${k.sets}セット</span><span style="font-size:13px;font-weight:600;color:#444">(${gLabel(k.conf.grade)} 基準 ${k.conf.perSet}個 = 1セット)</span>`; }
            else if (k.status === 'odd') body = `<span class="big">${fmtSets(k.sets)}セット ⚠ 数量確認</span><span style="font-size:13px;font-weight:600;color:#444">(${gLabel(k.conf.grade)} 現在 ${k.refQty}個 / 1セット ${k.conf.perSet}個)</span>`;
            else if (k.status === 'noref') body = `<span>基準等級 ${gLabel(k.conf.grade)} がリストにありません → セット数を確認してください</span>`;
            else body = `<span>セット基準 未登録</span><button data-ksheet="1" style="background:#e69500">📋 シートに登録</button><button data-kreload="1" style="background:#0f766e">🔄 再読み込み</button><button data-kreg="${esc(base)}" data-grades="${esc(k.grades.join(','))}">このタブレットに仮登録</button>`;
            return `<div class="${cls}"><span>🎯 ${esc(k.name)} (${esc(base)}) :</span>${body}</div>`;
        }).join('') + (Object.keys(map).length && kujiSheet.error ? `<div class="kb warn" style="font-size:13px">⚠ セット基準シートを読み込めませんでした (${esc(kujiSheet.error)}) — スクリプト内の基準と仮登録のみ使用中</div>` : '');
    }

    function render(flashKey, flashCls) {
        if (!PK) return;
        const b = PK.batch;
        const st = batchStats(b);
        const pct = st.total ? Math.round(st.picked / st.total * 100) : 0;
        PK.root.querySelector('.ptxt').innerHTML = `<b>${st.picked}</b> / ${st.total}　(出庫 ${b.orders.filter((o, i) => orderStats(b, i).done).length} / ${b.orders.length}件 完了)`;
        PK.root.querySelector('.bar i').style.width = pct + '%';
        PK.root.querySelectorAll('[data-flt]').forEach(x => x.classList.toggle('on', x.dataset.flt === PK.filter));

        // 출고건 탭
        const tabs = PK.root.querySelector('.tabs');
        tabs.innerHTML = (b.orders.length > 1 ? '<button class="nv" data-nav="-1">◀</button>' : '') +
            b.orders.map((o, oi) => {
                const s2 = orderStats(b, oi);
                return `<button class="oc${oi === PK.oi ? ' cur' : ''}${s2.done ? ' done' : ''}" data-oi="${oi}">${s2.done ? '✓ ' : ''}${esc(o.outNum)}<small>${s2.p} / ${s2.t}</small></button>`;
            }).join('') +
            (b.orders.length > 1 ? '<button class="nv" data-nav="1">▶</button>' : '');
        const curTab = tabs.querySelector('.oc.cur');
        if (curTab && curTab.scrollIntoView) curTab.scrollIntoView({ inline: 'center', block: 'nearest' });

        const oi = PK.oi;
        const o = b.orders[oi];
        const os = orderStats(b, oi);
        const kmap = kujiInfoFor(b, oi);

        // 출고건 정보 (포장 화면 머리 부분처럼)
        const tags = (o.requests || []).map(x => `<span class="tag${/무검품|無検品/.test(x) ? ' red' : ''}">${esc(x)}</span>`).join('') +
            (o.isOcean ? '<span class="tag blue">海運(OCEAN)</span>' : '');
        let html = `<div class="obox${o.isOcean ? ' ocean' : ''}">
            <div class="r1"><span class="on">${esc(o.outNum)}</span><span class="rv">${esc(o.receiver)}</span>${isDelivery(o) ? `<span class="op trkc">📦 箱 <b>${os.t}</b>個<small>Tracking ${b.lines.filter(x => x.oi === oi && x.isTrk).length}件 · ${os.done ? '✅ ' : ''}チェック ${os.p} / ${os.t}</small></span>` : `<span class="op">${os.done ? '✅ ' : ''}${os.p} / ${os.t} ${unitOf(o)}</span>`}</div>
            ${tags ? `<div>${tags}</div>` : ''}
            ${o.requirementMsg ? `<div class="memo">${esc(o.requirementMsg)}</div>` : ''}
            ${kujiBannerHtml(kmap)}
        </div>`;

        if (b.lines.some(l => l.oi === oi && l.isTrk && !l.boxKnown)) html += '<div class="kb warn" style="font-size:13px;margin:0 0 10px">＊ ロケーションのないTrackingがあります（未入庫？）。現物を確認してください。</div>';
        let shown = 0;
        b.lines.forEach(l => {
            if (l.oi !== oi) return;
            const p = Math.min(b.picked[l.key] || 0, l.total);
            const full = p >= l.total;
            if (PK.filter === 'todo' && full && l.key !== flashKey) return;
            shown++;
            const jan = String(l.jan);
            const janHtml = jan.length > 4 ? `${esc(jan.slice(0, -4))}<b>${esc(jan.slice(-4))}</b>` : `<b>${esc(jan)}</b>`;
            if (l.isTrk) {
                // [v1.7.0] 배송대행 Tracking 줄: 상품 정보 없이 Tracking 번호 + 로케이션만
                const cls = 'card trk' + (full ? ' full' : '') + (l.key === flashKey ? ' ' + (flashCls || 'flash') : '');
                html += `
                <div class="${cls}" data-key="${esc(l.key)}">
                    <div class="no">${esc(l.no)}</div>
                    <div class="body"><div class="info">
                        <div class="tkl">Tracking</div>
                        <div class="tkn">${janHtml}</div>
                    </div></div>
                    <div class="qty"><div class="q">${l.total}</div><div class="st">箱${l.boxKnown ? '' : ' ＊'}</div></div>
                    <div class="lcs">${l.locs.map(x => esc(x.name)).join('<br>')}</div>
                    <div class="cnt">
                        <div class="num">${full ? '✓ ' : ''}${p}<small> / ${l.total}</small></div>
                        <div class="btns"><button class="mb" data-d="minus">−1</button><button class="mb all" data-d="all">${l.total > 1 ? '全部' : 'チェック'}</button></div>
                    </div>
                </div>`;
                return;
            }
            // 수량 칸: 쿠지 세트 / 옵션 PCS
            let qtyExtra = '';
            let rowCls = '';
            if (l.isMain && l.setDiv > 0) { qtyExtra = `<div class="st">(${Math.floor(l.total / l.setDiv)} set)</div>`; rowCls = ' main'; }
            else if (l.isKuji && !l.isMain && !l.isSub) {
                let m = jan.trim().match(/^(\d{8,14})\s*-\s*([0-9A-Za-z]+)$/);
                if (!m) { const pm = jan.trim().match(/^(\d{8,14})$/); if (pm) m = [pm[0], pm[1], '']; }
                const k = m ? kmap[m[1]] : null;
                if (k && (k.status === 'ok' || k.status === 'odd') && String(k.conf.grade) === m[2]) { qtyExtra = `<div class="st">(${fmtSets(k.sets)} set)</div>`; rowCls = ' main'; }
            }
            // [v1.8.0] 세트 개수 (포장 화면 옵션 / 상품명 "nP SET")
            const sp = setPcsOf(l);
            if (sp) {
                // [v1.15.0] 입고 때 등록한 1세트 낱개수
                // [v1.16.0] 낱개 입고 = 파랑 "수량=낱개", 세트 입고 = 보라 "수량=세트", 확인 필요 = 주황
                if (sp.half) qtyExtra += `<div class="sp">${sp.sets}セット</div><div class="pc">× ${sp.pcs}個入<br>= 計 ${sp.pieces}個</div>`;
                else if (sp.unit === 'set') qtyExtra += `<div class="sp setin">セット${sp.pieces ? ` (=${sp.pieces}個)` : ''}</div><div class="pc">数量=セット数${sp.pcs > 1 ? ` · 1セット ${sp.pcs}個入` : ''}</div>`;
                else if (sp.unit === 'unknown' || sp.unit === 'checking') qtyExtra += `<div class="sp unk">${sp.unit === 'checking' ? '確認中…' : '⚠ バラ？セット？'}</div><div class="pc">${sp.pcs > 1 ? `1セット ${sp.pcs}個入 · ` : ''}管理者に確認</div>`;
                else qtyExtra += `<div class="sp">= ${sp.sets}セット</div><div class="pc">数量=バラ · 1セット ${sp.pcs}個入</div>` +
                      (sp.rem || !sp.sets ? `<div class="spw">⚠ ${sp.sets ? '余り ' + sp.rem + '個' : '1セット未満'}</div>` : '');
                rowCls = sp.unit === 'set' ? ' setin' : (sp.unit === 'unknown' || sp.unit === 'checking' ? ' unk' : ' half');
            } else if (l.pset > 0 && !l.isKuji) {
                qtyExtra += `<div class="pc">${l.pset}P SET${l.sets ? `<br>× ${l.sets}セット` : ''}</div>`; rowCls = ' half';
            } else if (l.pcs > 0 && (l.isHalf || !l.isKuji)) {
                const u = l.unit || 'セット';
                qtyExtra += `<div class="pc">${l.total}${esc(u)} × ${l.pcs}個入<br>= 計 ${l.total * l.pcs}個</div>`; rowCls = ' half';
            } else if (l.isHalf || (l.isSetName && !l.isKuji)) qtyExtra += '<div class="warn">⚠ セット入数 未記載</div>';
            if (l.isSub) rowCls += ' ksub';
            const locHtml = l.locs.map(x => `${esc(x.name)} : ${x.qty}個`).join('<br>') +
                (l.tracking ? `<div class="tk">…${esc(String(l.tracking).slice(-6))}</div>` : '');
            const cls = 'card' + rowCls + (full ? ' full' : (p > 0 ? ' part' : '')) + (l.key === flashKey ? ' ' + (flashCls || 'flash') : '');
            html += `
                <div class="${cls}" data-key="${esc(l.key)}">
                    <div class="no">${esc(l.no)}</div>
                    <div class="body">
                        <div class="img"${l.img ? ` data-zimg="${esc(l.imgL || l.img)}"` : ''}>${l.img ? `<img src="${esc(l.img)}" alt="">` : ''}</div>
                        <div class="info">
                            <div class="nm">${l.isSub ? '<span class="sb2">└</span>' : ''}${esc(l.name)}</div>
                            <div class="jan">${janHtml}</div>
                            ${l.option ? `<span class="opt">${esc(l.option)}</span>` : ''}
                        </div>
                    </div>
                    <div class="qty"><div class="q">${l.total}</div>${qtyExtra}</div>
                    <div class="lcs">${locHtml}</div>
                    <div class="cnt">
                        <div class="num">${full ? '✓ ' : ''}${p}<small> / ${l.total}</small></div>
                        <div class="btns"><button class="mb" data-d="minus">−1</button><button class="mb all" data-d="all">全部</button></div>
                    </div>
                </div>`;
        });
        if (!shown) {
            const next = firstOpenOrder(b, (oi + 1) % b.orders.length);
            html += (st.picked >= st.total)
                ? `<div class="empty">🎉 すべての出庫依頼のピッキング完了<br><span style="font-size:16px;color:#475569">右上の「✅ 完了」を押して仕分けリストを印刷してください</span></div>`
                : `<div class="empty">✅ この出庫依頼はピッキング完了<br><button class="hb" style="background:#0f766e;margin-top:14px" data-oi="${next}">次の出庫依頼 ${esc(b.orders[next].outNum)} ▶</button></div>`;
        }
        const list = PK.root.querySelector('.list');
        const scrollTop = list.scrollTop;
        list.innerHTML = html;
        list.scrollTop = scrollTop;
        if (flashKey) {
            const el = list.querySelector(`.card[data-key="${cssEsc(flashKey)}"]`);
            if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
        renderAllList();
    }
    function cssEsc(s) { return String(s).replace(/[^A-Za-z0-9_-]/g, ''); }

    // ===== [v1.13.0] 전체 목록: 종이 피킹리스트처럼 모든 출고건·상품을 한 화면에 =====
    function setTextOf(l, kmap) {
        // 수량 아래 작은 글씨 (세트 정보) — 피킹 카드와 같은 기준
        if (l.isTrk) return `<small>箱${l.boxKnown ? '' : ' ＊ ロケーションなし'}</small>`;
        const t = [];
        if (l.isMain && l.setDiv > 0) t.push(Math.floor(l.total / l.setDiv) + ' set');
        else if (l.isKuji && !l.isMain && !l.isSub) {
            let m = String(l.jan).trim().match(/^(\d{8,14})\s*-\s*([0-9A-Za-z]+)$/);
            if (!m) { const pm = String(l.jan).trim().match(/^(\d{8,14})$/); if (pm) m = [pm[0], pm[1], '']; }
            const k = m ? kmap[m[1]] : null;
            if (k && (k.status === 'ok' || k.status === 'odd') && String(k.conf.grade) === m[2]) t.push(fmtSets(k.sets) + ' set');
        }
        let warn = false;
        const sp = setPcsOf(l);
        if (sp) {
            if (sp.half) t.push(sp.sets + 'セット × ' + sp.pcs + '個入 = ' + sp.pieces + '個');
            else if (sp.unit === 'set') t.push('数量=セット数' + (sp.pcs > 1 ? ' (= ' + sp.pieces + '個, 1セット ' + sp.pcs + '個入)' : ''));
            else if (sp.unit === 'unknown' || sp.unit === 'checking') { t.push('⚠ バラ？セット？要確認' + (sp.pcs > 1 ? ' (1セット ' + sp.pcs + '個入)' : '')); warn = true; }
            else { t.push('= ' + sp.sets + 'セット (1セット ' + sp.pcs + '個入)' + (sp.rem ? ' ⚠ 余り ' + sp.rem + '個' : '')); if (sp.rem || !sp.sets) warn = true; }
        } else if (l.pset > 0 && !l.isKuji) t.push(l.pset + 'P SET' + (l.sets ? ' × ' + l.sets + 'セット' : ''));
        else if (l.pcs > 0 && (l.isHalf || !l.isKuji)) t.push(l.total + (l.unit || 'セット') + ' × ' + l.pcs + '個入 = ' + (l.total * l.pcs) + '個');
        else if (l.isHalf || (l.isSetName && !l.isKuji)) { t.push('⚠ セット入数 未記載'); warn = true; }
        return t.length ? `<small${warn ? ' class="w"' : ''}>${t.map(esc).join('<br>')}</small>` : '';
    }
    function openAllList() {
        if (!PK) return;
        let ov = document.getElementById('tmtp-all');
        if (!ov) {
            ov = document.createElement('div');
            ov.id = 'tmtp-all';
            ov.innerHTML = `<div class="pan">
                <div class="ah"><span class="t">📋 全体リスト</span><span class="s"></span>
                    <button data-af="all">全体</button><button data-af="todo">残りのみ</button>
                    <button class="x" data-aclose="1">✖ 閉じる</button>
                    <span class="hint">左の □ を押すと1個ずつチェック · 行を押すとその商品の画面へ移動</span></div>
                <div class="ab"></div></div>`;
            ov.addEventListener('click', (e) => {
                e.stopPropagation();
                if (e.target === ov || e.target.closest('[data-aclose]')) { closeAllList(); return; }
                const f = e.target.closest('[data-af]');
                if (f) { PK.allFilter = f.dataset.af; renderAllList(); return; }
                const ck = e.target.closest('[data-ck]');
                if (ck) { allListCheck(ck.dataset.ck); return; }
                const ln = e.target.closest('[data-lkey]');
                if (ln) {
                    const l = PK.batch.lines.find(x => x.key === ln.dataset.lkey);
                    closeAllList();
                    if (l) { PK.oi = l.oi; render(l.key); }
                    return;
                }
                const oh = e.target.closest('[data-aoi]');
                if (oh) { PK.oi = parseInt(oh.dataset.aoi, 10) || 0; closeAllList(); render(); PK.root.querySelector('.list').scrollTop = 0; }
            });
            PK.root.appendChild(ov);
        }
        if (!PK.allFilter) PK.allFilter = 'all';
        renderAllList();
        const cur = ov.querySelector('.os.cur');
        if (cur) cur.scrollIntoView({ block: 'start' });
    }
    // [v1.14.0] 전체 목록에서 바로 체크: □ → +1 / ✓ → 빼기·해제 선택
    function allListCheck(key) {
        if (!PK) return;
        const b = PK.batch;
        const l = b.lines.find(x => x.key === key);
        if (!l) return;
        const p = Math.min(b.picked[key] || 0, l.total);
        if (p < l.total) {
            beep(true);
            toastMsg(`No.${esc(l.no)}　${p + 1} / ${l.total}`, true);
            addPick(key, +1);
            return;
        }
        const nm = l.isTrk ? 'Tracking …' + esc(String(l.jan).slice(-6)) : esc(l.name);
        modal(`<b>No.${esc(l.no)}</b> ${nm}<br>すでに全部チェック済みです (${p} / ${l.total})。`, [
            ...(l.total > 1 ? [{ label: '1個減らす', color: '#ca8a04', fn: () => addPick(key, -1) }] : []),
            { label: 'チェックをすべて解除', color: '#dc2626', fn: () => { b.picked[key] = 0; saveBatch(b); render(); } },
            { label: '閉じる', color: '#6b7280' }
        ]);
    }
    function closeAllList() {
        const ov = document.getElementById('tmtp-all');
        if (ov) ov.remove();
    }
    function renderAllList() {
        const ov = document.getElementById('tmtp-all');
        if (!ov || !PK) return;
        const b = PK.batch;
        const st = batchStats(b);
        const doneN = b.orders.filter((o, i) => orderStats(b, i).done).length;
        ov.querySelector('.s').innerHTML = `出庫 <b>${doneN}</b> / ${b.orders.length}件 完了　·　ピッキング <b>${st.picked}</b> / ${st.total}`;
        ov.querySelectorAll('[data-af]').forEach(x => x.classList.toggle('on', x.dataset.af === PK.allFilter));
        let html = '';
        b.orders.forEach((o, oi) => {
            const os = orderStats(b, oi);
            if (PK.allFilter === 'todo' && os.done) return;
            const kmap = kujiInfoFor(b, oi);
            const del = isDelivery(o);
            let rows = '';
            b.lines.forEach(l => {
                if (l.oi !== oi) return;
                const p = Math.min(b.picked[l.key] || 0, l.total);
                const full = p >= l.total;
                if (PK.allFilter === 'todo' && full) return;
                const jan = String(l.jan);
                const janHtml = jan.length > 4 ? `${esc(jan.slice(0, -4))}<b>${esc(jan.slice(-4))}</b>` : `<b>${esc(jan)}</b>`;
                const locTxt = l.isTrk ? l.locs.map(x => esc(x.name)).join('<br>')
                    : l.locs.map(x => esc(x.name) + (l.locs.length > 1 ? ' : ' + x.qty : '')).join('<br>');
                const nameCell = l.isTrk
                    ? `<div class="jn">${janHtml}</div>`
                    : `<div class="nm">${l.isSub ? '└ ' : ''}${esc(l.name)}</div><div class="jn">${janHtml}</div>${l.option ? `<span class="op2">${esc(l.option)}</span>` : ''}`;
                rows += `<tr class="ln${full ? ' full' : (p > 0 ? ' part' : '')}" data-lkey="${esc(l.key)}">
                    <td class="ck"><button type="button" class="ckb" data-ck="${esc(l.key)}">${full ? '✓' : (p > 0 ? `${p}<small>/${l.total}</small>` : '□')}${!full && l.total > 1 && p === 0 ? '<small>+1</small>' : ''}</button></td><td class="no">${esc(l.no)}</td><td>${nameCell}</td>
                    <td class="q">${l.total}${setTextOf(l, kmap)}</td>
                    <td class="lc">${locTxt || '-'}</td><td class="pk">${p} / ${l.total}</td></tr>`;
            });
            const muk = (o.requests || []).filter(x => /무검품|無検品/.test(x)).map(x => `<span class="tag red">${esc(x)}</span>`).join('');
            html += `<div class="os${oi === PK.oi ? ' cur' : ''}${os.done ? ' done' : ''}">
                <div class="oh" data-aoi="${oi}"><span class="n">${os.done ? '✅ ' : ''}${esc(o.outNum)}</span><span class="r">${esc(o.receiver || '')}</span>${muk}
                    <span class="p">${os.p} / ${os.t} ${unitOf(o)}</span><span class="go">この出庫依頼へ ▶</span></div>
                <table><colgroup><col style="width:calc(76px*var(--z))"><col style="width:calc(56px*var(--z))"><col><col style="width:calc(160px*var(--z))"><col style="width:calc(170px*var(--z))"><col style="width:calc(100px*var(--z))"></colgroup>
                <thead><tr><th>チェック</th><th>No</th><th>${del ? 'Tracking' : '商品名 / JAN'}</th><th>${del ? '箱' : '数量'}</th><th>ロケーション</th><th>ピッキング</th></tr></thead>
                <tbody>${rows}</tbody></table></div>`;
        });
        if (!html) html = '<div class="emp">🎉 残りのピッキングはありません</div>';
        const ab = ov.querySelector('.ab');
        const top = ab.scrollTop;
        ab.innerHTML = html;
        ab.scrollTop = top;
    }


    // 한 줄에 +1 하고, 출고건이 다 끝나면 다음 출고건으로 넘어감
    function afterPick(l) {
        const b = PK.batch;
        const os = orderStats(b, l.oi);
        if (os.done) {
            const st = batchStats(b);
            if (st.picked >= st.total) { toastMsg('🎉 すべての出庫依頼のピッキング完了', true); render(l.key); return; }
            toastMsg(`✅ ${esc(b.orders[l.oi].outNum)} 完了 → 次の出庫依頼`, true);
            render(l.key);
            setTimeout(() => { if (PK && PK.oi === l.oi) { PK.oi = firstOpenOrder(b, (l.oi + 1) % b.orders.length); render(); PK.root.querySelector('.list').scrollTop = 0; } }, 900);
            return;
        }
        render(l.key);
    }
    function addPick(key, d) {
        const b = PK.batch;
        const l = b.lines.find(x => x.key === key);
        if (!l) return;
        const cur = b.picked[key] || 0;
        const next = Math.max(0, Math.min(l.total, cur + d));
        if (d > 0 && cur >= l.total) { beep(false); toastMsg('数量オーバー', false); render(key, 'over'); return; }
        b.picked[key] = next;
        saveBatch(b);
        if (d > 0) afterPick(l); else render(key);
    }
    function setPick(key, v) {
        const b = PK.batch;
        const l = b.lines.find(x => x.key === key);
        if (!l) return;
        b.picked[key] = v === 'all' ? l.total : v;
        saveBatch(b);
        afterPick(l);
    }
    function pickOne(l) {
        const b = PK.batch;
        if ((b.picked[l.key] || 0) >= l.total) { beep(false); toastMsg('数量オーバー', false); render(l.key, 'over'); return; }
        b.picked[l.key] = (b.picked[l.key] || 0) + 1;
        saveBatch(b);
        beep(true);
        toastMsg(`No.${esc(l.no)}　${b.picked[l.key]} / ${l.total}`, true);
        afterPick(l);
    }
    // 등급 표시: 잔코드에서 JAN 뒤에 붙은 부분 (-1, -A, S10, -H)
    function gradeOf(l) {
        const rest = String(l.jan).trim().slice(String(l.janBase).length).trim();
        if (l.isMain) return 'メイン(セット)' + (rest ? ' ' + rest : '');
        return rest || '';
    }

    // [v1.5.0] 스캔: 지금 보고 있는 출고건 안에서만 찾음.
    //  - 잔코드 전체가 같거나, 잔코드 앞의 JAN(13자리 등)이 같으면 해당
    //  - 같은 JAN에 등급(-1, -2, -A …)이 여러 개면 화면에서 고르게 함
    //  - 다른 출고건 상품이면 알려 주고 그 출고건으로 이동할 수 있게 함
    function handleScan(raw) {
        if (!PK) return;
        const code = normJan(raw);
        if (!code) return;
        const b = PK.batch;
        const match = (l) => l.janN === code || normJan(l.janBase) === code;
        const cur = b.lines.filter(l => l.oi === PK.oi && match(l));
        if (!cur.length) {
            const other = b.lines.filter(match);
            beep(false);
            if (other.length) {
                const ois = Array.from(new Set(other.map(l => l.oi)));
                modal(`この商品は今の出庫依頼（<b>${esc(b.orders[PK.oi].outNum)}</b>）ではなく<br><b style="color:#dc2626">${ois.map(i => esc(b.orders[i].outNum)).join(', ')}</b> の商品です。`,
                    ois.map(i => ({ label: `${b.orders[i].outNum} へ移動`, color: '#0f766e', fn: () => { PK.oi = i; render(); PK.root.querySelector('.list').scrollTop = 0; } }))
                        .concat([{ label: '閉じる', color: '#6b7280' }]));
            } else if (b.split && b.allLines && b.allLines.some(match)) {
                const op = b.split.part === 1 ? 2 : 1;
                toastMsg(`この商品は<b>${PART_NAME[op]}</b>担当の分です<br><span style="font-size:16px">取らずに元の場所に置いてください</span>`, false);
            } else {
                toastMsg(`リストにないJAN<br><span style="font-size:16px">${esc(raw)}</span>`, false);
            }
            return;
        }
        const exact = cur.filter(l => l.janN === code);
        const pool = exact.length ? exact : cur;
        const open = pool.filter(l => (b.picked[l.key] || 0) < l.total);
        if (!open.length) { beep(false); toastMsg('この商品はすでに全部ピッキング済みです', false); render(pool[0].key, 'over'); return; }
        if (open.length === 1) { pickOne(open[0]); return; }
        // 같은 바코드에 등급·옵션이 여러 개 → 고르기
        beep(true);
        modal(`同じバーコードの商品が<b>${open.length}件</b>あります。<br>取った商品を選んでください。`,
            open.map(l => ({
                label: `No.${l.no}  ${gradeOf(l)}${l.option ? ' [' + l.option + ']' : ''}  ${l.loc}  (${b.picked[l.key] || 0}/${l.total})`,
                color: l.isMain ? '#b45309' : '#0f766e',
                fn: () => pickOne(l)
            })).concat([{ label: 'キャンセル', color: '#6b7280' }]), true);
    }

    let toastTimer = null;
    function toastMsg(html, ok) {
        const host = document.getElementById('tmtp') || document.body;
        let t = document.getElementById('tmtp-toast');
        if (!t) { t = document.createElement('div'); t.id = 'tmtp-toast'; t.className = 'toast'; }
        if (!document.getElementById('tmtp')) t.style.cssText = 'position:fixed;left:50%;top:18%;transform:translateX(-50%);z-index:100001;padding:14px 24px;border-radius:12px;font-size:18px;font-weight:900;color:#fff;';
        host.appendChild(t);
        t.innerHTML = html;
        t.style.background = ok ? '#16a34a' : '#dc2626';
        t.style.display = 'block';
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { t.style.display = 'none'; }, ok ? 900 : 2200);
    }

    /* ---------- 카메라 JAN 스캔 ---------- */
    let camState = null;
    async function openCamera(cb, hint) {
        closeCamera();
        const onScan = typeof cb === 'function' ? cb : handleScan;
        const hintText = hint || 'JANバーコードを画面の中に合わせてください';
        const wrap = document.createElement('div');
        wrap.id = 'tmtp-cam';
        if (!document.getElementById('tmtp')) wrap.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.92);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px';
        wrap.innerHTML = `<div class="cmsg" style="color:#fff;font-size:18px;font-weight:700">${esc(hintText)}</div><video playsinline muted style="max-width:94vw;max-height:70vh;border-radius:12px"></video><button style="min-width:160px;min-height:52px;border:none;border-radius:12px;font-size:18px;font-weight:900">閉じる</button>`;
        document.body.appendChild(wrap);
        wrap.querySelector('button').onclick = closeCamera;
        const video = wrap.querySelector('video');
        const msg = wrap.querySelector('.cmsg');
        camState = { wrap: wrap, stop: null, last: '', lastAt: 0 };
        const onCode = (text) => {
            const now = Date.now();
            if (text === camState.last && now - camState.lastAt < 1500) return; // 같은 바코드 연속 인식 방지
            camState.last = text; camState.lastAt = now;
            onScan(text);
        };
        try {
            if ('BarcodeDetector' in window) {
                const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
                video.srcObject = stream; await video.play();
                const det = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'qr_code'] });
                let alive = true;
                camState.stop = () => { alive = false; stream.getTracks().forEach(t => t.stop()); };
                const loop = async () => {
                    if (!alive) return;
                    try { const r = await det.detect(video); if (r && r[0]) onCode(r[0].rawValue); } catch (e) {}
                    setTimeout(loop, 150);
                };
                loop();
            } else {
                msg.textContent = 'カメラ準備中...';
                if (!window.ZXing) await loadScript(ZXING_URL);
                const reader = new window.ZXing.BrowserMultiFormatReader();
                camState.stop = () => { try { reader.reset(); } catch (e) {} };
                msg.textContent = hintText;
                await reader.decodeFromConstraints({ video: { facingMode: 'environment' } }, video, (res) => { if (res) onCode(res.getText()); });
            }
        } catch (e) {
            console.error('[태블릿피킹] 카메라 오류', e);
            msg.textContent = 'カメラを起動できません: ' + (e.message || e) + ' (ブラウザのカメラ権限を確認してください)';
        }
    }
    function closeCamera() {
        if (camState) { try { camState.stop && camState.stop(); } catch (e) {} camState.wrap.remove(); camState = null; }
    }

    /* ==========================================================
     * 완료 → 仕分けリスト 인쇄
     * ========================================================== */
    // 집은 개수를 출고건에 앞에서부터 배분하고, 모자란 만큼은 欠品
    function allocate(batch) {
        const per = batch.orders.map(() => []);
        batch.lines.forEach(l => {
            let left = Math.min(batch.picked[l.key] || 0, l.total);
            l.alloc.forEach(a => {
                const got = Math.min(left, a.qty); left -= got;
                per[a.oi].push({ loc: l.loc, jan: l.jan, name: l.name, option: l.option, pcs: l.pcs, img: l.img, tracking: a.tracking, need: a.qty, got: got });
            });
        });
        per.forEach(rows => rows.sort((x, y) => locCompare(x.loc, y.loc)));
        return per;
    }

    // [v1.1.0] 피킹 취소: 시스템 Picking 상태를 풀어서 다른 사람이 가져갈 수 있게 함
    function onCancelBatch() {
        const b = PK.batch;
        if (b.split) {
            modal(`分担ピッキング（${PART_NAME[b.split.part]}）をキャンセルしますか？`, [
                { label: '自分の分だけやめる', color: '#dc2626', fn: () => {
                    modal('このタブレットの進捗だけ消しました。<br><span style="font-size:14px;color:#475569">「ピッキング中」はそのままです（相手のタブレットは継続）。自分の分は相手に任せるか、もう一度 [一緒にピッキング] で始めてください。</span>', [{ label: 'OK', color: '#6b7280', fn: () => location.reload() }]);
                    clearBatch(); closePicker(true);
                } },
                { label: '2人ともやめる (ピッキング中を解除)', color: '#7f1d1d', fn: async () => {
                    const ov = overlayMsg('キャンセル中...');
                    const ok = await cancelSystemPicking(b.orders);
                    ov.close();
                    if (!ok) { modal('システムのピッキング取消に失敗しました。<br>出庫管理画面でピッキングを取り消してください。', [{ label: 'OK', color: '#6b7280' }]); return; }
                    clearBatch(); closePicker(); location.reload();
                } },
                { label: '戻る', color: '#6b7280' }
            ], true);
            return;
        }
        modal(`このピッキング（出庫${b.orders.length}件）をキャンセルしますか？<br><span style="font-size:14px;color:#475569">システムの「ピッキング中」を解除し、他の人がピッキングできる状態に戻します。</span>`, [
            { label: 'キャンセルする', color: '#dc2626', fn: async () => {
                const ov = overlayMsg('キャンセル中...');
                const ok = await cancelSystemPicking(b.orders);
                ov.close();
                if (!ok) { modal('システムのピッキング取消に失敗しました。<br>出庫管理画面でピッキングを取り消してください。', [{ label: 'OK', color: '#6b7280' }]); return; }
                clearBatch(); closePicker(); location.reload();
            } },
            { label: '戻る', color: '#6b7280' }
        ]);
    }

    function onFinish() {
        const b = PK.batch;
        const st = batchStats(b);
        const short = b.lines.filter(l => (b.picked[l.key] || 0) < l.total);
        const doPrint = () => choosePaper((paper) => {
            const ok = printSortSheet(b, paper);
            if (!ok) return;
            modal('仕分けリストを開きました。<br>このピッキングを終了しますか？', [
                { label: '終了', color: '#16a34a', fn: () => { clearBatch(); closePicker(); } },
                { label: '続ける', color: '#6b7280' }
            ]);
        });
        if (short.length) {
            const listHtml = short.slice(0, 8).map(l => `<li><b>${esc(b.orders[l.oi].outNum)}</b> No.${esc(l.no)}　${esc(l.loc)}　${l.isTrk ? 'Tracking …' + esc(String(l.tracking).slice(-6)) : esc(l.name).slice(0, 20)}　<b>${(b.picked[l.key] || 0)}/${l.total}</b></li>`).join('');
            modal(`まだ<b style="color:#dc2626">${st.total - st.picked}個</b>残っています。<ul style="text-align:left;font-size:14px;margin:8px 0">${listHtml}${short.length > 8 ? `<li>…ほか ${short.length - 8}行</li>` : ''}</ul>残りは「欠品」として印刷しますか？`, [
                { label: '欠品として印刷', color: '#dc2626', fn: doPrint },
                { label: '戻る', color: '#6b7280' }
            ]);
        } else doPrint();
    }

    // [v1.1.0] 용지 선택: A4(일반 프린터) / 80mm·58mm(블루투스 모바일·영수증 프린터)
    const PAPER_KEY = 'tmTabletPicking.paper';
    function choosePaper(cb) {
        let last = 'a4';
        try { last = localStorage.getItem(PAPER_KEY) || 'a4'; } catch (e) {}
        const opts = [
            { v: 'a4', label: '🖨 A4' },
            { v: '100', label: '🧾 100mm ロール紙' },
            { v: '80', label: '🧾 80mm ロール紙' },
            { v: '58', label: '🧾 58mm ロール紙' }
        ];
        opts.sort((x, y) => (y.v === last) - (x.v === last));
        modal('印刷する用紙を選んでください', opts.map((o, i) => ({
            label: o.label + (i === 0 ? ' (前回)' : ''),
            color: i === 0 ? '#16a34a' : '#334155',
            fn: () => { try { localStorage.setItem(PAPER_KEY, o.v); } catch (e) {} cb(o.v); }
        })).concat([{ label: '戻る', color: '#6b7280' }]));
    }

    function printSortSheet(b, paper) {
        if (paper === '100' || paper === '80' || paper === '58') return printReceipt(b, paper);
        const per = allocate(b);
        const st = batchStats(b);
        const created = new Date(b.createdAt);
        const fmt = (d) => `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
        let shortTotal = 0;
        const blocks = b.orders.map((o, oi) => {
            const rows = per[oi];
            const need = rows.reduce((a, r) => a + r.need, 0);
            const got = rows.reduce((a, r) => a + r.got, 0);
            shortTotal += need - got;
            // [v1.6.0] 상품 정보는 인쇄하지 않음 (출고건 정보 + 결품 개수만)
            const reqs = (o.requests || []).map(x => `<span class="rq">${esc(x)}</span>`).join('') + (o.requirementMsg ? `<div class="rm">📝 ${esc(o.requirementMsg)}</div>` : '');
            return `<section class="ord${o.isOcean ? ' ocean' : ''}">
                <div class="oh">
                    <div class="qr" id="qr${oi}"></div>
                    <div class="ohm">
                        <div class="on">${esc(o.outNum)}${o.isOcean ? ' <span class="oct">OCEAN</span>' : ''}</div>
                        <div class="rv">${esc(o.receiver)}</div>
                    </div>
                    <div class="os">${got} / ${need} ${isDelivery(o) ? '箱' : '個'}${need - got ? `<div class="kp">${isDelivery(o) ? '未確認' : '欠品'} ${need - got}</div>` : ''}</div>
                </div>
                ${reqs ? `<div class="rqs">${reqs}</div>` : ''}
            </section>`;
        }).join('');

        const qrJs = b.orders.map((o, oi) => `try{new QRCode(document.getElementById("qr${oi}"),{text:${JSON.stringify(String(o.outNum))},width:56,height:56,correctLevel:1})}catch(e){}`).join('');
        const html = `<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8"><meta name="tm-tablet-print" content="1"><meta name="viewport" content="width=device-width,initial-scale=1">
            <title>仕分けリスト ${fmt(created)}</title>
            <style>
                @page{size:A4;margin:8mm}
                body{font-family:"Malgun Gothic","Hiragino Sans","Meiryo",sans-serif;margin:0;color:#000;background:#e5e7eb}
                .wrap{max-width:194mm;margin:0 auto;background:#fff;padding:6mm}
                .top{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #000;padding-bottom:4px;margin-bottom:6px}
                .top h1{font-size:22px;margin:0}
                .top .sm{font-size:12px;text-align:right}
                .top .kp{font-size:14px}
                .ord{border:2px solid #000;margin:0 0 6mm;page-break-inside:avoid;break-inside:avoid}
                .ord.ocean{border-style:double;border-width:5px}
                .oh{display:flex;align-items:center;gap:10px;padding:4px 8px;border-bottom:2px solid #000}
                .qr{width:56px;height:56px;flex:none}
                .ohm{flex:1}
                .on{font-size:22px;font-weight:900}
                .oct{font-size:12px;border:1.5px solid #000;padding:0 4px;vertical-align:middle}
                .rv{font-size:12px}
                .os{font-size:16px;font-weight:900;text-align:right}
                .kp{color:#000;font-weight:900;background:#000;color:#fff;padding:0 4px;display:inline-block;font-size:12px;margin-top:2px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
                .rqs{padding:3px 8px;border-bottom:1px solid #000;font-size:12px}
                .rq{display:inline-block;border:1.5px solid #000;padding:0 5px;margin:1px 4px 1px 0;font-weight:800}
                .rm{margin-top:2px}
                .kh{font-size:12px;font-weight:900;padding:2px 8px;border-bottom:1px solid #000}
                table{width:100%;border-collapse:collapse;font-size:12px}
                th{background:#eee;border-bottom:1px solid #000;padding:2px 4px;font-size:11px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
                td{border-bottom:1px solid #999;padding:3px 4px;vertical-align:middle}
                td.ck{width:20px;font-size:18px;text-align:center}
                td.lc{width:62px;font-weight:900;font-size:14px}
                td.im{width:40px}td.im img{max-width:38px;max-height:34px}
                td.nm .op{font-weight:800;font-size:11px}
                td.nm .tr{font-size:10px;color:#444}
                td.jn{width:118px;white-space:nowrap;font-family:Consolas,monospace;font-size:11px}td.jn b{font-size:14px}
                td.qt{width:58px;text-align:center}td.qt b{font-size:18px}
                td.qt .pc{font-size:10px}
                tr.sh td{background:repeating-linear-gradient(45deg,#fff,#fff 4px,#ddd 4px,#ddd 6px);-webkit-print-color-adjust:exact;print-color-adjust:exact}
                .np{position:sticky;top:0;text-align:center;padding:8px;background:#0f172a}
                .np button{font-size:18px;font-weight:900;padding:10px 30px;border:none;border-radius:10px;background:#22c55e;color:#fff}
                @media print{body{background:#fff}.np{display:none}.wrap{padding:0;max-width:none}}
            </style></head><body>
            <div class="np"><button onclick="window.print()">🖨 印刷</button></div>
            <div class="wrap">
                <div class="top"><h1>仕分けリスト</h1>
                    <div class="sm">${fmt(created)} 開始 / ${fmt(new Date())} 完了<br>出庫 ${b.orders.length}件${shortTotal ? ` <span class="kp">未完了 ${shortTotal}</span>` : ''}</div>
                </div>
                ${blocks}
            </div>
            <script>
                (function(){
                    // QR 라이브러리는 비동기로 읽음 (느리거나 실패해도 리스트는 바로 보이고 인쇄 가능)
                    var printed=false;
                    function go(){ if(printed) return; printed=true; setTimeout(function(){window.print()},300); }
                    var s=document.createElement('script'); s.src=${JSON.stringify(QR_URL)};
                    s.onload=function(){ ${qrJs} go(); }; s.onerror=go;
                    document.head.appendChild(s);
                    setTimeout(go,2500);
                })();
            <\/script>
            </body></html>`;
        const w = window.open('', '_blank');
        if (!w) { modal('ポップアップがブロックされました。ブラウザでポップアップを許可してください。', [{ label: 'OK', color: '#6b7280' }]); return false; }
        w.document.open(); w.document.write(html); w.document.close();
        return true;
    }

    /* ---------- [v1.1.0] 롤지(80mm/58mm) 仕分けリスト: 블루투스 모바일 프린터용 ---------- */
    function printReceipt(b, paper) {
        const per = allocate(b);
        // 인쇄 폭(mm): 용지 폭에서 여백을 뺀 값. 100mm는 [v1.5.0] 추가 (프린터 구매 후 실제 폭에 맞춰 조정)
        const W = paper === '58' ? 48 : (paper === '100' ? 92 : 72);
        const big = paper === '58' ? 15 : (paper === '100' ? 22 : 19);
        const d = new Date();
        const ts = `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
        let shortAll = 0;
        const blocks = b.orders.map((o, oi) => {
            const rows = per[oi];
            const need = rows.reduce((a, r) => a + r.need, 0), got = rows.reduce((a, r) => a + r.got, 0);
            shortAll += need - got;
            // [v1.6.0] 상품 정보는 인쇄하지 않음 (출고건 정보 + 결품 개수만)
            const reqs = (o.requests || []).map(x => `<span class="rq">${esc(x)}</span>`).join('') + (o.requirementMsg ? `<div>📝 ${esc(o.requirementMsg)}</div>` : '');
            return `<div class="ord">
                <div class="oh"><div class="qr" id="qr${oi}"></div><div><div class="on">${esc(o.outNum)}</div><div class="rv">${esc(o.receiver)}${o.isOcean ? ' <b>[OCEAN]</b>' : ''}</div><div class="ct">${got}/${need}${isDelivery(o) ? '箱' : '個'}${need - got ? ` <span class="kp">${isDelivery(o) ? '未確認' : '欠品'}${need - got}</span>` : ''}</div></div></div>
                ${reqs ? `<div class="rqs">${reqs}</div>` : ''}
            </div>`;
        }).join('');
        const qrJs = b.orders.map((o, oi) => `try{new QRCode(document.getElementById("qr${oi}"),{text:${JSON.stringify(String(o.outNum))},width:${paper === '58' ? 44 : 56},height:${paper === '58' ? 44 : 56},correctLevel:1})}catch(e){}`).join('');
        const html = `<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8"><meta name="tm-tablet-print" content="1"><meta name="viewport" content="width=device-width,initial-scale=1">
            <title>仕分け ${ts}</title>
            <style>
                @page{size:${paper}mm auto;margin:2mm}
                body{margin:0;font-family:"Malgun Gothic","Hiragino Sans","Meiryo",sans-serif;color:#000;background:#e5e7eb}
                .wrap{width:${W}mm;margin:0 auto;background:#fff;padding:2mm;font-size:${paper === '58' ? 10 : (paper === '100' ? 14 : 12)}px}
                .tp{text-align:center;font-weight:900;font-size:${big - 3}px;border-bottom:2px solid #000;padding-bottom:2px}
                .tp small{display:block;font-size:10px;font-weight:400}
                .ord{border-bottom:2px dashed #000;padding:3mm 0;break-inside:avoid;page-break-inside:avoid}
                .oh{display:flex;gap:6px;align-items:center}
                .qr{flex:none;width:${paper === '58' ? 44 : 56}px;height:${paper === '58' ? 44 : 56}px}
                .on{font-size:${big}px;font-weight:900;line-height:1.1}
                .rv,.ct{font-size:11px}
                .ct{font-weight:900}
                .rqs{margin:3px 0;font-size:10px}
                .rq{display:inline-block;border:1px solid #000;padding:0 3px;margin:1px 2px 1px 0;font-weight:800}
                .kh{font-weight:900;margin-top:3px}
                .it{border-top:1px solid #999;padding:2px 0}
                .l1{display:flex;align-items:baseline;gap:5px}
                .ck{font-size:${big - 2}px}
                .lc{font-size:${big - 3}px;font-weight:900;flex:1}
                .q{font-size:${big}px;font-weight:900}
                .nm{font-size:${paper === '58' ? 10 : 11}px;line-height:1.25}
                .jn{font-family:Consolas,monospace;font-size:10px}.jn b{font-size:13px}
                .kp{display:inline-block;background:#000;color:#fff;font-weight:900;padding:0 4px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
                .it.sh .lc,.it.sh .nm{text-decoration:line-through}
                .np{position:sticky;top:0;text-align:center;padding:8px;background:#0f172a}
                .np button{font-size:18px;font-weight:900;padding:10px 30px;border:none;border-radius:10px;background:#22c55e;color:#fff}
                @media print{body{background:#fff}.np{display:none}.wrap{padding:0}}
            </style></head><body>
            <div class="np"><button onclick="window.print()">🖨 印刷</button></div>
            <div class="wrap">
                <div class="tp">仕分けリスト<small>${ts}　出庫 ${b.orders.length}件${shortAll ? `　未完了 ${shortAll}` : ''}</small></div>
                ${blocks}
            </div>
            <script>
                (function(){
                    var printed=false;
                    function go(){ if(printed) return; printed=true; setTimeout(function(){window.print()},300); }
                    var s=document.createElement('script'); s.src=${JSON.stringify(QR_URL)};
                    s.onload=function(){ ${qrJs} go(); }; s.onerror=go;
                    document.head.appendChild(s);
                    setTimeout(go,2500);
                })();
            <\/script></body></html>`;
        const w = window.open('', '_blank');
        if (!w) { modal('ポップアップがブロックされました。ブラウザでポップアップを許可してください。', [{ label: 'OK', color: '#6b7280' }]); return false; }
        w.document.open(); w.document.write(html); w.document.close();
        return true;
    }

    /* ==========================================================
     * 작은 UI 도구 (모달 / 로딩)
     * ========================================================== */
    function modal(html, buttons, stack) {
        const m = document.createElement('div');
        m.style.cssText = 'position:fixed;inset:0;z-index:100002;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;font-family:"Malgun Gothic","Hiragino Sans","Meiryo",sans-serif';
        m.innerHTML = `<div style="background:#fff;border-radius:16px;max-width:520px;width:92vw;padding:22px;text-align:center;box-shadow:0 12px 40px rgba(0,0,0,.35)">
            <div style="font-size:17px;line-height:1.6;color:#0f172a;margin-bottom:18px">${html}</div>
            <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center"></div></div>`;
        const row = m.firstElementChild.lastElementChild; // 버튼 줄 (예전 선택자는 바깥 상자를 잡아서 버튼 정렬이 어긋났음)
        buttons.forEach(bt => {
            const x = document.createElement('button');
            x.type = 'button';
            x.textContent = bt.label;
            x.style.cssText = `flex:1;min-width:130px;min-height:52px;border:none;border-radius:12px;color:#fff;font-size:16px;font-weight:900;background:${bt.color || '#334155'};${stack ? 'flex:1 1 100%;text-align:left;padding:0 16px;font-size:18px;min-height:58px;' : ''}`;
            x.onclick = () => { m.remove(); if (bt.fn) bt.fn(); };
            row.appendChild(x);
        });
        document.body.appendChild(m);
    }
    function overlayMsg(text) {
        const o = document.createElement('div');
        o.style.cssText = 'position:fixed;inset:0;z-index:100003;background:rgba(15,23,42,.88);color:#fff;display:flex;align-items:center;justify-content:center;font-size:24px;font-weight:900;font-family:sans-serif';
        o.textContent = text;
        document.body.appendChild(o);
        return { set: (t) => { o.textContent = t; }, close: () => o.remove() };
    }

    /* ==========================================================
     * 시작
     * ========================================================== */
    /* ---------- [v1.3.0] 화면 아래 고정 피킹 바 (태블릿에서도 항상 보이게) ---------- */
    const isPackingList = () => /^\/admin\/shipping\/packing\/?$/.test(location.pathname);
    const isLoginPage = () => /login/i.test(location.pathname);
    function injectBottomBar() {
        if (isLoginPage() || !/^https?:$/.test(location.protocol) || document.querySelector('meta[name="tm-tablet-print"]')) return; // 인쇄용 새 창에는 표시 안 함
        let bar = document.getElementById('tm-tablet-pick-bar');
        if (!bar) {
            if (!document.body) return;
            bar = document.createElement('div');
            bar.id = 'tm-tablet-pick-bar';
            bar.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:99997;display:flex;align-items:center;gap:8px;flex-wrap:wrap;background:rgba(255,255,255,.96);border:2px solid #0f766e;border-radius:14px;padding:8px 10px;box-shadow:0 6px 18px rgba(0,0,0,.25);font-family:sans-serif;max-width:calc(100vw - 24px);';
            const btnCss = 'border:none;border-radius:10px;padding:12px 18px;font-size:17px;font-weight:bold;';
            if (isPackingList()) {
                bar.innerHTML =
                    '<span style="font-size:12px;font-weight:bold;color:#0f766e;">✅ タブレットピッキング ON</span>' +
                    '<button type="button" data-act="start" style="' + btnCss + 'background:#0f766e;color:#fff;">📱 ピッキング開始</button>' +
                    '<button type="button" data-act="filter" style="' + btnCss + 'background:#fff;color:#0f766e;border:2px solid #0f766e;"></button>' +
                    '<button type="button" data-act="recv" style="' + btnCss + 'background:#7c3aed;color:#fff;">👥 分担を受け取る</button>';
                bar.querySelector('[data-act="start"]').onclick = onStartClick;
                bar.querySelector('[data-act="recv"]').onclick = openReceive;
                bar.querySelector('[data-act="filter"]').onclick = () => {
                    const sel = document.querySelector('select[name="s_picking"]');
                    const form = document.getElementById('search-form');
                    if (sel && form) { sel.value = sel.value === '2' ? '' : '2'; form.submit(); }
                    else location.href = location.origin + '/admin/shipping/packing?s_picking=2';
                };
            } else {
                bar.innerHTML =
                    '<span style="font-size:12px;font-weight:bold;color:#0f766e;">✅ タブレットピッキング ON</span>' +
                    '<button type="button" data-act="go" style="' + btnCss + 'background:#0f766e;color:#fff;">📱 ピッキング画面へ</button>';
                bar.querySelector('[data-act="go"]').onclick = () => { location.href = location.origin + '/admin/shipping/packing'; };
            }
            document.body.appendChild(bar);
        }
        if (isPackingList()) {
            const n = document.querySelectorAll('input.sub_checkbox:checked').length;
            const sb = bar.querySelector('[data-act="start"]');
            const txt = n ? `📱 ピッキング開始 (${n}件)` : '📱 ピッキング開始';
            if (sb && sb.textContent !== txt) sb.textContent = txt;
            const fb = bar.querySelector('[data-act="filter"]');
            const sel = document.querySelector('select[name="s_picking"]');
            const ftxt = sel && sel.value === '2' ? '👀 全件表示' : '🆓 未ピッキングのみ';
            if (fb && fb.textContent !== ftxt) fb.textContent = ftxt;
        }
    }

    /* ==========================================================
     * 시작
     * ========================================================== */
    function boot() {
        if (isPackingList()) injectButton();
        injectBottomBar();
        injectResumeButton();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
    // [v1.3.0] 화면이 늦게 그려지거나 다시 그려져서 버튼이 사라져도 계속 다시 넣음 (제한 없음)
    setInterval(() => {
        try {
            if (isPackingList()) injectButton();
            injectBottomBar();
        } catch (e) { console.warn('[태블릿피킹] 버튼 추가 실패', e); }
    }, 1000);
    document.addEventListener('change', (e) => {
        if (e.target && e.target.matches && e.target.matches('input.sub_checkbox, input[type="checkbox"]')) injectBottomBar();
    }, true);
})();
