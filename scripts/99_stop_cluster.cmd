@echo off
rem Stops every daemon started by 01_start_cluster.cmd (needs Administrator,
rem because the YARN daemons were started elevated).
net session >nul 2>&1
if errorlevel 1 (
  echo [cluster] Administrator rights needed - asking for elevation...
  powershell -NoProfile -Command "Start-Process -Verb RunAs -FilePath '%~f0' -ArgumentList 'elevated'"
  exit /b 0
)
echo [cluster] stopping Hadoop daemons...
for %%T in ("AQI*" "YARN*" "MapReduce JobHistory*" "Apache Hadoop Distribution*") do (
  taskkill /FI "WINDOWTITLE eq %%~T" /T /F >nul 2>&1
)
timeout /t 3 /nobreak >nul
netstat -ano | findstr /R ":9870 :9000 :8088 :8042 :19888" | "%SystemRoot%\System32\find.exe" "LISTENING" && (echo [cluster] some ports still open) || (echo [cluster] all stopped)
if /i "%~1"=="elevated" timeout /t 10
