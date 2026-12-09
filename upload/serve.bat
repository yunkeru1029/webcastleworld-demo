@echo off
REM WCW local HTTP server for mobile device testing (Phase 7-D)
REM Starts a simple HTTP server on port 8000 so a phone on the same Wi-Fi
REM can load index.html via http://<LAN-IP>:8000/

setlocal
cd /d "%~dp0"

echo ===============================================================
echo  WCW Mobile Test Server
echo ===============================================================
echo.
echo  LAN IPs detected on this PC:
for /f "tokens=2 delims=:" %%A in ('ipconfig ^| findstr /C:"IPv4"') do (
  echo    -^>http:%%A:8000/
)
echo.
echo  Connect your phone to the SAME Wi-Fi as this PC, then open one
echo  of the URLs above in mobile Safari / Chrome.
echo.
echo  Press Ctrl-C to stop the server.
echo ===============================================================
echo.

python -m http.server 8000

endlocal
