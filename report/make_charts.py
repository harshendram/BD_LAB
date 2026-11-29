"""
Static PNG charts for the case-study report (matplotlib, light theme, print-friendly).
Same data and colour rules as the dashboard.

Usage:  python -I report/make_charts.py <project_dir>   ->  report/charts/*.png
"""
import os
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import pandas as pd  # noqa: E402
from matplotlib.colors import LinearSegmentedColormap  # noqa: E402
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch  # noqa: E402

ROOT = sys.argv[1] if len(sys.argv) > 1 else os.getcwd()
RES = os.path.join(ROOT, "results")
OUT = os.path.join(ROOT, "report", "charts")
os.makedirs(OUT, exist_ok=True)

FOCUS = ["Delhi", "Lucknow", "Patna", "Kolkata", "Mumbai", "Bengaluru"]
CAT = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"]
SEQ = ["#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac", "#0e3d7e"]
ORD = ["#84b9f3", "#519ced", "#2370cd", "#1757ac", "#0e3d7e"]
INK, INK2, GRID, AXIS = "#191919", "#666666", "#e7e7e7", "#c2c2c2"
MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
AQI_SUSPECT = {"Ahmedabad"}   # AQI driven by implausible CO readings (see report 8.1)
AQI_CLASSES = [("Good / Satisfactory (0-100)", ["Good", "Satisfactory"]), ("Moderate (101-200)", ["Moderate"]),
               ("Poor (201-300)", ["Poor"]), ("Very Poor (301-400)", ["Very Poor"]), ("Severe (401-500)", ["Severe"])]

plt.rcParams.update({
    "font.family": "sans-serif", "font.sans-serif": ["Segoe UI", "Arial", "DejaVu Sans"],
    "font.size": 9.5, "axes.edgecolor": AXIS, "axes.labelcolor": INK2, "axes.titlesize": 11,
    "axes.titleweight": "bold", "axes.titlecolor": INK, "axes.titlelocation": "left",
    "xtick.color": INK2, "ytick.color": INK2, "axes.grid": True, "grid.color": GRID, "grid.linewidth": 0.6,
    "axes.spines.top": False, "axes.spines.right": False, "legend.frameon": False, "figure.dpi": 150,
    "savefig.bbox": "tight", "savefig.facecolor": "white",
})


def rd(*p):
    return pd.read_csv(os.path.join(RES, *p))


def save(fig, name):
    fig.savefig(os.path.join(OUT, f"{name}.png"))
    plt.close(fig)
    print(f"[charts] {name}.png")


def col(city):
    return CAT[FOCUS.index(city)]


def spread_labels(items, min_gap):
    """items: list of [y, text]; nudges y values apart so end labels never overlap."""
    items = sorted(items, key=lambda t: t[0])
    for _ in range(50):
        moved = False
        for i in range(1, len(items)):
            gap = items[i][0] - items[i - 1][0]
            if gap < min_gap:
                shift = (min_gap - gap) / 2
                items[i - 1][0] -= shift
                items[i][0] += shift
                moved = True
        if not moved:
            break
    return items


def covered(df):
    """Rows whose PM2.5 covers >= 50 % of that year's hours (largest city_hours of the year)."""
    year_hours = df.groupby("year").city_hours.transform("max")
    return df[df.pm25_hours >= 0.5 * year_hours]


def trend(df, ycol, title, name):
    fig, ax = plt.subplots(figsize=(6.6, 3.4))
    ends = []
    all_years = sorted(df.year.unique())
    df = covered(df)
    for c in FOCUS:
        d = df[df.city == c].sort_values("year")
        if d.empty:
            continue
        # reindex to every year so a missing (uncovered) year breaks the line instead of bridging it
        s = d.set_index("year")[ycol].reindex(range(min(all_years), max(all_years) + 1))
        ax.plot(s.index, s.values, color=col(c), lw=2, marker="o", ms=5, mec="white", mew=1.5, label=c)
        ends.append([float(d[ycol].iloc[-1]), c, int(d.year.iloc[-1])])
    ymax = max(float(df[ycol].max()), 1)
    for y, c, x in spread_labels(ends, ymax * 0.055):
        ax.annotate(c, (x, y), xytext=(8, 0), textcoords="offset points", va="center", fontsize=8.5, color=INK)
    ax.set_title(title)
    ax.set_ylabel("PM2.5 (µg/m³)")
    ax.set_ylim(bottom=0)
    ax.set_xticks(sorted(df.year.unique()))
    ax.set_xlim(right=df.year.max() + 0.7)
    ax.legend(ncol=6, loc="upper center", bbox_to_anchor=(0.5, -0.12), fontsize=8.5)
    save(fig, name)


