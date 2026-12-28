; The installer for Windows, made by windows.mjs, which says what these stand for:
;   APP: the folder with the program. LIST: a file that names each of its files, then each of its folders from the inside out with a \ at the end, one to a line.
;   WORDS: a folder with the Vietnamese of NSIS. ICON, VERSION, MAKER, OUT: the file it becomes.
;
; It installs for one person and asks for no administrator. The new version is unpacked beside the old one, and then the two folders change their names: until
; that moment nothing has happened to the old one. Only what LIST names is ever deleted, never a folder with all that is in it, for it may hold boards.
; No plugin is used: it would lie in the temporary folder as one more unsigned program, which virus scanners and the rules of companies do not like.

Target x86-unicode
RequestExecutionLevel user
ManifestDPIAware true
; Not /SOLID: that first unpacks everything into the temporary folder and needs the room twice.
SetCompressor lzma
SetCompressorDictSize 64
; The same program gives the same installer, byte for byte.
SetDateSave off
; Whoever could leave out a file would get half a program.
AllowSkipFiles off

!define NAME "Asset Board"
!define EXE "${NAME}.exe"
!define FILES "asset-board-files.txt"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\AssetBoard"
; The lock of the app against a second start. Windows takes the file away when the app ends, however it ends.
!define RUNS "$APPDATA\${NAME}\lockfile"

Name "${NAME}"
BrandingText "${NAME} ${VERSION}"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\${NAME}"
InstallDirRegKey HKCU "${KEY}" "InstallLocation"
SetFont "Segoe UI" 9
ShowInstDetails nevershow
ShowUninstDetails nevershow
AutoCloseWindow true
; While it is at work this button is off. Then the window closes by itself, or it says why not, and there is nothing left to cancel.
MiscButtonText "" "" "Đóng"
; Windows writes on the buttons in its own language, and in Vietnam that is often English.
FileErrorText "" "Không ghi được file này:$\r$\n$\r$\n$0$\r$\n$\r$\nPhần mềm diệt virus có thể đang giữ nó. Bấm Thử lại (Retry) để thử lần nữa, bấm Hủy (Cancel) để dừng."

!include MUI2.nsh
!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"

!define MUI_PAGE_HEADER_TEXT "Đang cài ${NAME} ${VERSION}"
!define MUI_PAGE_HEADER_SUBTEXT "Mất khoảng một phút, xong thì ${NAME} tự mở. Board và ảnh của bạn giữ nguyên."
!define MUI_INSTFILESPAGE_ABORTHEADER_TEXT "Chưa cài được ${NAME}"
!define MUI_INSTFILESPAGE_ABORTHEADER_SUBTEXT "Máy vẫn như trước khi cài. Nếu thiếu chỗ thì dọn cho ổ đĩa trống ít nhất 500 MB rồi cài lại."
!define MUI_PAGE_CUSTOMFUNCTION_SHOW Plain
!insertmacro MUI_PAGE_INSTFILES

!define MUI_PAGE_HEADER_TEXT "Gỡ ${NAME}"
!define MUI_PAGE_HEADER_SUBTEXT "Chỉ gỡ chương trình. Board, ảnh và khoá API của bạn không bị xoá."
!define MUI_UNCONFIRMPAGE_TEXT_TOP "Board, ảnh và cài đặt của bạn vẫn nằm trên máy này. Cài lại ${NAME} lúc nào cũng làm tiếp được."
!define MUI_UNCONFIRMPAGE_TEXT_LOCATION "Chương trình:"
!insertmacro MUI_UNPAGE_CONFIRM
!define MUI_PAGE_HEADER_TEXT "Đang gỡ ${NAME}"
!define MUI_PAGE_HEADER_SUBTEXT "Chờ một chút."
!define /redef MUI_INSTFILESPAGE_ABORTHEADER_TEXT "Chưa gỡ được ${NAME}"
!define /redef MUI_INSTFILESPAGE_ABORTHEADER_SUBTEXT "Chưa có gì bị xoá, ${NAME} vẫn dùng được như trước."
!define MUI_PAGE_CUSTOMFUNCTION_SHOW un.Plain
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGEEX "${WORDS}" Vietnamese

; What Windows says about the file. Without it the file looks like the ones that virus scanners are made for.
VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=${LANG_VIETNAMESE} "ProductName" "${NAME}"
VIAddVersionKey /LANG=${LANG_VIETNAMESE} "FileDescription" "${NAME}"
VIAddVersionKey /LANG=${LANG_VIETNAMESE} "ProductVersion" "${VERSION}"
VIAddVersionKey /LANG=${LANG_VIETNAMESE} "FileVersion" "${VERSION}"
; What it is made of, see mark.mjs. release.mjs looks at it.
VIAddVersionKey /LANG=${LANG_VIETNAMESE} "Comments" "${MARK}"
VIAddVersionKey /LANG=${LANG_VIETNAMESE} "CompanyName" "${MAKER}"
VIAddVersionKey /LANG=${LANG_VIETNAMESE} "LegalCopyright" "${MAKER}"

