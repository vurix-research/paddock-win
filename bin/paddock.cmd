@echo off
rem Launcher of the `paddock` command on Windows: runs main\paddock-cli.js with Electron's node (PADDOCK_EXE is set by the app in every console).
setlocal
if defined PADDOCK_EXE if exist "%PADDOCK_EXE%" (
  set ELECTRON_RUN_AS_NODE=1
  "%PADDOCK_EXE%" "%~dp0..\main\paddock-cli.js" %*
  exit /b %ERRORLEVEL%
)
node "%~dp0..\main\paddock-cli.js" %*
exit /b %ERRORLEVEL%
