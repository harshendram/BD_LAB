# Demo runbook and presenter guide (about 15 minutes)

Everything below was rehearsed on this laptop. Use a normal **Command Prompt** (cmd.exe), not PowerShell, opened in `C:\Users\Harsh\Desktop\BD`.

Every demo below has the same four parts:

- **Run:** the command to type.
- **Show:** the window or browser tab to point at.
- **Say:** the lines to speak.
- **If it fails:** the backup.

All results are already saved in `results\`, and the dashboard and report work without the cluster. A failure during the demo never leaves you with nothing to show.

| Part | What | Time | Suggested presenter |
|---|---|---|---|
| 0 | Setup, before the examiner arrives | 10 min early | anyone |
| 1 | Problem, dataset and HDFS | 3 min | Presenter 1 |
| 2 | Hadoop MapReduce, live | 4 min | Presenter 2 |
| 3 | Apache Pig, live | 3 min | Presenter 3 |
| 4 | Apache Spark, live | 3 min | Presenter 3 |
| 5 | Cross-validation | 1 min | Presenter 4 |
| 6 | Dashboard (frontend) | 3 min | Presenter 4 |
| 7 | Report and wrap-up | 1 min | Presenter 4 |

## One-click setup (recommended)

Double-click `scripts\demo_setup.cmd`, or run it in a Command Prompt. It does four things:

1. **Starts the cluster** if it is not running. Click **Yes** on the Administrator prompt. A window titled "AQI cluster status" shows the `jps` list and stays open.
2. **Opens the browser tabs:**
   - HDFS, already at `/aqi/raw/station_hour`
   - YARN
   - JobHistory
   - Dashboard
   - Report
3. **Starts the dashboard web server.**
4. **Opens the three demo windows, one after another.** Each window runs all its commands by itself and keeps the output, so you can scroll through it and show it.

   | Window | Contents | Text colour | Steps | Time |
   |---|---|---|---|---|
   | DEMO 1 | HDFS and MapReduce | aqua | 7 | about 2 min |
   | DEMO 2 | Pig | yellow | 4 | about 3.5 min |
   | DEMO 3 | Spark and cross-validation | green | 5 | about 2 min |

   DEMO 1 opens DEMO 2 when it finishes, and DEMO 2 opens DEMO 3. Running them one at a time means MapReduce, Pig and Spark never compete for memory.

   The last step of DEMO 3 is the Spark run. When it prints `Spark UI is live`, everything is ready, and http://localhost:4040 stays open for up to 4 hours. Press any key in the DEMO 3 window to close it.

**Presenting from the windows:**

- Every step in a window shows three things:
  - **SAY:** what to say.
  - **SHOW:** what to point at in the browser, if anything.
  - **RUN:** the command, followed by its real output.
- Scroll up and down with the mouse wheel to show each step.
- Present in this order:
  1. DEMO 1 window
  2. DEMO 2 window
  3. DEMO 3 window
  4. The Spark UI at http://localhost:4040
  5. Dashboard tab (press F5)
  6. Report tab
- Do not click inside a demo window while a step runs, because Windows pauses it. If its title starts with "Select", press Esc.
- To run a demo live, one step per key press, start the window without `auto`, for example `scripts\demo_1_mapreduce.cmd`.

The sections below describe the same steps by hand, as a reference and a backup.

> **Why our scripts and not `start-yarn.cmd`?** On this PC the word `yarn` resolves to Node's yarnpkg (`AppData\Roaming\npm\yarn.cmd`), which comes earlier in PATH than Hadoop's `yarn.cmd`. Our `scripts\env.cmd` puts Hadoop first.
>
> YARN must also run as Administrator: on Windows the NodeManager needs the symlink privilege to launch containers. `01_start_cluster.cmd` asks for elevation by itself.

---

## 0. Setup (10 minutes before)

1. **Check the disk:** C: needs at least 20 GB free. When the disk is more than 98.5% full, YARN marks the node UNHEALTHY and every job hangs in ACCEPTED.
2. **Close heavy apps** such as extra browser tabs, IDEs and games. Spark needs about 6 GB of RAM.
3. **Start the cluster:**

   ```
   cd C:\Users\Harsh\Desktop\BD
   call scripts\env.cmd
   scripts\01_start_cluster.cmd
   ```

   - Click **Yes** on the UAC prompt.
   - A new **Administrator** window opens. Wait for the `jps` list and `[cluster] READY`. Keep this window open, because it is your proof that all five daemons are running.
   - `call scripts\env.cmd` makes `hdfs`, `yarn` and `pig` point to the Hadoop tools and JDK 8.
4. **Start the dashboard web server:**

   ```
   scripts\09_serve_dashboard.cmd
   ```

   It starts a small web server in a minimised window titled "AQI web server" and opens http://localhost:8000/dashboard/aqi_dashboard.html.
5. **Open these browser tabs, in this order:**

   | Tab | URL |
   |---|---|
   | HDFS NameNode | http://localhost:9870 |
   | YARN ResourceManager | http://localhost:8088 |
   | MapReduce JobHistory | http://localhost:19888 |
   | Dashboard | http://localhost:8000/dashboard/aqi_dashboard.html |
   | Report | http://localhost:8000/report/AQI_Case_Study_Report.pdf |

6. **Quick health check:** `yarn node -list` must show the node as RUNNING. If the HDFS file browser shows no `/aqi`, run `scripts\02_load_hdfs.cmd`, which takes about 20 seconds.

---

## 1. Problem, dataset and HDFS (3 min)

**Say:** "India's Central Pollution Control Board publishes hourly air-quality readings from its monitoring stations. Our dataset has 2,589,083 hourly records from 110 stations in 26 cities, 2015 to 2020, about 220 MB. We store it in HDFS and analyse it with MapReduce, Pig and Spark. We look for trends, seasonal and daily patterns, hotspots, and the effect of the lockdown and of Diwali."

**Run:**

```
hdfs dfs -ls -R /aqi/raw
hdfs fsck /aqi/raw/station_hour/station_hour.csv -files -blocks
```

**Show:** the fsck output.

- `219675434 bytes, replicated: replication=1, 4 block(s)`.
- Blocks 0 to 2 are `len=67108864` (64 MB each), and block 3 is the remaining 18 MB.
- `Status: HEALTHY`.

**Show in the browser (HDFS tab):**

1. Go to Utilities, then Browse the file system, then `/aqi/raw/station_hour`.
2. Click `station_hour.csv`. The dialog has a **Block 0 to 3** drop-down.
3. Click **Head the file** to show the first rows.

**Say:**

- "We uploaded the file with a 64 MB block size, so it is stored as 4 blocks. That gives MapReduce 4 input splits, and so 4 parallel map tasks."
- "Each row is one station for one hour. stations.csv maps every station to its city."

**If it fails:** the report, Chapter 3.3, has the same screenshots: Figures 2 to 5.

---

## 2. Hadoop MapReduce, live (4 min)

**Run:**

```
scripts\04_run_mapreduce.cmd trend
```

This runs a chain of 3 jobs in about 1.5 minutes:

1. `cityhour` (about 31 s)
2. `yearly` (about 23 s)
3. `topn` (about 18 s)

**Show while it runs (YARN tab):**

1. "AQI-2 City-hour averages" is RUNNING. Click it, then the ApplicationMaster link, to show 4 map tasks and 2 reduce tasks.
2. After it finishes, open the JobHistory tab and click the job, then **Counters**:
   - Combine input records: 2,589,083. Combine output records: 954,044.
   - The `aqi.common.AqiCounters` group: RECORDS = 2,589,083.

**Then run:**

```
type results\mr\topn.csv
```

Delhi is #1 in 2015, 2016, 2019 and 2020, Gurugram in 2017 and Lucknow in 2018.

**Say (pick 3 or 4 points):**

- **Map-side join:** "stations.csv is only 14 KB, so it goes to every mapper through the Distributed Cache. No shuffle is needed for the join."
- **Two stages:** "First a city's value for each hour is the mean of its stations. That is how CPCB defines city values. A naive mean gives Delhi a false 2017 peak, 177.5 instead of 127.3."
- **Custom Writable:** "StatsWritable carries sum and count, not averages, because an average of averages is wrong."
- **Combiner:** "It cut 2,589,083 map outputs to 954,044 before the shuffle."
- **Chaining:** "yearly reads cityhour's output, and topn reads yearly's. topn ranks only city-years with at least 50% PM2.5 coverage."
- **Counters:** "RECORDS 2,589,083, MALFORMED 0, UNKNOWN_STATION 0. CITY_HOURS is 707,875, exactly the size of CPCB's own city file."

**If it fails:**

- Use `type results\mr\topn.csv` anyway; it was precomputed.
- The report, Chapter 5.1, has Figures 8 to 11: jps, YARN, the job overview and the counters.
- If YARN is broken, `scripts\04_run_mapreduce.cmd trend local` runs the same chain without YARN.

---

## 3. Apache Pig, live (3 min)

**Run:**

```
type pig\02_lockdown.pig
scripts\05_run_pig.cmd 02_lockdown
```

It takes about 3 minutes. Explain the script while it runs.

**Show:**

- **In the script:**
  - `JOIN ... USING 'replicated'`, which is Pig's map-side join.
  - `FILTER` to the window 25 March to 31 May.
  - `GROUP` by city and hour, then by city and year.
  - The `JOIN` of 2019 with 2020.
- **In the YARN tab:** the `PigLatin:AQI-Pig Q6 lockdown impact` jobs appear one after another.
- **At the end, in the console:** `Success!` and the job stats table. Pig turned the script into **6 MapReduce jobs**.

**Then run:**

```
type results\pig\lockdown.csv
```

**Say:** "During the 2020 lockdown PM2.5 fell in all 19 cities compared with the same weeks of 2019. Delhi's PM2.5 fell 44% and NO2 fell 55%. NO2 comes mainly from traffic, so it fell more."

**If it fails:** show `results\pig\lockdown.csv` and Figure 12 in the report.

---

## 4. Apache Spark, live (3 min)

**Run:**

```
scripts\06_run_spark.cmd --hold
```

The analyses take about 75 seconds. Then the console prints `Spark UI is live at http://localhost:4040`.

