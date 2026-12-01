# Demo runbook (about 12 minutes)

Everything below was rehearsed on this laptop. Use a normal **Command Prompt** (cmd.exe), not PowerShell, opened in `C:\Users\Harsh\Desktop\BD`.

> **Why our scripts and not `start-yarn.cmd`?** On this PC the word `yarn` resolves to Node's yarnpkg (`AppData\Roaming\npm\yarn.cmd`), which comes earlier in PATH than Hadoop's `yarn.cmd`. Our `scripts\env.cmd` puts Hadoop first.
>
> YARN must also run as Administrator: on Windows the NodeManager needs the symlink privilege to launch containers. `01_start_cluster.cmd` asks for elevation by itself.

## 0. Before the examiner arrives (10 min early)

**Make sure drive C: has at least 20 GB free.** When the disk is more than 98.5% full (about 7 GB free on this laptop), YARN marks the node UNHEALTHY and every MapReduce or Pig job hangs in ACCEPTED. The start script prints the free space and warns below 15 GB. To check: `yarn node -list -all` must show the node as RUNNING, not UNHEALTHY.

```
cd C:\Users\Harsh\Desktop\BD
call scripts\env.cmd
scripts\01_start_cluster.cmd
```

`call scripts\env.cmd` makes `hdfs`, `yarn` and `pig` in this window point to the Hadoop tools (and JDK 8).

1. Click **Yes** on the UAC prompt.
2. Wait for `[cluster] READY`.
3. Open these browser tabs:
   - http://localhost:9870 (HDFS)
   - http://localhost:8088 (YARN)
   - `dashboard\aqi_dashboard.html`

The data is already in HDFS. If the HDFS file browser shows no `/aqi`, run `scripts\02_load_hdfs.cmd` (it takes about 20 seconds).

