// ==UserScript==
// @name         [포장] 포장 스캔 워크플로우 도구 (QR고속스캔 + 포장모달JAN합산V7.9 + 로케이션일괄체크 + 총수량합계)
// @namespace    https://github.com/asics67-lab/tampermonkey-scripts
// @version      1.11.1
// @description  포장(shipping/packing) 화면의 바코드 스캔 입출고 작업 흐름 통합본. 원본: QR 출고관리(고속 스캔 최적화) v16.0 + [통합] 플랫폼 포장 및 입고 업무 마스터 툴 v7.9 + [포장] 로케이션 일괄 체크(Ctrl+클릭) v6.1 + [포장] 총 수량 합계 v2.7. v1.9.0: 세트상품 세트 수 표시(입고 때 등록한 1세트 낱개수 기준)
// @author       물류팀
// @match        https://www.platform.co.jp/*
// @match        https://platform.co.jp/*
// @match        https://platform.aispel.com/admin/*
// @grant        GM_addStyle
// @run-at       document-start
// @allFrames    true
// @updateURL    https://raw.githubusercontent.com/asics67-lab/tampermonkey-scripts/main/포장/scan-tools.user.js
// @downloadURL  https://raw.githubusercontent.com/asics67-lab/tampermonkey-scripts/main/포장/scan-tools.user.js
// ==/UserScript==
// [www 없는 주소 대응] platform.co.jp(www 없이) 로 접속해도 동작하도록 @match 추가, 사이트 내부 요청 주소를 현재 접속 주소 기준(location.origin)으로 변경

/*
 * ============================================================
 *  통합 안내
 *  - 포장 화면에서 "바코드 스캔으로 시작해서 끝나는" 작업 흐름 4개를 하나로 합쳤습니다.
 *    1) QR 출고관리 (고속 스캔 최적화) v16.0
 *       → 검색창에 바코드 스캔 시 즉시 제출하고, 해당 포장 진행 모달을 자동으로 엽니다.
 *    2) [통합] 플랫폼 포장 및 입고 업무 마스터 툴 v7.9
 *       → 포장 모달 안에서 JAN코드 스캔 처리, 같은 로케이션+JAN코드+상품이미지가 모두
 *         같은 항목만 합산 병합(이미지가 다르면 별개 상품으로 취급해 안 합침),
 *         로케이션 셀 병합(rowspan), 오스캔 시 화면 전체에 큰 X 표시 + 경고음.
 *    3) [포장] 로케이션 일괄 체크(컨트롤 + 클릭) v6.1
 *       → 위 2번이 만들어 둔 "병합된(rowspan) 로케이션 셀" 구조를 그대로 활용해서,
 *         Ctrl+클릭 한 번으로 같은 로케이션 묶음 전체를 체크합니다. 2번 없이는 정상
 *         동작하지 않는 종속 관계입니다.
 *    4) [포장] 총 수량 합계 (버튼 위치 이동) v2.7
 *       → 포장 모달 안의 항목들을 트래킹번호/로케이션 기준으로 요약해 팝업으로 보여줍니다.
 *  - 4번 스크립트의 원본 @match는 모든 웹사이트에 다 적용되는 와일드카드 패턴으로 되어 있었는데,
 *    이 스크립트가 찾는 요소(#packingModal 등)는 이 사이트에만 있으므로 불필요하게
 *    넓은 범위였습니다. 다른 3개와 동일하게 platform.co.jp / aispel.com으로 좁혔습니다.
 *  - [별도 보관] "QR 긴급 진단기(실시간 로그 출력)" v1.2는 키 입력마다 콘솔에 로그를
 *    찍는 디버깅 전용 도구라 이 통합 파일에는 넣지 않았습니다. 평소에 계속 켜둘 성격이
 *    아니라서, 필요할 때만 별도로 설치해서 쓰시고 문제 해결 후에는 꺼두시길 권장합니다.
 *  - 실제 배포 전 포장 화면에서 바코드 스캔 → 모달 자동 오픈 → JAN 스캔 합산 →
 *    로케이션 Ctrl+클릭 일괄체크 → 총 수량 합계 팝업까지 전체 흐름이 정상 동작하는지
 *    반드시 확인해 주세요.
 *
 *  v1.1.0 수정 사항
 *  - [블록 2] 포장 모달 JAN 합산 로직의 버그 수정: 같은 로케이션+JAN코드+상품이미지인데
 *    트래킹번호가 서로 다른 두 항목이 병합되면서, 삭제되는 쪽 행의 트래킹번호가 화면에서
 *    통째로 사라지던 문제. 병합 기준에 트래킹번호를 추가해, 트래킹번호까지 완전히 같은
 *    경우에만 합쳐지도록 수정. (포장 담당자 보고: "가끔씩 트래킹 번호가 안 보인다")
 *
 *  v1.2.0 추가 기능 (포장 담당자 요청)
 *  - [블록 2] 모달 상단에 "남은 항목: N / 전체" 실시간 카운터 표시 (전체 스캔 완료 시 초록색으로 전환)
 *  - [블록 2] 스캔 횟수가 원래 주문 수량을 넘으면 배지가 빨간색 "⚠ 과다스캔"으로 바뀌고 경고음
 *  - [블록 2] 같은 트래킹번호를 가진 행끼리 왼쪽 색 테두리로 상자 단위를 한눈에 구분
 *    (LS/OS처럼 트래킹이 없는 건은 색 없음 — 로케이션 합산 표시 그대로 유지)
 *
 *  v1.3.0 버그 수정 (포장 담당자 보고: "화면이 자꾸 깜빡이고 다른 출고건 화면으로 계속 바뀐다")
 *  - [블록 1] stealthSubmit()에 중복 제출 방지 가드 추가. 이전 스캔이 아직 처리 중(페이지
 *    이동/모달 오픈 대기)인데 스캔이 또 들어오면, 겹쳐서 검색이 제출되어 페이지가 짧은 시간에
 *    여러 번 새로고침되며 깜빡이던 문제를 막습니다. 처리 중일 때 들어온 스캔은 무시합니다.
 *  - [블록 1] triggerPackingClick()이 검색 결과 중 무조건 첫 번째 행을 자동 클릭하던 문제
 *    수정. 이제 검색 결과가 정확히 1건일 때만 자동 클릭하고, 여러 건이 검색되면(스캔값이
 *    여러 주문과 부분 일치하는 경우) 자동 클릭을 하지 않습니다 — 의도와 다른 출고건의
 *    포장화면이 열리던 원인이었습니다.
 *
 *  v1.3.1 버그 수정
 *  - [블록 4] 콘솔 에러 "Cannot read properties of null (reading 'appendChild')" 수정.
 *    파일 전체에 걸린 @run-at document-start 설정 때문에, document.body가 아직 생기기도
 *    전에 [총 수량 합계] 팝업을 만드는 코드가 실행되어 나던 에러였습니다(원래 이 스크립트는
 *    이 설정 없이 페이지가 다 그려진 뒤 실행되던 것이었는데, 합치면서 충돌함). 이 블록의
 *    UI 생성 전체를 document.body가 준비된 뒤에만 실행하도록 수정. 이 에러 때문에 이
 *    블록의 "포장완료 버튼 위 총 수량 합계" 기능 자체가 전혀 동작하지 않고 있었습니다.
 *
 *  v1.3.2 버그 수정 (진짜 근본 원인 — 실제 페이지 소스 확인 후 발견)
 *  - [블록 1] 사이트의 "포장 진행" 버튼은 클릭 시 서버에 AJAX로 데이터를 요청하고,
 *    그 응답이 와야 비로소 모달이 열리는 구조입니다. 그런데 자동 클릭 로직이 이 응답을
 *    기다리는 중인지 확인하지 않고 200ms마다 같은 버튼을 계속 또 클릭했습니다. 서버
 *    응답이 200ms 안에 오지 않는 경우(네트워크 지연 등) 같은 요청이 여러 번 겹쳐서
 *    나가고, 응답이 도착할 때마다 모달 내용이 다시 그려지면서 화면이 깜빡이고 계속
 *    바뀌는 것처럼 보이는 진짜 원인이었습니다. ("가끔씩" 발생한 것도 응답 지연이
 *    있을 때만 증상이 심해졌기 때문으로 설명됨). 이제 버튼은 스캔 1건당 딱 한 번만
 *    클릭하고, 이후에는 재클릭 없이 모달이 열릴 때까지(최대 약 5초) 기다리기만 합니다.
 *
 *  v1.4.1 수정 사항
 *  - 포장 진행 자동 오픈: 첫 클릭 후 모달 오픈을 확인하고, 열리지 않으면 안전하게 재시도합니다.
 *  - 검색 결과가 여러 건이어도 스캔값과 정확히 일치하는 행이 1건이면 해당 행을 자동 오픈합니다.
 *  - 스캔값을 sessionStorage에 보관하여 페이지 갱신 뒤에도 대상 행을 찾습니다.
 *  - 포장 테이블만 MutationObserver로 감시하여 불필요한 전체 페이지 갱신을 줄입니다.
 *  - refreshTableStyle()를 debounce하고 자체 DOM 변경에 의한 연쇄 refresh를 차단합니다.
 *
 *  v1.5.0 버그 수정 (포장 담당자 보고: "느려지고 게시판에 엔터로 줄바꿈이 안 된다")
 *  - [블록 1] @match가 사이트 전체(www.platform.co.jp/*)로 되어 있다 보니, 빠른 스캔용
 *    Enter/Tab 감지 로직이 포장 목록 화면이 아닌 다른 화면(게시판 글쓰기 등)에서도
 *    Enter/Tab 키를 가로채 막아버리고 있었습니다 — 게시판에서 Enter로 줄바꿈이 안 되던
 *    원인이자, 사이트 전체 페이지에서 매 키 입력마다 이 로직이 도는 바람에 전반적인
 *    느려짐에도 영향을 줬을 가능성이 있습니다. 포장 목록 화면(검색 폼이 있는 화면)이
 *    아니면 이 로직이 아무 것도 하지 않고 그대로 통과시키도록 조건을 추가했습니다.
 *
 *  v1.5.1 버그 수정 (포장 담당자 보고: "체크박스 클릭해도 JAN코드 입력칸으로 커서가 안 간다")
 *  - [블록 2] v1.4.1에서 깜빡임을 줄이려고 감시 범위를 좁히면서, 체크박스의 "checked
 *    속성(attribute)"만 감시하도록 바꿨는데, 사람이 마우스로 체크박스를 직접 클릭하면
 *    속성이 아니라 상태값(property)만 바뀌어서 이 감시망에 걸리지 않았습니다. 그 결과
 *    스캔으로 체크될 때는 JAN코드 입력칸으로 포커스가 잘 이동했지만, 손으로 직접
 *    체크박스를 클릭할 때는 이 기능이 동작하지 않는 문제가 있었습니다. 브라우저가
 *    체크박스 클릭 시 항상 발생시키는 'change' 이벤트를 별도로 감시하도록 보완해서,
 *    스캔이든 수동 클릭이든 항상 감지되도록 수정했습니다.
 *
 *  v1.5.2 기능 복원 (포장 담당자 보고: "박스 수 입력 후 중량칸으로 자동 이동이 없어졌다")
 *  - [블록 2] 박스 수 입력칸(id="box_cnt1" ~ "box_cnt5")에 숫자를 넣으면 중량(weight)
 *    입력칸으로 자동으로 커서가 넘어가는 기능을 복원했습니다. Enter/Tab을 누르면 즉시
 *    이동하고, 별도로 Enter 없이 숫자만 입력해도 0.6초 정도 멈추면 자동으로 넘어갑니다.
 *    (이 타이밍은 실제 사용해 보시고 너무 빠르거나 느리면 조정 가능합니다)
 *
 *  v1.5.3 버그 수정 (포장 담당자 보고: "잔코드가 같으면 상품명이 달라도 합쳐진다")
 *  - [블록 2] mergeDuplicatePackingItems()의 병합 기준(로케이션+JAN+이미지+트래킹번호)에
 *    상품명이 빠져 있었습니다. 그래서 같은 로케이션/트래킹/JAN코드를 쓰는 서로 다른
 *    상품(예: 한 상자 안에 든 여러 종류의 뽑기 상품 A/B/C/D)이 전부 하나로 합쳐져
 *    수량만 뭉뚱그려 표시되는 문제가 있었습니다. 상품명(브랜드/상품명 칸)을 병합
 *    기준에 추가해, 로케이션+JAN+상품명+이미지+트래킹번호가 모두 같은 경우에만
 *    합쳐지도록 수정했습니다.
 *
 *  v1.5.4 버그 수정 (포장 담당자 보고: "같은 트래킹인데 묶음으로 안 나올 때가 있다")
 *  - [블록 2] 트래킹번호는 고객이 출고요청 시 직접 입력하는 값이라, 같은 배송건인데도
 *    띄어쓰기·하이픈·대소문자가 미세하게 다르게 입력되면 문자열이 완전히 똑같지 않아
 *    "다른 트래킹"으로 인식되어 합쳐지지 않던 문제가 있었습니다. 병합/색상 구분에
 *    쓰이는 트래킹번호 비교 전에 공백·하이픈을 제거하고 대문자로 통일하도록 수정해,
 *    이런 사소한 표기 차이는 무시하고 같은 트래킹으로 인식하도록 했습니다. (화면에
 *    표시되는 트래킹번호 자체는 원본 그대로 유지됩니다)
 *
 *  v1.5.5 수정 (포장 담당자 보고: "미세하게 다르게 입력하면 로케이션이 달라서 여전히 안 합쳐진다")
 *  - [블록 2] v1.5.4로도 해결이 안 된 진짜 원인: 트래킹을 다르게 입력하면 시스템이 이미
 *    별개의 입고 건으로 처리해, 실제로 서로 다른 로케이션(창고 자리)에 보관되어 있었습니다.
 *    그런데 병합 조건에 "로케이션까지 같아야 함"이 포함되어 있어서, 트래킹을 정규화해도
 *    로케이션이 다르면 여전히 합쳐지지 않았습니다. 로케이션을 병합 "조건"에서 제외했습니다
 *    — 이제 트래킹+JAN+상품명+이미지가 같으면 로케이션이 달라도 하나로 합쳐지고, 로케이션
 *    칸에는 "장소 : 수량"을 로케이션별로 줄바꿈해서 함께 보여줍니다(수량은 모두 합산해서
 *    한 숫자로 표시).
 *
 *  v1.5.6 추가 기능 (포장 담당자 요청: "같은 Tracking이 표에서 흩어져 있으면 작업이 힘들다")
 *  - [블록 2] 여러 트래킹이 섞인 주문에서, 같은 트래킹에 속한 상품들이 표 안에서
 *    떨어져 있으면 작업자가 한 트래킹(박스)을 포장하다가 다른 트래킹으로 넘어갔다가
 *    다시 원래 트래킹으로 돌아와야 하는 불편함이 있다는 의견에 따라, 병합 후 남은
 *    행들을 트래킹번호 기준으로 묶어서 항상 연속으로(붙어서) 나오도록 다시 정렬하는
 *    기능을 추가했습니다. 트래킹 그룹이 나오는 순서 자체는 원래 순서를 그대로 따릅니다.
 *
 *  v1.5.7 버그 수정 (보고: "종합관리에서 출고번호 입력 후 Enter 치면 키워드에도 들어가 조회가 안 된다")
 *  - [블록 1] 고속 스캔이 "#search-form + keyword 입력칸"만 보고 포장 화면인지 판단해서,
 *    같은 구조를 가진 종합관리 화면에서도 Enter를 스캔으로 착각했습니다. 이제 주소가
 *    /admin/shipping/packing 일 때만 동작합니다.
 *
 *  v1.5.8 추가 기능 (요청: "전체 체크박스를 클릭하면 중량칸으로 커서가 가게 해 달라")
 *  - [블록 2] 포장 모달 표 맨 위의 "전체 선택" 체크박스는 표 본문(tbody) 밖에 있고,
 *    사이트가 이 체크박스로 아래 항목들을 한꺼번에 체크할 때는 개별 항목에 change
 *    이벤트가 발생하지 않아 커서 이동 로직이 반응하지 않았습니다. 전체 선택
 *    체크박스의 변경도 감시해서, 전부 체크되면 중량(weight) 칸으로, 전부 해제되면
 *    JAN코드 입력칸으로 커서가 이동하도록 했습니다.
 *
 *  v1.5.9 버그 수정 (보고: "포장화면에서 Tracking 번호를 눌러도 상태조회 화면이 안 열린다")
 *  - [블록 2] v1.5.5에서 만든 "로케이션별 수량 표시"가 같은 트래킹 항목을 합칠 때
 *    로케이션 칸 전체를 글자로 덮어써서, 칸 안에 있던 Tracking 번호 링크가 사라지고
 *    "C4-2-19454862336670 : 1개"처럼 로케이션과 트래킹이 붙은 글자만 남았습니다.
 *    (숨겨진 칸의 글자를 읽을 때 줄바꿈이 사라져 둘이 붙어 버림)
 *    이제 로케이션 글자만 따로 읽고, 합친 로케이션 목록은 별도 줄에 표시하며,
 *    Tracking 번호 링크는 그대로 남겨 두어 클릭하면 상태조회 화면이 열립니다.
 *    합칠 때 원래 행의 로케이션이 목록에서 빠지던 문제도 함께 고쳤습니다.
 *
 *  v1.6.0 추가 기능 (요청: "같은 상품이라도 낱개/박스 단위를 구별하고 싶다")
 *  - [블록 2] 상품명에 "Set"(대소문자 무관, 단독 단어)이 들어간 항목은 박스 단위 상품으로
 *    보고, 상품명 앞에 주황색 "📦 BOX" 배지와 주황 테두리를 표시합니다. 배지는 CSS로만
 *    그려서 상품명 글자에 섞이지 않으므로 합산(병합) 기준에는 영향이 없습니다.
 *    (Settings/Reset/sunset 같은 단어 속 set은 제외)
 *  - 예외: 상품명에 "Capsule toy"(또는 カプセルトイ)가 있으면 Set이 있어도 BOX 표시 안 함
 *
 *  v1.6.1 추가 기능 (요청: "JAN이 같고 상품명이 다른 목록이 있으면 한 목록만 스캔 수가 올라간다")
 *  - [블록 2] 같은 JAN코드 목록이 여러 개면, 스캔 수량이 주문 수량에 도달하지 않은 목록부터
 *    순서대로 스캔 수가 올라가고, 다 차면 다음 목록으로 넘어갑니다.
 *  - [블록 2] 스캔 상태 표시: 진행 중 = 주황 배지 "スキャン 1/3 (남은 2)",
 *    완료 = 초록 배지 "✅ 완료 3/3" + 행 연한 초록, 초과 = 빨간 "⚠ 과다스캔",
 *    미스캔 = 기존처럼 흐리게 표시.
 *
 *  v1.7.0 추가 기능 (요청: "같은 JAN이 목록에서 떨어져 있으면 스캔하다 헷갈린다")
 *  - [블록 2] 같은 트래킹(또는 트래킹 없는 SHOP구매) 안에서 JAN코드가 같은 목록들을
 *    항상 붙어서 나오도록 정렬합니다(첫 번째 목록 위치로 모임).
 *  - [블록 2] 같은 JAN이 2개 이상 목록에 있으면 JAN 칸에 그룹 색 테두리 +
 *    "🔗 같은 JAN n목록" 배지를 붙이고, 그룹 위/아래에 같은 색 선을 그어 한 묶음으로 보이게 합니다.
 *    (트래킹이 달라서 붙일 수 없는 경우에도 색·배지는 똑같이 표시)
 *
 *  v1.8.0 추가 기능 (요청: 과다 스캔 방지 + 무게 이상치 경고)
 *  - [블록 2] 기준값은 블록 2 맨 위 TM_CONFIG 한 곳에 모아 두었습니다. 숫자만 바꾸면 됩니다.
 *  - [블록 2] 과다 스캔 방지: 같은 JAN의 모든 목록이 필요 수량을 다 채운 뒤 또 스캔하면
 *    수량에 넣지 않고, 화면 전체 빨간 경고 + 경고음 + "이미 3/3개 완료" 문구를 띄웁니다.
 *    이 출고건에 없는 JAN도 같은 화면("이 출고건에 없는 상품")으로 막습니다.
 *  - [블록 2] F4 = 마지막 스캔 1건 취소. 스캔 수가 1 줄고, 0이 되면 그 스캔으로 체크된
 *    체크박스도 해제됩니다. 여러 번 누르면 최근 스캔부터 차례로 취소됩니다.
 *  - [블록 2] 무게 이상치 경고: 포장완료(Enter 또는 버튼 클릭) 직전에 검사해서
 *    ① 비어 있음/0  ② 30kg 초과  ③ 박스 1개당 0.1kg 미만 또는 25kg 초과(박스 수 = box_cnt1~5 합계)
 *    이면 확인창을 띄웁니다. Enter/Esc = 다시 입력, Y 또는 버튼 클릭 = 그대로 진행.
 *    (Enter 연타로 실수로 통과되지 않도록 Enter는 "다시 입력"에 묶었습니다)
 *
 *  v1.8.2 버그 수정 (보고: "잔코드/상품명으로 카테고리 설정 후 Enter 치면 출고번호로 바뀌어 검색된다")
 *  - [블록 1] 고속 스캔이 Enter를 가로채서 검색 카테고리를 무조건 출고번호(target=2)로
 *    바꿔 제출하던 문제를 수정했습니다.
 *  - 사람이 키보드로 직접 친 입력(글자 간격이 느림)이나 붙여넣기 후 Enter는 이제 가로채지
 *    않고, 사이트 원래 검색이 고른 카테고리 그대로 실행됩니다.
 *  - 바코드 스캐너 입력(아주 빠름)이라도 카테고리를 직접 바꿔 둔 경우에는 그 카테고리를
 *    유지합니다. 카테고리를 건드리지 않았을 때만 기존처럼 출고번호로 맞춰 검색합니다.
 *
 *  v1.9.0 추가 기능 (요청: "겉면 8종류인데 실제 16개 든 세트상품을 2세트로 착각해서 출고한다")
 *  - [블록 5](신규) 입고 담당자가 입고 화면에서 등록한 "1세트 낱개수"(구글시트 '세트낱개수' 탭)를 읽어서
 *    포장 모달 수량칸에 파란 테두리 + "= 1セット (1セット16個入)" 를 표시합니다.
 *    세트 배수가 아니면 빨간색 "+4個 ⚠". 모달 맨 위에 "🧩 セット商品 n件 — 数量は「個数」です" 배너.
 *  - 표시는 CSS로만 그려서 수량 숫자·상품명·JAN 칸 글자는 그대로 → 합산·스캔 수·과다스캔 판정에 영향 없음.
 *  - -H(ハーフ)는 출고수량 자체가 세트 수이므로 "2セット (×20 = 40個)" 처럼 표시.
 *
 *  v1.11.1 버그 수정 (보고: "LH100531104 그레이·모카브라운이 그레이 2개로 합쳐져 나온다")
 *  - [블록 2] 병합 기준(JAN+상품명+이미지+트래킹)에 "옵션"(JAN CODE/옵션 칸: 색상·사이즈 등)이
 *    빠져 있었습니다. 배송대행 상품은 상품명·잔코드가 같고 옵션만 다른 경우가 많아서
 *    서로 다른 색상이 하나로 합쳐지고, 앞 줄의 옵션(그레이)만 남아 수량 2로 표시됐습니다.
 *    → 옵션 칸 글자도 병합 기준에 넣어, 옵션까지 완전히 같을 때만 합칩니다.
 *
 *  v1.11.0 (요청: "몇 개입 입력과 세트 단위 입고 체크는 따로")
 *  - [블록 5] 몇 개입 없이 세트 입고만 체크된 발주도 보라 "セット · 数量=セット数". 둘 다 있으면 "(=n個) · m個入"까지
 *
 *  v1.10.0 (요청: "거의 대부분 낱개이니 세트로 들어온 경우만 입고 때 세트를 누르게")
 *  - [블록 5] 입고 화면 [セット入庫]로 세트 단위 입고된 발주(시트 "S발주번호-잔코드")를 로케이션으로 찾아서
 *    낱개 = 파랑 "= n세트 · 数量=個数", 세트 = 보라 "セット(=n個) · 数量=セット数", 판단 불가 = 주황 "⚠ 個数?セット?"
 *
 *  v1.9.2 (요청: "같은 상품이라도 도매처에 따라 세트 단위로 들어오는 상품이 있다")
 *  - [블록 5] 세트 수 표시는 구매대행 줄에만. No. 칸 아래 상품 구분이 "SHOP購入/SHOP 구매"인 줄은
 *    수량이 이미 판매 단위(세트)라서 계산하지 않음.
 *
 *  v1.9.1 버그 수정 (보고: "시트에 낱개수를 넣었는데 포장화면에 안 보인다")
 *  - [블록 5] 시트를 한 번 읽으면 3분 동안 다시 읽지 않아서, 그 사이에 시트에 넣은 내용이 바로 안 보였음.
 *    → 페이지를 열 때 항상 새로 읽고, 포장 모달을 열 때마다 다시 읽음(15초 안 중복만 생략).
 *  - 콘솔(F12)에 "[세트낱개수] 시트 읽기 완료: n건" 기록을 남겨 문제 확인을 쉽게 함.
 *
 *  v1.8.5 버그 수정 (보고: "OS152423946 멀티박스 13박스 87.7kg인데 '박스 1개당 87.7kg 너무 무겁다'고 나온다")
 *  - [블록 2] 원인: 박스 수를 box_cnt1~5 입력칸에서만 읽어서, 멀티박스(박스별 사이즈 목록 箱1~箱13)
 *    출고건은 박스 수를 1개로 잘못 셌습니다.
 *    → 이제 포장 화면의 "箱1, 箱2 …" 줄 수도 함께 세고, 둘 중 큰 값을 박스 수로 씁니다.
 *  - [블록 2] 박스가 2개 이상이면 "전체 30kg 초과" 경고는 띄우지 않습니다. (박스 1개당 25kg 기준으로만 검사)
 *    예) 13박스 87.7kg → 박스 1개당 약 6.7kg → 정상, 경고 없음
 *  - [블록 2] 무게 확인창 문구·버튼을 전부 일본어로 변경
 *
 *  v1.8.4 긴급 버그 수정 (보고: "종류 67개인데 63번까지만 보이고, 종류수가 54/67에서 안 올라가는데 '전체 54건 스캔 완료'로 나온다")
 *  - [블록 2] 원인 1: 같은 상품을 합칠 때 합쳐진 줄을 표에서 "삭제"하고 있었습니다. 사이트는 원래
 *    종류수(예: 67)를 알고 있어서, 지워진 줄 때문에 種類数가 54/67에서 더 올라가지 않았고,
 *    상단 배너는 남은 54줄만 세서 "전체 54건 스캔 완료"로 잘못 표시했습니다.
 *    → 이제 합쳐진 줄은 지우지 않고 표 맨 아래로 옮겨 "숨기기"만 합니다. 대표 줄을 체크/해제하면
 *      숨긴 줄도 똑같이 따라가서, 사이트 種類数·수량이 67/67, 580/580처럼 정상으로 올라갑니다.
 *    → 사이트 원래 수량값(data-quantity)은 더 이상 바꾸지 않습니다. 화면 숫자와 스캔 필요 수량만
 *      합계(data-tm-total-qty)를 씁니다. (과다스캔 방지·✅완료 배지·F4 취소는 합계 기준 그대로 동작)
 *  - [블록 2] 원인 2: 사이트는 로케이션을 "5個"(일본어)로 쓰는데 합산 로직은 "5개"(한글)만 읽어서,
 *    3줄 이상 합쳐질 때 앞에서 합친 로케이션이 목록에서 빠졌습니다. 이제 個/개 모두 읽고 "個"로 표시합니다.
 *  - [블록 2] 상단 배너는 숨긴 줄까지 포함한 전체 종류수(사이트 種類数와 같은 기준)로 셉니다.
 *    합쳐진 대표 줄의 No. 칸에는 "合算 N件"이 표시됩니다.
 *  - (참고) 1.5.7·1.8.3은 1.8.2가 아닌 옛 1.5.6을 바탕으로 잘못 만든 버전이라 폐기합니다.
 *
 *  v1.6.2 버그 수정 (요청: "회원 선택칸에 업체번호를 치면 아래 검색칸에도 같이 입력된다")
 *  - [블록 1] 고속 스캔 기능이 화면 전체의 키 입력을 모으고 있어서, 회원 선택 드롭다운
 *    검색창(select2)에 업체번호를 입력하면 그 숫자가 스캔값으로 착각되어 아래 키워드
 *    검색칸에 자동으로 들어가고 검색이 제출되던 문제를 수정했습니다.
 *  - 이제 회원 선택 검색창·다른 입력칸·textarea 등에서 타이핑하는 키는 스캔으로 보지
 *    않습니다. (바코드 스캔은 기존처럼 빈 화면 또는 키워드 검색칸에서 동작)
 * ============================================================
 */

