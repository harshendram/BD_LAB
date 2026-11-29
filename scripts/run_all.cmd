@echo off
rem ==================================================================
rem  Full pipeline (cluster must already be running: 01_start_cluster.cmd)
rem    load HDFS -> build jar -> MapReduce -> Pig -> Spark -> validate + dashboard -> report
rem ==================================================================
setlocal
set S=%~dp0
call "%S%02_load_hdfs.cmd"        || goto :fail
call "%S%03_build_mr.cmd"         || goto :fail
call "%S%04_run_mapreduce.cmd"    || goto :fail
call "%S%05_run_pig.cmd"          || goto :fail
call "%S%06_run_spark.cmd"        || goto :fail
call "%S%07_compare_dashboard.cmd" || goto :fail
call "%S%08_build_report.cmd"     || goto :fail
echo.
echo ================= PIPELINE COMPLETE =================
exit /b 0
:fail
echo.
echo ================= PIPELINE STOPPED (see messages above) =================
exit /b 1
