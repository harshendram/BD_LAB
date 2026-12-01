# Air Quality Trend Analysis of Indian Cities

**Big Data case study:** Hadoop MapReduce (Java), Apache Pig and Apache Spark (PySpark) applied to CPCB's hourly air-quality data, 2015 to 2020.

The data covers 2,589,083 hourly readings (220 MB) from 110 monitoring stations in 26 Indian cities. The pipeline loads the data into HDFS and processes it with all three engines, which cross-check each other. It then presents the findings in a written report and an interactive dashboard. Everything runs on a single-node (pseudo-distributed) Hadoop cluster on a Windows laptop.

| Deliverable | File |
|---|---|
| Case study report | [`report/AQI_Case_Study_Report.pdf`](report/AQI_Case_Study_Report.pdf) · [`.docx`](report/AQI_Case_Study_Report.docx) |
| Interactive dashboard (offline, light/dark) | [`dashboard/aqi_dashboard.html`](dashboard/aqi_dashboard.html). Download it and open it in a browser; GitHub shows only its source |
| Live demo script and viva answers | [`DEMO_RUNBOOK.md`](DEMO_RUNBOOK.md) |
| Every result table | [`results/`](results) (`mr/`, `pig/`, `spark/`) |

---

## Problem statement

India has many of the world's most polluted cities. The Central Pollution Control Board (CPCB) runs continuous monitoring stations that report pollutant levels every hour. That adds up to millions of rows, far more than can be analysed by hand or in a spreadsheet.

This project builds a big-data pipeline (HDFS + MapReduce + Pig + Spark) that answers six questions:

1. How has pollution in each city changed from 2015 to 2020, and which cities are worst each year?
2. How does it vary by month, season and hour of the day?
3. How often is the air unhealthy, and which stations are the worst hotspots?
4. What did the 2020 COVID-19 lockdown and Diwali do to PM2.5 and NO2?
5. Is the data reliable: how much is missing, and are there faulty sensors?
6. Do three different engines give the same answer, and how fast is each?

## Key findings

| | Finding |
|---|---|
| Trend | **Delhi ranked most polluted in 4 of 6 years.** Delhi and Lucknow were in the Top-5 every year. Delhi's annual PM2.5 peaked at **139.1 µg/m³ in 2016**, 3.5 times India's annual standard of 40 µg/m³. |
| Seasons | Averaged over cities, **December is the worst month (95.9 µg/m³)** and **August the cleanest (29.6 µg/m³)**. |
| Exposure | **32.8%** of all station-hours with an AQI value were *Poor*, *Very Poor* or *Severe*. |
| Hotspot | The worst station is **Anand Vihar, Delhi**, with a mean PM2.5 of 154.8 µg/m³. |
| Lockdown | 25 Mar to 31 May 2020 vs the same window in 2019: **PM2.5 fell in 19 of 19 cities**. Delhi PM2.5 fell 44% and NO2 fell 55%. Using only stations that reported in both years, Delhi PM2.5 fell 43%. |
| Diwali | Diwali raised daily PM2.5 above the pre-festival baseline in **57 of 62 city-years**. |
| Weekend | NO2 is lower at weekends in **20 of 23 cities** (traffic signal). |
| Data quality | Up to 80% of values are missing for some pollutants. Ahmedabad's CO averages 22.0 mg/m³ while no other city exceeds 2.0 mg/m³ (a sensor or unit fault), so its AQI is flagged and cities are ranked on PM2.5. |

<p align="center"><img src="report/charts/02_trend_annual.png" width="720" alt="Annual mean PM2.5 by city, 2015-2020"></p>
<p align="center"><img src="report/charts/08_lockdown.png" width="720" alt="Change in PM2.5 and NO2 during the 2020 lockdown vs 2019"></p>

## Architecture

<p align="center"><img src="report/charts/01_architecture.png" width="760" alt="Pipeline architecture: CSV to HDFS to MapReduce, Pig and Spark, then results, dashboard and report"></p>

1. **Load:** the raw CSVs go into HDFS with a 64 MB block size. The 220 MB `station_hour.csv` becomes 4 blocks, so 4 map tasks.
2. **Process:** MapReduce, Pig and Spark each read from HDFS and write results back to HDFS. The results are also copied to `results/`.
3. **Validate:** `tools/compare_results.py` checks that MapReduce = Pig = Spark = pandas.
4. **Present:** `dashboard/build_dashboard.py` and `report/make_charts.py` produce the dashboard and charts. `report/build_report.js` produces the report.

## What each engine computes

