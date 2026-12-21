!macro customInstall
  ; Ensure the desktop icon is present after Setup finishes.
  CreateShortcut "$DESKTOP\StickClient.lnk" "$INSTDIR\StickClient.exe" "" "$INSTDIR\StickClient.exe" 0
  CreateDirectory "$SMPROGRAMS\StickClient"
  CreateShortcut "$SMPROGRAMS\StickClient\StickClient.lnk" "$INSTDIR\StickClient.exe" "" "$INSTDIR\StickClient.exe" 0
!macroend

!macro customUnInstall
  ; Remove shortcuts, but never remove the user's AppData data folder.
  Delete "$DESKTOP\StickClient.lnk"
  Delete "$SMPROGRAMS\StickClient\StickClient.lnk"
  RMDir "$SMPROGRAMS\StickClient"
!macroend