/* ------------------------------------------------------------
 * [블록 1] QR 출고관리 (고속 스캔 최적화) v16.0
 * ------------------------------------------------------------ */
(function() {
    'use strict';

    let asciiBuffer = "";
    let finalString = "";
    let scanTimer = null;
    // [v1.8.2] 사람 타이핑 판별용 (스캐너는 글자 간격이 수 ms, 사람은 보통 80ms 이상)
    const HUMAN_GAP_MS = 40;
    let lastCharTime = 0;
    let humanTyped = false;
    // [v1.8.2] 사용자가 검색 카테고리를 직접 바꿨는지 (바꿨으면 스캔 때도 그대로 유지)
    let userPickedTarget = false;
    document.addEventListener('change', function(e) {
        if (e.isTrusted && e.target && e.target.matches && e.target.matches('select[name="target"]')) {
            userPickedTarget = true;
        }
    }, true);
    function resetScanBuffer() {
        finalString = "";
        asciiBuffer = "";
        humanTyped = false;
        lastCharTime = 0;
    }

    /**
     * 포장 진행 창(Modal)의 실제 가시성 상태 확인
     */
    function isModalOpen() {
        const modal = document.getElementById('packingModal');
        if (!modal) return false;
        const hasShowClass = modal.classList.contains('show');
        const isDisplayBlock = window.getComputedStyle(modal).display === 'block';
        const isBodyLocked = document.body.classList.contains('modal-open');
        return (hasShowClass && isDisplayBlock) || isBodyLocked;
    }

    /**
     * 1. 포장 진행 버튼 클릭 로직 (반응 속도 개선)
     */
    function triggerPackingClick() {
        if (sessionStorage.getItem('qr_scanning_active') !== 'true') return;

        if (isModalOpen()) {
            sessionStorage.removeItem('qr_scanning_active');
            sessionStorage.removeItem('qr_scanned_value');
            window.clickRetryCount = 0;
            window.packingClickDispatched = false;
            window.packingClickInFlight = false;
            return;
        }

        const scannedValue = (sessionStorage.getItem('qr_scanned_value') || '').trim();
        const normalize = (v) => String(v ?? '').replace(/\s+/g, '').trim();
        const targetValue = normalize(scannedValue);
        const rows = Array.from(document.querySelectorAll('#packingListTbody tr'));

        const retry = () => {
            window.clickRetryCount = (window.clickRetryCount || 0) + 1;
            if (window.clickRetryCount <= 25) {
                setTimeout(triggerPackingClick, 200);
            } else {
                console.log('[Speed-Scan] 포장 화면 자동 오픈을 5초 동안 확인하지 못했습니다.');
                window.clickRetryCount = 0;
                window.packingClickDispatched = false;
                window.packingClickInFlight = false;
                sessionStorage.removeItem('qr_scanning_active');
                sessionStorage.removeItem('qr_scanned_value');
            }
        };

        if (rows.length === 0) {
            retry();
            return;
        }

        const exactRows = targetValue ? rows.filter(row => {
            const values = [
                row.getAttribute('data-jancode'),
                row.getAttribute('data-order-no'),
                row.getAttribute('data-order-no2'),
                row.getAttribute('data-id'),
                row.getAttribute('data-code'),
                row.innerText
            ].map(normalize).filter(Boolean);
            return values.some(v => v === targetValue);
        }) : [];

        let targetRow = null;

        if (exactRows.length === 1) {
            targetRow = exactRows[0];
        } else if (rows.length === 1) {
            targetRow = rows[0];
        } else {
            // 검색 결과가 아직 완전히 안정되지 않았을 수 있으므로 재확인합니다.
            retry();
            return;
        }

        const packingBtn = targetRow.querySelector('button.packing-btn');
        if (!packingBtn) {
            retry();
            return;
        }

        // 같은 AJAX 요청을 200ms마다 중복 발사하지 않습니다.
        // 다만 첫 클릭이 실제로 처리되지 않은 경우 800ms 후 재시도할 수 있습니다.
        if (window.packingClickInFlight) return;

        window.packingClickInFlight = true;
        window.packingClickDispatched = true;

        try {
            if (window.jQuery) {
                window.jQuery(packingBtn).trigger('click');
            } else {
                packingBtn.click();
            }
        } catch (e) {
            console.warn('[Speed-Scan] 포장 버튼 클릭 오류:', e);
        }

        window.clickRetryCount = 0;

        setTimeout(() => {
            window.packingClickInFlight = false;
            if (sessionStorage.getItem('qr_scanning_active') === 'true') {
                triggerPackingClick();
            }
        }, 800);
    }

    /**
     * 2. 백그라운드 스텔스 검색 로직
     */
    function stealthSubmit() {
        if (isModalOpen()) return;

        // [버그 수정] 이전 스캔이 아직 처리 중(페이지 이동/모달 오픈 대기)이면
        // 새 검색을 또 제출하지 않습니다. 겹쳐서 제출되면 페이지가 짧은 시간에
        // 여러 번 새로고침되면서 화면이 깜빡이고, 의도와 다른 주문 화면이
        // 열리는 원인이 됩니다.
        if (sessionStorage.getItem('qr_scanning_active') === 'true') {
            console.log('[Speed-Scan] 이전 스캔 처리 중이라 이번 스캔은 건너뜁니다:', finalString.trim());
            resetScanBuffer();
            return;
        }

        const cleanedString = finalString.trim();
        if (cleanedString.length === 0) return;

        const input = document.querySelector('input[name="keyword"]');
        const form = document.querySelector('#search-form');
        const targetSelect = document.querySelector('select[name="target"]');

        if (input && form) {
            console.log('%c[Speed-Scan] 제출 데이터:', 'color: #3498db; font-weight: bold;', cleanedString);
            // [v1.8.2] 카테고리를 직접 고른 경우에는 바꾸지 않음
            if (targetSelect && !userPickedTarget) targetSelect.value = "2";
            input.value = cleanedString;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));

            sessionStorage.setItem('qr_scanning_active', 'true');
            sessionStorage.setItem('qr_scanned_value', cleanedString);
            window.clickRetryCount = 0;
            window.packingClickDispatched = false;
            window.packingClickInFlight = false;
            form.submit();
            resetScanBuffer();
        }
    }

    /**
     * 3. 리스트 실시간 감시
     */
    const observer = new MutationObserver(() => triggerPackingClick());

    window.addEventListener('DOMContentLoaded', () => {
        const targetList = document.getElementById('packingListTbody');
        if (targetList) observer.observe(targetList, { childList: true });
        triggerPackingClick();
    });

    /**
     * 4. 스캐너 입력 데이터 조립 (로그 기반 속도 조절)
     */
    // [v1.5.7] 포장 목록 화면 판별: 주소 + 검색폼 + keyword 입력칸이 모두 맞아야 함
    function isPackingListPage() {
        return /\/admin\/shipping\/packing\/?$/.test(location.pathname) &&
            !!document.getElementById('search-form') &&
            !!document.querySelector('input[name="keyword"]');
    }

    // [v1.6.2] 키워드 검색칸이 아닌 다른 입력칸에서 타이핑 중인지 판별
    function isTypingInOtherField(el) {
        if (!el || !el.closest) return false;
        // 회원 선택 드롭다운(select2 / chosen) 안의 검색창은 무조건 제외
        if (el.closest('.select2-container, .select2-dropdown, .select2-drop, .chosen-container, .chosen-drop')) return true;
        // 키워드 검색칸은 스캔 대상이므로 제외하지 않음
        if (el.matches('input[name="keyword"]')) return false;
        if (el.isContentEditable) return true;
        const tag = el.tagName;
        if (tag === 'TEXTAREA') return true;
        if (tag === 'INPUT') {
            const t = (el.type || 'text').toLowerCase();
            return !['button', 'submit', 'reset', 'checkbox', 'radio', 'image', 'file', 'hidden'].includes(t);
        }
        return false;
    }

    window.addEventListener('keydown', function(e) {
        // [v1.5.0 버그 수정] 이 스크립트가 사이트 전체(@match)에 걸려있다 보니, 포장
        // 목록 화면이 아닌 다른 화면(게시판 글쓰기 등)에서도 Enter/Tab 키를 가로채
        // 막아버리는 문제가 있었습니다 (게시판 글쓰기에서 Enter로 줄바꿈이 안 되던
        // 원인이자, 사이트 전체에서 매 키 입력마다 이 로직이 도는 바람에 전체적인
        // 느려짐에도 영향을 줬을 가능성이 있음). 이 빠른 스캔 기능은 포장 목록
        // 화면(검색 폼이 있는 화면)에서만 의미가 있으므로, 그 화면이 아니면 아무
        // 것도 하지 않고 그대로 통과시킵니다.
        // [v1.5.7 버그 수정] 종합관리 화면에도 #search-form과 keyword 입력칸이 똑같이
        // 있어서, 출고번호를 입력하고 Enter를 치면 스캔으로 착각해 키워드칸에 값을
        // 넣고 검색 대상을 JAN CODE로 바꿔 제출해 버리는 문제가 있었습니다.
        // 주소가 포장 목록 화면(/admin/shipping/packing)일 때만 동작하도록 제한합니다.
        if (!isPackingListPage()) {
            return;
        }

        if (isModalOpen()) return;

        // [v1.6.2 버그 수정] 사용자가 다른 입력칸(회원 선택 드롭다운 검색창 등)에
        // 직접 타이핑 중이면 스캔으로 보지 않고 그대로 통과시킵니다.
        // 스캔은 포커스가 없는 상태(화면)나 키워드 검색칸에서만 모읍니다.
        if (isTypingInOtherField(e.target)) {
            clearTimeout(scanTimer);
            resetScanBuffer();
            return;
        }

        // Alt-Code 처리 (로그상의 Shift 조합 대응)
        if (!isNaN(e.key) && e.altKey) {
            asciiBuffer += e.key;
            return;
        }

        if (e.key === 'Alt' && asciiBuffer.length >= 2) {
            const char = String.fromCharCode(parseInt(asciiBuffer, 10));
            if (char) { finalString += char; lastCharTime = Date.now(); }
            asciiBuffer = "";
            return;
        }

        // 로그에 찍힌 Enter/Tab 감지 시 즉시 실행 (가장 빠름)
        if (e.key === 'Enter' || e.key === 'Tab') {
            clearTimeout(scanTimer);
            // [v1.8.2] 사람이 직접 친 입력이거나(느린 타이핑) 모아둔 스캔값이 없으면
            // (붙여넣기 등) 가로채지 않고 사이트 원래 검색에 맡깁니다 → 고른 카테고리 유지
            if (humanTyped || finalString.trim().length === 0) {
                resetScanBuffer();
                return;
            }
            e.preventDefault();
            stealthSubmit();
            return;
        }

        // 일반 문자 누적
        if (e.key.length === 1) {
            const now = Date.now();
            // [v1.8.2] 글자 사이 간격이 느리면 사람이 직접 타이핑 중인 것으로 표시
            if (finalString.length > 0 && now - lastCharTime > HUMAN_GAP_MS) humanTyped = true;
            lastCharTime = now;
            finalString += e.key;
        }

        // 스캔 간격이 매우 짧으므로(3ms), 50ms만 기다려도 입력 종료로 판단 가능
        clearTimeout(scanTimer);
        scanTimer = setTimeout(() => {
            // [v1.8.2] 사람 타이핑 중에는 자동 제출하지 않음 (Enter로 직접 검색)
            if (humanTyped) return;
            if (finalString.length > 5) stealthSubmit();
        }, 50); // 기존 250ms -> 50ms로 대폭 단축

    }, true);

})();
/* ------------------------------------------------------------
 * [블록 2] [통합] 플랫폼 포장 및 입고 업무 마스터 툴 v7.9
 * (동일JAN합산 버그수정 & 이미지구분 & 6자리강조)
 * ------------------------------------------------------------ */
