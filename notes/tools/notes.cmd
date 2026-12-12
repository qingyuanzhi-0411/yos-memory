@echo off
rem YOS notes CLI entry for Windows. POSIX shells use the extensionless "notes".
rem Requires Python 3.8+. Keep this file ASCII-only: cmd.exe reads it in the OEM code page.
setlocal

rem Try py -3 first, then python; probe the version so a broken launcher can fall back.
set "PY="
where py >nul 2>nul
if not errorlevel 1 (
  py -3 -c "import sys; sys.exit(0 if sys.version_info >= (3,8) else 1)" >nul 2>nul
  if not errorlevel 1 set "PY=py -3"
)
if not defined PY (
  where python >nul 2>nul
  if not errorlevel 1 (
    python -c "import sys; sys.exit(0 if sys.version_info >= (3,8) else 1)" >nul 2>nul
    if not errorlevel 1 set "PY=python"
  )
)
if not defined PY (
  echo [notes] Python 3.8+ is required but was not found or is too old.
  echo [notes] Install Python 3 from https://www.python.org/downloads/ and enable "Add python.exe to PATH".
  exit /b 127
)

%PY% "%~dp0yos.py" %*
exit /b %ERRORLEVEL%
