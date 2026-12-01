@echo off
rem ==================================================================
rem  Serves the dashboard and the report on http://localhost:8000
rem  with a small Python web server in its own minimised window
rem  titled "AQI web server", then opens the dashboard in the browser.
rem  The server writes its log to logs\webserver.log, not to the window,
rem  so clicking inside that window cannot freeze it.
rem  Stop it by closing that window (99_stop_cluster.cmd also closes it).
rem ==================================================================
setlocal
call "%~dp0env.cmd"
if not exist "%PROJECT%\logs" mkdir "%PROJECT%\logs"
set PORT=8000
set URL=http://localhost:%PORT%/dashboard/aqi_dashboard.html
netstat -ano | findstr /R /C:":%PORT% .*LISTENING" >nul
if errorlevel 1 (
  start "AQI web server" /min cmd /c ""%PY311%" -I -m http.server %PORT% --bind 127.0.0.1 --directory "%PROJECT%" > "%PROJECT%\logs\webserver.log" 2>&1"
  rem wait about 2 seconds for the server to start
  ping -n 3 127.0.0.1 >nul
) else (
  echo [web] port %PORT% is already in use - assuming the server is already running
)
echo [web] dashboard: %URL%
echo [web] report:    http://localhost:%PORT%/report/AQI_Case_Study_Report.pdf
start "" "%URL%"
endlocal
