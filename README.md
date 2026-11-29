# Air Quality Trend Analysis of Indian Cities: Big Data Case Study

CPCB hourly air-quality data (Kaggle `rohanrao/air-quality-data-in-india`, 2.59 million station-hours, 2015 to 2020, 26 cities) is analysed with three engines:

- **Hadoop MapReduce** (Java, compulsory)
- **Apache Pig**
- **Apache Spark** (PySpark)

All three run on a single-node cluster on this Windows laptop.

## Stack (installed under `C:\bigdata`)

| Component | Version | Notes |
|---|---|---|
| Hadoop (HDFS + YARN) | 3.2.2 | pseudo-distributed, `hdfs://localhost:9000` |
| Apache Pig | 0.17.0 | MapReduce mode on YARN |
| Apache Spark | 3.5.2 | PySpark with Python 3.11, `local[*]` |
| Java | JDK 8 (Temurin) | used by all three |

## Folder layout

```
data/raw/            the Kaggle CSV files          data/DATASET.md   measured facts about them
hadoop/src/aqi/...   Java MapReduce source          hadoop/aqi-mr.jar  built jar
pig/*.pig            Pig Latin scripts              pig/params.txt     HDFS paths
spark/aqi_spark.py   PySpark analysis
tools/               compare_results.py (cross-check), benchmark.py (engine timings)
dashboard/           build_dashboard.py  ->  aqi_dashboard.html (offline)
report/              make_charts.py -> charts/*.png, AQI_Case_Study_Report.docx
scripts/             numbered .cmd scripts (below)
results/{mr,pig,spark}/*.csv   every result table
logs/                daemon and job logs (created at run time, not in git)
```

## Cloning this repository

- `data/raw/station_hour.csv` (220 MB) and `data/raw/city_hour.csv` (66 MB) are stored with **Git LFS**. Install Git LFS before cloning (`git lfs install`), or run `git lfs pull` after cloning, otherwise the two files are small pointer files. The data can also be downloaded from Kaggle (`rohanrao/air-quality-data-in-india`, CC0).
- `report/node_modules` is not committed: run `npm install` inside `report/` before `scripts\08_build_report.cmd`.
- `hadoop/build/` is not committed: `scripts\03_build_mr.cmd` recreates it (the built `hadoop/aqi-mr.jar` is committed).
- `results/`, `dashboard/aqi_dashboard.html` and `report/AQI_Case_Study_Report.docx/.pdf` are committed, so the outputs can be viewed without running the cluster.

## How to run

Open a **Command Prompt** in this folder and run the scripts below in order:

```
scripts\01_start_cluster.cmd      start HDFS + YARN + JobHistory (asks for Administrator once)
scripts\02_load_hdfs.cmd          put the CSVs into HDFS (64 MB blocks -> 4 splits)
scripts\03_build_mr.cmd           javac + jar -> hadoop\aqi-mr.jar
scripts\04_run_mapreduce.cmd      5 MapReduce jobs on YARN          -> results\mr
scripts\05_run_pig.cmd            4 Pig scripts (MapReduce mode)    -> results\pig
scripts\06_run_spark.cmd          PySpark analysis                  -> results\spark
scripts\07_compare_dashboard.cmd  cross-check engines, build dashboard + report charts
scripts\08_build_report.cmd       build the .docx report and export a PDF (uses Word)
scripts\99_stop_cluster.cmd       stop everything
```

`scripts\run_all.cmd` runs steps 02 to 08 in one go. `python -I tools\benchmark.py . 2` times the same query on the three engines and writes `results\timings.csv`.

To re-run part of the pipeline, pass a name:

- `04_run_mapreduce.cmd trend` runs the chain cityhour → yearly → topn.
- `04_run_mapreduce.cmd monthly` runs one job.
- `05_run_pig.cmd 02_lockdown` runs one Pig script.

Keep at least 20 GB free on C:. YARN marks the node UNHEALTHY above 98.5% disk use, and jobs then hang in ACCEPTED.

Fallbacks if YARN is not available:

- `04_run_mapreduce.cmd all local` runs MapReduce with the LocalJobRunner.
- `05_run_pig.cmd all local` runs Pig in local mode.

Web UIs:

| Service | URL |
|---|---|
| HDFS | http://localhost:9870 |
| YARN | http://localhost:8088 |
| Job history | http://localhost:19888 |
| Spark (only while a Spark job is running) | http://localhost:4040 |

## What each engine computes

| Question | Engine | Output |
|---|---|---|
| Q0 Data quality (missing % per column, bad rows) | MapReduce `profile` (+ Counters, in-mapper combining) | results/mr/profile.csv |
| Stage 1: city-hour means (CPCB method) | MapReduce `cityhour` (map-side join, combiner, custom Writable, 2 reducers) | HDFS /aqi/output/mr/cityhour |
| Q1 City × year averages (trend) | MapReduce `yearly` (chained on cityhour) | results/mr/yearly.csv |
| Q2 City × month seasonality | MapReduce `monthly` (chained on cityhour) | results/mr/monthly.csv |
| Q3 Station-hours per AQI category | MapReduce `bucket` | results/mr/bucket.csv |
| Q4 Top-5 cities per year (at least 50% coverage) | MapReduce `topn` (chained on yearly) | results/mr/topn.csv |
| Q5 Daily (hour-of-day) cycle | Pig `01_diurnal` | results/pig/diurnal.csv |
| Q6 COVID-19 lockdown vs 2019 | Pig `02_lockdown`; Spark matched-station version | results/pig/lockdown.csv, results/spark/lockdown_matched.csv |
| Q7 Hotspot stations | Pig `03_top_stations` | results/pig/top_stations.csv |
| Q8 Year-on-year change and rank | Spark (window functions `lag`, `dense_rank`) | results/spark/city_year.csv |
| Q9 IMD seasons | Spark | results/spark/season.csv |
| Q10 Weekday vs weekend | Spark | results/spark/weekday_weekend.csv |
| Q11 Very Poor or Severe days | Spark SQL | results/spark/severe_days.csv |
| Q12 Diwali effect | Spark | results/spark/diwali_*.csv |
| Q13 Pollutant correlation | Spark | results/spark/correlation.csv |
| Cross-check | MapReduce = Pig = Spark = pandas on Q1 | results/validation_report.csv |
