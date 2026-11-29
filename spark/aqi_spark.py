"""
PySpark analysis of CPCB hourly air-quality data (Kaggle: rohanrao/air-quality-data-in-india).

Input  (HDFS): <input>/station_hour/station_hour.csv, <input>/stations/stations.csv,
               <input>/city_hour/city_hour.csv (validation only)
Output (HDFS): <output>/<analysis>/part-*.csv      and a local copy in --local-results/<analysis>.csv

Usage:
  spark-submit --master local[*] --driver-memory 4g spark/aqi_spark.py
      --input hdfs://localhost:9000/aqi/raw --output hdfs://localhost:9000/aqi/output/spark
      --local-results results/spark  [--only yearly]
"""
import argparse
import csv
import os
import time

from pyspark.sql import SparkSession, Window
from pyspark.sql import functions as F
from pyspark.sql.types import DoubleType, StringType, StructField, StructType

# Clean column names (the CSV header has names such as "PM2.5" that are awkward in Spark).
NUMERIC = ["pm25", "pm10", "no", "no2", "nox", "nh3", "co", "so2", "o3",
           "benzene", "toluene", "xylene", "aqi"]
HOURLY_SCHEMA = StructType(
    [StructField("station_id", StringType()), StructField("datetime", StringType())]
    + [StructField(c, DoubleType()) for c in NUMERIC]
    + [StructField("aqi_bucket", StringType())]
)
CITY_HOUR_SCHEMA = StructType(
    [StructField("city", StringType()), StructField("datetime", StringType())]
    + [StructField(c, DoubleType()) for c in NUMERIC]
    + [StructField("aqi_bucket", StringType())]
)
STATIONS_SCHEMA = StructType([StructField(c, StringType()) for c in
                               ["station_id", "station_name", "city", "state", "status"]])
CORR_COLUMNS =["pm25", "pm10", "no", "no2", "nox", "nh3", "co", "so2", "o3", "aqi"]
DIWALI = {2015: "2015-11-11", 2016: "2016-10-30", 2017: "2017-10-19",
          2018: "2018-11-07", 2019: "2019-10-27"}
LOCKDOWN_FROM, LOCKDOWN_TO = "03-25", "05-31"      # 25 Mar - 31 May (national lockdown 2020)
MIN_COVERAGE = 0.5          # rank / plot a city-year only if PM2.5 exists for >= 50 % of its hours (as MR topn)

timings = []


def log(msg):
    print(f"[AQI-SPARK] {msg}", flush=True)


def fmt(v):
    if isinstance(v, float):
        return f"{v:.6f}"
    return "" if v is None else v


class Saver:
    """Collects a (small) result once, writes it to HDFS and to a local CSV, and times it."""

    def __init__(self, spark, hdfs_out, local_out):
        self.spark, self.hdfs_out, self.local_out = spark, hdfs_out, local_out
        if local_out:
            os.makedirs(local_out, exist_ok=True)

    def save(self, name, df, show=0):
        # Everything stays in the JVM: on Windows PySpark cannot fork, so anything that needs Python
        # workers (e.g. spark.createDataFrame(<python rows>)) starts one python.exe per task - slow.
        t0 = time.time()
        res = df.coalesce(1).persist()
        res.write.mode("overwrite").option("header", True).csv(f"{self.hdfs_out}/{name}")
        rows = res.collect()
        if self.local_out:
            with open(os.path.join(self.local_out, f"{name}.csv"), "w", newline="", encoding="utf-8") as fh:
                w = csv.writer(fh)
                w.writerow(df.columns)
                for r in rows:
                    w.writerow([fmt(v) for v in r])
        secs = time.time() - t0
        timings.append((name, round(secs, 2)))
        log(f"{name}: {len(rows)} rows  ({secs:.1f}s)")
        if show:
            res.show(show, truncate=False)
        res.unpersist()
        return rows


def local_df(spark, rows, schema):
    """Small literal table built inside the JVM (inline(array(struct...))) - no Python workers needed.
    schema: list of (name, spark_type_string)."""
    structs = [F.struct(*[F.lit(v).cast(t).alias(c) for (c, t), v in zip(schema, r)]) for r in rows]
    return spark.range(1).select(F.inline(F.array(*structs)))