(function() {
    'use strict';

    let isUpdating = false;
    let scanCount = 0;
    let isPackingComplete = false;
    let lastProcessedTime = 0;
    let refreshTimer = null;
    let refreshScheduled = false;
    let observerMuteUntil = 0;

    // ================================================================
    // [v1.8.0] ★ 기준값 설정 — 현장에 맞게 여기 숫자만 바꾸면 됩니다 ★
    // ================================================================
    const TM_CONFIG = {
        // --- 과다 스캔 방지 ---
        UNDO_KEY: 'F4',              // 마지막 스캔 1건 취소 키
        BLOCK_MESSAGE_MS: 1500,      // 빨간 경고 화면이 떠 있는 시간(밀리초)

        // --- 무게 이상치 경고 (단위: kg) ---
        WEIGHT_MAX_KG: 30,           // 이 값을 넘으면 경고 (예: 1200g을 1200으로 입력한 실수)
        WEIGHT_PER_BOX_MIN_KG: 0.1,  // 박스 1개당 이 값보다 가벼우면 경고
        WEIGHT_PER_BOX_MAX_KG: 25,   // 박스 1개당 이 값보다 무거우면 경고
    };

    // [v1.8.0] 스캔 취소용 기록 (최근 스캔이 맨 뒤)
    const scanHistory = [];
    // [v1.8.0] 무게 경고에서 "그대로 진행"을 누른 직후 1회만 통과시키는 표시
    let weightBypassOnce = false;

    // [v1.5.4 추가] 트래킹번호는 고객이 출고요청 시 직접 입력하는 값이라, 같은 배송건인데도
    // 띄어쓰기/하이픈/대소문자가 미세하게 다르게 입력되어 서로 "다른 트래킹"으로 인식되는
    // 경우가 있었습니다. 비교(병합/색상 구분) 전에 공백·하이픈을 제거하고 대문자로
    // 통일해서, 이런 사소한 표기 차이는 무시하고 같은 트래킹으로 인식하도록 합니다.
    // (화면에 표시되는 트래킹번호 자체는 원본 그대로 두고, 비교할 때만 정규화합니다)
    const normalizeTrackingNo = (v) => String(v || '').replace(/[\s\-]/g, '').toUpperCase();

    // [v1.8.4] 합쳐져서 숨긴 줄(삭제하지 않음)과 대표 줄 관리
    const isMergedChild = (row) => !!(row && row.dataset && row.dataset.tmMerged === '1');
    const mergedChildrenOf = new WeakMap(); // 대표 줄 → [숨긴 줄들]
    const visibleRowsOf = (tbody) => Array.from(tbody.querySelectorAll('tr')).filter(r => !isMergedChild(r));
    // 숨긴 줄의 체크 상태를 대표 줄과 똑같이 맞춤 (사이트 種類数가 정상으로 올라가도록)
    const syncMergedChildren = (tbody) => {
        let changed = 0;
        visibleRowsOf(tbody).forEach(target => {
            const kids = mergedChildrenOf.get(target);
            if (!kids || kids.length === 0) return;
            const tcb = target.querySelector('input.sub_checkbox');
            if (!tcb) return;
            kids.forEach(kid => {
                if (!tbody.contains(kid)) return;
                const kcb = kid.querySelector('input.sub_checkbox');
                if (kcb && kcb.checked !== tcb.checked) {
                    kcb.checked = tcb.checked;
                    kcb.dispatchEvent(new Event('change', { bubbles: true }));
                    changed++;
                }
            });
        });
        if (changed > 0 && typeof window.updateQuantityTotals === 'function') {
            try { window.updateQuantityTotals(); } catch (e) { /* 사이트 함수 오류 무시 */ }
        }
        return changed;
    };

    // [추가 기능] 같은 트래킹번호끼리 항상 같은 색을 쓰도록 매핑 저장
    const trackingColorMap = new Map();
    const TRACKING_COLOR_PALETTE = ['#42a5f5', '#66bb6a', '#ffa726', '#ab47bc', '#26c6da', '#ec407a', '#8d6e63', '#5c6bc0'];
    const getTrackingColor = (trackingVal) => {
        if (!trackingVal) return null; // LS/OS 등 트래킹이 없는 건은 색을 넣지 않음
        if (!trackingColorMap.has(trackingVal)) {
            trackingColorMap.set(trackingVal, TRACKING_COLOR_PALETTE[trackingColorMap.size % TRACKING_COLOR_PALETTE.length]);
        }
        return trackingColorMap.get(trackingVal);
    };

    // [추가 기능] 남은 미체크 항목 수를 모달 상단에 실시간으로 표시
    const updateRemainingCounter = (total, remaining) => {
        const modalBody = document.querySelector('#packingModal .modal-body');
        if (!modalBody) return;

        let banner = document.getElementById('packing-remaining-counter');
        if (!banner) {
            banner = document.createElement('div');
            banner.id = 'packing-remaining-counter';
            banner.style.cssText = `
                position: sticky;
                top: 0;
                z-index: 500;
                padding: 6px 12px;
                font-weight: 700;
                font-size: 14px;
                text-align: center;
                border-bottom: 2px solid #fb8c00;
                box-sizing: border-box;
            `;
            modalBody.prepend(banner);
        }

        if (remaining === 0 && total > 0) {
            banner.style.setProperty('background-color', '#c8e6c9', 'important');
            banner.style.setProperty('border-bottom-color', '#43a047', 'important');
            banner.style.setProperty('color', '#1b5e20', 'important');
            banner.innerText = `✅ 전체 ${total}종 체크 완료`;
        } else {
            banner.style.setProperty('background-color', '#fff3e0', 'important');
            banner.style.setProperty('border-bottom-color', '#fb8c00', 'important');
            banner.style.setProperty('color', '#e65100', 'important');
            banner.innerText = `📦 남은 항목: ${remaining} / ${total}종`;
        }
    };


    /**
     * 오스캔 발생 시 화면 중앙에 대형 X 표시 팝업 출력
     */
    const showLargeErrorX = () => {
        let overlay = document.getElementById('error-x-overlay');

        if (!overlay) {
            overlay = document.createElement('div');
            overlay.id = 'error-x-overlay';
            overlay.style.cssText = `
                position: fixed !important;
                top: 0 !important;
                left: 0 !important;
                width: 100vw !important;
                height: 100vh !important;
                background-color: rgba(255, 0, 0, 0.25) !important;
                display: flex !important;
                justify-content: center !important;
                align-items: center !important;
                z-index: 999999 !important;
                pointer-events: none !important;
                transition: opacity 0.2s ease-in-out !important;
                opacity: 0;
            `;

            const xMark = document.createElement('div');
            xMark.innerHTML = '✕';
            xMark.style.cssText = `
                font-size: 250px !important;
                font-weight: 900 !important;
                color: #d32f2f !important;
                text-shadow: 0 0 30px rgba(255, 255, 255, 0.9), 0 0 10px rgba(0, 0, 0, 0.5) !important;
                line-height: 1 !important;
                user-select: none !important;
                transform: scale(0.8);
                transition: transform 0.15s cubic-bezier(0.175, 0.885, 0.32, 1.275) !important;
            `;

            overlay.appendChild(xMark);
            document.body.appendChild(overlay);
        }

        const xMark = overlay.firstElementChild;

        overlay.style.opacity = '1';
        if (xMark) xMark.style.transform = 'scale(1.1)';

        setTimeout(() => {
            overlay.style.opacity = '0';
            if (xMark) xMark.style.transform = 'scale(0.8)';
        }, 800);
    };

    /**
     * [v1.8.0] 스캔 차단 시 화면 전체 빨간 경고 + 큰 글씨 메시지
     *  (기존 X 표시보다 진하게, 메시지를 읽을 수 있도록 조금 더 오래 표시)
     */
    let blockOverlayTimer = null;
    const showScanBlocked = (title, detail) => {
        let overlay = document.getElementById('tm-scan-block-overlay');
        if (!overlay) {
            overlay = document.createElement('div');
            overlay.id = 'tm-scan-block-overlay';
            overlay.style.cssText = `
                position: fixed !important; inset: 0 !important;
                background: rgba(198, 40, 40, 0.88) !important;
                display: flex !important; flex-direction: column !important;
                justify-content: center !important; align-items: center !important;
                z-index: 999999 !important; pointer-events: none !important;
                transition: opacity 0.15s ease-in-out !important; opacity: 0;
                color: #fff !important; text-align: center !important;
                font-family: sans-serif !important;
            `;
            overlay.innerHTML = `
                <div style="font-size:150px;font-weight:900;line-height:1;">✕</div>
                <div class="tm-block-title" style="font-size:56px;font-weight:900;margin-top:16px;"></div>
                <div class="tm-block-detail" style="font-size:26px;font-weight:700;margin-top:12px;opacity:.95;"></div>
                <div style="font-size:18px;margin-top:24px;opacity:.85;">수량에 넣지 않았습니다 · 잘못 막혔다면 [${TM_CONFIG.UNDO_KEY}] = 마지막 스캔 취소</div>
            `;
            document.body.appendChild(overlay);
        }
        overlay.querySelector('.tm-block-title').textContent = title;
        overlay.querySelector('.tm-block-detail').textContent = detail || '';
        overlay.style.opacity = '1';
        clearTimeout(blockOverlayTimer);
        blockOverlayTimer = setTimeout(() => { overlay.style.opacity = '0'; }, TM_CONFIG.BLOCK_MESSAGE_MS);
    };

    /**
     * [v1.8.0] 화면 상단 짧은 안내(초록/회색 토스트) — 스캔 취소 결과 안내용
     */
    let toastTimer = null;
    const showToast = (text, color = '#37474f') => {
        let t = document.getElementById('tm-toast');
        if (!t) {
            t = document.createElement('div');
            t.id = 'tm-toast';
            t.style.cssText = `
                position: fixed !important; top: 20px !important; left: 50% !important;
                transform: translateX(-50%) !important; z-index: 1000000 !important;
                padding: 12px 24px !important; border-radius: 8px !important;
                color: #fff !important; font-size: 18px !important; font-weight: 700 !important;
                box-shadow: 0 4px 16px rgba(0,0,0,.3) !important; pointer-events: none !important;
                transition: opacity .2s !important; opacity: 0;
            `;
            document.body.appendChild(t);
        }
        t.style.setProperty('background', color, 'important');
        t.textContent = text;
        t.style.opacity = '1';
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { t.style.opacity = '0'; }, 1800);
    };

    /**
     * 오스캔/오류 발생 시 경고음 발생
     */
    const playWarningSound = () => {
        try {
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            if (!AudioContext) return;

            const ctx = new AudioContext();

            if (ctx.state === 'suspended') {
                ctx.resume();
            }

            const now = ctx.currentTime;

            const osc1 = ctx.createOscillator();
            const gain1 = ctx.createGain();
            osc1.type = 'sawtooth';
            osc1.frequency.setValueAtTime(850, now);
            gain1.gain.setValueAtTime(0.4, now);
            gain1.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
            osc1.connect(gain1);
            gain1.connect(ctx.destination);
            osc1.start(now);
            osc1.stop(now + 0.15);

            const osc2 = ctx.createOscillator();
            const gain2 = ctx.createGain();
            osc2.type = 'sawtooth';
            osc2.frequency.setValueAtTime(850, now + 0.2);
            gain2.gain.setValueAtTime(0.4, now + 0.2);
            gain2.gain.exponentialRampToValueAtTime(0.01, now + 0.35);
            osc2.connect(gain2);
            gain2.connect(ctx.destination);
            osc2.start(now + 0.2);
            osc2.stop(now + 0.35);

        } catch (e) {
            console.error("경고음 재생 실패:", e);
        }
    };

    /**
     * JAN 코드 마지막 6자리 강조
     */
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

    /**
     * 입고 처리 화면 JAN 코드 강조
     */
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

    /**
     * 포장 테이블 내 동일 로케이션 + 동일 JAN 코드 + 동일 이미지 항목 병합 및 수량 합산
     * (V7.9) 수정 사항:
     *  - 합산 후 화면 텍스트뿐 아니라 data-quantity 속성도 함께 갱신 (상단 종류수/합계와 어긋나던 버그 수정)
     *  - 수량을 읽을 때 스캔 배지(.scan-counter-badge) 텍스트가 섞여 숫자가 오염되는 문제 방지
     *  - 같은 JAN이라도 상품 이미지(data-large)가 다르면 별개 상품으로 취급, 합치지 않음
     */
    const mergeDuplicatePackingItems = () => {
        const tbody = document.getElementById('packingItemsTbody');
        if (!tbody) return;

        const rows = Array.from(tbody.querySelectorAll('tr'));
        if (rows.length <= 1) return;

        const map = new Map();
        const rowsToRemove = [];
        let didMerge = false;
        // [v1.5.6] 정렬 복원용: 각 행의 정규화된 트래킹번호를 기억해 둡니다.
        const rowTrackingMap = new Map();
        // [v1.7.0] 같은 JAN끼리 붙여서 정렬하기 위해 각 행의 JAN코드를 기억해 둡니다.
        const rowJanMap = new Map();

        // data-quantity 속성을 최우선으로 신뢰. 없으면 배지(.scan-counter-badge)는
        // 제외하고 숫자만 파싱해서 오염을 방지.
        const getQtyNumber = (cell) => {
            if (!cell) return 0;
            const attr = cell.getAttribute('data-quantity');
            if (attr !== null && attr !== '') {
                const n = parseInt(attr, 10);
                if (!isNaN(n)) return n;
            }
            const clone = cell.cloneNode(true);
            const badge = clone.querySelector('.scan-counter-badge');
            if (badge) badge.remove();
            return parseInt(clone.innerText.replace(/[^0-9]/g, '') || '0', 10);
        };

        // 이미지가 다르면 같은 JAN이라도 별개 상품으로 취급
        // (서명된 썸네일 src 말고 고정값인 data-large 기준으로 비교)
        const getImageKey = (row) => {
            const img = row.cells[2]?.querySelector('img');
            if (!img) return '';
            return (img.getAttribute('data-large') || '').split('?')[0];
        };

        // [v1.5.9] 로케이션 칸에서 "로케이션 글자"만 안전하게 읽기.
        // 칸 안의 Tracking 링크/배지는 빼고 읽으며, 이미 합쳐 둔 목록(.tm-loc-lines)이
        // 있으면 그 줄들을 그대로 읽습니다. (숨겨진 칸도 줄바꿈 없이 붙지 않도록 textContent 사용)
        const LOC_KEEP_SELECTOR = 'a, button, .badge, [data-trackingno], .show_tracking_page';
        const readLocCell = (cell) => {
            if (!cell) return { lines: null, loc: '' };
            const box = cell.querySelector('.tm-loc-lines');
            if (box) {
                return { lines: Array.from(box.children).map(d => d.textContent.trim()).filter(Boolean), loc: '' };
            }
            const clone = cell.cloneNode(true);
            clone.querySelectorAll(LOC_KEEP_SELECTOR).forEach(el => el.remove());
            const loc = (clone.textContent || '').trim().split(/\s+/)[0].split(':')[0].trim();
            return { lines: null, loc };
        };

        // [v1.5.9] 합친 로케이션 목록을 칸 맨 위에 표시하고, Tracking 링크 등은 그대로 둡니다.
        const writeLocCell = (cell, lines, originalLoc) => {
            let box = cell.querySelector('.tm-loc-lines');
            if (!box) {
                // 원래 로케이션 글자(텍스트 노드/줄바꿈/로케이션만 담긴 요소)만 제거
                Array.from(cell.childNodes).forEach(node => {
                    if (node.nodeType === Node.TEXT_NODE) { node.remove(); return; }
                    if (node.nodeType !== Node.ELEMENT_NODE) return;
                    if (node.tagName === 'BR') { node.remove(); return; }
                    if (node.matches(LOC_KEEP_SELECTOR) || node.querySelector(LOC_KEEP_SELECTOR)) return;
                    if (originalLoc && node.textContent.trim().split(':')[0].trim() === originalLoc) node.remove();
                });
                box = document.createElement('div');
                box.className = 'tm-loc-lines';
                cell.prepend(box);
            }
            box.innerHTML = '';
            lines.forEach(line => {
                const d = document.createElement('div');
                d.textContent = line;
                box.appendChild(d);
            });
        };

        rows.forEach(row => {
            // [v1.8.4] 이미 합쳐서 숨긴 줄은 다시 합치지 않음 (여러 번 실행돼도 수량이 두 번 더해지지 않게)
            if (isMergedChild(row)) return;
            // JAN 코드 가져오기
            const janCode = (
                row.getAttribute('data-jancode') ||
                row.cells[5]?.innerText.trim() ||
                row.cells[4]?.innerText.trim() ||
                ''
            ).replace(/\s+/g, '');

            // [v1.5.3 버그 수정] 상품명(브랜드/상품명 칸)을 가져와 병합 기준에 포함.
            // 원래 이 병합 기준에 상품명이 빠져 있어서, 같은 로케이션+트래킹+JAN코드를
            // 쓰는 서로 다른 상품(예: 한 상자 안 뽑기 상품 A/B/C/D)이 전부 하나로
            // 합쳐져 수량만 뭉뚱그려 나오던 문제가 있었습니다.
            const productName = (row.cells[3]?.innerText || '').trim();

            // Location에서 콜론(:) 앞쪽의 순수 Location명만 추출 (예: "I2-4-2 : 32개" -> "I2-4-2")
            // [v1.5.9] Tracking 링크 글자가 섞이지 않도록 readLocCell()로 읽습니다.
            const location = readLocCell(row.cells[8]).loc;

            if (!janCode) return;

            const imageKey = getImageKey(row);

            // [v1.1.0 버그 수정] 트래킹번호가 병합 기준에 없어서, 같은 로케이션+JAN+이미지인데
            // 트래킹번호가 다른 두 항목이 하나로 합쳐지면서 한쪽 행의 트래킹번호가 통째로
            // 사라지던 문제가 있었음. 트래킹번호도 병합 기준에 포함시켜, 트래킹번호까지
            // 완전히 같은 경우에만 합쳐지도록 수정.
            const trackingCell = row.querySelector('td[data-trackingno]');
            const trackingVal = normalizeTrackingNo(trackingCell ? trackingCell.getAttribute('data-trackingno') : '');
            rowTrackingMap.set(row, trackingVal);
            rowJanMap.set(row, janCode);

            // [v1.5.5 수정] 로케이션은 병합 "조건"에서 제외했습니다. 트래킹번호는 고객이
            // 직접 입력하는 값이라, 같은 배송건인데도 입고 시점에 로케이션이 서로 다르게
            // 배정되는 경우가 있었습니다(같은 트래킹인데 창고 안 다른 자리에 나눠 보관).
            // 이제 트래킹+JAN+상품명+이미지가 같으면 로케이션이 달라도 하나로 합치고,
            // 대신 로케이션 칸에는 "장소 : 수량"을 각각 줄바꿈으로 나눠서 함께 보여줍니다.
            // [v1.11.1 버그 수정] 옵션(JAN CODE/옵션 칸 — 색상·사이즈 등)도 병합 기준에 포함.
            // 상품명·잔코드가 같고 옵션만 다른 배송대행 상품(예: 그레이/모카브라운)이
            // 하나로 합쳐져 앞 줄 옵션만 남던 문제 수정.
            const optionText = (row.cells[4]?.innerText || '').replace(/\s+/g, ' ').trim();
            const key = `${janCode}_${productName}_${optionText}_${imageKey}_${trackingVal}`;

            if (map.has(key)) {
                const targetRow = map.get(key);

                // 수량 셀 파싱 및 합산
                const targetQtyCell = targetRow.querySelector('.item-quantity') || targetRow.cells[6] || targetRow.cells[7];
                const currentQtyCell = row.querySelector('.item-quantity') || row.cells[6] || row.cells[7];

                if (targetQtyCell && currentQtyCell) {
                    // [v1.8.4] 대표 줄의 합계는 data-tm-total-qty에 따로 보관 (사이트 원래 data-quantity는 그대로)
                    const prevTotal = parseInt(targetRow.dataset.tmTotalQty || '', 10);
                    const q1 = !isNaN(prevTotal) ? prevTotal : getQtyNumber(targetQtyCell);
                    const q2 = getQtyNumber(currentQtyCell);
                    const totalQty = q1 + q2;
                    targetRow.dataset.tmTotalQty = String(totalQty);

                    // 배지(스캔 카운트)는 보존하고 화면 숫자만 합계로 교체
                    const badge = targetQtyCell.querySelector('.scan-counter-badge');
                    targetQtyCell.textContent = totalQty.toString();
                    if (badge) targetQtyCell.appendChild(badge);

                    // [v1.5.5] 로케이션별 수량 breakdown을 다시 계산해서 여러 줄로 표시.
                    // 기존에 이미 합쳐져 있던 로케이션들(여러 줄일 수 있음)을 읽어서
                    // 맵으로 만들고, 이번에 합쳐지는 행의 로케이션+수량을 더합니다.
                    if (targetRow.cells[8]) {
                        const locQtyMap = new Map();
                        const existing = readLocCell(targetRow.cells[8]);
                        if (existing.lines) {
                            existing.lines.forEach(line => {
                                const m = line.match(/^(.*?)\s*:\s*(\d+)\s*[個개]/); // [v1.8.4] 個/개 모두 인식
                                if (m) {
                                    const locName = m[1].trim();
                                    const qtyNum = parseInt(m[2], 10) || 0;
                                    if (locName) locQtyMap.set(locName, (locQtyMap.get(locName) || 0) + qtyNum);
                                }
                            });
                        } else if (existing.loc) {
                            // [v1.5.9] 첫 병합: 원래 행 자신의 로케이션+수량도 목록에 포함
                            locQtyMap.set(existing.loc, q1);
                        }
                        if (location) {
                            locQtyMap.set(location, (locQtyMap.get(location) || 0) + q2);
                        }
                        const lines = Array.from(locQtyMap.entries()).map(([loc, qty]) => `${loc} : ${qty}個`);
                        if (lines.length > 0) {
                            // [v1.5.9] 칸 전체를 덮어쓰지 않고 로케이션 목록만 갱신 (Tracking 링크 유지)
                            writeLocCell(targetRow.cells[8], lines, existing.loc);
                        }
                    }

                    didMerge = true;
                }

                const targetCb = targetRow.querySelector('input.sub_checkbox');
                const currentCb = row.querySelector('input.sub_checkbox');
                if (targetCb && currentCb && currentCb.checked && !targetCb.checked) {
                    targetCb.checked = true;
                    targetCb.dispatchEvent(new Event('change', { bubbles: true }));
                }

                // [v1.8.4] 삭제하지 않고 숨김 대상으로 기록
                if (!mergedChildrenOf.has(targetRow)) mergedChildrenOf.set(targetRow, []);
                mergedChildrenOf.get(targetRow).push(row);
                rowsToRemove.push(row);
            } else {
                map.set(key, row);
            }
        });

        // [v1.8.4] 합쳐진 줄은 삭제(remove)하지 않고 숨깁니다. → 사이트 種類数·포장완료 처리에 그대로 남음
        rowsToRemove.forEach(row => {
            row.dataset.tmMerged = '1';
            row.style.setProperty('display', 'none', 'important');
            didMerge = true;
        });
        // 대표 줄 No. 칸에 "合算 N件" 표시
        map.forEach(targetRow => {
            const kids = mergedChildrenOf.get(targetRow);
            if (!kids || kids.length === 0) return;
            const noCell = targetRow.cells[1];
            if (!noCell) return;
            let note = noCell.querySelector('.tm-merge-note');
            if (!note) {
                note = document.createElement('div');
                note.className = 'tm-merge-note';
                note.style.cssText = 'margin-top:3px;font-size:11px;font-weight:700;color:#fff;background:#ef6c00;border-radius:4px;padding:1px 4px;display:inline-block;';
                noCell.appendChild(note);
            }
            const txt = `合算 ${kids.length + 1}件`;
            if (note.textContent !== txt) note.textContent = txt;
        });

        // [v1.5.6 추가 기능] 같은 트래킹이 표에서 흩어져 있으면, 작업자가 한 트래킹을
        // 포장하다가 다른 트래킹으로 넘어갔다가 다시 원래 트래킹으로 돌아와야 하는
        // 불편함이 있다는 의견에 따라, 병합 후 남은 행들을 트래킹번호 기준으로 묶어
        // 다시 정렬합니다(같은 트래킹끼리 항상 붙어서 연속으로 나오도록). 트래킹
        // 그룹의 등장 순서 자체는 원래 순서를 그대로 따릅니다.
        const survivorRows = Array.from(map.values());
        const trackingFirstSeenOrder = [];
        const seenTracking = new Set();
        survivorRows.forEach(r => {
            const t = rowTrackingMap.get(r) || '';
            if (!seenTracking.has(t)) {
                seenTracking.add(t);
                trackingFirstSeenOrder.push(t);
            }
        });
        const trackingOrderIndex = new Map();
        trackingFirstSeenOrder.forEach((t, idx) => trackingOrderIndex.set(t, idx));

        // [v1.7.0] 같은 트래킹 그룹 안에서 JAN이 같은 행은 처음 나온 행 위치로 모읍니다.
        const origIndex = new Map();
        const janFirstIndex = new Map();
        survivorRows.forEach((r, idx) => {
            origIndex.set(r, idx);
            const gk = `${rowTrackingMap.get(r) || ''}|${rowJanMap.get(r) || ''}`;
            if (!janFirstIndex.has(gk)) janFirstIndex.set(gk, idx);
        });
        const janGroupIdx = (r) => janFirstIndex.get(`${rowTrackingMap.get(r) || ''}|${rowJanMap.get(r) || ''}`) ?? origIndex.get(r);

        // [v1.8.1] 같은 트래킹 안에서 같은 로케이션끼리 붙도록 정렬합니다.
        // (예: 쿠지 -910 MIRROR 가 -78(다른 로케이션) 뒤에 와서 10-A,B 묶음에서 떨어지던 문제)
        // 같은 JAN 묶음은 그대로 붙어 있도록, JAN 묶음의 첫 행 로케이션을 기준으로 삼습니다.
        const locOf = (r) => {
            const cell = r.cells[8];
            if (!cell) return '';
            return String(cell.innerText || cell.textContent || '').split('\n')[0].split(':')[0].trim().toUpperCase();
        };
        const janLeader = new Map();
        survivorRows.forEach(r => {
            const gk = `${rowTrackingMap.get(r) || ''}|${rowJanMap.get(r) || ''}`;
            if (!janLeader.has(gk)) janLeader.set(gk, r);
        });
        const groupLoc = (r) => locOf(janLeader.get(`${rowTrackingMap.get(r) || ''}|${rowJanMap.get(r) || ''}`) || r);
        const locFirstIndex = new Map();
        survivorRows.forEach((r, idx) => {
            const lk = `${rowTrackingMap.get(r) || ''}|${groupLoc(r)}`;
            if (!locFirstIndex.has(lk)) locFirstIndex.set(lk, idx);
        });
        const locGroupIdx = (r) => locFirstIndex.get(`${rowTrackingMap.get(r) || ''}|${groupLoc(r)}`) ?? origIndex.get(r);

        const sortedSurvivors = survivorRows.slice().sort((a, b) => {
            const ta = trackingOrderIndex.get(rowTrackingMap.get(a) || '') ?? 0;
            const tb = trackingOrderIndex.get(rowTrackingMap.get(b) || '') ?? 0;
            if (ta !== tb) return ta - tb; // 트래킹 그룹 순서 우선
            const la = locGroupIdx(a), lb = locGroupIdx(b);
            if (la !== lb) return la - lb; // [v1.8.1] 같은 로케이션끼리 붙임
            const ja = janGroupIdx(a), jb = janGroupIdx(b);
            if (ja !== jb) return ja - jb; // 같은 JAN끼리 붙임
            return origIndex.get(a) - origIndex.get(b); // 나머지는 원래 순서
        });

        // [v1.8.4] 화면 순서 = 정렬된 보이는 줄 → 맨 아래 숨긴 줄 (보이는 줄끼리 붙어 있어야 로케이션 묶음이 정상)
        const domNow = Array.from(tbody.querySelectorAll('tr'));
        const hiddenNow = domNow.filter(isMergedChild);
        const desired = sortedSurvivors.concat(hiddenNow);
        const extras = domNow.filter(r => !isMergedChild(r) && !sortedSurvivors.includes(r)); // JAN 없는 줄 등
        const desiredAll = sortedSurvivors.concat(extras, hiddenNow);
        const isAlreadyGrouped = desiredAll.length === domNow.length && desiredAll.every((r, idx) => domNow[idx] === r);
        if (!isAlreadyGrouped) {
            desiredAll.forEach(r => tbody.appendChild(r));
            didMerge = true; // 순서가 바뀌었으니 화면 갱신 트리거
        }

        // 상단 "종류수/수량 합계" 표시를 최신 data-quantity 기준으로 다시 계산
        if (didMerge && typeof window.updateQuantityTotals === 'function') {
            window.updateQuantityTotals();
        }
    };

    /**
     * 모달 꺼짐 방지
     */
    const preventAutoReload = () => {
        if (window.$) {
            $(document).off('hide.bs.modal', '#packingModal');
            $('#packingModal').on('hide.bs.modal', function() {
                if (!isPackingComplete) return true;
                location.reload();
            });
        }
    };

    /**
     * 自動印刷
     */
    const setupAutoPrint = () => {
        const originalOpen = window.open;
        window.open = function(url, name, specs) {
            const printWin = originalOpen(url, name, specs);
            if (url && (url.includes('shippingbill') || url.includes('admin/print'))) {
                const checkLoad = setInterval(() => {
                    try {
                        if (printWin && printWin.document.readyState === 'complete') {
                            clearInterval(checkLoad);
                            printWin.focus();
                            printWin.print();
                        }
                    } catch (e) { clearInterval(checkLoad); }
                }, 300);
            }
            return printWin;
        };
    };

    /**
     * 지능형 커서 이동
     */
    const updateFocusStatus = () => {
        const tbody = document.getElementById('packingItemsTbody');
        const weightInput = document.getElementById('weight');
        const janInput = document.getElementById('search_jancode');
        if (!tbody || !weightInput || !janInput) return;

        const allCheckboxes = Array.from(tbody.querySelectorAll('input.sub_checkbox'));
        if (allCheckboxes.length === 0) return;

        const isAllChecked = allCheckboxes.every(cb => cb.checked);

        if (isAllChecked) {
            weightInput.style.setProperty('background-color', '#fff9c4', 'important');
            weightInput.style.setProperty('border', '2px solid #fbc02d', 'important');

            if (document.activeElement !== weightInput) {
                setTimeout(() => {
                    weightInput.focus();
                    weightInput.select();
                }, 50);
            }
        } else {
            weightInput.style.backgroundColor = '';
            weightInput.style.border = '';

            if (document.activeElement === weightInput || document.activeElement.tagName === 'BODY' || document.activeElement.type === 'checkbox') {
                setTimeout(() => {
                    janInput.focus();
                    janInput.select();
                }, 50);
            }
        }
    };

    /**
     * キーボード検知
     */
    const initKeyboardActions = () => {
        window.addEventListener('keydown', function(e) {
            const active = document.activeElement;
            const isJanInput = active.id === 'search_jancode';
            // [v1.5.1 추가 복원] 박스 수(box_cnt1~5) 입력칸에서 숫자 입력 후 Enter 시
            // 중량(weight) 입력칸으로 바로 이동. (id="box_cnt1" ~ "box_cnt5")
            const isBoxCountInput = /^box_cnt\d+$/.test(active.id || '');

            if (e.key === 'F2') {
                const janInput = document.getElementById('search_jancode');
                if (janInput) { e.preventDefault(); janInput.focus(); janInput.select(); }
            }

            if ((e.key === 'Enter' || e.key === 'Tab') && isJanInput) {
                const now = Date.now();
                if (now - lastProcessedTime < 300) { e.preventDefault(); return; }

                const val = active.value.trim();
                if (val !== "") {
                    e.preventDefault();
                    e.stopPropagation();
                    lastProcessedTime = now;
                    showLastScannedInfo(val);
                }
            }

            if ((e.key === 'Enter' || e.key === 'Tab') && isBoxCountInput && active.value.trim() !== "") {
                const weightInput = document.getElementById('weight');
                if (weightInput) {
                    e.preventDefault();
                    weightInput.focus();
                    weightInput.select();
                }
            }

            // [v1.8.0] 마지막 스캔 1건 취소 (포장 모달이 있을 때만)
            if (e.key === TM_CONFIG.UNDO_KEY && document.getElementById('packingItemsTbody')) {
                e.preventDefault();
                e.stopPropagation();
                undoLastScan();
                return;
            }

            if (e.key === 'Enter' && active.id === 'weight') {
                const btn = document.getElementById('btnSavePacking');
                // [v1.8.0] 무게 이상치면 사이트 기본 Enter 동작도 막고 확인창만 띄움
                if (btn && !btn.disabled && checkWeightProblems().length > 0) {
                    e.preventDefault();
                    e.stopPropagation();
                    btn.click(); // → initWeightGuard가 가로채서 확인창 표시
                    return;
                }
                if (active.value && btn && !btn.disabled) { isPackingComplete = true; btn.click(); }
            }
        }, true);

        // [v1.5.1 추가 복원] Enter를 누르지 않고 숫자만 입력해도(예: 스캐너/키패드가
        // Enter 없이 값만 채우는 경우) 값이 채워지면 바로 중량 칸으로 넘어가도록,
        // input 이벤트도 함께 감시합니다.
        document.addEventListener('input', function(e) {
            const target = e.target;
            if (target && /^box_cnt\d+$/.test(target.id || '') && target.value.trim() !== "") {
                clearTimeout(window.boxCntMoveTimer);
                window.boxCntMoveTimer = setTimeout(() => {
                    if (document.activeElement === target) {
                        const weightInput = document.getElementById('weight');
                        if (weightInput) { weightInput.focus(); weightInput.select(); }
                    }
                }, 600);
            }
        }, true);
    };

    /**
     * [スキャン処理] 上部移動 + チェックボックス自動チェック + オスキャン時大型X表示及び警告音
     */
    // [v1.6.1] 행의 주문 수량 / 현재 스캔 수 읽기 (같은 JAN 여러 목록 순차 스캔용)
    const getRowQtyCell = (row) => row.cells[6] || row.cells[7];
    const getRowOrderQty = (row) => {
        // [v1.8.4] 합쳐진 대표 줄은 합계 수량 기준
        const tmTotal = parseInt((row && row.dataset && row.dataset.tmTotalQty) || '', 10);
        if (!isNaN(tmTotal)) return tmTotal;
        const qtyCell = getRowQtyCell(row);
        if (!qtyCell) return 0;
        const attr = qtyCell.getAttribute('data-quantity');
        if (attr !== null && attr !== '') {
            const n = parseInt(attr, 10);
            if (!isNaN(n)) return n;
        }
        const clone = qtyCell.cloneNode(true);
        const b = clone.querySelector('.scan-counter-badge');
        if (b) b.remove();
        return parseInt(clone.innerText.replace(/[^0-9]/g, '') || '0', 10);
    };
    const getRowScanCount = (row) => {
        const badge = row.querySelector('.scan-counter-badge');
        return badge ? parseInt(badge.getAttribute('data-count') || '0', 10) : 0;
    };

    const showLastScannedInfo = (jancode) => {
        const tbody = document.getElementById('packingItemsTbody');
        if (!tbody) return;

        const rows = Array.from(tbody.querySelectorAll('tr'));
        let targetRow = null;

        // [v1.6.1] 같은 JAN코드가 여러 목록(상품명만 다른 경우 등)에 있으면,
        // 아직 스캔 수량이 다 차지 않은 목록부터 순서대로 올라가게 합니다.
        // 한 목록의 스캔 수량 = 주문 수량이 되면 다음 목록으로 넘어갑니다.
        // 모든 목록이 다 찼으면 마지막 목록에 과다스캔 경고가 표시됩니다.
        const matchedRows = rows.filter(row => {
            if (isMergedChild(row)) return false; // [v1.8.4] 숨긴 줄 대신 대표 줄로 스캔
            const rowJan = row.getAttribute('data-jancode') || row.cells[5]?.innerText.trim();
            return rowJan && String(rowJan) === String(jancode);
        });
        // [v1.8.0] 과다 스캔 방지: 이 JAN의 모든 목록이 필요 수량을 다 채웠으면
        // targetRow를 정하지 않고(=수량에 안 넣음) 아래에서 차단 처리합니다.
        // (주문 수량을 알 수 없는 목록(q<=0)이 하나라도 있으면 기존처럼 통과)
        let blockReason = null;
        if (matchedRows.length > 0) {
            targetRow = matchedRows.find(row => {
                const q = getRowOrderQty(row);
                return q <= 0 || getRowScanCount(row) < q;
            }) || null;
            if (!targetRow) {
                const need = matchedRows.reduce((s, r) => s + getRowOrderQty(r), 0);
                const done = matchedRows.reduce((s, r) => s + getRowScanCount(r), 0);
                blockReason = { title: `이미 ${done}/${need}개 완료`, detail: `JAN ${jancode} — 필요 수량을 이미 다 채웠습니다` };
            }
        } else {
            blockReason = { title: '이 출고건에 없는 상품', detail: `JAN ${jancode} — 이 출고건 목록에 없습니다` };
        }

        // 1. 一致するJANコードがない場合 / [v1.8.0] 필요 수량 초과：警告音＋赤画面＋入力欄赤強調
        if (!targetRow) {
            playWarningSound();
            showScanBlocked(blockReason.title, blockReason.detail);

            const janInput = document.getElementById('search_jancode');
            if (janInput) {
                janInput.style.setProperty('background-color', '#ffcdd2', 'important');
                janInput.style.setProperty('border', '2px solid #e53935', 'important');

                setTimeout(() => {
                    janInput.style.backgroundColor = '';
                    janInput.style.border = '';
                }, 500);

                janInput.value = '';
                janInput.focus();
            }
            return;
        }

        // 2. 一致する商品がある場合
        tbody.prepend(targetRow);

        const checkbox = targetRow.querySelector('input.sub_checkbox');
        // [v1.8.0] 취소(F4)할 때 되돌릴 수 있도록 이번 스캔을 기록
        scanHistory.push({ row: targetRow, jancode: String(jancode), checkedByScan: !!(checkbox && !checkbox.checked) });
        if (scanHistory.length > 200) scanHistory.shift();
        if (checkbox && !checkbox.checked) {
            checkbox.checked = true;
            checkbox.dispatchEvent(new Event('change', { bubbles: true }));
        }

        const janCell = targetRow.cells[5];

        document.querySelectorAll('.latest-scanned-row').forEach(r => r.classList.remove('latest-scanned-row'));
        document.querySelectorAll('.jan-highlight').forEach(el => {
            el.style.cssText = ""; el.classList.remove('jan-highlight');
        });

        targetRow.classList.add('latest-scanned-row');

        scanCount++;
        const highlightColor = (scanCount % 2 === 0) ? '#2196f3' : '#1e88e5';

        if (janCell) {
            janCell.classList.add('jan-highlight');
            janCell.style.setProperty('background-color', highlightColor, 'important');
            janCell.style.setProperty('color', 'white', 'important');

            const janLink = janCell.querySelector('a') || janCell;
            const fullText = janLink.innerText.trim();

            if (fullText.length >= 6) {
                const head = fullText.slice(0, -6);
                const tail = fullText.slice(-6);
                janLink.innerHTML = `${head}<span style="color: #ffff00 !important; text-decoration: underline !important; font-weight: 900 !important; font-size: 1.25em;">${tail}</span>`;
            }
        }

        const qtyCell = targetRow.cells[6] || targetRow.cells[7];
        if (qtyCell) {
            let badge = qtyCell.querySelector('.scan-counter-badge');
            if (!badge) {
                badge = document.createElement('div');
                badge.className = 'scan-counter-badge';
                badge.style.cssText = `
                    margin-top: 4px;
                    font-size: 11px;
                    font-weight: bold;
                    color: #d32f2f;
                    background-color: #ffebee;
                    border: 1px solid #ef5350;
                    border-radius: 4px;
                    padding: 1px 4px;
                    display: inline-block;
                `;
                badge.setAttribute('data-count', '0');
                qtyCell.appendChild(badge);
            }

            const currentCount = parseInt(badge.getAttribute('data-count') || '0', 10) + 1;
            renderScanBadge(badge, currentCount, getRowOrderQty(targetRow));
            if (getRowOrderQty(targetRow) > 0 && currentCount > getRowOrderQty(targetRow)) playWarningSound();
        }

        const janInput = document.getElementById('search_jancode');
        if (janInput) { janInput.value = ''; }

        scheduleRefreshTableStyle(50);
    };

    /**
     * [v1.8.0] 스캔 배지 그리기 (스캔/취소 공용)
     *  진행 중 = 주황, 완료 = 초록, 초과 = 빨강
     */
    const renderScanBadge = (badge, currentCount, orderQty) => {
        badge.setAttribute('data-count', currentCount);
        badge.innerText = `スキャン: ${currentCount}`;
        badge.classList.remove('tm-scan-done');
        {
            if (orderQty > 0 && currentCount > orderQty) {
                badge.style.setProperty('background-color', '#b71c1c', 'important');
                badge.style.setProperty('color', '#ffffff', 'important');
                badge.style.setProperty('border-color', '#b71c1c', 'important');
                badge.innerText = `⚠ 과다스캔 ${currentCount}/${orderQty}`;
                playWarningSound();
            } else {
                badge.style.removeProperty('background-color');
                badge.style.removeProperty('color');
                badge.style.removeProperty('border-color');
                if (orderQty > 0 && currentCount === orderQty) {
                    // [v1.6.1] 스캔 완료: 초록 배지
                    badge.classList.add('tm-scan-done');
                    badge.style.setProperty('background-color', '#2e7d32', 'important');
                    badge.style.setProperty('color', '#ffffff', 'important');
                    badge.style.setProperty('border-color', '#2e7d32', 'important');
                    badge.innerText = `✅ 완료 ${currentCount}/${orderQty}`;
                } else {
                    // [v1.6.1] 스캔 진행 중: 주황 배지 (남은 수량 표시)
                    badge.style.setProperty('background-color', '#fff3e0', 'important');
                    badge.style.setProperty('color', '#e65100', 'important');
                    badge.style.setProperty('border-color', '#fb8c00', 'important');
                    badge.innerText = orderQty > 0
                        ? `スキャン ${currentCount}/${orderQty} (남은 ${orderQty - currentCount})`
                        : `スキャン: ${currentCount}`;
                }
            }
        }
    };

    /**
     * [v1.8.0] 마지막 스캔 1건 취소 (TM_CONFIG.UNDO_KEY, 기본 F4)
     *  - 스캔 수 1 감소. 0이 되면 배지 제거, 그 스캔으로 체크된 체크박스도 해제.
     *  - 다른 출고건을 열었으면(이전 행이 화면에 없으면) 그 기록은 건너뜀.
     */
    const undoLastScan = () => {
        const tbody = document.getElementById('packingItemsTbody');
        if (!tbody) return;

        let entry = null;
        while (scanHistory.length > 0) {
            const e = scanHistory.pop();
            if (e.row && tbody.contains(e.row)) { entry = e; break; }
        }
        if (!entry) {
            showToast('취소할 스캔이 없습니다', '#616161');
            return;
        }

        const row = entry.row;
        const qtyCell = getRowQtyCell(row);
        const badge = qtyCell && qtyCell.querySelector('.scan-counter-badge');
        const newCount = Math.max(0, getRowScanCount(row) - 1);

        if (badge) {
            if (newCount === 0) {
                badge.remove();
            } else {
                renderScanBadge(badge, newCount, getRowOrderQty(row));
            }
        }

        if (newCount === 0 && entry.checkedByScan) {
            const cb = row.querySelector('input.sub_checkbox');
            if (cb && cb.checked) {
                cb.checked = false;
                cb.dispatchEvent(new Event('change', { bubbles: true }));
            }
        }

        row.classList.remove('latest-scanned-row');
        showToast(`↩ 스캔 취소: JAN ${entry.jancode} (현재 ${newCount}/${getRowOrderQty(row) || '?'})`, '#1565c0');

        const janInput = document.getElementById('search_jancode');
        if (janInput) { janInput.value = ''; janInput.focus(); }

        scheduleRefreshTableStyle(50);
    };

    /**
     * [v1.8.0] 무게 이상치 검사 → 문제가 있으면 메시지 배열, 없으면 빈 배열
     */
    const getBoxCountTotal = () => {
        let total = 0;
        document.querySelectorAll('input[id^="box_cnt"]').forEach(inp => {
            if (!/^box_cnt\d+$/.test(inp.id)) return;
            const n = parseFloat(String(inp.value).replace(/[^0-9.]/g, ''));
            if (!isNaN(n)) total += n;
        });
        // [v1.8.5] 멀티박스: 박스별 사이즈 목록의 "箱1, 箱2 …" 라벨 중 가장 큰 번호를 박스 수로 사용
        let multi = 0;
        const scope = document.getElementById('packingModal') || document.body;
        scope.querySelectorAll('th, td, label, span, div').forEach(el => {
            if (el.children.length > 0) return; // 글자만 있는 칸만
            const m = String(el.textContent || '').trim().match(/^箱\s*(\d{1,3})$/);
            if (m) multi = Math.max(multi, parseInt(m[1], 10));
        });
        return Math.max(total, multi);
    };

    const checkWeightProblems = () => {
        const weightInput = document.getElementById('weight');
        if (!weightInput) return [];
        const raw = String(weightInput.value || '').trim();
        const w = parseFloat(raw.replace(/[^0-9.]/g, ''));
        const problems = [];

        if (raw === '' || isNaN(w) || w <= 0) {
            problems.push('重量が未入力、または0です。');
            return problems;
        }
        const boxes = getBoxCountTotal();
        // [v1.8.5] 박스 2개 이상(멀티박스)은 전체 무게 상한 대신 박스 1개당 기준으로만 검사
        if (boxes <= 1 && w > TM_CONFIG.WEIGHT_MAX_KG) {
            problems.push(`重量 ${w}kg — ${TM_CONFIG.WEIGHT_MAX_KG}kgを超えています。g単位で入力していないか確認してください。（例：1200g → 1.2）`);
        }
        if (boxes > 0) {
            const perBox = w / boxes;
            const perBoxText = Math.round(perBox * 100) / 100;
            if (perBox < TM_CONFIG.WEIGHT_PER_BOX_MIN_KG) {
                problems.push(`${boxes}箱で${w}kg — 1箱あたり${perBoxText}kgで軽すぎます。（基準：${TM_CONFIG.WEIGHT_PER_BOX_MIN_KG}kg以上）`);
            } else if (perBox > TM_CONFIG.WEIGHT_PER_BOX_MAX_KG) {
                problems.push(`${boxes}箱で${w}kg — 1箱あたり${perBoxText}kgで重すぎます。（基準：${TM_CONFIG.WEIGHT_PER_BOX_MAX_KG}kg以下）`);
            }
        }
        return problems;
    };

    /**
     * [v1.8.0] 무게 확인창 (브라우저 기본 confirm 대신 직접 만든 창)
     *  - 스캐너/키보드 Enter 연타로 실수로 "확인"되지 않도록 Enter = "다시 입력"
     *  - 그대로 진행하려면 버튼 클릭 또는 Y 키
     */
    const showWeightConfirm = (problems, onProceed) => {
        const old = document.getElementById('tm-weight-confirm');
        if (old) old.remove();

        const wrap = document.createElement('div');
        wrap.id = 'tm-weight-confirm';
        wrap.style.cssText = `
            position: fixed; inset: 0; z-index: 1000001; background: rgba(0,0,0,.55);
            display: flex; align-items: center; justify-content: center; font-family: sans-serif;
        `;
        const box = document.createElement('div');
        box.style.cssText = `
            background: #fff; border-radius: 12px; width: 520px; max-width: 92vw;
            box-shadow: 0 10px 40px rgba(0,0,0,.4); overflow: hidden;
        `;
        box.innerHTML = `
            <div style="background:#ef6c00;color:#fff;padding:16px 20px;font-size:22px;font-weight:800;">⚠ 重量を確認してください</div>
            <div class="tm-wc-body" style="padding:18px 20px;font-size:17px;line-height:1.6;color:#333;"></div>
            <div style="display:flex;gap:10px;padding:0 20px 20px;">
                <button type="button" class="tm-wc-fix" style="flex:1;padding:12px;font-size:17px;font-weight:700;border:0;border-radius:8px;background:#1e88e5;color:#fff;cursor:pointer;">再入力 (Enter / Esc)</button>
                <button type="button" class="tm-wc-go" style="flex:1;padding:12px;font-size:17px;font-weight:700;border:2px solid #ef6c00;border-radius:8px;background:#fff;color:#ef6c00;cursor:pointer;">このまま進む (Y)</button>
            </div>
        `;
        const body = box.querySelector('.tm-wc-body');
        problems.forEach(p => {
            const d = document.createElement('div');
            d.textContent = '• ' + p;
            body.appendChild(d);
        });
        wrap.appendChild(box);
        document.body.appendChild(wrap);

        const close = () => {
            wrap.remove();
            window.removeEventListener('keydown', onKey, true);
        };
        const fix = () => {
            close();
            const wi = document.getElementById('weight');
            if (wi) { wi.focus(); wi.select(); }
        };
        const go = () => { close(); onProceed(); };
        const onKey = (e) => {
            e.preventDefault();
            e.stopImmediatePropagation();
            if (e.key === 'Enter' || e.key === 'Escape') fix();
            else if (e.key === 'y' || e.key === 'Y') go();
        };
        window.addEventListener('keydown', onKey, true);
        box.querySelector('.tm-wc-fix').addEventListener('click', fix);
        box.querySelector('.tm-wc-go').addEventListener('click', go);
    };

    /**
     * [v1.8.0] 포장완료 버튼 클릭(마우스든 Enter든) 직전에 무게 검사
     */
    const initWeightGuard = () => {
        window.addEventListener('click', (e) => {
            const btn = e.target && e.target.closest && e.target.closest('#btnSavePacking');
            if (!btn) return;
            if (weightBypassOnce) { weightBypassOnce = false; return; }

            const problems = checkWeightProblems();
            if (problems.length === 0) return;

            e.preventDefault();
            e.stopImmediatePropagation();
            isPackingComplete = false;
            playWarningSound();
            showWeightConfirm(problems, () => {
                weightBypassOnce = true;
                isPackingComplete = true;
                btn.click();
            });
        }, true);
    };

    /**
     * 3가지 상태별 행 바탕색 및 로케이션 병합 처리
     */
    const refreshTableStyleNow = () => {
        if (isUpdating) return;

        const tbody = document.getElementById('packingItemsTbody');
        if (!tbody) return;

        isUpdating = true;
        observerMuteUntil = performance.now() + 200;

        try {
            mergeDuplicatePackingItems();
            syncMergedChildren(tbody); // [v1.8.4] 숨긴 줄 체크 상태 = 대표 줄

            // [v1.8.4] 화면 처리(색·묶음·rowspan)는 보이는 줄만, 배너 숫자는 숨긴 줄 포함 전체
            const rows = visibleRowsOf(tbody);
            let checkedCount = 0;
            const allSubCbs = Array.from(tbody.querySelectorAll('input.sub_checkbox'));
            const totalKinds = allSubCbs.length;
            const checkedKinds = allSubCbs.filter(cb => cb.checked).length;

            rows.forEach(row => {
                const checkbox = row.querySelector('input.sub_checkbox');
                const isLatest = row.classList.contains('latest-scanned-row');
                const hasBadge = !!row.querySelector('.scan-counter-badge');

                Array.from(row.cells).forEach(cell => {
                    cell.style.display = '';
                    cell.removeAttribute('rowspan');
                });

                if (isLatest) {
                    row.style.setProperty('background-color', '#c8e6c9', 'important');
                    row.style.opacity = '1';
                } else if (hasBadge && row.querySelector('.scan-counter-badge.tm-scan-done')) {
                    // [v1.6.1] 스캔 수량을 다 채운 목록: 연한 초록
                    row.style.setProperty('background-color', '#e8f5e9', 'important');
                    row.style.opacity = '1';
                } else if (hasBadge || (checkbox && checkbox.checked)) {
                    row.style.setProperty('background-color', '#e3f2fd', 'important');
                    row.style.opacity = '1';
                } else {
                    row.style.backgroundColor = '';
                    row.style.opacity = '0.4';
                }

                if (checkbox && checkbox.checked) checkedCount++;

                const trackingCell = row.querySelector('td[data-trackingno]');
                const trackingVal = normalizeTrackingNo(trackingCell ? trackingCell.getAttribute('data-trackingno') : '');
                const trackingColor = getTrackingColor(trackingVal);

                if (trackingColor) {
                    row.style.setProperty('border-left', `6px solid ${trackingColor}`, 'important');
                } else {
                    row.style.removeProperty('border-left');
                }
                // [v1.6.0] 상품명에 "Set"이 들어간 항목 = 박스 단위 상품 → 📦 BOX 배지 표시
                // (배지는 CSS로만 그려서 상품명 글자에 섞이지 않음 → 합산 기준에 영향 없음)
                if (!window.__tmSetStyleAdded) {
                    window.__tmSetStyleAdded = true;
                    GM_addStyle(`
                        #packingItemsTbody tr.tm-set-row > td:nth-child(4)::before {
                            content: '📦 BOX'; display: inline-block; margin: 0 6px 2px 0;
                            padding: 2px 8px; border-radius: 4px; background: #ff9800; color: #fff;
                            font-weight: bold; font-size: 13px;
                        }
                        #packingItemsTbody tr.tm-set-row > td:nth-child(4) {
                            box-shadow: inset 0 0 0 3px #ff9800;
                        }
                    `);
                }
                const setName = (row.cells[3]?.innerText || '');
                // 예외: Capsule toy(カプセルトイ) 상품은 Set이 있어도 BOX 표시 안 함
                const isCapsuleToy = /capsule\s*toy|カプセルトイ/i.test(setName);
                row.classList.toggle('tm-set-row', !isCapsuleToy && /(^|[^a-z])set(?![a-z])/i.test(setName));
            });

            // [v1.7.0] 같은 JAN이 여러 목록에 있으면 그룹 색 테두리 + 배지 + 위/아래 선 표시
            if (!window.__tmSameJanStyleAdded) {
                window.__tmSameJanStyleAdded = true;
                GM_addStyle(`
                    #packingItemsTbody tr.tm-samejan > td:nth-child(6) {
                        box-shadow: inset 0 0 0 3px var(--tm-samejan-color) !important;
                        position: relative;
                    }
                    #packingItemsTbody tr.tm-samejan > td:nth-child(6)::after {
                        content: attr(data-tm-samejan-label); display: block; width: fit-content;
                        margin: 4px auto 0; padding: 1px 8px; border-radius: 10px;
                        background: var(--tm-samejan-color); color: #fff;
                        font-size: 12px; font-weight: bold; white-space: nowrap;
                    }
                    #packingItemsTbody tr.tm-samejan-first > td { border-top: 3px solid var(--tm-samejan-color) !important; }
                    #packingItemsTbody tr.tm-samejan-last > td { border-bottom: 3px solid var(--tm-samejan-color) !important; }
                `);
            }
            const SAME_JAN_COLORS = ['#e91e63', '#8e24aa', '#00897b', '#3949ab', '#6d4c41', '#c62828', '#00838f', '#7cb342'];
            const rowJan = (row) => (
                row.getAttribute('data-jancode') || row.cells[5]?.innerText.trim() || row.cells[4]?.innerText.trim() || ''
            ).replace(/\s+/g, '');
            const janCount = new Map();
            rows.forEach(row => { const j = rowJan(row); if (j) janCount.set(j, (janCount.get(j) || 0) + 1); });
            const janColor = new Map();
            rows.forEach((row, idx) => {
                const j = rowJan(row);
                const n = j ? (janCount.get(j) || 0) : 0;
                row.classList.remove('tm-samejan', 'tm-samejan-first', 'tm-samejan-last');
                const janCell = row.cells[5];
                if (n < 2) {
                    row.style.removeProperty('--tm-samejan-color');
                    if (janCell) janCell.removeAttribute('data-tm-samejan-label');
                    return;
                }
                if (!janColor.has(j)) janColor.set(j, SAME_JAN_COLORS[janColor.size % SAME_JAN_COLORS.length]);
                row.style.setProperty('--tm-samejan-color', janColor.get(j));
                row.classList.add('tm-samejan');
                if (janCell) janCell.setAttribute('data-tm-samejan-label', `🔗 같은 JAN ${n}목록`);
                const prevSame = idx > 0 && rowJan(rows[idx - 1]) === j;
                const nextSame = idx < rows.length - 1 && rowJan(rows[idx + 1]) === j;
                if (!prevSame) row.classList.add('tm-samejan-first');
                if (!nextSame) row.classList.add('tm-samejan-last');
            });

            updateRemainingCounter(totalKinds || rows.length, totalKinds ? (totalKinds - checkedKinds) : (rows.length - checkedCount));

            for (let i = 0; i < rows.length; i++) {
                const currentCell = rows[i].cells[8];
                if (!currentCell) continue;

                const currentLoc = currentCell.innerText.split('\n')[0].split(':')[0].trim();
                if (currentLoc === "" || currentLoc === "Location") continue;

                let rowspan = 1;

                for (let j = i + 1; j < rows.length; j++) {
                    const nextCell = rows[j].cells[8];

                    if (
                        nextCell &&
                        nextCell.innerText.split('\n')[0].split(':')[0].trim() === currentLoc
                    ) {
                        rowspan++;
                        nextCell.style.display = 'none';
                    } else {
                        break;
                    }
                }

                if (rowspan > 1) {
                    currentCell.setAttribute('rowspan', rowspan);
                    currentCell.style.verticalAlign = 'middle';
                }

                i += rowspan - 1;
            }

            updateFocusStatus();
        } finally {
            isUpdating = false;
            observerMuteUntil = performance.now() + 200;
        }
    };

    const scheduleRefreshTableStyle = (delay = 0) => {
        if (refreshScheduled) return;

        refreshScheduled = true;
        clearTimeout(refreshTimer);

        refreshTimer = setTimeout(() => {
            refreshScheduled = false;
            refreshTableStyleNow();
        }, delay);
    };

    const refreshTableStyle = () => scheduleRefreshTableStyle(0);

    const init = () => {
        setupAutoPrint();
        initKeyboardActions();
        initWeightGuard();
        preventAutoReload();

        processInboundJanCodes();

        // 초기 합산
        scheduleRefreshTableStyle(300);

        // document.body 전체 감시 대신 포장 항목 테이블만 감시합니다.
        // 스크립트가 자체적으로 만든 rowspan/style 변경은 observerMuteUntil 동안 무시합니다.
        const setupPackingTableObserver = () => {
            const target = document.getElementById('packingItemsTbody');

            if (!target) {
                setTimeout(setupPackingTableObserver, 300);
                return;
            }

            const packingObserver = new MutationObserver((mutations) => {
                if (performance.now() < observerMuteUntil || isUpdating) return;

                const needsRefresh = mutations.some(m =>
                    m.type === 'childList' ||
                    (m.type === 'attributes' && m.attributeName === 'checked')
                );

                if (needsRefresh) {
                    scheduleRefreshTableStyle(40);
                }
            });

            packingObserver.observe(target, {
                childList: true,
                subtree: true,
                attributes: true,
                attributeFilter: ['checked']
            });
        };

        setupPackingTableObserver();

        // [버그 수정] 위 MutationObserver는 checked "속성(attribute)"만 감시하는데,
        // 사람이 마우스로 체크박스를 직접 클릭하면 속성이 아니라 상태값(property)만
        // 바뀌어서 이 감시망에 걸리지 않았습니다. 그 결과 "체크박스 클릭 → JAN코드
        // 입력란으로 자동 포커스 이동" 기능이 수동 클릭 시에는 동작하지 않는 문제가
        // 있었습니다. 브라우저가 체크박스 클릭 시 항상 발생시키는 'change' 이벤트를
        // 별도로 감시해서, 스캔이든 수동 클릭이든 항상 감지되도록 보완합니다.
        document.addEventListener('change', (e) => {
            const target = e.target;
            if (target && target.matches && target.matches('#packingItemsTbody input.sub_checkbox')) {
                scheduleRefreshTableStyle(40);
            }
        }, true);

        // [v1.5.8] 표 맨 위 "전체 선택" 체크박스(표 본문 밖에 있음) 변경 감시.
        // 사이트가 아래 항목들을 한꺼번에 체크한 뒤에 확인하도록 약간 늦게 갱신합니다.
        // → 전부 체크되면 중량(weight) 칸으로, 전부 해제되면 JAN코드 입력칸으로 이동.
        document.addEventListener('change', (e) => {
            const target = e.target;
            if (!target || target.type !== 'checkbox') return;
            const tbody = document.getElementById('packingItemsTbody');
            const table = tbody && tbody.closest('table');
            if (table && table.contains(target) && !tbody.contains(target)) {
                scheduleRefreshTableStyle(80);
            }
        }, true);

        const saveBtn = document.getElementById('btnSavePacking');
        if (saveBtn) saveBtn.addEventListener('click', () => { isPackingComplete = true; });
    };

    if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', init); }
    else { init(); }
})();
/* ------------------------------------------------------------
 * [블록 3] [포장] 로케이션 일괄 체크(컨트롤 + 클릭) v6.1
 * ⚠️ 블록 2가 만든 로케이션 rowspan 병합 구조에 의존합니다.
 * ------------------------------------------------------------ */
