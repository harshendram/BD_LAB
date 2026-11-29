@echo off
rem ==================================================================
rem  Runs the Java MapReduce jobs on YARN and copies the results to
rem  results\mr\*.csv (with a header row).
rem
rem  Job chain:  station_hour --cityhour--> city-hours --yearly--> city-year --topn--> ranking
rem                                                   \--monthly--> city-month
rem              station_hour --profile--> missing values
rem              station_hour --bucket---> AQI category hours
rem
rem    04_run_mapreduce.cmd              -> all 6 jobs on YARN
rem    04_run_mapreduce.cmd trend        -> cityhour + yearly + topn (the live-demo chain)
rem    04_run_mapreduce.cmd <job>        -> one job: profile|cityhour|yearly|monthly|bucket|topn
rem    04_run_mapreduce.cmd all local    -> fallback: LocalJobRunner (no YARN), still on HDFS
rem ==================================================================
setlocal
call "%~dp0env.cmd"
set JAR=%PROJECT%\hadoop\aqi-mr.jar
set IN=/aqi/raw/station_hour
set OUT=/aqi/output/mr
set ST=/aqi/raw/stations/stations.csv
set RES=%PROJECT%\results\mr
set ONLY=%~1
if "%ONLY%"=="" set ONLY=all
set OPTS=-D "aqi.report.dir=%RES%"
if /i "%~2"=="local" set OPTS=%OPTS% -D "mapreduce.framework.name=local"
set FAILED=

if not exist "%JAR%" call "%~dp003_build_mr.cmd"
if not exist "%JAR%" exit /b 1
if not exist "%RES%" mkdir "%RES%"
if /i "%ONLY%"=="all" (
  if exist "%RES%\mr_timings.csv" del "%RES%\mr_timings.csv"
  if exist "%RES%\mr_counters.csv" del "%RES%\mr_counters.csv"
)

call :want profile  && call :run profile  %IN%           %OUT%/profile  ""
call :want cityhour && call :run cityhour %IN%           %OUT%/cityhour %ST%
call :want yearly   && call :run yearly   %OUT%/cityhour %OUT%/yearly   ""
call :want monthly  && call :run monthly  %OUT%/cityhour %OUT%/monthly  ""
call :want bucket   && call :run bucket   %IN%           %OUT%/bucket   %ST%
call :want topn     && call :run topn     %OUT%/yearly   %OUT%/topn     ""
if defined FAILED (echo [mr] STOPPED because a job failed & exit /b 1)

echo.
echo [mr] results written to %RES%
dir /b "%RES%"
endlocal
exit /b 0

rem ---- :want <job>  -> errorlevel 0 if this job should run now (and nothing failed yet)
:want
if defined FAILED exit /b 1
if /i "%ONLY%"=="all" exit /b 0
if /i "%ONLY%"=="%1" exit /b 0
if /i "%ONLY%"=="trend" (
  if /i "%1"=="cityhour" exit /b 0
  if /i "%1"=="yearly" exit /b 0
  if /i "%1"=="topn" exit /b 0
)
exit /b 1

rem ---- :run <job> <input> <output> <extra-arg or "">
:run
echo.
echo ############ MapReduce job: %1   (%2 -^> %3) ############
call hadoop jar "%JAR%" %1 %OPTS% %2 %3 %~4
if errorlevel 1 (echo [mr] job %1 FAILED & set FAILED=1 & exit /b 1)
if /i "%1"=="cityhour" goto :cityhour_preview
if /i "%1"=="profile" (echo col_index,column,total_rows,missing_rows,missing_pct) > "%RES%\profile.csv"
if /i "%1"=="yearly"  (echo city,year,avg_pm25,avg_pm10,avg_no2,avg_aqi,city_hours,pm25_hours) > "%RES%\yearly.csv"
if /i "%1"=="monthly" (echo city,month,avg_pm25,avg_pm10,avg_no2,avg_aqi,city_hours,pm25_hours) > "%RES%\monthly.csv"
if /i "%1"=="bucket"  (echo city,aqi_bucket,hours) > "%RES%\bucket.csv"
if /i "%1"=="topn"    (echo year,rank,city,avg_pm25) > "%RES%\topn.csv"
call hdfs dfs -cat %3/part-r-* >> "%RES%\%1.csv"
echo [mr] fetched %3 -^> results\mr\%1.csv
exit /b 0

:cityhour_preview
echo [mr] city-hour output stays in HDFS (%3), first bytes of part-r-00000:
call hdfs dfs -head %3/part-r-00000
echo.
exit /b 0