; The installer and the uninstaller both need these, and NSIS wants them twice.
!macro BOTH UN

; Takes away the buttons to go on and back, for there is no other page.
Function ${UN}Plain
  GetDlgItem $0 $HWNDPARENT 1
  ShowWindow $0 ${SW_HIDE}
  GetDlgItem $0 $HWNDPARENT 3
  ShowWindow $0 ${SW_HIDE}
FunctionEnd

; Deletes what the list in the folder $0 names, and the folder when nothing else is in it.
Function ${UN}Remove
  StrCpy $4 ""
  FileOpen $1 "$0\${FILES}" r
  ${Do}
    FileReadUTF16LE $1 $2
    ${If} $2 == ""
      ${Break}
    ${EndIf}
    StrCpy $2 $2 -1 ; the end of the line
    StrCpy $3 $2 1 -1
    ClearErrors
    ${If} $3 == "\"
      RMDir "$0\$2"
    ${Else}
      Delete "$0\$2"
      ${If} ${Errors}
        StrCpy $4 "held"
      ${EndIf}
    ${EndIf}
  ${Loop}
  FileClose $1
  ; As long as somebody holds a file the list stays as well, for the next time.
  ${If} $4 == ""
    Delete "$0\${FILES}"
  ${EndIf}
  RMDir "$0"
FunctionEnd

; Takes the old version away. Whatever else lay in its folder, e.g. boards, belongs to the person and goes back to where it was.
Function ${UN}Clear
  StrCpy $0 "$INSTDIR.old"
  Call ${UN}Remove
  CreateDirectory "$INSTDIR"
  FindFirst $1 $2 "$INSTDIR.old\*"
  ${DoWhile} $2 != ""
    ${If} $2 != "."
    ${AndIf} $2 != ".."
      Rename "$INSTDIR.old\$2" "$INSTDIR\$2"
    ${EndIf}
    FindNext $1 $2
  ${Loop}
  FindClose $1
  RMDir "$INSTDIR.old"
  RMDir "$INSTDIR"
FunctionEnd

; Takes away what the last installation has left behind, because it broke off or somebody held a file. What a person had put into a folder that the new version
; has as well still stands there then, and gets the first of these names that is free.
Function ${UN}MakeRoom
  StrCpy $0 "$INSTDIR.new"
  Call ${UN}Remove
  Call ${UN}Clear
  ${For} $0 1 9
    Rename "$INSTDIR.old" "$INSTDIR\old $0"
  ${Next}
FunctionEnd

; Renames the folder $0 to $1. Windows does not do that while anything in it is open, and a virus scanner holds new files for a while: so this tries for half a
; minute before it asks. The error flag says that the person gave up.
Function ${UN}Move
  again:
  ${For} $2 1 60
    ClearErrors
    Rename $0 $1
    ${IfNot} ${Errors}
      Return
    ${EndIf}
    Sleep 500
  ${Next}
  MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "Có chương trình đang dùng thư mục của ${NAME}: chính ${NAME}, một cửa sổ thư mục hoặc phần mềm diệt virus.$\n$\nĐóng chúng lại rồi bấm OK để thử tiếp." /SD IDCANCEL IDOK again
  SetErrors
FunctionEnd

; Asks the app to close and gives its folder another name. Nobody is ended by force: the app saves first, and asks the person when something would be lost.
Function ${UN}Release
  ; After a power cut it lies there without an app: then it goes. While the app runs nobody can delete it.
  Delete "${RUNS}"
  ${If} ${FileExists} "${RUNS}"
    MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "${NAME} đang mở.$\n$\nBấm OK để đóng nó rồi làm tiếp. Còn gì chưa lưu thì ${NAME} sẽ hỏi bạn trước khi đóng." /SD IDOK IDOK close
    Abort
    close:
    ExecWait '"$INSTDIR\${EXE}" --close'
    DetailPrint "Đang chờ ${NAME} đóng lại…"
  ${EndIf}
  StrCpy $0 $INSTDIR
  StrCpy $1 "$INSTDIR.old"
  Call ${UN}Move
  ${If} ${Errors}
    Abort
  ${EndIf}
FunctionEnd

!macroend
!insertmacro BOTH ""
!insertmacro BOTH "un."

