!define QY_UNINSTALL_ROOT "Software\Microsoft\Windows\CurrentVersion\Uninstall"
!macro QY_FIND_NATIVE PRODUCT
  StrCpy $R0 ""
  StrCpy $R2 ""
  StrCpy $R3 ""
  ReadRegStr $R0 HKCU "${QY_UNINSTALL_ROOT}\${PRODUCT}" "InstallLocation"
  ${If} $R0 != ""
    StrCpy $R1 $R0 1
    ${If} $R1 == '$\"'
      StrCpy $R0 $R0 -1 1
    ${EndIf}
    ReadRegStr $R2 HKCU "${QY_UNINSTALL_ROOT}\${PRODUCT}" "UninstallString"
    ReadRegStr $R3 HKCU "${QY_UNINSTALL_ROOT}\${PRODUCT}" "MainBinaryName"
    ${If} $R2 != '$\"$R0\uninstall.exe$\"'
    ${AndIf} $R2 != "$R0\uninstall.exe"
      StrCpy $R0 ""
    ${EndIf}
    ${If} $R3 != "QingYue-Lite.exe"
    ${AndIf} $R3 != "qingyue-lite-tauri.exe"
    ${AndIf} $R3 != "QingYueLiteTauri.exe"
      StrCpy $R0 ""
    ${EndIf}
    ${If} $R0 != ""
      IfFileExists "$R0\uninstall.exe" +2 0
      StrCpy $R0 ""
    ${EndIf}
    ${If} $R0 != ""
      IfFileExists "$R0\$R3" +2 0
      StrCpy $R0 ""
    ${EndIf}
  ${EndIf}
!macroend

!macro QY_REMOVE_NATIVE PRODUCT
  StrCpy $R4 $R0
  StrCpy $R5 $R3
  DetailPrint "Upgrading QingYue Lite in $R4"
  SetOutPath "$TEMP"
  ClearErrors
  ExecWait '$\"$R4\uninstall.exe$\" /S _?=$R4' $R6
  ${If} ${Errors}
  ${OrIf} $R6 != 0
    SetErrorLevel 1
    Abort "Previous version could not be uninstalled. Close QingYue Lite and retry."
  ${EndIf}
  ${If} ${FileExists} "$R4\$R5"
    SetErrorLevel 1
    Abort "Previous executable still exists. Installation stopped."
  ${EndIf}
  StrCpy $R7 ""
  ReadRegStr $R7 HKCU "${QY_UNINSTALL_ROOT}\${PRODUCT}" "DisplayName"
  ${If} $R7 != ""
    SetErrorLevel 1
    Abort "Previous uninstall registration remains. Installation stopped."
  ${EndIf}
  Delete "$R4\uninstall.exe"
  StrCpy $INSTDIR $R4
  SetOutPath "$INSTDIR"
!macroend

!macro NSIS_HOOK_PREINSTALL
  ; Native preview alpha.2 and later use the current product key.
  !insertmacro QY_FIND_NATIVE "QingYue Lite"
  ${If} $R0 != ""
    !insertmacro QY_REMOVE_NATIVE "QingYue Lite"
  ${Else}
    ; alpha.1 used a different display/product name.
    !insertmacro QY_FIND_NATIVE "QingYue Lite Tauri"
    ${If} $R0 != ""
      !insertmacro QY_REMOVE_NATIVE "QingYue Lite Tauri"
    ${EndIf}
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ClearErrors
  ExecWait '$\"$INSTDIR\QingYue-Lite.exe$\" --qy-install-associations' $R6
  ${If} ${Errors}
  ${OrIf} $R6 != 0
    DetailPrint "File association registration could not finish; use Settings."
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  IfFileExists "$INSTDIR\QingYue-Lite.exe" 0 qy_assoc_done
  ClearErrors
  ExecWait '$\"$INSTDIR\QingYue-Lite.exe$\" --qy-uninstall-associations' $R6
  ${If} ${Errors}
  ${OrIf} $R6 != 0
    SetErrorLevel 1
    Abort "File association cleanup failed. Retry uninstall."
  ${EndIf}
  qy_assoc_done:
!macroend