def heatmap():
    m = rd("mr", "monthly.csv")
    m.loc[m.pm25_hours < 100, "avg_pm25"] = None
    w = m.dropna(subset=["avg_pm25"])
    order = (w.assign(s=w.avg_pm25 * w.pm25_hours).groupby("city")[["s", "pm25_hours"]].sum()
             .eval("s / pm25_hours").sort_values(ascending=False).index)
    z = m.pivot(index="city", columns="month", values="avg_pm25").reindex(order)
    fig, ax = plt.subplots(figsize=(6.6, 6.2))
    cmap = LinearSegmentedColormap.from_list("seq", SEQ)
    cmap.set_bad("#f4f4f4")
    im = ax.imshow(z.values, cmap=cmap, aspect="auto")
    ax.set_xticks(range(12), MONTHS)
    ax.set_yticks(range(len(z.index)), z.index)
    ax.grid(False)
    ax.set_xticks([x - 0.5 for x in range(1, 12)], minor=True)
    ax.set_yticks([y - 0.5 for y in range(1, len(z.index))], minor=True)
    ax.grid(which="minor", color="white", linewidth=1.5)
    ax.tick_params(which="minor", length=0)
    cb = fig.colorbar(im, ax=ax, shrink=0.6, pad=0.02)
    cb.outline.set_visible(False)
    cb.set_label("Mean PM2.5 (µg/m³)")
    ax.set_title("Mean PM2.5 by city and month (2015-2020 pooled)")
    save(fig, "05_seasonality_heatmap")


def bucket():
    b = rd("mr", "bucket.csv").pivot_table(index="city", columns="aqi_bucket", values="hours", aggfunc="sum").fillna(0)
    out = pd.DataFrame({n: b.reindex(columns=mem, fill_value=0).sum(axis=1) for n, mem in AQI_CLASSES})
    pct = out.div(out.sum(axis=1), axis=0) * 100
    pct = pct.assign(k=pct.iloc[:, 2:].sum(axis=1)).sort_values("k").drop(columns="k")
    pct.index = [c + "*" if c in AQI_SUSPECT else c for c in pct.index]
    fig, ax = plt.subplots(figsize=(6.6, 6.4))
    fig.text(0.01, -0.01, "* Ahmedabad's AQI is inflated by implausible CO readings at its station (see Section 8.1).",
             fontsize=7.5, color=INK2)
    left = pd.Series(0.0, index=pct.index)
    for i, c in enumerate(pct.columns):
        ax.barh(pct.index, pct[c], left=left, color=ORD[i], edgecolor="white", linewidth=1.2, height=0.7, label=c)
        left += pct[c]
    ax.set_xlim(0, 100)
    ax.set_xlabel("% of station-hours with an AQI value")
    ax.grid(axis="y", visible=False)
    ax.legend(ncol=3, loc="upper center", bbox_to_anchor=(0.45, 1.09), fontsize=8)
    ax.set_title("Share of station-hours in each CPCB AQI category", pad=34)
    save(fig, "06_aqi_categories")


def diurnal():
    d = rd("pig", "diurnal.csv")
    fig, axes = plt.subplots(1, 2, figsize=(6.8, 3.2))
    for ax, (c, t) in zip(axes, [("avg_pm25", "PM2.5 (µg/m³)"), ("avg_no2", "NO2 (µg/m³)")]):
        for city in FOCUS:
            s = d[d.city == city].sort_values("hour")
            ax.plot(s.hour, s[c], color=col(city), lw=2, label=city)
        ax.set_title(f"Daily cycle of {t.split(' ')[0]}")
        ax.set_xlabel("Hour of day")
        ax.set_ylabel(t)
        ax.set_xticks(range(0, 24, 6), [f"{h:02d}:00" for h in range(0, 24, 6)])
        ax.set_xlim(0, 23)
        ax.set_ylim(bottom=0)
    handles, labels = axes[0].get_legend_handles_labels()
    fig.legend(handles, labels, ncol=6, loc="lower center", bbox_to_anchor=(0.5, -0.02), fontsize=8)
    fig.tight_layout(rect=(0, 0.08, 1, 1), w_pad=2.5)
    save(fig, "07_diurnal")