(function() {
    'use strict';

    document.addEventListener('click', function(e) {
        // 1. 체크박스 클릭 + Ctrl 키 확인
        if (e.target.type === 'checkbox' && e.ctrlKey) {
            const clickedCheckbox = e.target;
            const isChecked = clickedCheckbox.checked;
            const currentRow = clickedCheckbox.closest('tr');
            const table = currentRow.closest('table');
            const rows = Array.from(table.querySelectorAll('tbody tr')).filter(r => !(r.dataset && r.dataset.tmMerged === '1')); // [v1.8.4] 숨긴 줄 제외

            // 2. 로케이션 열 인덱스 자동 찾기
            const headers = Array.from(table.querySelectorAll('th, thead td'));
            let locIdx = headers.findIndex(h => h.innerText.includes('Location') || h.innerText.includes('Tracking'));
            if (locIdx === -1) locIdx = 8;

            // 3. 클릭한 행의 실제 '값' 찾기 (병합된 경우 위로 올라가며 값을 찾음)
            let targetLocation = "";
            let startRowIdx = rows.indexOf(currentRow);

            for (let i = startRowIdx; i >= 0; i--) {
                const cell = rows[i].querySelector(`td:nth-child(${locIdx + 1})`);
                // display가 none이 아니고 값이 있는 셀이 진짜 로케이션 셀임
                if (cell && cell.style.display !== 'none' && cell.innerText.trim() !== "") {
                    targetLocation = cell.innerText.trim();
                    break;
                }
            }

            if (!targetLocation) return;

            // 4. 전체 행을 돌며 동일 로케이션 묶음 모두 체크
            rows.forEach(row => {
                // 이 행의 로케이션 값 확인 (병합 구조 고려)
                let rowLoc = "";
                let rowIdx = rows.indexOf(row);
                for (let j = rowIdx; j >= 0; j--) {
                    const c = rows[j].querySelector(`td:nth-child(${locIdx + 1})`);
                    if (c && c.style.display !== 'none' && c.innerText.trim() !== "") {
                        rowLoc = c.innerText.trim();
                        break;
                    }
                }

                if (rowLoc === targetLocation) {
                    const cb = row.querySelector('input[type="checkbox"]');
                    if (cb) {
                        cb.checked = isChecked;
                        cb.dispatchEvent(new Event('change', { bubbles: true }));
                    }
                }
            });

            console.log(`병합 구조 로케이션 [${targetLocation}] 일괄 처리 완료`);
        }
    }, true);

})();
/* ------------------------------------------------------------
 * [블록 4] [포장] 총 수량 합계 (버튼 위치 이동: 포장완료 위) v2.7
 * ------------------------------------------------------------ */
