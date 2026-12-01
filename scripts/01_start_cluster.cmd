@echo off
rem ==================================================================
rem  Starts the single-node Hadoop cluster:
rem    HDFS  : NameNode + DataNode          (UI http://localhost:9870)
rem    YARN  : ResourceManager + NodeManager (UI http://localhost:8088)
rem    MapReduce JobHistory server           (UI http://localhost:19888)
rem  Needs Administrator: on Windows the YARN NodeManager must be able
rem  to create symbolic links when it launches MapReduce containers.
rem ==================================================================
net session >nul 2>&1
if errorlevel 1 (
  echo [cluster] Administrator rights are needed for YARN - asking for elevation...
  powershell -NoProfile -Command "try { Start-Process -Verb RunAs -FilePath '%~f0' -ArgumentList 'elevated' -ErrorAction Stop } catch { exit 1 }"
  if errorlevel 1 (
    echo [cluster] The Administrator prompt was cancelled, so the cluster was NOT started.
    echo [cluster] Run this script again and click Yes on the prompt.
    exit /b 1
  )
  exit /b 0
)
call "%~dp0env.cmd"
if not exist "%PROJECT%\logs" mkdir "%PROJECT%\logs"
set LOGS=%PROJECT%\logs

rem YARN marks the node UNHEALTHY (jobs wait forever in ACCEPTED) when drive C: is more than
rem 98.5 %% full - on this 475 GB disk that is about 7 GB free. Warn well before that.
for /f %%g in ('powershell -NoProfile -Command "[math]::Floor((Get-PSDrive C).Free/1GB)"') do set FREEGB=%%g
echo [cluster] free space on C: = %FREEGB% GB
if %FREEGB% LSS 15 (
  echo [cluster] WARNING: less than 15 GB free on C:. Free some space first, otherwise YARN may
  echo [cluster]          mark the node UNHEALTHY and MapReduce/Pig jobs will hang in ACCEPTED.
)

call :isup 9870
if errorlevel 1 (
  echo [cluster] starting NameNode
  start "AQI NameNode" /min cmd /c "hdfs namenode > "%LOGS%\namenode.log" 2>&1"
) else (echo [cluster] NameNode already running)
call :isup 9864
if errorlevel 1 (
  echo [cluster] starting DataNode
  start "AQI DataNode" /min cmd /c "hdfs datanode > "%LOGS%\datanode.log" 2>&1"
) else (echo [cluster] DataNode already running)

echo [cluster] waiting for HDFS to leave safe mode...
set /a tries=0
:waitdfs
set /a tries+=1
if %tries% gtr 40 (echo [cluster] HDFS did not come up - see %LOGS%\namenode.log & exit /b 1)
timeout /t 3 /nobreak >nul
call hdfs dfsadmin -safemode wait >nul 2>&1
if errorlevel 1 goto waitdfs
echo [cluster] HDFS is up

call :isup 8088
if errorlevel 1 (
  echo [cluster] starting ResourceManager
  start "AQI ResourceManager" /min cmd /c "yarn resourcemanager > "%LOGS%\resourcemanager.log" 2>&1"
) else (echo [cluster] ResourceManager already running)
call :isup 8042
if errorlevel 1 (
  echo [cluster] starting NodeManager
  start "AQI NodeManager" /min cmd /c "yarn nodemanager > "%LOGS%\nodemanager.log" 2>&1"
) else (echo [cluster] NodeManager already running)
call :isup 19888
if errorlevel 1 (
  echo [cluster] starting JobHistory server
  start "AQI JobHistory" /min cmd /c "mapred historyserver > "%LOGS%\historyserver.log" 2>&1"
) else (echo [cluster] JobHistory already running)

echo [cluster] waiting for the NodeManager to register with YARN...
set /a tries=0
:waityarn
set /a tries+=1
if %tries% gtr 40 (echo [cluster] YARN did not come up - see %LOGS%\resourcemanager.log & exit /b 1)
timeout /t 3 /nobreak >nul
call yarn node -list 2>nul | "%SystemRoot%\System32\find.exe" "RUNNING" >nul
if errorlevel 1 goto waityarn

echo.
echo [cluster] running Java daemons:
jps
echo.
echo [cluster] READY   HDFS http://localhost:9870   YARN http://localhost:8088   History http://localhost:19888
if /i "%~1"=="elevated" (
  title AQI cluster status
  echo.
  echo [cluster] Keep this window open to show jps during the demo. Press any key to close it.
  pause >nul
)
exit /b 0

:isup
netstat -ano | "%SystemRoot%\System32\find.exe" ":%1 " | "%SystemRoot%\System32\find.exe" "LISTENING" >nul
exit /b %errorlevel%
