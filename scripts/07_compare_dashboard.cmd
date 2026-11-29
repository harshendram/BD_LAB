@echo off
rem ==================================================================
rem  1. Cross-validates MapReduce / Pig / Spark (and pandas) results
rem  2. Builds the offline HTML dashboard and the report charts
rem ==================================================================
setlocal
call "%~dp0env.cmd"
echo [validate] comparing engines...
"%PY311%" -I "%PROJECT%\tools\compare_results.py" "%PROJECT%"
set VAL=%errorlevel%
echo.
echo [dashboard] building dashboard\aqi_dashboard.html ...
"%PY311%" -I "%PROJECT%\dashboard\build_dashboard.py" "%PROJECT%"
if errorlevel 1 (echo [dashboard] FAILED & exit /b 1)
echo [charts] building report\charts\*.png ...
"%PY311%" -I "%PROJECT%\report\make_charts.py" "%PROJECT%"
if errorlevel 1 (echo [charts] FAILED & exit /b 1)
if not "%VAL%"=="0" (echo [validate] WARNING: validation reported differences & exit /b 1)
echo [done] open %PROJECT%\dashboard\aqi_dashboard.html
endlocal