def load(spark, base):
    hourly = (spark.read.option("header", True).schema(HOURLY_SCHEMA)
              .csv(f"{base}/station_hour"))
    # explicit schema: stations.csv starts with a UTF-8 BOM, so header names are not trusted
    stations = (spark.read.option("header", True).option("quote", '"').option("escape", '"')
                .schema(STATIONS_SCHEMA).csv(f"{base}/stations")
                .select("station_id", "station_name", "city", "state"))
    return hourly, stations


CACHE_COLUMNS = ["station_id", "city", "ts", "year", "month", "mmdd", "hour", "date", "is_weekend", "season",
                 "pm25", "pm10", "no", "no2", "nox", "nh3", "co", "so2", "o3", "aqi"]


def cache_report(spark):
    """Size of the cached joined DataFrame, read from the Spark storage status (shown in the log / demo)."""
    for info in spark.sparkContext._jsc.sc().getRDDStorageInfo():
        log(f"cache: {info.numCachedPartitions()}/{info.numPartitions()} partitions in memory, "
            f"{info.memSize() / 1e6:.0f} MB in memory, {info.diskSize() / 1e6:.0f} MB on disk")


def enrich(hourly, stations):
    """Broadcast (map-side) join + derived time columns."""
    month = F.substring("datetime", 6, 2).cast("int")
    return (hourly.join(F.broadcast(stations), "station_id", "inner")
            .withColumn("ts", F.to_timestamp("datetime", "yyyy-MM-dd HH:mm:ss"))
            .withColumn("year", F.substring("datetime", 1, 4).cast("int"))
            .withColumn("month", month)
            .withColumn("mmdd", F.substring("datetime", 6, 5))
            .withColumn("hour", F.substring("datetime", 12, 2).cast("int"))
            .withColumn("date", F.to_date("ts"))
            .withColumn("dow", F.dayofweek("ts"))                 # 1 = Sunday ... 7 = Saturday
            .withColumn("is_weekend", F.col("dow").isin(1, 7))
            .withColumn("season",
                        F.when(month.isin(1, 2), "Winter")
                        .when(month.isin(3, 4, 5), "Pre-monsoon")
                        .when(month.isin(6, 7, 8, 9), "Monsoon")
                        .otherwise("Post-monsoon")))


CITY_HOUR_KEYS = ["city", "ts", "year", "month", "mmdd", "date", "is_weekend", "season"]


def city_hours(df, keys=("city", "ts", "year", "month")):
    """Stage 1: one value per city per hour = mean over the stations reporting in that hour
    (CPCB's definition of a city value; robust to stations that report only part of a year).
    Extra keys (mmdd, date, season...) depend only on ts, so they do not change the groups."""
    return (df.groupBy(*keys)
            .agg(F.avg("pm25").alias("pm25"), F.avg("pm10").alias("pm10"),
                 F.avg("no2").alias("no2"), F.avg("co").alias("co"), F.avg("aqi").alias("aqi")))


def city_year(ch):
    """Stage 2: City x Year average of the city-hours (same as the MapReduce cityhour -> yearly chain)."""
    return (ch.groupBy("city", "year")
            .agg(F.avg("pm25").alias("avg_pm25"), F.avg("pm10").alias("avg_pm10"),
                 F.avg("no2").alias("avg_no2"), F.avg("aqi").alias("avg_aqi"),
                 F.count(F.lit(1)).alias("city_hours"), F.count("pm25").alias("pm25_hours")))


def run_only_yearly(spark, args):
    """Benchmark mode: the same query as the MapReduce cityhour -> yearly chain, nothing else."""
    t0 = time.time()
    hourly, stations = load(spark, args.input)
    cy = city_year(city_hours(enrich(hourly, stations))).orderBy("city", "year")
    cy.coalesce(1).write.mode("overwrite").option("header", True).csv(f"{args.output}/bench_city_year")
    log(f"BENCHMARK yearly finished in {time.time() - t0:.1f}s")


