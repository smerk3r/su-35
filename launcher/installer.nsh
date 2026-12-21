!macro customInstall
  ; StickLauncher shortcuts. Keep existing per-user data intact.
  CreateShortcut "$DESKTOP\StickLauncher.lnk" "$INSTDIR\StickLauncher.exe" "" "$INSTDIR\StickLauncher.exe" 0
  CreateDirectory "$SMPROGRAMS\StickLauncher"
  CreateShortcut "$SMPROGRAMS\StickLauncher\StickLauncher.lnk" "$INSTDIR\StickLauncher.exe" "" "$INSTDIR\StickLauncher.exe" 0
!macroend

!macro customUnInstall
  Delete "$DESKTOP\StickLauncher.lnk"
  Delete "$SMPROGRAMS\StickLauncher\StickLauncher.lnk"
  RMDir "$SMPROGRAMS\StickLauncher"
  ; User data is deliberately preserved.
!macroend