Function .onInit
  ; Two at once would write into the same folder. Nobody closes this file: Windows does, when this program ends.
  ClearErrors
  FileOpen $0 "$TEMP\asset-board-installer.lock" w
  ${If} ${Errors}
    MessageBox MB_OK|MB_ICONINFORMATION "Bộ cài ${NAME} đang chạy ở một cửa sổ khác." /SD IDOK
    Abort
  ${EndIf}

  ; This program has 32 bits. To such a one Windows tells here what it has itself. Windows 10 on ARM runs no program for x64.
  ReadEnvStr $0 PROCESSOR_ARCHITEW6432
  GetWinVer $1 Build
  ${If} $0 == "ARM64"
  ${AndIf} $1 < 22000
  ${OrIf} $0 == ""
  ${OrIf} $1 < 10240
    MessageBox MB_OK|MB_ICONSTOP "Chưa cài được vì ${NAME} cần Windows 10 hoặc 11 loại 64-bit. Máy dùng chip ARM thì cần Windows 11." /SD IDOK
    Abort
  ${EndIf}

  ; A folder that holds other things (/D=…) is not the program's: it gets one of its own in there. An empty one is as good as none.
  RMDir "$INSTDIR"
  ${If} ${FileExists} "$INSTDIR\*.*"
  ${AndIfNot} ${FileExists} "$INSTDIR\${FILES}"
    StrCpy $INSTDIR "$INSTDIR\${NAME}"
  ${EndIf}
FunctionEnd

Section "" MAIN
  ; An installation that broke off while the folders changed their names, or before the old version was gone.
  ${IfNot} ${FileExists} "$INSTDIR\*.*"
    Rename "$INSTDIR.old" "$INSTDIR"
  ${EndIf}
  Call MakeRoom

  SetOutPath "$INSTDIR.new"
  File "/oname=${FILES}" "${LIST}"
  File /r "${APP}/*"
  ClearErrors
  WriteUninstaller "$INSTDIR.new\uninstall.exe"
  ${If} ${Errors}
    Abort
  ${EndIf}
  ; A program holds the folder it works in. From here on that is the home of the person: for this one, for the shortcuts and so for the app.
  SetDetailsPrint none
  SetOutPath $PROFILE
  SetDetailsPrint both

  ${If} ${FileExists} "$INSTDIR\*.*"
    Call Release
  ${EndIf}
  StrCpy $0 "$INSTDIR.new"
  StrCpy $1 $INSTDIR
  Call Move
  ${If} ${Errors}
    Rename "$INSTDIR.old" "$INSTDIR"
    Abort
  ${EndIf}
  ; A virus scanner likes to take away a program that nobody has signed. The old one, which it has let live, is still there.
  ${IfNot} ${FileExists} "$INSTDIR\${EXE}"
    Rename "$INSTDIR" "$INSTDIR.new"
    Rename "$INSTDIR.old" "$INSTDIR"
    Abort "Phần mềm diệt virus đã chặn ${EXE}. Hãy cho phép file này rồi cài lại."
  ${EndIf}
  Call Clear

  CreateShortcut "$SMPROGRAMS\${NAME}.lnk" "$INSTDIR\${EXE}"
  ; Whoever has thrown this one away does not get it back with every update.
  ReadRegStr $0 HKCU "${KEY}" "DisplayVersion"
  ${If} $0 == ""
    CreateShortcut "$DESKTOP\${NAME}.lnk" "$INSTDIR\${EXE}"
  ${EndIf}
  WriteRegStr HKCU "${KEY}" "DisplayName" "${NAME}"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\${EXE}"
  WriteRegStr HKCU "${KEY}" "Publisher" "${MAKER}"
  WriteRegStr HKCU "${KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegStr HKCU "${KEY}" "QuietUninstallString" '"$INSTDIR\uninstall.exe" /S'
  SectionGetSize ${MAIN} $0
  WriteRegDWORD HKCU "${KEY}" "EstimatedSize" $0
  WriteRegDWORD HKCU "${KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
SectionEnd

Function .onInstSuccess
  ${If} ${Silent}
    Return
  ${EndIf}
  ; Only an administrator sees anything in there. Many start every installer as one. The app must not inherit that, or Windows lets nobody drop a picture on it:
  ; then the desktop starts it, which has the rights of the person. Never otherwise: virus scanners know this as a trick.
  EnumRegKey $0 HKU "S-1-5-19" 0
  ${If} $0 == ""
    Exec '"$INSTDIR\${EXE}"'
  ${Else}
    Exec '"$WINDIR\explorer.exe" "$INSTDIR\${EXE}"'
  ${EndIf}
FunctionEnd

Function .onInstFailed
  SetOutPath $PROFILE
  StrCpy $0 "$INSTDIR.new"
  Call Remove
FunctionEnd

Function un.onInit
  ; A copy of this file that is started elsewhere would take that folder for the program.
  ${IfNot} ${FileExists} "$INSTDIR\${FILES}"
    MessageBox MB_OK|MB_ICONSTOP "Không thấy ${NAME} trong thư mục này nên không gỡ gì cả." /SD IDOK
    Abort
  ${EndIf}
FunctionEnd

Section "Uninstall"
  ; AutoCloseWindow counts for the installer only, and the button that would close this window at the end is taken away, see Plain.
  SetAutoClose true
  Call un.MakeRoom
  Call un.Release
  Call un.Clear
  Delete "$SMPROGRAMS\${NAME}.lnk"
  Delete "$DESKTOP\${NAME}.lnk"
  DeleteRegKey HKCU "${KEY}"
SectionEnd