**Backup:** if anything fails live, every result is already saved in `results\`. The dashboard works offline.

## 1. Problem and data (1 min)

**Problem statement:** CPCB publishes millions of hourly air-quality readings. We use Hadoop, Pig and Spark to find:

- trends
- seasonal and daily patterns
- hotspots
- the effect of the lockdown and of Diwali

Show the data:

```
type data\DATASET.md
hdfs dfs -ls -R /aqi/raw
hdfs fsck /aqi/raw/station_hour/station_hour.csv -files -blocks
```

**Say:** 220 MB is stored as 4 HDFS blocks of 64 MB, so a MapReduce job gets 4 input splits and 4 parallel mappers. Show the same file in the HDFS UI: Utilities → Browse the file system → /aqi/raw/station_hour.

## 2. Hadoop MapReduce live (3 min)

```
scripts\04_run_mapreduce.cmd trend
```

This runs a 3-job chain in about 1.5 min: `cityhour` → `yearly` → `topn`. Switch to the YARN UI at http://localhost:8088 and show "AQI-2 City-hour averages" RUNNING with 4 map tasks and 2 reducers.

Points to explain:

- **Map-side join:** stations.csv is sent to every mapper through the Distributed Cache.
- **Stage 1 (cityhour):** a city's value for an hour is the mean of its reporting stations, which is how CPCB defines city values. CITY_HOURS = 707,875, exactly the row count of CPCB's city_hour.csv, so the chain rebuilds the official series.
- **Why two stages:** a naive mean of all station-hours gives Delhi a false 2017 peak (177.5 µg/m³ against 127.3), because new stations reported mostly in winter.
- **Custom Writable:** `StatsWritable` carries (sum, count) pairs, not averages, because an average of averages is wrong.
- **Combiner:** in cityhour, 2,589,083 map outputs become 954,044. In yearly, 707,875 become 206.
- **Counters:** RECORDS = 2,589,083, MALFORMED = 0, UNKNOWN_STATION = 0.
- **topn:** ranks only city-years with at least 50% PM2.5 coverage.

Then show the output:

```
type results\mr\yearly.csv
type results\mr\topn.csv
```

## 3. Pig live (2.5 min)

```
type pig\02_lockdown.pig
scripts\05_run_pig.cmd 02_lockdown
```

This takes about 2.5 min. Pig compiles the script into several MapReduce jobs, which you can see in YARN.

**Say:** a replicated join is Pig's map-side join; GROUP, then a JOIN of 2019 with 2020, then ORDER. Then show the result:

```
type results\pig\lockdown.csv
```

## 4. Spark live (2 min)

```
scripts\06_run_spark.cmd --hold
```

While it runs, open http://localhost:4040. Show:

- **Jobs:** the DAG.
- **Storage:** the cached joined DataFrame.
- **SQL:** the Spark SQL query plans.

**Say:** broadcast join, `.cache()` reused by about 15 analyses, window functions (`lag`, `dense_rank`), and Spark SQL for severe days.

Press any key in the console to finish (if you forget, the UI closes by itself after 15 minutes). Windows may then print "Failed to delete Spark temp dir"; this is a harmless Windows quirk.

## 5. Proof that the engines agree (1 min)

```
scripts\07_compare_dashboard.cmd
```

It prints PASS for these checks:

- MapReduce = Pig = Spark = pandas on every city-year average
- Pig = Spark on the lockdown table
- identical record counts

## 6. Findings (2 min)

Open `dashboard\aqi_dashboard.html` and walk through it from top to bottom. The key messages are in `report\AQI_Case_Study_Report.docx`, section "Results".

## Likely viva questions

| Question | Answer |
|---|---|
| Why a combiner? | It cuts shuffle traffic: in yearly, 707,875 city-hours become 206 records. It is safe because (sum, count) addition is associative and commutative. |
| Why the cityhour stage? | A city value must weight every hour equally. A naive mean of station-hours over-weights stations that report only in some months; Delhi 2017 would read 177.5 instead of CPCB's 127.3. Our result matches CPCB's city file to within 0.0002%. |
| Why 2 reducers in cityhour? | It shows hash partitioning: keys (City,Datetime) are split between 2 reduce tasks, giving 2 output files. The next job reads the whole directory. |
| Why not average in the combiner? | An average of averages is wrong when group sizes differ, so we carry sum and count. |
| Map-side vs reduce-side join? | stations.csv is 14 KB, so every mapper can hold it in memory. This avoids shuffling 2.59 M rows. Pig uses `USING 'replicated'` and Spark uses `broadcast()` for the same idea. |
| Why is Spark faster? | It keeps data in memory and runs one DAG, with no disk write between stages. MapReduce writes map output to disk and starts a JVM per task. |
| Why 4 mappers? | 220 MB ÷ 64 MB block size gives 4 input splits. |
| Why does Mumbai show almost no lockdown drop? | Mumbai had 1 station in 2019 and 10 in 2020, so the two city averages cover different places. The matched-station analysis in Spark (`lockdown_matched.csv`) compares like with like. For Mumbai only 1 station qualifies, so its PM2.5 result is inconclusive; its NO2 still fell sharply. |
| Why is Ahmedabad's AQI so high when its PM2.5 is moderate? | Its station's CO averages 22.0 mg/m³, while no other city averages more than 2.0 mg/m³. That is a sensor or unit fault, and CO is one of the AQI sub-indices. We flag it and rank cities on PM2.5 instead. |
| Is 2020 cleaner? | 2020 data covers only Jan to Jun, including the lockdown, so use the Jan-Jun like-for-like chart. |

## Shutdown

```
scripts\99_stop_cluster.cmd
```

## Screenshots in the report

All of them are captured from real runs on this laptop and saved in `report\screenshots\`. The report places them where they belong: dataset snapshots in Chapter 3, HDFS blocks in Chapter 4, MapReduce, Pig and Spark runs in Chapter 5, validation and dashboard in Chapter 6.

| File | Shows |
|---|---|
| `01.png` | `01_start_cluster.cmd` in an Administrator window: `jps` lists all five daemons |
| `02a.png`, `02b.png` | HDFS file browser: station_hour.csv with a 64 MB block size, and its block list (Blocks 0 to 3) |
| `03.png` | YARN: the MapReduce jobs AQI-1 to AQI-6 and Pig applications, all SUCCEEDED |
| `04a.png`, `04b.png` | JobHistory: the cityhour job (4 maps, 2 reduces) and its counters |
| `05.png` | Pig console after `05_run_pig.cmd 02_lockdown`: "Success!" and the job statistics |
| `06a.png`, `06b.png` | Spark UI: the Jobs tab (130 jobs) and the Storage tab (cached DataFrames) |
| `07.png` | `07_compare_dashboard.cmd`: OVERALL PASS |
| `08.png` | Dashboard, top section |
| `hdfs_raw.png`, `data_station_hour.png`, `data_stations.png` | HDFS: the /aqi/raw directory and the first rows of station_hour.csv and stations.csv (dataset snapshots) |

To replace one, save a new image with the same name and run `scripts\08_build_report.cmd`.

Run `jps` from an **Administrator** window. A normal window cannot see the elevated ResourceManager and NodeManager.
