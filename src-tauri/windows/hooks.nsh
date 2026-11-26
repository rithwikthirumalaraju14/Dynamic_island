; My Island: extra steps for the Windows installer (Tauri runs these NSIS macros).
; Wired up in tauri.conf.json → bundle.windows.nsis.installerHooks.

!include "FileFunc.nsh"

!macro NSIS_HOOK_PREUNINSTALL
  ; Close every running copy first: the island itself, and any copy a coding agent started to
  ; report an event. A copy that's still running keeps its files locked, which is what made
  ; uninstalling fail now and then.
  nsExec::Exec 'taskkill /F /T /IM "my-island.exe"'
  Pop $0
  Sleep 400

  ; An update (Tauri passes /UPDATE) reinstalls straight away: keep everything set up.
  ${un.GetParameters} $R9
  ClearErrors
  ${un.GetOptions} $R9 "/UPDATE" $R8
  ${If} ${Errors}
    ; Take My Island back out of the coding agents it was connected to, so their hooks don't keep
    ; calling an app that's gone.
    nsExec::Exec '"$INSTDIR\my-island.exe" --uninstall-cleanup'
    Pop $0
    ; Launch at startup.
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "My Island"
  ${EndIf}
!macroend