def lockdown():
    d = rd("pig", "lockdown.csv").sort_values("pm25_change_pct", ascending=False)
    fig, ax = plt.subplots(figsize=(6.6, 5.6))
    y = range(len(d))
    ax.barh([i + 0.19 for i in y], d.pm25_change_pct, height=0.36, color=CAT[0], label="PM2.5")
    ax.barh([i - 0.19 for i in y], d.no2_change_pct, height=0.36, color=CAT[1], label="NO2")
    ax.set_yticks(list(y), d.city)
    ax.axvline(0, color=AXIS, lw=1)
    ax.grid(axis="y", visible=False)
    ax.set_xlabel("% change, 25 Mar-31 May 2020 vs same window 2019 (negative = cleaner)")
    ax.legend(loc="lower right")
    ax.set_title("COVID-19 lockdown: change in PM2.5 and NO2")
    save(fig, "08_lockdown")


def diwali():
    d = rd("spark", "diwali_daily.csv")
    fig, ax = plt.subplots(figsize=(6.6, 3.2))
    for c in FOCUS:
        s = d[d.city == c].groupby("day_offset").avg_pm25.mean()
        if s.empty:
            continue
        ax.plot(s.index, s.values, color=col(c), lw=2, marker="o", ms=4, mec="white", mew=1.2, label=c)
    ax.axvline(0, color=AXIS, lw=1)
    ax.text(0, ax.get_ylim()[1], " Diwali", va="top", color=INK2, fontsize=8.5)
    ax.set_xticks(range(-7, 8))
    ax.set_xlabel("Days from Diwali (mean of 2015-2019)")
    ax.set_ylabel("Daily mean PM2.5 (µg/m³)")
    ax.set_ylim(bottom=0)
    ax.legend(ncol=6, loc="upper center", bbox_to_anchor=(0.5, -0.2), fontsize=8)
    ax.set_title("PM2.5 around Diwali")
    save(fig, "09_diwali")


def hbar(labels, values, title, xlabel, name, fmt="{:.1f}", h=3.6, zero=False):
    fig, ax = plt.subplots(figsize=(6.6, h))
    ax.barh(labels, values, color=CAT[0], height=0.62)
    ax.invert_yaxis()
    for i, v in enumerate(values):
        ax.text(v, i, " " + fmt.format(v), va="center", ha="left" if v >= 0 else "right", fontsize=8, color=INK)
    if zero:
        ax.axvline(0, color=AXIS, lw=1)
    ax.grid(axis="y", visible=False)
    ax.set_xlabel(xlabel)
    ax.set_title(title)
    ax.margins(x=0.12)
    save(fig, name)


def corr():
    c = rd("spark", "correlation.csv")
    names = {"pm25": "PM2.5", "pm10": "PM10", "no": "NO", "no2": "NO2", "nox": "NOx", "nh3": "NH3",
             "co": "CO", "so2": "SO2", "o3": "O3", "aqi": "AQI"}
    order = list(names)
    m = c.pivot(index="var1", columns="var2", values="pearson").reindex(index=order, columns=order)
    fig, ax = plt.subplots(figsize=(5.6, 4.8))
    cmap = LinearSegmentedColormap.from_list("div", ["#1757ac", "#efefef", "#ec4647"])
    im = ax.imshow(m.values, cmap=cmap, vmin=-1, vmax=1)
    ax.set_xticks(range(len(order)), [names[o] for o in order])
    ax.set_yticks(range(len(order)), [names[o] for o in order])
    ax.grid(False)
    for i in range(len(order)):
        for j in range(len(order)):
            ax.text(j, i, f"{m.values[i, j]:.2f}", ha="center", va="center", fontsize=7, color=INK)
    cb = fig.colorbar(im, ax=ax, shrink=0.75, pad=0.02)
    cb.outline.set_visible(False)
    ax.set_title("Pearson correlation between pollutants")
    save(fig, "11_correlation")