def run_all(spark, args):
    t_start = time.time()
    saver = Saver(spark, args.output, args.local_results)
    hourly, stations = load(spark, args.input)

    t0 = time.time()
    # keep only the columns the analyses use, so the cached data fits in memory
    df = enrich(hourly, stations).select(*CACHE_COLUMNS).cache()
    joined_rows = df.count()                     # materialises the cache
    timings.append(("load_join_cache", round(time.time() - t0, 2)))
    cache_report(spark)
    df.createOrReplaceTempView("aqi")

    # one pass over the raw file: row count + missing values per column
    miss = hourly.agg(F.count(F.lit(1)).alias("__rows"),
                      *[F.sum(F.col(c).isNull().cast("long")).alias(c) for c in NUMERIC + ["aqi_bucket"]]).first()
    raw_rows = miss["__rows"]
    log(f"raw rows={raw_rows:,}  joined rows={joined_rows:,}  (cached)")

    # ---------------- Q0 data quality ----------------
    b = df.agg(F.countDistinct("station_id").alias("stations"), F.countDistinct("city").alias("cities"),
               F.min("ts").alias("first_ts"), F.max("ts").alias("last_ts")).first()
    summary = local_df(spark,
        [("raw_rows", str(raw_rows)), ("joined_rows", str(joined_rows)),
         ("unknown_station_rows", str(raw_rows - joined_rows)),
         ("stations_with_data", str(b["stations"])), ("cities", str(b["cities"])),
         ("first_timestamp", str(b["first_ts"])), ("last_timestamp", str(b["last_ts"]))],
        [("metric", "string"), ("value", "string")])
    saver.save("dataset_summary", summary, show=10)

    missing = local_df(spark,
        [(c, raw_rows, int(miss[c]), 100.0 * miss[c] / raw_rows) for c in NUMERIC + ["aqi_bucket"]],
        [("column", "string"), ("total_rows", "long"), ("missing_rows", "long"), ("missing_pct", "double")])
    saver.save("missing_values", missing)

    coverage = (df.groupBy("city").agg(
        F.countDistinct("station_id").alias("stations"), F.count(F.lit(1)).alias("records"),
        F.min("date").cast("string").alias("first_date"), F.max("date").cast("string").alias("last_date"))
        .orderBy(F.desc("records")))
    saver.save("city_coverage", coverage)

    # ---------------- Q1 + Q8: city-year, YoY change (lag) and rank (dense_rank) ----------------
    # every city-level statistic below is computed from city-hours (CPCB definition)
    ch = city_hours(df, CITY_HOUR_KEYS).cache()  # ~0.7 M city-hours, reused below
    ch.createOrReplaceTempView("city_hours")
    pooled = (df.groupBy("city", "year")         # naive mean of all station-hours, kept for comparison
                .agg(F.avg("pm25").alias("pooled_station_hour_pm25")))
    cy = city_year(ch).join(pooled, ["city", "year"], "left")
    # coverage: share of the year's hours with a PM2.5 value (the year's hours = largest city_hours
    # of any city that year, so the half-year 2020 is judged against its own length)
    cy = (cy.withColumn("year_hours", F.max("city_hours").over(Window.partitionBy("year")))
            .withColumn("pm25_coverage_pct", F.col("pm25_hours") * 100.0 / F.col("year_hours")))
    covered = cy.filter(F.col("pm25_hours") >= MIN_COVERAGE * F.col("year_hours"))
    w_city = Window.partitionBy("city").orderBy("year")
    ranked = (covered
              .withColumn("prev_year", F.lag("year").over(w_city))
              .withColumn("prev_avg_pm25", F.lag("avg_pm25").over(w_city))
              .withColumn("yoy_pm25_pct",            # only between consecutive covered years
                          F.when(F.col("prev_year") == F.col("year") - 1,
                                 (F.col("avg_pm25") - F.col("prev_avg_pm25")) * 100.0 / F.col("prev_avg_pm25")))
              .withColumn("rank_in_year",
                          F.dense_rank().over(Window.partitionBy("year").orderBy(F.desc("avg_pm25"))))
              .select("city", "year", "yoy_pm25_pct", "rank_in_year"))
    cy = cy.join(ranked, ["city", "year"], "left").orderBy("city", "year")
    saver.save("city_year", cy)

    # monitoring-network growth: how many stations reported PM2.5 in each city-year
    net = (df.filter(F.col("pm25").isNotNull()).groupBy("city", "year")
             .agg(F.countDistinct("station_id").alias("stations_with_pm25"))
             .orderBy("city", "year"))
    saver.save("city_year_stations", net)

    # fair comparison for the partial year 2020 (data ends 1 Jul 2020): Jan-Jun of every year
    h1 = (ch.filter(F.col("month") <= 6).groupBy("city", "year")
            .agg(F.avg("pm25").alias("avg_pm25_jan_jun"), F.avg("no2").alias("avg_no2_jan_jun"),
                 F.avg("aqi").alias("avg_aqi_jan_jun"), F.count("pm25").alias("pm25_hours"),
                 F.count(F.lit(1)).alias("city_hours"))
            .orderBy("city", "year"))
    saver.save("city_year_jan_jun", h1)

    # ---------------- Q9 seasons ----------------
    season = (ch.groupBy("city", "season")
              .agg(F.avg("pm25").alias("avg_pm25"), F.avg("aqi").alias("avg_aqi"),
                   F.count("pm25").alias("pm25_hours"))
              .orderBy("city", "season"))
    saver.save("season", season)

    # ---------------- Q10 weekday vs weekend ----------------
    def wk(col, weekend):
        return F.avg(F.when(F.col("is_weekend") == weekend, F.col(col)))
    week = (ch.groupBy("city")
            .agg(wk("no2", False).alias("no2_weekday"), wk("no2", True).alias("no2_weekend"),
                 wk("co", False).alias("co_weekday"), wk("co", True).alias("co_weekend"),
                 wk("pm25", False).alias("pm25_weekday"), wk("pm25", True).alias("pm25_weekend"),
                 F.count("no2").alias("no2_hours"))
            .withColumn("no2_weekend_change_pct",
                        (F.col("no2_weekend") - F.col("no2_weekday")) * 100.0 / F.col("no2_weekday"))
            .withColumn("pm25_weekend_change_pct",
                        (F.col("pm25_weekend") - F.col("pm25_weekday")) * 100.0 / F.col("pm25_weekday"))
            .orderBy("city"))
    saver.save("weekday_weekend", week)

    # ---------------- Q11 Spark SQL: very poor / severe days ----------------
    severe = spark.sql("""
        WITH daily AS (
            SELECT city, year, date, AVG(aqi) AS daily_aqi
            FROM city_hours
            WHERE aqi IS NOT NULL
            GROUP BY city, year, date
        )
        SELECT city, year,
               COUNT(*)                                        AS days_with_aqi,
               SUM(CASE WHEN daily_aqi > 300 THEN 1 ELSE 0 END) AS very_poor_or_severe_days,
               SUM(CASE WHEN daily_aqi > 400 THEN 1 ELSE 0 END) AS severe_days,
               ROUND(100.0 * SUM(CASE WHEN daily_aqi > 300 THEN 1 ELSE 0 END) / COUNT(*), 2)
                                                               AS very_poor_or_severe_pct
        FROM daily
        GROUP BY city, year
        ORDER BY city, year
    """)
    saver.save("severe_days", severe)

    # ---------------- Q12 Diwali effect ----------------
    diwali = local_df(spark, list(DIWALI.items()), [("dyear", "int"), ("diwali", "string")]) \
        .withColumn("diwali_date", F.to_date("diwali"))
    daily_pm = (ch.filter(F.col("pm25").isNotNull())
                  .groupBy("city", "date").agg(F.avg("pm25").alias("avg_pm25"))
                  .withColumn("dyear", F.year("date")))
    around = (daily_pm.join(F.broadcast(diwali), "dyear")
              .withColumn("day_offset", F.datediff("date", "diwali_date"))
              .filter(F.col("day_offset").between(-7, 7))
              .select("city", F.col("dyear").alias("year"), "day_offset", "avg_pm25")
              .orderBy("city", "year", "day_offset"))
    saver.save("diwali_daily", around)
    diwali_sum = (around.groupBy("city", "year").agg(
                    F.avg(F.when(F.col("day_offset").between(-7, -3), F.col("avg_pm25"))).alias("baseline_pm25"),
                    F.max(F.when(F.col("day_offset").between(0, 1), F.col("avg_pm25"))).alias("peak_pm25"))
                  .filter(F.col("baseline_pm25").isNotNull() & F.col("peak_pm25").isNotNull())
                  .withColumn("increase_pct",
                              (F.col("peak_pm25") - F.col("baseline_pm25")) * 100.0 / F.col("baseline_pm25"))
                  .orderBy("city", "year"))
    saver.save("diwali_summary", diwali_sum)

    # ---------------- Q6 (confirmation of Pig) lockdown ----------------
    # city-level comparison (same two-stage method as Pig 02_lockdown.pig): hours = city-hours
    win = ch.filter(F.col("year").isin(2019, 2020) & F.col("mmdd").between(LOCKDOWN_FROM, LOCKDOWN_TO))
    win_st = df.filter(F.col("year").isin(2019, 2020) & F.col("mmdd").between(LOCKDOWN_FROM, LOCKDOWN_TO))
    st_count = (win_st.filter(F.col("pm25").isNotNull()).groupBy("city")
                .agg(F.countDistinct(F.when(F.col("year") == 2019, F.col("station_id"))).alias("pm25_stations_2019"),
                     F.countDistinct(F.when(F.col("year") == 2020, F.col("station_id"))).alias("pm25_stations_2020")))

    def yv(col, y):
        return F.avg(F.when(F.col("year") == y, F.col(col)))
    lock = (win.groupBy("city")
            .agg(yv("pm25", 2019).alias("pm25_2019"), yv("pm25", 2020).alias("pm25_2020"),
                 yv("no2", 2019).alias("no2_2019"), yv("no2", 2020).alias("no2_2020"),
                 yv("aqi", 2019).alias("aqi_2019"), yv("aqi", 2020).alias("aqi_2020"),
                 F.sum((F.col("year") == 2019).cast("int")).alias("hours_2019"),
                 F.sum((F.col("year") == 2020).cast("int")).alias("hours_2020"))
            .filter((F.col("hours_2019") > 0) & (F.col("hours_2020") > 0)))
    for p in ["pm25", "no2", "aqi"]:
        lock = lock.withColumn(f"{p}_change_pct",
                               (F.col(f"{p}_2020") - F.col(f"{p}_2019")) * 100.0 / F.col(f"{p}_2019"))
    lock = lock.join(st_count, "city", "left")
    saver.save("lockdown", lock.orderBy("pm25_change_pct"), show=30)

    # Robust version: matched stations only. A city's station network can grow between 2019 and 2020
    # (e.g. Mumbai), so compare only stations with >= 50 % valid hours in the window in BOTH years.
    window_hours = win_st.filter(F.col("year") == 2019).select("ts").distinct().count()
    st_year = (win_st.groupBy("city", "station_id", "year")
                  .agg(F.avg("pm25").alias("pm25"), F.count("pm25").alias("pm25_n"),
                       F.avg("no2").alias("no2"), F.count("no2").alias("no2_n")))
    matched = []
    for p in ["pm25", "no2"]:
        ok = st_year.filter(F.col(f"{p}_n") >= 0.5 * window_hours)
        s19 = ok.filter(F.col("year") == 2019).select("city", "station_id", F.col(p).alias("v19"))
        s20 = ok.filter(F.col("year") == 2020).select("city", "station_id", F.col(p).alias("v20"))
        m = (s19.join(s20, ["city", "station_id"])
               .groupBy("city").agg(F.count(F.lit(1)).alias(f"{p}_stations"),
                                    F.avg("v19").alias(f"{p}_2019"), F.avg("v20").alias(f"{p}_2020"))
               .withColumn(f"{p}_change_pct",
                           (F.col(f"{p}_2020") - F.col(f"{p}_2019")) * 100.0 / F.col(f"{p}_2019")))
        matched.append(m)
    lock_m = matched[0].join(matched[1], "city", "outer").orderBy("pm25_change_pct")
    saver.save("lockdown_matched", lock_m)

    # ---------------- Q13 correlation (pairwise, nulls ignored) ----------------
    pairs = [(a, b) for i, a in enumerate(CORR_COLUMNS) for b in CORR_COLUMNS[i + 1:]]
    c = df.select(*[F.corr(a, b).alias(f"{a}__{b}") for a, b in pairs]).first()
    corr_rows = []
    for a in CORR_COLUMNS:
        corr_rows.append((a, a, 1.0))
    for a, b in pairs:
        v = c[f"{a}__{b}"]
        corr_rows += [(a, b, v), (b, a, v)]
    saver.save("correlation", local_df(spark, corr_rows,
                                       [("var1", "string"), ("var2", "string"), ("pearson", "double")]))

    # ---------------- validation against CPCB city-level file (city_hour.csv) ----------------
    try:
        ch = spark.read.option("header", True).schema(CITY_HOUR_SCHEMA).csv(f"{args.input}/city_hour")
        cpcb = (ch.withColumn("year", F.substring("datetime", 1, 4).cast("int"))
                  .groupBy("city", "year").agg(F.avg("pm25").alias("cpcb_city_pm25"),
                                               F.count("pm25").alias("cpcb_pm25_hours")))
        val = (cy.select("city", "year", F.col("avg_pm25").alias("our_city_pm25"),
                         "pooled_station_hour_pm25")
                 .join(cpcb, ["city", "year"], "inner")
                 .withColumn("diff_pct", (F.col("our_city_pm25") - F.col("cpcb_city_pm25"))
                             * 100.0 / F.col("cpcb_city_pm25"))
                 .withColumn("pooled_diff_pct", (F.col("pooled_station_hour_pm25") - F.col("cpcb_city_pm25"))
                             * 100.0 / F.col("cpcb_city_pm25"))
                 .orderBy("city", "year"))
        saver.save("validation_city_hour", val)
    except Exception as e:  # city_hour is optional
        log(f"city_hour validation skipped: {e}")

    total = time.time() - t_start
    timings.append(("TOTAL", round(total, 2)))
    if args.local_results:
        with open(os.path.join(args.local_results, "spark_timings.csv"), "w", newline="") as fh:
            w = csv.writer(fh)
            w.writerow(["stage", "seconds"])
            w.writerows(timings)
    log(f"ALL DONE in {total:.1f}s")
    if args.hold:
        hold_ui(args.hold_minutes)