| Question | Engine | Output |
|---|---|---|
| Q0 Data quality (missing % per column, bad rows) | MapReduce `profile` (Counters, in-mapper combining) | `results/mr/profile.csv` |
| Stage 1: city-hour means (CPCB method) | MapReduce `cityhour` (map-side join, combiner, custom Writable, 2 reducers) | HDFS `/aqi/output/mr/cityhour` |
| Q1 City × year averages (trend) | MapReduce `yearly` (chained on cityhour) | `results/mr/yearly.csv` |
| Q2 City × month seasonality | MapReduce `monthly` (chained on cityhour) | `results/mr/monthly.csv` |
| Q3 Station-hours per AQI category | MapReduce `bucket` | `results/mr/bucket.csv` |
| Q4 Top-5 cities per year (≥ 50% coverage) | MapReduce `topn` (chained on yearly) | `results/mr/topn.csv` |
| Q5 Daily (hour-of-day) cycle | Pig `01_diurnal` | `results/pig/diurnal.csv` |
| Q6 COVID-19 lockdown vs 2019 | Pig `02_lockdown`; Spark matched-station version | `results/pig/lockdown.csv`, `results/spark/lockdown_matched.csv` |
| Q7 Hotspot stations | Pig `03_top_stations` | `results/pig/top_stations.csv` |
| Q8 Year-on-year change and rank | Spark (window functions `lag`, `dense_rank`) | `results/spark/city_year.csv` |
| Q9 IMD seasons | Spark | `results/spark/season.csv` |
| Q10 Weekday vs weekend | Spark | `results/spark/weekday_weekend.csv` |
| Q11 Very Poor / Severe days | Spark SQL | `results/spark/severe_days.csv` |
| Q12 Diwali effect | Spark | `results/spark/diwali_*.csv` |
| Q13 Pollutant correlation | Spark | `results/spark/correlation.csv` |
| Cross-check | MapReduce = Pig = Spark = pandas, and our values vs CPCB's `city_hour.csv` | `results/validation_report.csv`, `results/spark/validation_city_hour.csv` |

**Big-data techniques used**

- **MapReduce:** new `mapreduce` API with `ToolRunner`; map-side join through the Distributed Cache; a custom `Writable` that carries (sum, count) pairs; a combiner; custom Counters; in-mapper combining; job chaining (cityhour → yearly → topn); hash partitioning across 2 reducers.
- **Pig:** replicated (map-side) join; `CSVExcelStorage` for quoted CSV; nested `FOREACH`; parameter files.
- **Spark:** broadcast join; a cached DataFrame reused by about 15 analyses; window functions; Spark SQL temp views; `corr`.

## Method notes

These are the decisions that make the numbers correct.

- **City values use CPCB's two-stage definition.** A city's value for an hour is the mean of its reporting stations. The yearly or monthly value is the mean of those city-hours. A naive mean over all station-hours gives Delhi a false 2017 peak (177.5 vs 127.3 µg/m³), because new stations reported mostly in winter.
- **Coverage rule:** a city-year is ranked only if PM2.5 covers at least 50% of the year's hours.
- **Like-for-like lockdown check:** the lockdown is also compared using only stations that reported in both 2019 and 2020. Mumbai grew from 1 to 10 stations, so its city averages are not comparable across the two years.
- **Faulty data is flagged, not hidden:** Ahmedabad's CO is marked with an asterisk, and the weekend chart needs at least 4,380 NO2 city-hours (half a year) per city.

## Validation and performance

- **Cross-check: PASS.** MapReduce, Pig, Spark and an independent pandas computation agree to within 0.01 on every City × Year value. All four count the same 2,589,083 records.
- **Against CPCB:** our City × Year PM2.5, built from raw station data, matches CPCB's own city series to within **0.0002%** across 96 city-years.
- **Benchmark:** the identical City × Year query, end to end including start-up, mean of 2 runs:

  | Engine | Seconds | How it runs |
  |---|---:|---|
  | Spark | 29.9 | one in-memory DAG on 16 local cores |
  | MapReduce | 56.8 | 2 chained jobs on YARN (4 maps + 2 reduces, then 2 maps + 1 reduce) |
  | Pig | 156.6 | compiled into a chain of MapReduce jobs |

## Dataset

