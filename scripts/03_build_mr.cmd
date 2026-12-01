@echo off
rem ------------------------------------------------------------------
rem Compiles the Java MapReduce jobs with JDK 8 and packages aqi-mr.jar
rem (same steps as the lab: javac -d ... ; jar cfm Manifest.txt ...)
rem ------------------------------------------------------------------
setlocal
call "%~dp0env.cmd"
pushd "%PROJECT%\hadoop"
if exist build rmdir /s /q build
mkdir build
for /f "delims=" %%i in ('hadoop classpath') do set HCP=%%i
dir /s /b src\*.java > build\sources.txt
echo [build] compiling Java sources...
"%JAVA_HOME%\bin\javac" -encoding UTF-8 -Xlint:unchecked -cp "%HCP%" -d build @build\sources.txt
if errorlevel 1 (echo [build] COMPILATION FAILED & popd & exit /b 1)
"%JAVA_HOME%\bin\jar" cfm aqi-mr.jar Manifest.txt -C build aqi
if errorlevel 1 (echo [build] JAR FAILED & popd & exit /b 1)
echo [build] OK: %CD%\aqi-mr.jar
"%JAVA_HOME%\bin\jar" tf aqi-mr.jar | "%SystemRoot%\System32\find.exe" /c ".class"
popd
endlocal
