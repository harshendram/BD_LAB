@echo off
rem ==================================================================
rem  DEMO 2 - Apache Pig (opened by demo_setup.cmd).
rem  Every step shows what to say, then runs when a key is pressed.
rem ==================================================================
title DEMO 2 - Apache Pig
color 0E
call "%~dp0env.cmd"
cd /d "%PROJECT%"
set "STEP=%~dp0demo_step.cmd"
cls
echo(
echo  ======================================================================
echo     DEMO 2 :  APACHE PIG (Pig Latin on YARN)                    4 steps
echo  ======================================================================
echo     Each step shows what to say, then runs when you press a key.
echo     Do not click inside this window while a step runs: Windows pauses
echo     it. If the window title starts with "Select", press Esc.
echo(
<nul set /p "=   [ press any key to start ] "
pause >nul

set "SAY=This Pig Latin script measures the COVID-19 lockdown: 25 March to 31 May 2020 against the same weeks of 2019."
set "SAY2=It joins stations with a replicated (map-side) join, builds city-hour values, averages them per city and year, then joins 2019 with 2020."
set "SHOW="
set "CMD=type pig\02_lockdown.pig"
call "%STEP%" "STEP 1/4" "The Pig Latin script"

set "SAY=Pig compiles the script into a chain of 6 MapReduce jobs and runs them on YARN. It takes about 3 minutes."
set "SAY2=At the end Pig prints Success! and a table with the 6 jobs it ran."
set "SHOW=While it runs: YARN tab (F5) shows the PigLatin:AQI-Pig Q6 lockdown impact jobs one after another."
set "CMD=scripts\05_run_pig.cmd 02_lockdown"
call "%STEP%" "STEP 2/4" "Run the Pig script on YARN"

set "SAY=The result: PM2.5 was lower in all 19 cities than in the same weeks of 2019. Delhi's PM2.5 fell 44%% and its NO2 fell 55%%."
set "SAY2=NO2 comes mostly from traffic, so it fell more than PM2.5."
set "SHOW="
set "CMD=type results\pig\lockdown.csv"
call "%STEP%" "STEP 3/4" "Lockdown result"

set "SAY=A second Pig script ranks monitoring stations by mean PM2.5 (stations with at least 1,000 hours of data)."
set "SAY2=The worst is Anand Vihar in Delhi, with a mean PM2.5 of 154.8."
set "SHOW="
set "CMD=type results\pig\top_stations.csv"
call "%STEP%" "STEP 4/4" "Pollution hotspot stations"

echo(
echo  ======================================================================
echo     DEMO 2 COMPLETE  -  next: switch to the DEMO 3 (Spark) window
echo  ======================================================================
echo(
