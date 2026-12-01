@echo off
rem ==================================================================
rem  DEMO 3 - Apache Spark (PySpark) and cross-validation
rem  (opened by demo_setup.cmd).
rem  Every step shows what to say, then runs when a key is pressed.
rem ==================================================================
title DEMO 3 - Apache Spark
color 0A
call "%~dp0env.cmd"
cd /d "%PROJECT%"
set "STEP=%~dp0demo_step.cmd"
cls
echo(
echo  ======================================================================
echo     DEMO 3 :  APACHE SPARK (PySpark) + CROSS-VALIDATION         5 steps
echo  ======================================================================
echo     Each step shows what to say, then runs when you press a key.
echo     Do not click inside this window while a step runs: Windows pauses
echo     it. If the window title starts with "Select", press Esc.
echo(
<nul set /p "=   [ press any key to start ] "
pause >nul

set "SAY=Key lines of our PySpark program: a broadcast join, two cached DataFrames, window functions and a Spark SQL query."
set "SAY2=broadcast() is Spark's map-side join, the same idea as the Distributed Cache in MapReduce."
set "SHOW="
set "CMD=findstr /n /l /c:"F.broadcast(stations)" /c:".cache()" /c:"Window.partitionBy" /c:"spark.sql(" spark\aqi_spark.py"
call "%STEP%" "STEP 1/5" "The Spark code"

set "SAY=Spark reads the same HDFS data, caches the joined DataFrame once and runs about 15 analyses on it, in about 75 seconds."
set "SAY2=When it prints Spark UI is live, the run is finished and the UI stays open."
set "SHOW=Browser: http://localhost:4040 - Jobs (about 130), Storage (cached, 100%% in memory), SQL / DataFrame (BroadcastHashJoin). Then press any key HERE to finish."
set "CMD=scripts\06_run_spark.cmd --hold"
call "%STEP%" "STEP 2/5" "Run the PySpark analysis"

set "SAY=Spark SQL result: days each year on which the city's daily AQI was above 300 (Very Poor or Severe)."
set "SAY2=Delhi had 97 such days in 2019."
set "SHOW="
set "CMD=findstr /b /c:"city," /c:"Delhi," results\spark\severe_days.csv"
call "%STEP%" "STEP 3/5" "Spark SQL: Very Poor and Severe days"

set "SAY=Window functions: lag() gives the year-on-year change in PM2.5 and dense_rank() the city's rank in each year."
set "SAY2=They are the last two columns, yoy_pm25_pct and rank_in_year."
set "SHOW="
set "CMD=findstr /b /c:"city," /c:"Delhi," results\spark\city_year.csv"
call "%STEP%" "STEP 4/5" "Window functions: year-on-year change and rank"

set "SAY=Finally we prove the engines agree: MapReduce, Pig, Spark and an independent pandas calculation give the same value for every city and year."
set "SAY2=It ends with OVERALL: PASS, and it also rebuilds the dashboard."
set "SHOW=Afterwards: Dashboard tab in the browser, press F5, and walk through it from top to bottom."
set "CMD=scripts\07_compare_dashboard.cmd"
call "%STEP%" "STEP 5/5" "Cross-validation of all engines"

echo(
echo  ======================================================================
echo     DEMO 3 COMPLETE  -  next: the Dashboard tab in the browser (F5)
echo  ======================================================================
echo(
