"""
Benchmark: the SAME query (Q1, City x Year averages over 2.59 M rows joined with stations,
computed in two stages: city-hour means, then city-year means) run end-to-end on each engine,
wall-clock time including job start-up.

  MapReduce : hadoop jar aqi-mr.jar cityhour, then yearly   (2 chained jobs on YARN)
  Pig       : pig -x mapreduce 04_city_year.pig (Pig compiles it to MapReduce jobs on YARN)
  Spark     : spark-submit aqi_spark.py --only yearly   (local[*], in-memory DAG)

Usage:  python -I tools/benchmark.py <project_dir> [runs]
Writes: results/timings.csv  (engine,run,seconds)
"""
import csv
import os
import subprocess
import sys
import time


def run(cmd, root, log_name):
    full = f'call "{os.path.join(root, "scripts", "env.cmd")}" && {cmd}'
    t0 = time.time()
    with open(os.path.join(root, "logs", log_name), "w", encoding="utf-8", errors="replace") as log:
        # raw command string: cmd /s /c "<line>" keeps the inner quotes exactly as written
        rc = subprocess.call(f'cmd /s /c "{full}"', stdout=log, stderr=subprocess.STDOUT, cwd=root)
    return rc, time.time() - t0


def main():
    root = sys.argv[1] if len(sys.argv) > 1 else os.getcwd()
    runs = int(sys.argv[2]) if len(sys.argv) > 2 else 1
    os.makedirs(os.path.join(root, "logs"), exist_ok=True)
    jar = os.path.join(root, "hadoop", "aqi-mr.jar")
    engines = {
        "MapReduce": f'call hadoop jar "{jar}" cityhour /aqi/raw/station_hour /aqi/output/bench/mr_cityhour '
                     f'/aqi/raw/stations/stations.csv && '
                     f'call hadoop jar "{jar}" yearly /aqi/output/bench/mr_cityhour /aqi/output/bench/mr_yearly',
        "Pig": f'call pig -x mapreduce -param_file "{os.path.join(root, "pig", "params.txt")}" '
               f'-param "OUT=/aqi/output/bench/pig" -f "{os.path.join(root, "pig", "04_city_year.pig")}"',
        "Spark": f'call spark-submit --master local[*] --driver-memory 6g '
                 f'"{os.path.join(root, "spark", "aqi_spark.py")}" --only yearly '
                 f'--input hdfs://localhost:9000/aqi/raw --output hdfs://localhost:9000/aqi/output/bench/spark',
    }
    rows = [["engine", "run", "seconds", "status"]]
    for r in range(1, runs + 1):
        for name, cmd in engines.items():
            print(f"[bench] run {r}: {name} ...", flush=True)
            rc, secs = run(cmd, root, f"bench_{name.lower()}_{r}.log")
            status = "OK" if rc == 0 else f"FAILED(rc={rc})"
            print(f"[bench] run {r}: {name:<9} {secs:7.1f} s  {status}", flush=True)
            rows.append([name, r, f"{secs:.1f}", status])
    with open(os.path.join(root, "results", "timings.csv"), "w", newline="") as fh:
        csv.writer(fh).writerows(rows)
    print("[bench] written results/timings.csv")


if __name__ == "__main__":
    main()
