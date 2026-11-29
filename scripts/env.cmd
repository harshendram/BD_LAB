@echo off
rem Common environment for every script (all tools use the same JDK 8).
set JAVA_HOME=C:\bigdata\jdk8
set HADOOP_HOME=C:\bigdata\hadoop-3.2.2
set HADOOP_CONF_DIR=%HADOOP_HOME%\etc\hadoop
set SPARK_HOME=C:\bigdata\spark-3.5.2
set PIG_HOME=C:\bigdata\pig-0.17.0
set PY311=C:\Users\Harsh\AppData\Local\Programs\Python\Python311\python.exe
for %%i in ("%~dp0..") do set PROJECT=%%~fi
set PATH=%JAVA_HOME%\bin;%HADOOP_HOME%\bin;%HADOOP_HOME%\sbin;%SPARK_HOME%\bin;%PIG_HOME%\bin;%PATH%
set HDFS_URI=hdfs://localhost:9000
