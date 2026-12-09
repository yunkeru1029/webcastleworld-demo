@echo off
REM WCW build script (Windows)
REM Run this from upload/ directory.
REM Bundles main.js (and all imported modules) into bundle.js
REM so that index.html can be opened via file:// (drag & drop).

setlocal
cd /d "%~dp0"

echo [WCW] Bundling main.js -^> bundle.js ...
call npx.cmd --yes esbuild main.js --bundle --format=iife --outfile=bundle.js --log-level=info
if errorlevel 1 (
  echo [WCW] Build FAILED.
  exit /b 1
)

echo [WCW] Build OK. Drop index.html into a browser to play.
endlocal