(function() {
    'use strict';

    // 1. 스타일 설정
    GM_addStyle(`
        #custom-summary-popup {
            display: none; position: fixed; top: 15%; left: 50%;
            transform: translateX(-50%); width: 380px; background: white;
            border-radius: 12px; box-shadow: 0 15px 40px rgba(0,0,0,0.3);
            z-index: 10001; font-family: 'Segoe UI', Tahoma, sans-serif;
            border: 1px solid #e0e0e0; outline: none; touch-action: none;
        }
        #custom-summary-popup-header {
            background: #1e88e5; color: white; padding: 12px 15px;
            font-weight: 600; border-radius: 12px 12px 0 0;
            display: flex; justify-content: space-between; align-items: center;
            cursor: move; user-select: none; font-size: 15px;
        }
        #custom-summary-popup-body { padding: 10px 0; max-height: 400px; overflow-y: auto; }
        #custom-summary-popup-footer {
            background: #fdfdfd; padding: 12px; border-top: 1px solid #eee;
            border-radius: 0 0 12px 12px; text-align: center;
        }
        .tracking-item {
            padding: 10px 15px; display: flex; align-items: center;
            border-bottom: 1px solid #f5f5f5; transition: background 0.2s;
        }
        .tracking-item:hover { background: #f9fbff; }
        .item-no { font-size: 12px; color: #999; width: 25px; font-weight: bold; flex-shrink: 0; }
        .item-info { display: flex; flex-direction: column; flex-grow: 1; min-width: 0; }
        .label-type { font-size: 10px; padding: 2px 5px; border-radius: 3px; color: white; margin-right: 6px; font-weight: bold; text-transform: uppercase; }
        .bg-track { background-color: #42a5f5; }
        .bg-loc { background-color: #78909c; }
        .id-text { font-weight: 600; color: #333; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .qty-subtotal { color: #1e88e5; font-weight: 700; font-size: 13px; margin-top: 2px; }
        .qty-grand-total { color: #d32f2f; font-weight: 800; font-size: 1.5em; margin-top: 3px; }
        .sync-checkbox { width: 18px; height: 18px; cursor: pointer; margin-left: 10px; accent-color: #1e88e5; flex-shrink: 0; }

        #calc-summary-btn {
            display: none; position: fixed;
            z-index: 10000; padding: 8px 15px; background: #28a745; color: white;
            border: none; border-radius: 30px; cursor: move; font-weight: 600;
            box-shadow: 0 4px 12px rgba(40,167,69,0.3); font-size: 13px;
        }
        #calc-summary-btn:hover { background: #218838; }
    `);

    // [버그 수정] @run-at document-start 때문에 document.body가 아직 없는 시점에
    // 이 코드가 실행되어 'Cannot read properties of null (reading appendChild)' 에러가
    // 나던 문제. UI 생성/모달 감시 전체를 document.body가 준비된 뒤에만 실행하도록
    // initSummaryTool() 함수로 감싸고, DOMContentLoaded 시점(또는 이미 준비됐으면 즉시)에
    // 호출하도록 수정.
    function initSummaryTool() {
    // 2. UI 생성
    const popup = document.createElement('div');
    popup.id = 'custom-summary-popup';
    popup.innerHTML = `
        <div id="custom-summary-popup-header">📊 수량 합계 리스트 <span id="close-popup" style="cursor:pointer; font-size:18px;">✕</span></div>
        <div id="custom-summary-popup-body"></div>
        <div id="custom-summary-popup-footer"></div>
    `;
    document.body.appendChild(popup);

    const btn = document.createElement('button');
    btn.id = 'calc-summary-btn';
    btn.innerText = '📊 총 수량 합산';
    document.body.appendChild(btn);

    const closeSummaryPopup = () => { popup.style.display = 'none'; };
    document.getElementById('close-popup').onclick = closeSummaryPopup;

    // 3. Esc 키 전파 차단
    window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && popup.style.display === 'block') {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            closeSummaryPopup();
        }
    }, true);

    // 4. 드래그 기능
    function makeDraggable(el, handle) {
        let isDragging = false;
        let startX, startY, initialLeft, initialTop;
        handle.addEventListener('mousedown', (e) => {
            if (e.target.id === 'close-popup') return;
            isDragging = true;
            startX = e.clientX; startY = e.clientY;
            const rect = el.getBoundingClientRect();
            initialLeft = rect.left; initialTop = rect.top;
            el.style.transform = 'none'; el.style.left = initialLeft + 'px'; el.style.top = initialTop + 'px';
            const onMouseMove = (e) => {
                if (!isDragging) return;
                el.style.left = (initialLeft + e.clientX - startX) + 'px';
                el.style.top = (initialTop + e.clientY - startY) + 'px';
            };
            const onMouseUp = () => {
                isDragging = false;
                document.removeEventListener('mousemove', onMouseMove);
                document.removeEventListener('mouseup', onMouseUp);
            };
            document.addEventListener('mousemove', onMouseMove);
            document.addEventListener('mouseup', onMouseUp);
        });
    }
    makeDraggable(btn, btn);
    makeDraggable(popup, document.getElementById('custom-summary-popup-header'));

    // 5. 핵심: 버튼 위치를 포장완료 위로 이동
    function setInitialBtnPosition() {
        // '포장 완료' 버튼을 찾습니다. (클래스나 텍스트로 탐색)
        const finishBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('포장 완료')) ||
                          document.querySelector('.btn-primary.btn-sm') ||
                          document.querySelector('button[onclick*="packing"]');

        if (finishBtn) {
            const rect = finishBtn.getBoundingClientRect();
            // 포장완료 버튼 가로 중앙 정렬 및 위쪽 배치
            btn.style.left = (rect.left + (rect.width / 2) - (btn.offsetWidth / 2)) + 'px';
            btn.style.top = (rect.top - 45) + 'px'; // 버튼 45px 위에 배치
        }
    }

    // 6. 모달 감시 및 위치 업데이트
    const targetModal = document.getElementById('packingModal');
    if (targetModal) {
        const observer = new MutationObserver(() => {
            if (targetModal.classList.contains('show') || targetModal.style.display === 'block') {
                btn.style.display = 'block';
                // 버튼 너비가 잡힌 후 계산하기 위해 약간의 지연
                setTimeout(setInitialBtnPosition, 200);
            } else {
                btn.style.display = 'none';
                closeSummaryPopup();
            }
        });
        observer.observe(targetModal, { attributes: true, attributeFilter: ['class', 'style'] });
    }

    // 윈도우 사이즈 변경 시 버튼 위치 재조정
    window.addEventListener('resize', setInitialBtnPosition);

    // 7. 합산 로직 (기존 유지)
    btn.addEventListener('click', function() {
        const rows = document.querySelectorAll('#packingItemsTbody tr');
        const summaryMap = {};
        let grandTotal = 0;

        rows.forEach(row => {
            const qtyTd = row.querySelector('td[data-quantity]');
            const trackTd = row.querySelector('td[data-trackingno]');
            if (qtyTd) {
                const qty = parseInt(qtyTd.getAttribute('data-quantity')) || 0;
                let trackNo = trackTd ? trackTd.getAttribute('data-trackingno').trim() : "";
                let displayId = trackNo || (row.cells[8]?.innerText.split('/')[0].trim() || "번호 없음");
                let type = trackNo ? "TRACK" : "LOC";
                if (qty > 0) {
                    if (!summaryMap[displayId]) summaryMap[displayId] = { qty: 0, type: type };
                    summaryMap[displayId].qty += qty;
                    grandTotal += qty;
                }
            }
        });

        const body = document.getElementById('custom-summary-popup-body');
        const footer = document.getElementById('custom-summary-popup-footer');
        body.innerHTML = '';

        if (Object.keys(summaryMap).length === 0) {
            body.innerHTML = '<div style="padding:30px; text-align:center; color:#bbb; font-size:13px;">데이터가 없습니다.</div>';
        } else {
            Object.keys(summaryMap).forEach((id, index) => {
                const item = summaryMap[id];
                const badgeClass = item.type === "TRACK" ? "bg-track" : "bg-loc";
                const badgeText = item.type === "TRACK" ? "TRK" : "LOC";

                const div = document.createElement('div');
                div.className = 'tracking-item';
                div.innerHTML = `
                    <div class="item-no">${index + 1}</div>
                    <div class="item-info">
                        <div><span class="label-type ${badgeClass}">${badgeText}</span><span class="id-text">${id}</span></div>
                        <span class="qty-subtotal">${item.qty} 개</span>
                    </div>
                    <input type="checkbox" class="sync-checkbox" data-target-id="${id}">
                `;

                div.querySelector('.sync-checkbox').addEventListener('change', function() {
                    const isChecked = this.checked;
                    const targetId = this.getAttribute('data-target-id');
                    rows.forEach(row => {
                        const trackTd = row.querySelector('td[data-trackingno]');
                        const rowTrackNo = trackTd ? trackTd.getAttribute('data-trackingno').trim() : "";
                        const rowLocNo = row.cells[8]?.innerText.split('/')[0].trim() || "";
                        if (rowTrackNo === targetId || rowLocNo === targetId) {
                            const mainCheckbox = row.querySelector('input[type="checkbox"].sub_checkbox');
                            if (mainCheckbox) {
                                mainCheckbox.checked = isChecked;
                                mainCheckbox.dispatchEvent(new Event('change', { bubbles: true }));
                            }
                        }
                    });
                });
                body.appendChild(div);
            });
            footer.innerHTML = `
                <div style="font-size:12px; color:#888; margin-bottom:2px;">TOTAL GRAND QUANTITY</div>
                <div class="qty-grand-total">${grandTotal} <span style="font-size:14px; font-weight:600;">PCS</span></div>
            `;
        }
        popup.style.display = 'block';
    });
    }

    if (document.body) {
        initSummaryTool();
    } else {
        document.addEventListener('DOMContentLoaded', initSummaryTool);
    }
})();
/* ------------------------------------------------------------
 * [블록 5] v1.9.0 — 세트상품 세트 수 표시 (포장 모달)
 *  - 입고 담당자가 입고 화면에서 등록한 "1세트 낱개수"(구글시트 '세트낱개수' 탭)를 읽어서
 *    포장 모달 수량칸 아래에 "16個 = 1セット" 를 크게 표시하고, 모달 위에 세트상품 안내 배너를 띄움.
 *  - 표시는 CSS(::after)로만 그려서 수량 글자·상품명·JAN 칸 내용은 바꾸지 않음
 *    → 블록 2의 합산(병합)·스캔 수 계산·과다스캔 판정에 영향 없음.
 * ------------------------------------------------------------ */
