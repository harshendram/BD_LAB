@echo off
rem ==================================================================
rem  Runs the Pig Latin scripts (Pig 0.17, MapReduce mode on YARN) and
rem  copies the results to results\pig\*.csv (with a header row).
rem    05_run_pig.cmd                 -> all 4 scripts, MapReduce mode
rem    05_run_pig.cmd 02_lockdown     -> one script
rem    05_run_pig.cmd all local       -> fallback: Pig local mode (no YARN)
rem ==================================================================
setlocal
call "%~dp0env.cmd"
set RES=%PROJECT%\results\pig
set OUT=/aqi/output/pig
set ONLY=%~1
if "%ONLY%"=="" set ONLY=all
set MODE=mapreduce
if /i "%~2"=="local" set MODE=local
set FAILED=
if not exist "%RES%" mkdir "%RES%"
if /i "%ONLY%"=="all" if exist "%RES%\pig_timings.csv" del "%RES%\pig_timings.csv"

for %%S in (01_diurnal 02_lockdown 03_top_stations 04_city_year) do (
  if not defined FAILED (
    if /i "%ONLY%"=="all" call :runpig %%S
    if /i "%ONLY%"=="%%S" call :runpig %%S
  )
)
if defined FAILED (echo [pig] STOPPED because a script failed & exit /b 1)
echo.
echo [pig] results written to %RES%
dir /b "%RES%"
endlocal
exit /b 0

:runpig
echo.
echo ############ Pig script: %1  (mode=%MODE%) ############
for /f %%t in ('powershell -NoProfile -Command "[DateTimeOffset]::Now.ToUnixTimeSeconds()"') do set T0=%%t
call pig -x %MODE% -param_file "%PROJECT%\pig\params.txt" -f "%PROJECT%\pig\%1.pig"
if errorlevel 1 (echo [pig] script %1 FAILED & set FAILED=1 & exit /b 1)
for /f %%t in ('powershell -NoProfile -Command "[DateTimeOffset]::Now.ToUnixTimeSeconds()"') do set T1=%%t
set /a SECS=T1-T0
echo %1,%MODE%,%SECS%>> "%RES%\pig_timings.csv"
echo [pig] %1 finished in %SECS% s
if /i "%1"=="01_diurnal"      call :fetch diurnal      "city,hour,avg_pm25,avg_no2,avg_co,city_hours"
if /i "%1"=="02_lockdown"     call :fetch lockdown     "city,pm25_2019,pm25_2020,pm25_change_pct,no2_2019,no2_2020,no2_change_pct,aqi_2019,aqi_2020,aqi_change_pct,hours_2019,hours_2020"
if /i "%1"=="03_top_stations" call :fetch top_stations "station_id,station_name,city,avg_pm25,pm25_hours"
if /i "%1"=="03_top_stations" call :fetch station_pm25 "station_id,station_name,city,avg_pm25,pm25_hours"
if /i "%1"=="04_city_year"    call :fetch city_year    "city,year,avg_pm25,avg_pm10,avg_no2,avg_aqi,city_hours,pm25_hours"
exit /b 0

:fetch
(echo %~2) > "%RES%\%1.csv"
call hdfs dfs -cat %OUT%/%1/part-* >> "%RES%\%1.csv"
echo [pig] fetched %OUT%/%1 -^> results\pig\%1.csv
exit /b 0
