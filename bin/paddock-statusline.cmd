@echo off
rem Plan meter for Claude Code on Windows when its statusLine runs in PowerShell: main\statusline.js with Electron's node (PADDOCK_EXE).
rem bin\paddock-statusline (no extension) is the same for Git Bash.
setlocal
if defined PADDOCK_EXE if exist "%PADDOCK_EXE%" (
  set ELECTRON_RUN_AS_NODE=1
  "%PADDOCK_EXE%" "%~dp0..\main\statusline.js"
  exit /b 0
)
where node >nul 2>nul && node "%~dp0..\main\statusline.js"
exit /b 0