Kaggle [`rohanrao/air-quality-data-in-india`](https://www.kaggle.com/datasets/rohanrao/air-quality-data-in-india) (version 12). The original source is the Central Pollution Control Board, and the licence is CC0 Public Domain. Measured facts about each file are in [`data/DATASET.md`](data/DATASET.md).

| File | Size | Rows | Use |
|---|---:|---:|---|
| `station_hour.csv` | 220 MB | 2,589,083 | **main input**: hourly readings from 110 stations |
| `stations.csv` | 14 KB | 230 | station → city lookup (map-side join) |
| `city_hour.csv` | 66 MB | 707,875 | CPCB's city series, used only for validation |
| `city_day.csv`, `station_day.csv` | 11 MB | | not used |

## Repository layout

```
data/raw/              Kaggle CSVs (the two large ones are stored with Git LFS)
data/DATASET.md        measured facts about the data
hadoop/src/aqi/...     Java MapReduce source (profile, cityhour, yearly, monthly, bucket, topn)
hadoop/aqi-mr.jar      built jar (Main-Class aqi.AqiDriver)
pig/*.pig              Pig Latin scripts + params.txt
spark/aqi_spark.py     PySpark analysis
tools/                 compare_results.py, benchmark.py, docx_to_pdf.ps1
dashboard/             build_dashboard.py -> aqi_dashboard.html
report/                make_charts.py -> charts/*.png, build_report.js -> AQI_Case_Study_Report.docx/.pdf
report/cover.json      title page, certificate and acknowledgement details (team, USNs, guide, course ISL74)
report/assets/         college logo used on the title page and certificate
report/screenshots/    dataset snapshots and execution screenshots used in Chapters 3, 4, 5 and 6
scripts/               numbered .cmd scripts that run the pipeline
results/               every result table (mr/, pig/, spark/), validation and timings
```

## Getting started

### Prerequisites

The scripts expect this stack under `C:\bigdata`:

| Component | Version | Notes |
|---|---|---|
| Hadoop (HDFS + YARN) | 3.2.2 | pseudo-distributed, `hdfs://localhost:9000`, with `winutils.exe` and `hadoop.dll` |
| Apache Pig | 0.17.0 | MapReduce mode on YARN; `piggybank.jar` in `lib/` |
| Apache Spark | 3.5.2 | PySpark, `local[*]` |
| Java | JDK 8 | `C:\bigdata\jdk8`; used by all three |
| Python | 3.11 | `pandas`, `plotly`, `matplotlib` |
| Node.js | LTS | builds the report (`npm install` in `report/`) |
| Microsoft Word | any recent | only for the PDF export of the report |

All paths are set in [`scripts/env.cmd`](scripts/env.cmd). If anything is installed elsewhere, edit that one file. That includes `PY311`, the path to `python.exe`.

### Clone

```
git lfs install
git clone https://github.com/harshendram/BD_LAB.git
cd BD_LAB\report && npm install && cd ..
```

Without Git LFS, `data/raw/station_hour.csv` and `city_hour.csv` arrive as small pointer files. In that case run `git lfs pull`, or download the data from Kaggle into `data/raw/`.

### Run

Open a **Command Prompt** (cmd.exe, not PowerShell) in the project folder:

```
call scripts\env.cmd
scripts\01_start_cluster.cmd      start HDFS + YARN + JobHistory (asks for Administrator once)
scripts\02_load_hdfs.cmd          put the CSVs into HDFS (64 MB blocks -> 4 splits)
scripts\03_build_mr.cmd           javac + jar -> hadoop\aqi-mr.jar
scripts\04_run_mapreduce.cmd      6 MapReduce jobs on YARN          -> results\mr
scripts\05_run_pig.cmd            4 Pig scripts (MapReduce mode)    -> results\pig
scripts\06_run_spark.cmd          PySpark analysis                  -> results\spark
scripts\07_compare_dashboard.cmd  cross-check engines, build dashboard + report charts
scripts\08_build_report.cmd       build the .docx report and export a PDF (uses Word)
scripts\09_serve_dashboard.cmd    serve the dashboard and report on http://localhost:8000
scripts\demo_setup.cmd            one-click demo: cluster, browser tabs, and 3 demo windows that run every step
scripts\99_stop_cluster.cmd       stop everything (also closes the dashboard web server)
```

`scripts\run_all.cmd` runs steps 02 to 08 in one go, in about 17 minutes. `python -I tools\benchmark.py . 2` times the same query on the three engines and writes `results\timings.csv`.

To re-run only part of the pipeline:

- `04_run_mapreduce.cmd trend` runs the chain cityhour → yearly → topn.
- `04_run_mapreduce.cmd monthly` runs one job.
- `05_run_pig.cmd 02_lockdown` runs one Pig script.
- `06_run_spark.cmd --hold` keeps the Spark UI open for the demo until you press any key (at most 15 minutes).
- `04_run_mapreduce.cmd all local` and `05_run_pig.cmd all local` run without YARN, as a fallback.

| Web UI | URL |
|---|---|
| HDFS NameNode | http://localhost:9870 |
| YARN ResourceManager | http://localhost:8088 |
| MapReduce JobHistory | http://localhost:19888 |
| Spark (only while a Spark job runs) | http://localhost:4040 |
| Dashboard (after `09_serve_dashboard.cmd`) | http://localhost:8000/dashboard/aqi_dashboard.html |

### Troubleshooting (Windows)

| Symptom | Cause and fix |
|---|---|
| `yarn` starts Node's package manager | npm's `yarn.cmd` comes earlier in PATH. Run `call scripts\env.cmd` first, which puts Hadoop first. |
| YARN containers fail with empty logs | The NodeManager needs the symlink privilege. `01_start_cluster.cmd` runs it as Administrator. |
| Jobs stay in ACCEPTED forever | The disk is more than 98.5% full, so YARN marks the node UNHEALTHY. Keep at least 20 GB free on C:. |
| A `.cmd` script exits silently | The file has LF line endings, or a `.cmd` was called without `call`. `.gitattributes` keeps every `.cmd` as CRLF. |
| Pig `ERROR 1200: Invalid Scheme` | Register jars with a `file:///C:/...` URI, as `pig/params.txt` does. |

## Limitations

- **Single node:** absolute run times are not representative of a real multi-node cluster.
- **Changing station networks:** early years cover fewer locations.
- **Partial 2020:** the data covers January to June only.
- **No meteorology:** the dataset has no weather data, so causes are inferred, not proven.

The report discusses these, and future work, in Section 10.
