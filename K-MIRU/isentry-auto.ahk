#Requires AutoHotkey v2.0
#SingleInstance Force
; =============================================================================
; 후쿠야마 IS-ENTRY 자동입력 (K-MIRU) — 템퍼몽키 v3.0 짝꿍
;
; 슈퍼딜리버리 出荷連絡 화면에서 [📦 IS-ENTRY 입력] 버튼을 누르면
; 복사된 #ISENTRY 데이터를 감지해 IS-ENTRY 엔트리 화면에 자동으로 입력합니다.
; 단축키를 누를 필요가 없습니다.
;
;   Ctrl+F12 : 지금 맨 앞 창의 제목 확인 (WIN_TITLE 설정용)
;   Esc      : 입력 도중 멈추기
; =============================================================================

; ----- 설정 (처음 한 번 IS-ENTRY 화면에 맞춰 확인) --------------------------
; IS-ENTRY 창 제목에 들어 있는 글자 (일부만 맞아도 됨). Ctrl+F12로 확인 가능
WIN_TITLE := "is-2 エントリー"

; 첫 입력칸부터 Tab을 누를 때 커서가 가는 순서. 건너뛸 칸은 ""
; (템퍼몽키 v3.0이 보내는 순서 그대로 — 실제 화면과 다르면 바꾸기)
; IS-ENTRY는 お届け先コード 칸에서 시작하므로 첫 칸("")은 비우고 건너뜀
; 우편번호를 넣으면 IS-ENTRY가 住所1을 자동으로 채우고 커서를 住所2로 보내므로
; "<BACK>"(Shift+Tab)으로 住所1에 돌아가 덮어씀
ORDER := ["", "tel1", "tel2", "tel3", "zip1", "zip2", "<BACK>", "addr1", "addr2", "addr3", "name1", "name2"]
ZIP_WAIT := 500       ; 우편번호 입력 후 주소 자동입력을 기다리는 시간(ms)

; 입력 시작 위치: IS-ENTRY 창 왼쪽 위 기준 첫 입력칸 좌표. 0,0 이면 클릭하지 않고
; 지금 커서가 있는 칸부터 입력 (첫 칸에 커서를 두고 쓰는 경우)
FIRST_X := 0
FIRST_Y := 0

NEXT_KEY := "{Tab}"   ; 다음 칸 이동 키
DELAY    := 100       ; 칸 사이 대기(ms). 글자가 빠지면 늘리기
PASTE    := false     ; 글자가 깨지면 true (붙여넣기 방식)
; -----------------------------------------------------------------------------

SetTitleMatchMode 2
global busy := false, stopFlag := false, lastText := ""

OnClipboardChange(ClipChanged)

ClipChanged(type) {
    global busy, lastText
    if (type != 1 || busy)
        return
    text := A_Clipboard
    if (SubStr(text, 1, 8) != "#ISENTRY")
        return
    lastText := text
    SetTimer(() => FillEntry(text), -150)
}

FillEntry(text) {
    global busy, stopFlag
    data := Map()
    for line in StrSplit(text, "`n", "`r") {
        pos := InStr(line, "=")
        if pos
            data[SubStr(line, 1, pos - 1)] := SubStr(line, pos + 1)
    }
    if !WinExist(WIN_TITLE) {
        TrayTip("IS-ENTRY 창(" WIN_TITLE ")을 찾지 못했습니다.", "후쿠야마 자동입력", 3)
        return
    }
    busy := true, stopFlag := false
    WinActivate(WIN_TITLE)
    if !WinWaitActive(WIN_TITLE, , 2) {
        busy := false
        return
    }
    if (FIRST_X || FIRST_Y) {
        CoordMode("Mouse", "Window")
        Click(FIRST_X, FIRST_Y)
        Sleep(DELAY)
    }
    for i, key in ORDER {
        if stopFlag
            break
        if (key = "<BACK>") {
            Sleep(ZIP_WAIT)
            Send("+{Tab}")
            Sleep(DELAY)
            continue
        }
        val := (key != "" && data.Has(key)) ? data[key] : ""
        if (key != "")
            Send("{Home}+{End}{Del}")   ; 칸에 이미 있는 글자(자동입력 등) 지우기
        if (val != "") {
            if PASTE {
                A_Clipboard := val
                ClipWait(1)
                Send("^v")
            } else {
                SendText(val)
            }
        }
        Sleep(DELAY)
        if (i < ORDER.Length)
            Send(NEXT_KEY), Sleep(DELAY)
    }
    if PASTE
        A_Clipboard := ""
    busy := false
    if !stopFlag
        TrayTip(data.Has("name1") ? data["name1"] : "", "IS-ENTRY 입력 완료", 1)
}

; IS-ENTRY 입력칸 목록을 이 스크립트와 같은 폴더의 isentry-controls.txt로 저장 (설정용)
^F11:: {
    if !WinExist(WIN_TITLE) {
        MsgBox("IS-ENTRY 엔트리 화면을 먼저 열어 주세요.", "입력칸 목록")
        return
    }
    out := "title`t" WinGetTitle(WIN_TITLE) "`r`nClassNN`tx`ty`tw`th`ttext`r`n"
    for ctl in WinGetControls(WIN_TITLE) {
        try {
            ControlGetPos(&x, &y, &w, &h, ctl, WIN_TITLE)
            txt := ""
            try txt := StrReplace(StrReplace(ControlGetText(ctl, WIN_TITLE), "`r", " "), "`n", " ")
            out .= ctl "`t" x "`t" y "`t" w "`t" h "`t" SubStr(txt, 1, 40) "`r`n"
        }
    }
    path := A_ScriptDir "\isentry-controls.txt"
    try FileDelete(path)
    FileAppend(out, path, "UTF-8")
    MsgBox("저장했습니다:`n" path, "입력칸 목록")
}

^F12:: MsgBox("맨 앞 창 제목:`n" WinGetTitle("A") "`n`n이 중 일부를 WIN_TITLE에 넣으세요.", "창 제목 확인")

~Esc:: {
    global stopFlag
    stopFlag := true
}
