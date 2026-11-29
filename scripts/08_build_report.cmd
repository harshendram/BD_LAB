@echo off
rem ==================================================================
rem  Builds report\AQI_Case_Study_Report.docx from results\ + report\charts,
rem  then uses Microsoft Word (hidden) to refresh the table of contents
rem  and export report\AQI_Case_Study_Report.pdf
rem  (close the report in Word first, otherwise the file is locked)
rem ==================================================================
setlocal
call "%~dp0env.cmd"
node "%PROJECT%\report\build_report.js"
if errorlevel 1 (echo [report] FAILED & exit /b 1)
powershell -NoProfile -ExecutionPolicy Bypass -File "%PROJECT%\tools\docx_to_pdf.ps1" "%PROJECT%\report\AQI_Case_Study_Report.docx"
if errorlevel 1 (echo [report] PDF export FAILED - is the report open in Word? & exit /b 1)
endlocal
