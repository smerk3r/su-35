!macro customInstall
  ; Ensure the desktop icon is present after Setup finishes.
  CreateShortcut "$DESKTOP\SU35 CLIENT.lnk" "$INSTDIR\SU35 CLIENT.exe" "" "$INSTDIR\SU35 CLIENT.exe" 0
  CreateDirectory "$SMPROGRAMS\SU35 CLIENT"
  CreateShortcut "$SMPROGRAMS\SU35 CLIENT\SU35 CLIENT.lnk" "$INSTDIR\SU35 CLIENT.exe" "" "$INSTDIR\SU35 CLIENT.exe" 0
!macroend

!macro customUnInstall
  ; Remove shortcuts, but never remove the user's AppData data folder.
  Delete "$DESKTOP\SU35 CLIENT.lnk"
  Delete "$SMPROGRAMS\SU35 CLIENT\SU35 CLIENT.lnk"
  RMDir "$SMPROGRAMS\SU35 CLIENT"
!macroend