def hold_ui(max_minutes):
    """Keep the Spark UI (http://localhost:4040) open for the demo until a key is pressed.

    spark-submit starts this Python driver from Java without a console and with a piped stdin,
    so input() never sees the keyboard. Instead, detach from the hidden console and attach to
    the parent's (the Command Prompt window), then poll the keyboard with msvcrt. A time limit
    ends the hold anyway, so an unattended run can never hang.
    """
    print(f"[AQI-SPARK] Spark UI is live at http://localhost:4040 - press any key in this window to finish "
          f"(it closes by itself after {max_minutes} min)", flush=True)
    deadline = time.time() + max_minutes * 60
    try:
        import ctypes
        import msvcrt
        k32 = ctypes.windll.kernel32
        k32.FreeConsole()
        if not k32.AttachConsole(-1):          # ATTACH_PARENT_PROCESS: no console window (e.g. run in background)
            msvcrt = None
    except (ImportError, AttributeError, OSError):  # not on Windows
        msvcrt = None
    try:
        while time.time() < deadline:
            if msvcrt is not None and msvcrt.kbhit():
                msvcrt.getwch()
                break
            time.sleep(0.2)
    except KeyboardInterrupt:                    # Ctrl+C also ends the hold
        pass


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--input", default="hdfs://localhost:9000/aqi/raw")
    ap.add_argument("--output", default="hdfs://localhost:9000/aqi/output/spark")
    ap.add_argument("--local-results", default="")
    ap.add_argument("--only", choices=["yearly"], default=None)
    ap.add_argument("--hold", action="store_true", help="keep the Spark UI open until a key is pressed")
    ap.add_argument("--hold-minutes", type=float, default=15, help="maximum time --hold keeps the UI open")
    args = ap.parse_args()

    spark = (SparkSession.builder.appName("AQI-Spark " + (args.only or "full analysis"))
             .config("spark.sql.session.timeZone", "UTC")
             .config("spark.sql.shuffle.partitions", "16")
             .getOrCreate())
    spark.sparkContext.setLogLevel("WARN")
    try:
        if args.only == "yearly":
            run_only_yearly(spark, args)
        else:
            run_all(spark, args)
    finally:
        spark.stop()


if __name__ == "__main__":
    main()