(function setPcsPackingBlock() {
    'use strict';
    if (!/\/admin\/shipping\/packing/.test(location.pathname)) return;

    const SETPCS_SHEET_ID = '1dEuXsgKJsdsM4FFHEgnuSE3droNVPQawF5z8hQgO59Q'; // 아타리쿠지_세트기준 파일
    const SETPCS_TAB = '세트낱개수';
    const SETPCS_CSV_URL = 'https://docs.google.com/spreadsheets/d/' + SETPCS_SHEET_ID +
        '/gviz/tq?tqx=out:csv&headers=1&sheet=' + encodeURIComponent(SETPCS_TAB);
    const CACHE_KEY = 'tmSetPcsCache';
    const setPcsKey = (j) => String(j || '').replace(/\s+/g, '').toUpperCase();

    function parseCsv(text) {
        const rows = []; let row = [], cur = '', q = false;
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

    // 페이지가 자주 새로고침되므로 마지막으로 읽은 표를 잠깐 기억해 두고(즉시 표시), 뒤에서 새로 읽음
    let map = {};
    let marks = {};   // [v1.10.0] 잔코드 → Set(세트 입고 발주번호)
    let loadedAt = 0, loadErr = '', loading = null;
    const unitCache = new Map();
    const marksToObj = (mk) => { const o = {}; Object.keys(mk).forEach(k => { o[k] = Array.from(mk[k]); }); return o; };
    const objToMarks = (o) => { const mk = {}; Object.keys(o || {}).forEach(k => { mk[k] = new Set(o[k]); }); return mk; };
    try {
        const c = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null');
        if (c && c.map) { map = c.map; marks = objToMarks(c.marks); loadedAt = c.at || 0; }
    } catch (_) {}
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
                    if (!table) throw new Error('입고 목록 표 없음');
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


    function refresh(force) {
        if (loading) return loading;
        // [v1.9.1] 15초 안에 읽은 적이 있으면 다시 읽지 않음 (모달을 열 때마다 최신 시트 반영)
        if (!force && loadedAt && Date.now() - loadedAt < 15 * 1000) return Promise.resolve();
        loading = (async () => {
            try {
                const ctrl = new AbortController();
                const t = setTimeout(() => ctrl.abort(), 8000);
                const res = await fetch(SETPCS_CSV_URL + '&_=' + Date.now(), { cache: 'no-store', signal: ctrl.signal })
                    .finally(() => clearTimeout(t));
                if (!res.ok) throw new Error('HTTP ' + res.status);
                const text = await res.text();
                if (/^\s*</.test(text)) throw new Error('シート共有設定を確認');
                const rows = parseCsv(text);
                // 탭이 없으면 구글이 첫 번째 탭을 대신 돌려줌 → 머리글로 확인
                const sp = (rows.length && /낱개/.test(rows[0].join(',')))
                    ? SetUnit.splitRows(rows.slice(1), (x) => setPcsKey(x).replace(/\.0+$/, ''))
                    : { map: {}, marks: {} };
                const m = sp.map;
                map = m; marks = sp.marks; unitCache.clear(); loadedAt = Date.now(); loadErr = '';
                console.log('[세트낱개수] 시트 읽기 완료: ' + Object.keys(m).length + '건' + (rows.length && !/낱개/.test(rows[0].join(',')) ? ' (⚠ 세트낱개수 탭 머리글을 못 찾음)' : ''));
                try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ map: map, marks: marksToObj(marks), at: loadedAt })); } catch (_) {}
            } catch (e) {
                loadErr = String(e.message || e);
                console.warn('[세트낱개수] 시트 읽기 실패', e);
            } finally {
                loading = null;
                render();
            }
        })();
        return loading;
    }

    GM_addStyle(`
        #packingItemsTbody td.tm-setpcs-cell { box-shadow: inset 0 0 0 3px #1565c0 !important; }
        #packingItemsTbody td.tm-setpcs-cell::after {
            content: attr(data-tm-setpcs); display: block; white-space: pre-line;
            margin: 3px auto 0; padding: 2px 5px; border-radius: 5px; max-width: 150px;
            background: #1565c0; color: #fff; font-size: 13px; font-weight: 900; line-height: 1.25;
        }
        #packingItemsTbody td.tm-setpcs-cell.tm-setpcs-warn { box-shadow: inset 0 0 0 3px #c62828 !important; }
        #packingItemsTbody td.tm-setpcs-cell.tm-setpcs-warn::after { background: #c62828; }
        #packingItemsTbody td.tm-setpcs-cell.tm-setpcs-setin { box-shadow: inset 0 0 0 3px #6a1b9a !important; }
        #packingItemsTbody td.tm-setpcs-cell.tm-setpcs-setin::after { background: #6a1b9a; }
        #packingItemsTbody td.tm-setpcs-cell.tm-setpcs-unk { box-shadow: inset 0 0 0 3px #e65100 !important; }
        #packingItemsTbody td.tm-setpcs-cell.tm-setpcs-unk::after { background: #e65100; }
        #tm-setpcs-banner .chip.setin { border-color: #6a1b9a; color: #6a1b9a; }
        #tm-setpcs-banner { border: 3px solid #1565c0; background: #e3f2fd; border-radius: 8px;
            padding: 6px 10px; margin: 0 0 8px 0; color: #0d2a4d; font-size: 13px; }
        #tm-setpcs-banner.warn { border-color: #c62828; background: #ffebee; }
        #tm-setpcs-banner .t { font-weight: 900; font-size: 15px; }
        #tm-setpcs-banner .chips { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
        #tm-setpcs-banner .chip { background: #fff; border: 1.5px solid #1565c0; border-radius: 4px; padding: 1px 6px; font-weight: 800; }
        #tm-setpcs-banner .chip.bad { border-color: #c62828; color: #c62828; }
        #tm-setpcs-banner .chip b { font-size: 15px; color: #c62828; }
    `);

    const isMergedChild = (row) => row.dataset && row.dataset.tmMerged === '1';
    const rowJan = (row) => setPcsKey(row.getAttribute('data-jancode') || row.cells[5]?.innerText || '');
    const qtyCellOf = (row) => row.querySelector('.item-quantity') || row.cells[6] || row.cells[7];
    function rowQty(row) {
        const tot = parseInt(row.dataset.tmTotalQty || '', 10);           // 블록 2가 합친 줄의 합계
        if (!isNaN(tot)) return tot;
        const cell = qtyCellOf(row);
        for (const el of [cell, row]) {
            const a = el && el.getAttribute('data-quantity');
            if (a !== null && a !== undefined && a !== '' && !isNaN(parseInt(a, 10))) return parseInt(a, 10);
        }
        if (!cell) return 0;
        const clone = cell.cloneNode(true);
        clone.querySelectorAll('.scan-counter-badge').forEach(b => b.remove());
        return parseInt((clone.textContent || '').replace(/[^0-9]/g, '') || '0', 10);
    }
    // [v1.10.0] 로케이션 칸에서 로케이션 이름만 (예: "K2-2-3 : 45個" → K2-2-3)
    function rowLocs(row) {
        const cell = row.cells[8];
        if (!cell) return [];
        return (cell.innerText || '').split(/\n+/).map(x => x.split(':')[0].trim())
            .filter(x => /^[A-Z0-9]+(-[A-Z0-9]+)+$/i.test(x));
    }
    function unitOfRow(jan, row) {
        if (!marks[jan]) return 'piece';
        const locs = rowLocs(row);
        const ck = jan + '|' + locs.join(',');
        let u = unitCache.get(ck);
        if (!u) {
            u = 'checking';
            unitCache.set(ck, u);
            SetUnit.unitOf(jan, locs, marks).then(x => { unitCache.set(ck, x); render(); });
        }
        return u;
    }
    function calc(jan, qty, pcs, unit) {
        if (pcs > 1 && /-H$/i.test(jan)) return { sets: qty, pieces: qty * pcs, rem: 0, half: true, unit: 'piece' };
        if (unit === 'set') return { sets: qty, pieces: pcs > 1 ? qty * pcs : 0, rem: 0, half: false, unit: unit };
        return { sets: Math.floor(qty / pcs), pieces: qty, rem: qty % pcs, half: false, unit: unit };
    }

    function render() {
        const modal = document.getElementById('packingModal');
        const tbody = document.getElementById('packingItemsTbody');
        if (!modal || !tbody) return;
        const found = [];
        tbody.querySelectorAll('tr').forEach(row => {
            const cell = qtyCellOf(row);
            if (!cell) return;
            const jan = rowJan(row);
            // [v1.9.2] SHOP 구매 줄(No. 칸 아래 "SHOP購入")은 수량이 이미 판매 단위(세트)라서 제외
            const isShop = /SHOP/i.test(row.cells[1] ? row.cells[1].innerText : '');
            const pcs = isShop ? 0 : (map[jan] || 0);
            // [v1.11.0] 몇 개입 등록 또는 세트 입고 기록 중 하나라도 있으면 판단
            const unitNow = (!isShop && !isMergedChild(row) && (pcs > 1 || marks[jan])) ? unitOfRow(jan, row) : 'none';
            if (unitNow === 'none' || (!(pcs > 1) && unitNow === 'piece')) {
                if (cell.classList.contains('tm-setpcs-cell')) {
                    cell.classList.remove('tm-setpcs-cell', 'tm-setpcs-warn', 'tm-setpcs-setin', 'tm-setpcs-unk');
                    cell.removeAttribute('data-tm-setpcs');
                }
                return;
            }
            const qty = rowQty(row);
            const r = calc(jan, qty, pcs, unitNow);
            const unk = r.unit === 'unknown' || r.unit === 'checking';
            const bad = !r.half && r.unit === 'piece' && (r.rem > 0 || r.sets === 0);
            const text = r.half
                ? r.sets + 'セット\n(×' + pcs + ' = ' + r.pieces + '個)'
                : r.unit === 'set' ? 'セット' + (r.pieces ? ' (=' + r.pieces + '個)' : '') + '\n数量=セット数' + (pcs > 1 ? ' · ' + pcs + '個入' : '')
                : unk ? (r.unit === 'checking' ? '確認中…' : '⚠ 個数?セット?') + (pcs > 1 ? '\n(1セット' + pcs + '個入)' : '\n管理者確認')
                : '= ' + r.sets + 'セット' + (r.rem ? ' +' + r.rem + '個 ⚠' : '') + '\n数量=個数 · ' + pcs + '個入';
            if (cell.getAttribute('data-tm-setpcs') !== text) cell.setAttribute('data-tm-setpcs', text);
            if (!cell.classList.contains('tm-setpcs-cell')) cell.classList.add('tm-setpcs-cell');
            cell.classList.toggle('tm-setpcs-warn', bad);
            cell.classList.toggle('tm-setpcs-setin', r.unit === 'set');
            cell.classList.toggle('tm-setpcs-unk', unk);
            found.push({ jan: jan, pcs: pcs, qty: qty, r: r, bad: bad });
        });

        const body = modal.querySelector('.modal-body') || modal;
        let banner = document.getElementById('tm-setpcs-banner');
        if (!found.length) { if (banner) banner.remove(); return; }
        if (!banner || !body.contains(banner)) {
            if (banner) banner.remove();
            banner = document.createElement('div');
            banner.id = 'tm-setpcs-banner';
            body.prepend(banner);
        }
        const anyBad = found.some(f => f.bad || f.r.unit === 'unknown');
        const html = '<div class="t">🧩 セット商品 ' + found.length + '件 — 数量が「個数」か「セット数」か確認！</div>' +
            '<div class="chips">' + found.map(f =>
                '<span class="chip' + (f.bad || f.r.unit === 'unknown' ? ' bad' : '') + (f.r.unit === 'set' ? ' setin' : '') + '">…' + f.jan.slice(-6) + ' : ' +
                (f.r.half ? f.qty + 'セット×' + f.pcs + '個'
                    : f.r.unit === 'set' ? f.qty + '<b>セット</b>' + (f.r.pieces ? ' (=' + f.r.pieces + '個)' : '')
                    : (f.r.unit === 'unknown' || f.r.unit === 'checking') ? f.qty + ' ⚠ 個数?セット?'
                    : f.qty + '個 = <b>' + f.r.sets + 'セット</b>' + (f.r.rem ? ' +' + f.r.rem + '個 ⚠' : '')) +
                '</span>').join('') + '</div>' +
            (loadErr ? '<div style="color:#c62828;font-weight:700;margin-top:3px;">⚠ シート読込失敗(' + loadErr + ') — 前回の内容で表示中</div>' : '');
        banner.classList.toggle('warn', anyBad);
        if (banner.innerHTML !== html) banner.innerHTML = html;
    }

    function start() {
        console.log('[세트낱개수] 포장화면 세트 표시 v1.10.0 동작 중');
        refresh(true);
        let wasOpen = false;
        setInterval(() => {
            const modal = document.getElementById('packingModal');
            const open = !!modal && (modal.classList.contains('show') || getComputedStyle(modal).display === 'block');
            if (open && !wasOpen) refresh(false);   // [v1.9.1] 모달을 열 때마다 새로 읽기(15초 이내 중복 제외)
            wasOpen = open;
            if (open) render();
        }, 700);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