**Show at http://localhost:4040:**

- **Jobs:** about 130 completed jobs. Click one to show its DAG.
- **Storage:** 2 cached DataFrames, 100% cached in memory: the joined data (about 196 MiB) and the city-hours.
- **SQL / DataFrame:** the query plans. Point at `BroadcastHashJoin`.

**Say:**

- "Spark joins stations with `broadcast()`, the same idea as the Distributed Cache."
- "It caches the joined data once, and about 15 analyses reuse it."
- "It uses window functions, `lag` for year-on-year change and `dense_rank` for rankings, and a Spark SQL query on a temporary view for severe days."

**Finish:** press any key in the console. If you forget, it closes by itself after 15 minutes. Windows may then print "Failed to delete Spark temp dir"; this is harmless.

**Then run:**

```
type results\spark\severe_days.csv | findstr Delhi
```

Delhi had 97 days with a daily AQI above 300 in 2019.

**If it fails:** show Figures 13 and 14 in the report (Spark Jobs and Storage tabs) and `results\spark\`.

---

## 5. Cross-validation (1 min)

**Run:**

```
scripts\07_compare_dashboard.cmd
```

It takes under a minute. It also rebuilds the dashboard and the charts.

**Show:** the PASS lines and the last line, `OVERALL: PASS - all engines agree`.

**Say:**

- "MapReduce, Pig, Spark and an independent pandas calculation agree on every city-year value, and all four count 2,589,083 records."
- "Our city values also match CPCB's own city file to within 0.0002%."

**If it fails:** show Figure 21 in the report.

---

## 6. Dashboard, the frontend (3 min)

**Show:** the Dashboard tab, http://localhost:8000/dashboard/aqi_dashboard.html. Press F5 first, because step 5 rebuilt it.

Walk from top to bottom, one sentence per section:

| Section | Point at | Say |
|---|---|---|
| Headline tiles | 2,589,083 records, 110 stations, 26 cities, 33% Poor or worse, −44% Delhi lockdown, PASS | "The whole study in one row." |
| 1 · Long-term trend | Annual PM2.5 chart, Top-5 table | "Delhi peaked at 139.1 µg/m³ in 2016, 3.5 times the national standard of 40. 2020 has only January to June, so the right-hand chart compares January to June of every year." |
| 2 · Seasons and the daily cycle | Heatmap, daily-cycle charts | "December is the worst month and August the cleanest. PM2.5 is highest at night, and NO2 shows rush-hour peaks." |
| 3 · How often is the air unhealthy? | AQI categories, severe days, hotspots | "A third of station-hours were Poor or worse. The worst station is Anand Vihar, Delhi." |
| 4 · Events | Lockdown bars, Diwali chart | "PM2.5 fell in every city during the lockdown. Diwali raised PM2.5 in 57 of 62 city-years." |
| 5 · Pollutant relationships and data quality | Correlation, missing data | "NO and NOx move together. Xylene is missing 80% of the time, so we handle missing values explicitly." |
| 6 · Engines compared | Benchmark bars | "On the same query Spark took 29.9 s, MapReduce 56.8 s and Pig 156.6 s." |

Also show:

- **Table view** under any chart: the exact numbers.
- The **Dark theme** button.
- Hovering on a chart for tooltips.

**If the web server is not running:** double-click `dashboard\aqi_dashboard.html`. It also works directly from the file.

---

## 7. Report and wrap-up (1 min)

**Show:** the Report tab, http://localhost:8000/report/AQI_Case_Study_Report.pdf. Scroll through:

- the title page, certificate and acknowledgement;
- Chapters 1 to 6, Conclusion and References;
- the dataset snapshots in Chapter 3 and the execution screenshots in Chapter 5.

**Say (closing):** "We built a complete Hadoop pipeline on 2.6 million real records. Three engines gave identical answers that match CPCB's official figures. The data shows that the Indo-Gangetic Plain is the most polluted region, and that season dominates. The lockdown cut NO2 sharply. Diwali raises PM2.5 almost every year."

---

## If something goes wrong

| Problem | What to do |
|---|---|
| The UAC prompt never appeared, so YARN is not running | Run `scripts\01_start_cluster.cmd` again and click **Yes** |
| Jobs stay in ACCEPTED | The disk is too full. Run `yarn node -list -all`; if it says UNHEALTHY, free space on C: |
| `yarn` starts Node's package manager | Run `call scripts\env.cmd` in that window first |
| Spark fails or is very slow | Close other apps, because Spark needs 6 GB of RAM. Otherwise show the report screenshots |
| `09_serve_dashboard.cmd` says port 8000 is in use | The server is probably already running, so just open the URL. If not, close the "AQI web server" window and run it again |
| Anything else during the demo | Everything is precomputed in `results\`. The dashboard and report work offline, and the report's Chapter 5 has screenshots of every run |

## Shutdown

```
scripts\99_stop_cluster.cmd
```

It asks for Administrator rights and stops all daemons and the "AQI web server" window.

---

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
| Why does Mumbai show almost no lockdown drop? | In the lockdown window Mumbai had 1 PM2.5 station in 2019 and 10 in 2020, so the two city averages cover different places. The matched-station analysis in Spark (`lockdown_matched.csv`) compares like with like. For Mumbai only 1 station qualifies, so its PM2.5 result is inconclusive; its NO2 still fell 53%. |
| Why is Ahmedabad's AQI so high when its PM2.5 is moderate? | Its station's CO averages 22.0 mg/m³, while no other city averages more than 2.0 mg/m³. That is a sensor or unit fault, and CO is one of the AQI sub-indices. We flag it and rank cities on PM2.5 instead. |
| Is 2020 cleaner? | 2020 data covers only Jan to Jun, including the lockdown, so use the Jan-Jun like-for-like chart. |
| Why is the cleanest city not Aizawl? | Aizawl has only 2,528 hours of AQI data (about 3.5 months). We count only cities with at least half a year of data, which makes Shillong and Coimbatore the cleanest. |

## Screenshots in the report

All of them are captured from real runs on this laptop and saved in `report\screenshots\`. The report places each one where it belongs:

- dataset snapshots in Chapter 3;
- HDFS blocks in Chapter 4;
- MapReduce, Pig and Spark runs in Chapter 5;
- validation and dashboard in Chapter 6.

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
