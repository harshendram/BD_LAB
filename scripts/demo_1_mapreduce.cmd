@echo off
rem ==================================================================
rem  DEMO 1 - HDFS and Hadoop MapReduce.
rem    demo_1_mapreduce.cmd        one step per key press
rem    demo_1_mapreduce.cmd auto   runs every step by itself, keeps the output
rem                                in the window, then opens DEMO 2 (Pig)
rem ==================================================================
title DEMO 1 - HDFS and Hadoop MapReduce
color 0B
call "%~dp0env.cmd"
cd /d "%PROJECT%"
set "STEP=%~dp0demo_step.cmd"
if /i "%~1"=="auto" set DEMO_AUTO=1
cls
echo(
echo  ======================================================================
echo     DEMO 1 :  HDFS + HADOOP MAPREDUCE (Java)                    7 steps
echo  ======================================================================
if defined DEMO_AUTO (
  echo     All steps run by themselves. Scroll up to show any step.
  echo     SAY = what to say.  SHOW = what to point at in the browser.
) else (
  echo     Each step shows what to say, then runs when you press a key.
)
echo     Do not click inside this window while a step runs: Windows pauses
echo     it. If the window title starts with "Select", press Esc.
echo(
if not defined DEMO_AUTO (
  <nul set /p "=   [ press any key to start ] "
  pause >nul
)

set "SAY=Our single-node Hadoop cluster is running: HDFS (NameNode, DataNode), YARN (ResourceManager, NodeManager) and the MapReduce JobHistory server."
set "SAY2=YARN reports one node in the RUNNING state, ready to run our MapReduce and Pig jobs."
set "SHOW=Optional: the Administrator window titled AQI cluster status lists all five daemons with jps."
set "CMD=yarn node -list"
call "%STEP%" "STEP 1/7" "The cluster is up"

set "SAY=The dataset is in HDFS under /aqi/raw. station_hour.csv is the main input: 2,589,083 hourly readings from 110 stations in 26 cities, 2015 to 2020."
set "SAY2=stations.csv maps every station to its city; city_hour.csv is CPCB's own city series, used only to validate our results."
set "SHOW="
set "CMD=hdfs dfs -ls -R /aqi/raw"
call "%STEP%" "STEP 2/7" "The dataset in HDFS"

set "SAY=We stored the 220 MB file with a 64 MB block size, so HDFS keeps it as 4 blocks (look for 4 block(s) and len=67108864)."
set "SAY2=4 blocks give MapReduce 4 input splits, so 4 map tasks run in parallel."
set "SHOW=Browser, HDFS tab: click station_hour.csv to show Blocks 0 to 3, then Head the file for the first rows."
set "CMD=hdfs fsck /aqi/raw/station_hour/station_hour.csv -files -blocks"
call "%STEP%" "STEP 3/7" "HDFS blocks of station_hour.csv"

set "SAY=The mapper. Each reading is joined with its city from stations.csv, which the Distributed Cache sends to every mapper (a map-side join)."
set "SAY2=It emits the key City,Datetime and a StatsWritable holding sums and counts, so the combiner can add partial results safely."
set "SHOW="
set "CMD=type hadoop\src\aqi\cityhour\CityHourMapper.java"
call "%STEP%" "STEP 4/7" "The MapReduce code"

set "SAY=We run the trend chain on YARN: cityhour builds city-hour values, yearly averages them per city and year, topn ranks the cities. About 1.5 minutes."
set "SAY2=Each job's output is the next job's input. The combiner cuts 2,589,083 map outputs to 954,044 before the shuffle."
set "SHOW=YARN tab: the AQI-2, AQI-3 and AQI-6 applications SUCCEEDED. JobHistory tab: click AQI-2, then Counters."
set "CMD=scripts\04_run_mapreduce.cmd trend"
call "%STEP%" "STEP 5/7" "Run the MapReduce chain on YARN"

set "SAY=The final output, read straight from HDFS: the Top-5 most polluted cities each year (year, rank, city, mean PM2.5)."
set "SAY2=Only city-years with PM2.5 for at least half the year are ranked. Delhi is first in 4 of the 6 years."
set "SHOW="
set "CMD=hdfs dfs -cat /aqi/output/mr/topn/part-r-00000"
call "%STEP%" "STEP 6/7" "Result in HDFS: Top-5 cities per year"

set "SAY=Delhi's yearly averages from the chain: PM2.5 peaked at 139.1 micrograms per cubic metre in 2016, 3.5 times India's standard of 40."
set "SAY2=These values match CPCB's official city series to within 0.0002%%."
set "SHOW="
set "CMD=findstr /b /c:"city," /c:"Delhi," results\mr\yearly.csv"
call "%STEP%" "STEP 7/7" "Delhi, year by year"

echo(
echo  ======================================================================
echo     DEMO 1 COMPLETE  -  next: the DEMO 2 (Pig) window
echo  ======================================================================
echo(
if defined DEMO_AUTO start "DEMO 2 - Apache Pig" /max cmd /k ""%~dp0demo_2_pig.cmd" auto"
