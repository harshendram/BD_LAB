@echo off
rem ==================================================================
rem  Helper for the demo windows (demo_1/2/3_*.cmd). Prints one step:
rem  what to say, what to show, and the command, then runs the command.
rem  Set SAY, SAY2, SHOW and CMD before calling:
rem     call demo_step.cmd "STEP 1/7" "Title"
rem  DEMO_AUTO=1    run straight away (no key press), output stays in the window
rem  DEMO_DRYRUN=1  only print the steps, run nothing (for testing)
rem ==================================================================
setlocal EnableDelayedExpansion
echo(
echo  ======================================================================
echo    %~1   %~2
echo  ======================================================================
echo(
echo    SAY :  !SAY!
if defined SAY2 echo           !SAY2!
if defined SHOW (
  echo(
  echo    SHOW:  !SHOW!
)
echo(
echo    RUN :  !CMD!
echo  ----------------------------------------------------------------------
endlocal
if defined DEMO_DRYRUN (echo    [dry run - not executed] & exit /b 0)
if not defined DEMO_AUTO (
  <nul set /p "=   [ press any key to run ] "
  pause >nul
  echo(
)
echo(
call %CMD%
echo(
echo    ------------------------------------------------------------ step done
exit /b 0
