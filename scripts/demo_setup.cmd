@echo off
rem ==================================================================
rem  One-click demo setup:
rem    1. starts the Hadoop cluster if it is not running
rem       (click YES on the Windows UAC prompt)
rem    2. opens the browser tabs: HDFS, YARN, JobHistory
rem    3. starts the dashboard web server and opens the dashboard and report
rem    4. opens the three demo windows: MapReduce, Pig, Spark
rem  Then present from the DEMO 1, DEMO 2 and DEMO 3 windows in order.
rem ==================================================================
setlocal
set S=%~dp0
call "%S%env.cmd"
cd /d "%PROJECT%"
title Demo setup

echo [setup] checking the Hadoop cluster...
for %%P in (9870 9864 8088 8042 19888) do (
  call :isup %%P || goto :startcluster
)
goto :waitnode

:startcluster
echo [setup] the cluster is not (fully) running - starting it.
echo [setup] Click YES on the Windows prompt that asks for Administrator rights.
call "%S%01_start_cluster.cmd"
if errorlevel 1 (
  echo [setup] The cluster could not be started because the Administrator prompt was cancelled.
  echo [setup] Run demo_setup.cmd again and click YES on the prompt.
  pause
  exit /b 1
)

:waitnode
echo [setup] waiting until HDFS and YARN are ready (up to 4 minutes)...
set /a tries=0
:waitloop
set /a tries+=1
if %tries% gtr 60 (
  echo [setup] the cluster did not come up. Look at the Administrator window and the logs folder,
  echo [setup] then run this script again.
  pause
  exit /b 1
)
call :isup 9870 || (ping -n 5 127.0.0.1 >nul & goto :waitloop)
call :isup 8088 || (ping -n 5 127.0.0.1 >nul & goto :waitloop)
call :isup 19888 || (ping -n 5 127.0.0.1 >nul & goto :waitloop)
call hdfs dfsadmin -safemode get 2>nul | "%SystemRoot%\System32\find.exe" "OFF" >nul || (ping -n 5 127.0.0.1 >nul & goto :waitloop)
call yarn node -list 2>nul | "%SystemRoot%\System32\find.exe" "RUNNING" >nul || (ping -n 5 127.0.0.1 >nul & goto :waitloop)
echo [setup] cluster is READY

echo [setup] opening the browser tabs...
start "" "http://localhost:9870/explorer.html#/aqi/raw/station_hour"
ping -n 2 127.0.0.1 >nul
start "" "http://localhost:8088/cluster/apps"
ping -n 2 127.0.0.1 >nul
start "" "http://localhost:19888/jobhistory"
ping -n 2 127.0.0.1 >nul
call "%S%09_serve_dashboard.cmd"
ping -n 2 127.0.0.1 >nul
start "" "http://localhost:8000/report/AQI_Case_Study_Report.pdf"

echo [setup] opening the demo windows...
rem DEMO 1 runs all its steps, then opens DEMO 2, which then opens DEMO 3 - one after
rem another, so MapReduce, Pig and Spark never compete for memory. About 8 minutes in all.
start "DEMO 1 - HDFS and Hadoop MapReduce" /max cmd /k ""%S%demo_1_mapreduce.cmd" auto"

echo(
echo [setup] DONE. The demo windows now run by themselves, one after another
echo [setup] (about 8 minutes): DEMO 1 (HDFS + MapReduce), then DEMO 2 (Pig), then DEMO 3 (Spark).
echo [setup] When DEMO 3 says Spark UI is live, everything is ready. Present in this order:
echo [setup]   DEMO 1, DEMO 2 and DEMO 3 windows (scroll), the Spark UI at http://localhost:4040,
echo [setup]   then the Dashboard tab (F5) and the Report tab in the browser.
echo [setup] To stop everything afterwards: scripts\99_stop_cluster.cmd
exit /b 0

rem ---- :isup <port>  -> errorlevel 0 when something is listening on the port
:isup
netstat -ano | findstr /R /C:":%1 .*LISTENING" >nul
exit /b %errorlevel%
