@echo off
rem ==================================================================
rem  Runs the PySpark analysis (Spark 3.5.2, local[*] = all CPU cores).
rem  Reads from HDFS, writes results to HDFS and to results\spark\*.csv
rem    06_run_spark.cmd          -> full analysis
rem    06_run_spark.cmd --hold   -> keeps the Spark UI (localhost:4040) open at the end (demo)
rem ==================================================================
setlocal
call "%~dp0env.cmd"
if not exist "%PROJECT%\results\spark" mkdir "%PROJECT%\results\spark"
call spark-submit --master local[*] --driver-memory 6g ^
  "%PROJECT%\spark\aqi_spark.py" ^
  --input %HDFS_URI%/aqi/raw ^
  --output %HDFS_URI%/aqi/output/spark ^
  --local-results "%PROJECT%\results\spark" %*
if errorlevel 1 (echo [spark] FAILED & exit /b 1)
echo [spark] results written to %PROJECT%\results\spark
endlocal
