@echo off
rem ==================================================================
rem  Loads the raw CSV files into HDFS.
rem  station_hour.csv (~220 MB) is written with a 64 MB block size, so it
rem  is stored as 4 blocks -> 4 input splits -> 4 parallel map tasks.
rem  (hdfs/hadoop are .cmd files, so they must be invoked with CALL)
rem ==================================================================
setlocal
call "%~dp0env.cmd"
set RAW=%PROJECT%\data\raw
for %%F in (station_hour.csv stations.csv city_hour.csv) do (
  if not exist "%RAW%\%%F" (echo [hdfs] missing %RAW%\%%F & exit /b 1)
)
call hdfs dfs -mkdir -p /aqi/raw/station_hour /aqi/raw/stations /aqi/raw/city_hour /aqi/output
echo [hdfs] uploading station_hour.csv (64 MB blocks)...
call hdfs dfs -D dfs.blocksize=67108864 -put -f "%RAW%\station_hour.csv" /aqi/raw/station_hour/
if errorlevel 1 exit /b 1
echo [hdfs] uploading stations.csv and city_hour.csv...
call hdfs dfs -put -f "%RAW%\stations.csv" /aqi/raw/stations/
if errorlevel 1 exit /b 1
call hdfs dfs -put -f "%RAW%\city_hour.csv" /aqi/raw/city_hour/
if errorlevel 1 exit /b 1
echo.
call hdfs dfs -ls -R /aqi/raw
echo.
echo [hdfs] block layout of station_hour.csv:
call hdfs fsck /aqi/raw/station_hour/station_hour.csv -files -blocks
endlocal
