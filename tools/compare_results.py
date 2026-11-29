"""
Cross-validation of the three big-data engines.

Checks
  1. Q1 City x Year averages: MapReduce vs Pig vs Spark vs an independent pandas computation
     on the raw CSV (4 implementations must agree within TOL for every city-year and metric).
  2. Q6 lockdown table: Pig vs Spark.
  3. Record counts: MapReduce RECORDS counter vs Spark joined row count vs raw line count.

Usage:  python -I tools/compare_results.py <project_dir>
Writes: results/validation_report.csv  and prints PASS / FAIL.
"""
import csv
import os
import sys

import pandas as pd

TOL = 0.01
METRICS = ["avg_pm25", "avg_pm10", "avg_no2", "avg_aqi"]


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def read_keyed(path, key_cols, value_cols):
    out = {}
    with open(path, newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            out[tuple(row[k] for k in key_cols)] = {c: num(row.get(c)) for c in value_cols}
    return out


def pandas_city_year(raw_dir):
    """Independent 4th implementation straight from the raw CSV files (same two-stage definition:
    city-hour = mean over reporting stations, city-year = mean of city-hours)."""
    st = pd.read_csv(os.path.join(raw_dir, "stations.csv"), encoding="utf-8-sig",
                     usecols=["StationId", "City"])
    h = pd.read_csv(os.path.join(raw_dir, "station_hour.csv"),
                    usecols=["StationId", "Datetime", "PM2.5", "PM10", "NO2", "AQI"],
                    dtype={"StationId": str, "Datetime": str})
    h = h.merge(st, on="StationId", how="inner")
    ch = h.groupby(["City", "Datetime"], as_index=False)[["PM2.5", "PM10", "NO2", "AQI"]].mean()
    ch["year"] = ch["Datetime"].str[:4]
    g = ch.groupby(["City", "year"]).agg(avg_pm25=("PM2.5", "mean"), avg_pm10=("PM10", "mean"),
                                         avg_no2=("NO2", "mean"), avg_aqi=("AQI", "mean"),
                                         city_hours=("Datetime", "size"), pm25_hours=("PM2.5", "count"))
    out = {}
    for (city, year), r in g.iterrows():
        out[(city, year)] = {m: (None if pd.isna(r[m]) else float(r[m])) for m in METRICS}
        out[(city, year)]["city_hours"] = float(r["city_hours"])
        out[(city, year)]["pm25_hours"] = float(r["pm25_hours"])
    return out, len(h)


def compare(name_a, a, name_b, b, metrics, report):
    worst, mismatches, compared = 0.0, 0, 0
    keys = set(a) | set(b)
    for k in sorted(keys):
        if k not in a or k not in b:
            mismatches += 1
            report.append([f"{name_a} vs {name_b}", "|".join(k), "row", "missing in one side", ""])
            continue
        for m in metrics:
            x, y = a[k].get(m), b[k].get(m)
            if x is None and y is None:
                continue
            compared += 1
            if x is None or y is None or abs(x - y) > TOL:
                mismatches += 1
                report.append([f"{name_a} vs {name_b}", "|".join(k), m, x, y])
            else:
                worst = max(worst, abs(x - y))
    status = "PASS" if mismatches == 0 else "FAIL"
    print(f"  {status}  {name_a:>9} vs {name_b:<9} keys={len(keys):4d} values={compared:5d} "
          f"mismatches={mismatches}  max|diff|={worst:.6f}")
    return mismatches == 0


def main():
    root = sys.argv[1] if len(sys.argv) > 1 else os.getcwd()
    res = os.path.join(root, "results")
    report = [["check", "key", "metric", "value_a", "value_b"]]
    ok = True

    print("\n=== Q1 City x Year averages (tolerance %.2f) ===" % TOL)
    key = ["city", "year"]
    cols = METRICS + ["city_hours", "pm25_hours"]
    mr = read_keyed(os.path.join(res, "mr", "yearly.csv"), key, cols)
    pig = read_keyed(os.path.join(res, "pig", "city_year.csv"), key, cols)
    spark = read_keyed(os.path.join(res, "spark", "city_year.csv"), key, cols)
    pdx, pandas_rows = pandas_city_year(os.path.join(root, "data", "raw"))
    for (na, a), (nb, b) in [(("MapReduce", mr), ("Pig", pig)), (("MapReduce", mr), ("Spark", spark)),
                             (("Pig", pig), ("Spark", spark)), (("MapReduce", mr), ("pandas", pdx))]:
        ok &= compare(na, a, nb, b, cols, report)

    print("\n=== Q6 lockdown (Pig vs Spark) ===")
    lk = ["city"]
    lcols = ["pm25_2019", "pm25_2020", "pm25_change_pct", "no2_2019", "no2_2020",
             "aqi_2019", "aqi_2020", "hours_2019", "hours_2020"]
    ok &= compare("Pig", read_keyed(os.path.join(res, "pig", "lockdown.csv"), lk, lcols),
                  "Spark", read_keyed(os.path.join(res, "spark", "lockdown.csv"), lk, lcols), lcols, report)

    print("\n=== Record counts ===")
    counters = {}
    with open(os.path.join(res, "mr", "mr_counters.csv"), newline="") as fh:
        for job, name, value in csv.reader(fh):
            counters[(job, name)] = int(value)
    summary = {}
    with open(os.path.join(res, "spark", "dataset_summary.csv"), newline="") as fh:
        for row in csv.DictReader(fh):
            summary[row["metric"]] = row["value"]
    with open(os.path.join(root, "data", "raw", "station_hour.csv"), "rb") as fh:
        raw_lines = sum(1 for _ in fh) - 1
    counts = {"raw file lines - header": raw_lines,
              "MapReduce RECORDS counter (cityhour)": counters[("cityhour", "RECORDS")],
              "Spark joined rows": int(summary["joined_rows"]),
              "pandas joined rows": pandas_rows}
    for k, v in counts.items():
        print(f"  {k:<38} {v:,}")
    same = len(set(counts.values())) == 1
    print(f"  {'PASS' if same else 'FAIL'}  all record counts identical")
    ok &= same

    with open(os.path.join(res, "validation_report.csv"), "w", newline="") as fh:
        csv.writer(fh).writerows(report if len(report) > 1 else report + [["ALL", "", "", "PASS", ""]])
    print("\nOVERALL:", "PASS - all engines agree" if ok else "FAIL - see results/validation_report.csv")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