def architecture():
    fig, ax = plt.subplots(figsize=(7.0, 4.4))
    ax.set_xlim(0, 110)
    ax.set_ylim(0, 72)
    ax.axis("off")

    def box(x, y, w, h, title, lines, fill="#ffffff", edge="#c2c2c2"):
        ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.6,rounding_size=2",
                                    fc=fill, ec=edge, lw=1))
        ax.text(x + w / 2, y + h - 2.6, title, ha="center", va="top", fontsize=8.5, weight="bold", color=INK)
        ax.text(x + w / 2, y + h - 8.0, "\n".join(lines), ha="center", va="top", fontsize=6.8, color=INK2,
                linespacing=1.4)

    def arrow(x1, y1, x2, y2):
        ax.add_patch(FancyArrowPatch((x1, y1), (x2, y2), arrowstyle="-|>", mutation_scale=9, color="#666666", lw=1))

    mid = 36
    box(1, mid - 12, 19, 24, "Kaggle / CPCB", ["station_hour.csv", "2.59 M rows, 220 MB", "stations.csv", "city_hour.csv"])
    box(26, mid - 10, 17, 20, "HDFS", ["hdfs dfs -put", "64 MB blocks", "= 4 input splits"], fill="#e8f1fc")
    box(50, 50, 30, 20, "Hadoop MapReduce", ["Java on YARN, 6 chained jobs", "map-side join, combiner,",
                                             "counters, custom Writable"], fill="#e8f1fc")
    box(50, mid - 10, 30, 20, "Apache Pig", ["Pig Latin -> MapReduce jobs", "replicated join,",
                                             "GROUP / ORDER / LIMIT"], fill="#e8f1fc")
    box(50, 2, 30, 20, "Apache Spark", ["PySpark local[*]", "broadcast join, cache,",
                                        "window functions, Spark SQL"], fill="#e8f1fc")
    box(87, mid - 10, 22, 20, "Results", ["results/*.csv", "cross-check: PASS", "dashboard + report"])
    arrow(20.8, mid, 25.2, mid)
    for yy in (60, mid, 12):
        arrow(43.8, mid, 49.2, yy)
        arrow(80.8, yy, 86.2, mid)
    ax.set_title("Pipeline architecture", loc="left")
    save(fig, "01_architecture")


def main():
    architecture()
    year = rd("mr", "yearly.csv")
    trend(year, "avg_pm25", "Annual mean PM2.5 (2020 = Jan-Jun only)", "02_trend_annual")
    h1 = rd("spark", "city_year_jan_jun.csv").rename(columns={"avg_pm25_jan_jun": "v"})
    trend(h1, "v", "Jan-Jun mean PM2.5 (like-for-like across years)", "03_trend_jan_jun")
    prof = rd("mr", "profile.csv").sort_values("missing_pct", ascending=False)
    hbar(prof.column, prof.missing_pct, "Missing values per column", "% of hourly records missing",
         "04_missing", fmt="{:.1f}%", h=3.6)
    heatmap()
    bucket()
    diurnal()
    lockdown()
    diwali()
    top = rd("pig", "top_stations.csv")
    hbar(top.station_name.str.replace(r"\s+", " ", regex=True).str.slice(0, 38) + " (" + top.city + ")", top.avg_pm25,
         "Top-10 hotspot stations (mean PM2.5)", "Mean PM2.5 (µg/m³)", "10_top_stations", h=3.6)
    corr()
    sev = rd("spark", "severe_days.csv")
    sev = sev[sev.year == 2019].sort_values("very_poor_or_severe_days", ascending=False)
    hbar(sev.city.map(lambda c: c + "*" if c in AQI_SUSPECT else c), sev.very_poor_or_severe_days,
         "Days in 2019 with daily AQI > 300 (Very Poor / Severe)",
         "Days   (* AQI inflated by implausible CO readings, see Section 8.1)", "12_severe_days_2019",
         fmt="{:.0f}", h=5.0)
    wk = rd("spark", "weekday_weekend.csv")
    wk = wk[wk.no2_hours >= 4380].dropna(subset=["no2_weekend_change_pct"]).sort_values("no2_weekend_change_pct")
    hbar(wk.city, wk.no2_weekend_change_pct, "Weekend vs weekday NO2", "% change at weekends",
         "13_weekend_no2", fmt="{:+.1f}%", h=5.0, zero=True)
    tp = os.path.join(RES, "timings.csv")
    if os.path.exists(tp):
        tm = pd.read_csv(tp).groupby("engine", as_index=False).seconds.mean().sort_values("seconds")
        hbar(tm.engine, tm.seconds, "Same query (City x Year) on each engine", "Wall-clock seconds (lower = faster)",
             "14_benchmark", fmt="{:.0f} s", h=1.9)


if __name__ == "__main__":
    main()
