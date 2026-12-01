"""
Builds dashboard/aqi_dashboard.html - a single self-contained page (plotly.js inlined, works offline)
from the CSV results produced by MapReduce, Pig and Spark.

Usage:  python -I dashboard/build_dashboard.py <project_dir>

Colour rules (validated with the dataviz palette validator, light + dark):
  * focus cities use the categorical slots 1..6 in a fixed order, identical in every chart
  * single-series charts use slot 1
  * magnitude (heat-map) uses the one-hue blue sequential ramp
  * AQI classes (ordered tiers) use a 5-step blue ordinal ramp, light = better
  * correlation / signed change uses the blue <-> red diverging pair with a gray midpoint
"""
import html
import json
import os
import sys

import pandas as pd
import plotly.graph_objects as go
from plotly.offline import get_plotlyjs

ROOT = sys.argv[1] if len(sys.argv) > 1 else os.getcwd()
RES = os.path.join(ROOT, "results")
OUT = os.path.join(ROOT, "dashboard", "aqi_dashboard.html")

FOCUS = ["Delhi", "Lucknow", "Patna", "Kolkata", "Mumbai", "Bengaluru"]
MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
AQI_CLASSES = [("Good / Satisfactory", ["Good", "Satisfactory"], "0-100"),
               ("Moderate", ["Moderate"], "101-200"), ("Poor", ["Poor"], "201-300"),
               ("Very Poor", ["Very Poor"], "301-400"), ("Severe", ["Severe"], "401-500")]
MIN_COVERAGE = 0.5   # plot a city-year only if PM2.5 exists for >= 50 % of that year's hours
MIN_NO2_HOURS = 4380  # weekend effect: at least half a year of NO2 city-hours
FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif'

THEMES = {
    "light": dict(surface="#ffffff", ink="#191919", ink2="#666666", grid="#e7e7e7", axis="#c2c2c2",
                  cat=["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"],
                  seq=["#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac", "#0e3d7e"],
                  ordinal=["#84b9f3", "#519ced", "#2370cd", "#1757ac", "#0e3d7e"],
                  div=("#1757ac", "#efefef", "#ec4647")),
    "dark": dict(surface="#191919", ink="#efefef", ink2="#9c9c9c", grid="#303030", axis="#474747",
                 cat=["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"],
                 seq=["#0e3d7e", "#1757ac", "#2370cd", "#338ced", "#6aabf1", "#9dc8f7", "#cce3fd"],
                 ordinal=["#1757ac", "#2370cd", "#338ced", "#84b9f3", "#cce3fd"],
                 div=("#338ced", "#383838", "#eb6263")),
}


def rd(*p):
    return pd.read_csv(os.path.join(RES, *p))


# ------------------------------------------------------------------ data
mr_year = rd("mr", "yearly.csv")
mr_month = rd("mr", "monthly.csv")
mr_bucket = rd("mr", "bucket.csv")
mr_topn = rd("mr", "topn.csv")
mr_profile = rd("mr", "profile.csv")
mr_timing = pd.read_csv(os.path.join(RES, "mr", "mr_timings.csv"),
                        names=["job", "job_id", "mode", "seconds", "status"])
# The file is appended to on every run (a live demo re-runs only the trend chain),
# so show the latest run of each job, in pipeline order.
JOB_ORDER = {j: i for i, j in enumerate(["profile", "cityhour", "yearly", "monthly", "bucket", "topn"])}
mr_timing = (mr_timing.drop_duplicates("job", keep="last")
             .assign(_order=lambda d: d.job.map(JOB_ORDER))
             .sort_values("_order").drop(columns="_order"))
pig_diurnal = rd("pig", "diurnal.csv")
pig_lock = rd("pig", "lockdown.csv")
pig_top = rd("pig", "top_stations.csv")
sp_summary = dict(rd("spark", "dataset_summary.csv").values)
sp_h1 = rd("spark", "city_year_jan_jun.csv")
sp_week = rd("spark", "weekday_weekend.csv")
sp_severe = rd("spark", "severe_days.csv")
sp_diwali = rd("spark", "diwali_daily.csv")
sp_diwali_sum = rd("spark", "diwali_summary.csv")
sp_corr = rd("spark", "correlation.csv")
sp_lock_m = rd("spark", "lockdown_matched.csv")
sp_season = rd("spark", "season.csv")
timings = rd("timings.csv") if os.path.exists(os.path.join(RES, "timings.csv")) else None
val_path = os.path.join(RES, "validation_report.csv")
validation = "PASS" if os.path.exists(val_path) and "ALL" in open(val_path).read() else "CHECK"


def base(t, height=360, **kw):
    ax = dict(gridcolor=t["grid"], linecolor=t["axis"], zeroline=False, showline=True,
              tickfont=dict(color=t["ink2"]), title_font=dict(color=t["ink2"], size=12))
    lay = dict(paper_bgcolor=t["surface"], plot_bgcolor=t["surface"], height=height,
               font=dict(family=FONT, size=13, color=t["ink"]), margin=dict(l=64, r=28, t=36, b=52),
               xaxis=dict(ax), yaxis=dict(ax),
               legend=dict(orientation="h", x=0, y=1.12, font=dict(color=t["ink2"]), bgcolor="rgba(0,0,0,0)"),
               hoverlabel=dict(bgcolor=t["surface"], bordercolor=t["axis"], font=dict(color=t["ink"], family=FONT)))
    for k, v in kw.items():
        if isinstance(v, dict) and isinstance(lay.get(k), dict):
            lay[k] = {**lay[k], **v}
        else:
            lay[k] = v
    return lay


def city_color(t, city):
    return t["cat"][FOCUS.index(city)]


AQI_SUSPECT = {"Ahmedabad"}   # its station reports implausible CO (about 22 mg/m3), which inflates AQI


def flag(city):
    return city + "*" if city in AQI_SUSPECT else city


# ------------------------------------------------------------------ figures (built once per theme)
def covered(df):
    """Rows whose PM2.5 covers >= 50 % of that year's hours (largest city_hours of the year)."""
    year_hours = df.groupby("year").city_hours.transform("max")
    return df[df.pm25_hours >= MIN_COVERAGE * year_hours]


def fig_trend(t, df, ycol, ytitle):
    f = go.Figure()
    years = list(range(int(df.year.min()), int(df.year.max()) + 1))
    df = covered(df)
    for c in FOCUS:
        d = df[df.city == c].sort_values("year")
        if d.empty:
            continue
        # every year on the x axis; an uncovered year is None, which breaks the line (connectgaps=False)
        d = d.set_index("year")[[ycol]].reindex(years).reset_index()
        d[ycol] = d[ycol].astype(object).where(d[ycol].notna(), None)
        f.add_trace(go.Scatter(x=d.year, y=d[ycol], name=c, mode="lines+markers", connectgaps=False,
                               line=dict(width=2, color=city_color(t, c)),
                               marker=dict(size=8, line=dict(width=2, color=t["surface"])),
                               hovertemplate=f"<b>{c}</b> %{{x}}<br>{ytitle}: %{{y:.1f}}<extra></extra>"))
    last = df[df.city == "Delhi"].sort_values("year").tail(1)
    ann = [dict(x=r.year, y=r[ycol], text=f"Delhi {r[ycol]:.0f}", showarrow=False, xanchor="left",
                xshift=10, font=dict(color=t["ink"], size=12)) for _, r in last.iterrows()]
    f.update_layout(base(t, 380, hovermode="x unified", annotations=ann,
                         xaxis=dict(dtick=1, title="Year"), yaxis=dict(title=ytitle, rangemode="tozero")))
    return f


def fig_heat(t):
    m = mr_month.copy()
    m.loc[m.pm25_hours < 100, "avg_pm25"] = None
    w = m.dropna(subset=["avg_pm25"])
    order = (w.assign(s=w.avg_pm25 * w.pm25_hours).groupby("city")[["s", "pm25_hours"]].sum()
             .eval("s / pm25_hours").sort_values(ascending=True).index.tolist())
    z = m.pivot(index="city", columns="month", values="avg_pm25").reindex(order)
    scale = [[i / (len(t["seq"]) - 1), c] for i, c in enumerate(t["seq"])]
    f = go.Figure(go.Heatmap(z=z.values, x=MONTHS, y=z.index, colorscale=scale, xgap=2, ygap=2,
                             colorbar=dict(title=dict(text="µg/m³", font=dict(color=t["ink2"])),
                                           tickfont=dict(color=t["ink2"]), outlinewidth=0, thickness=12),
                             hovertemplate="<b>%{y}</b> %{x}<br>PM2.5: %{z:.1f} µg/m³<extra></extra>"))
    f.update_layout(base(t, 640, margin=dict(l=130, t=16), xaxis=dict(showgrid=False, side="top"),
                         yaxis=dict(showgrid=False)))
    return f


def bucket_table():
    b = mr_bucket.pivot_table(index="city", columns="aqi_bucket", values="hours", aggfunc="sum").fillna(0)
    out = pd.DataFrame(index=b.index)
    for name, members, _ in AQI_CLASSES:
        out[name] = b.reindex(columns=members, fill_value=0).sum(axis=1)
    total = out.sum(axis=1)
    pct = out.div(total, axis=0) * 100
    pct["poor_or_worse"] = pct[["Poor", "Very Poor", "Severe"]].sum(axis=1)
    return out, pct.sort_values("poor_or_worse"), total


def fig_bucket(t):
    hours, pct, total = bucket_table()
    f = go.Figure()
    for i, (name, _, rng) in enumerate(AQI_CLASSES):
        f.add_trace(go.Bar(y=[flag(c) for c in pct.index], x=pct[name], name=f"{name} ({rng})", orientation="h",
                           marker=dict(color=t["ordinal"][i], line=dict(width=2, color=t["surface"])),
                           customdata=hours.loc[pct.index, name],
                           hovertemplate=f"<b>%{{y}}</b><br>{name}: %{{x:.1f}}%% of hours (%{{customdata:,.0f}} h)<extra></extra>"))
    f.update_layout(base(t, 680, barmode="stack", bargap=0.3, margin=dict(l=130, t=60),
                         xaxis=dict(title="% of station-hours with an AQI value", range=[0, 100], ticksuffix="%"),
                         yaxis=dict(showgrid=False), legend=dict(y=1.06, traceorder="normal")))
    return f


def fig_diurnal(t, col, ytitle):
    f = go.Figure()
    for c in FOCUS:
        d = pig_diurnal[pig_diurnal.city == c].sort_values("hour")
        f.add_trace(go.Scatter(x=d.hour, y=d[col], name=c, mode="lines",
                               line=dict(width=2, color=city_color(t, c), shape="spline", smoothing=0.4),
                               hovertemplate=f"<b>{c}</b> %{{x:02d}}:00<br>{ytitle}: %{{y:.1f}}<extra></extra>"))
    f.update_layout(base(t, 340, hovermode="x unified",
                         xaxis=dict(title="Hour of day", dtick=3, range=[0, 23]),
                         yaxis=dict(title=ytitle, rangemode="tozero")))
    return f


def fig_lockdown(t):
    d = pig_lock.sort_values("pm25_change_pct", ascending=False)
    f = go.Figure()
    for i, (col, name) in enumerate([("pm25_change_pct", "PM2.5"), ("no2_change_pct", "NO2")]):
        f.add_trace(go.Bar(y=d.city, x=d[col], name=f"{name} change", orientation="h",
                           marker=dict(color=t["cat"][i], cornerradius=4),
                           hovertemplate=f"<b>%{{y}}</b><br>{name}: %{{x:+.1f}}%%<extra></extra>"))
    f.update_layout(base(t, 620, barmode="group", bargap=0.35, bargroupgap=0.08, margin=dict(l=130, t=48),
                         xaxis=dict(title="Change vs same window in 2019 (25 Mar - 31 May)", ticksuffix="%",
                                    zeroline=True, zerolinecolor=t["axis"], zerolinewidth=1),
                         yaxis=dict(showgrid=False)))
    return f


def fig_diwali(t):
    f = go.Figure()
    for c in FOCUS:
        d = sp_diwali[sp_diwali.city == c].groupby("day_offset", as_index=False).avg_pm25.mean()
        if d.empty:
            continue
        f.add_trace(go.Scatter(x=d.day_offset, y=d.avg_pm25, name=c, mode="lines+markers",
                               line=dict(width=2, color=city_color(t, c)),
                               marker=dict(size=8, line=dict(width=2, color=t["surface"])),
                               hovertemplate=f"<b>{c}</b> day %{{x:+d}}<br>PM2.5: %{{y:.1f}}<extra></extra>"))
    f.add_vline(x=0, line=dict(color=t["axis"], width=1))
    ticks = list(range(-7, 8))
    f.update_layout(base(t, 360, hovermode="x unified",
                         xaxis=dict(title="Days from Diwali (mean of 2015-2019)", tickvals=ticks,
                                    ticktext=["Diwali" if d == 0 else f"{d:+d}" for d in ticks]),
                         yaxis=dict(title="Daily mean PM2.5 (µg/m³)", rangemode="tozero")))
    return f


def fig_hbar(t, labels, values, xtitle, fmt=".1f", suffix="", height=420, zero=False, text=True):
    f = go.Figure(go.Bar(y=labels, x=values, orientation="h",
                         marker=dict(color=t["cat"][0], cornerradius=4),
                         text=[f"{v:{fmt}}{suffix}" for v in values] if text else None,
                         textposition="outside", textfont=dict(color=t["ink"]), cliponaxis=False,
                         hovertemplate="<b>%{y}</b><br>%{x:" + fmt + "}" + suffix + "<extra></extra>"))
    vals = [float(v) for v in values]
    lo, hi = min(min(vals), 0), max(max(vals), 0)
    pad = 0.22 * (hi - lo or 1)                     # room for the value labels outside the bar ends
    xr = [lo - (pad if lo < 0 else 0), hi + pad]
    f.update_layout(base(t, height, bargap=0.35, margin=dict(l=230, r=40, t=16),
                         xaxis=dict(title=xtitle, zeroline=zero, zerolinecolor=t["axis"], range=xr),
                         yaxis=dict(showgrid=False, autorange="reversed")))
    return f


def fig_corr(t):
    names = {"pm25": "PM2.5", "pm10": "PM10", "no": "NO", "no2": "NO2", "nox": "NOx", "nh3": "NH3",
             "co": "CO", "so2": "SO2", "o3": "O3", "aqi": "AQI"}
    order = list(names)
    m = sp_corr.pivot(index="var1", columns="var2", values="pearson").reindex(index=order, columns=order)
    neg, mid, pos = t["div"]
    f = go.Figure(go.Heatmap(z=m.values, x=[names[c] for c in order], y=[names[c] for c in order],
                             zmin=-1, zmax=1, colorscale=[[0, neg], [0.5, mid], [1, pos]], xgap=2, ygap=2,
                             text=m.values, texttemplate="%{text:.2f}", textfont=dict(size=11, color=t["ink"]),
                             colorbar=dict(tickfont=dict(color=t["ink2"]), outlinewidth=0, thickness=12),
                             hovertemplate="%{y} vs %{x}<br>r = %{z:.3f}<extra></extra>"))
    f.update_layout(base(t, 480, margin=dict(l=64, t=16), xaxis=dict(showgrid=False),
                         yaxis=dict(showgrid=False, autorange="reversed")))
    return f


def build_figs(t):
    hp = mr_profile.sort_values("missing_pct", ascending=False)
    top = pig_top.assign(label=pig_top.station_name.str.replace(r"\s+", " ", regex=True).str.slice(0, 34) + " (" + pig_top.city + ")")
    wk = sp_week[sp_week.no2_hours >= MIN_NO2_HOURS].dropna(subset=["no2_weekend_change_pct"]) \
        .sort_values("no2_weekend_change_pct")
    sev = sp_severe[(sp_severe.year == 2019)].sort_values("very_poor_or_severe_days", ascending=False)
    figs = {
        "trend": fig_trend(t, mr_year, "avg_pm25", "Annual mean PM2.5 (µg/m³)"),
        "trend_h1": fig_trend(t, sp_h1.rename(columns={"avg_pm25_jan_jun": "v"}), "v", "Jan-Jun mean PM2.5 (µg/m³)"),
        "heat": fig_heat(t),
        "bucket": fig_bucket(t),
        "diurnal_pm25": fig_diurnal(t, "avg_pm25", "PM2.5 (µg/m³)"),
        "diurnal_no2": fig_diurnal(t, "avg_no2", "NO2 (µg/m³)"),
        "lockdown": fig_lockdown(t),
        "diwali": fig_diwali(t),
        "stations": fig_hbar(t, top.label, top.avg_pm25, "Mean PM2.5 (µg/m³)", height=440),
        "weekend": fig_hbar(t, wk.city, wk.no2_weekend_change_pct, "NO2 change on weekends vs weekdays",
                            fmt="+.1f", suffix="%", height=640, zero=True),
        "severe": fig_hbar(t, sev.city.map(flag), sev.very_poor_or_severe_days, "Days in 2019 with daily AQI > 300",
                           fmt=".0f", height=600),
        "corr": fig_corr(t),
        "missing": fig_hbar(t, hp.column, hp.missing_pct, "% of hourly records missing", suffix="%", height=460),
    }
    if timings is not None:
        tm = timings.groupby("engine", as_index=False).seconds.mean().sort_values("seconds")
        figs["bench"] = fig_hbar(t, tm.engine, tm.seconds, "Wall-clock seconds, same query (lower is faster)",
                                 suffix=" s", height=260)
    return figs


# ------------------------------------------------------------------ tables (the accessible twin of each chart)
def table(df, floatfmt="{:,.1f}"):
    return df.to_html(index=False, classes="tbl", border=0, na_rep="-",
                      float_format=lambda v: floatfmt.format(v), escape=True)


def details(df, label="Table view", floatfmt="{:,.1f}"):
    return f'<details><summary>{label}</summary><div class="tblwrap">{table(df, floatfmt)}</div></details>'


hours, pct, total = bucket_table()
year_wide = mr_year[mr_year.city.isin(FOCUS)].pivot(index="year", columns="city", values="avg_pm25")[FOCUS].reset_index()
h1_wide = sp_h1[sp_h1.city.isin(FOCUS)].pivot(index="year", columns="city", values="avg_pm25_jan_jun")[FOCUS].reset_index()
month_wide = mr_month.pivot(index="city", columns="month", values="avg_pm25")
month_wide.columns = MONTHS
month_wide = month_wide.reset_index()
diurnal_wide = pig_diurnal[pig_diurnal.city.isin(FOCUS)].pivot(index="hour", columns="city", values="avg_pm25")[FOCUS].reset_index()
diwali_wide = (sp_diwali[sp_diwali.city.isin(FOCUS)].groupby(["day_offset", "city"]).avg_pm25.mean()
               .unstack()[FOCUS].reset_index())
season_wide = sp_season.pivot(index="city", columns="season", values="avg_pm25")[
    ["Winter", "Pre-monsoon", "Monsoon", "Post-monsoon"]].reset_index()
topn_wide = mr_topn.assign(entry=mr_topn.city + " (" + mr_topn.avg_pm25.round(1).astype(str) + ")") \
                   .pivot(index="rank", columns="year", values="entry").reset_index()
corr_wide = sp_corr.pivot(index="var1", columns="var2", values="pearson").reset_index()

poor_share = 100 * hours[["Poor", "Very Poor", "Severe"]].sum().sum() / hours.values.sum()
co_mean = pig_diurnal.groupby("city").avg_co.mean()
delhi_lock = pig_lock.loc[pig_lock.city == "Delhi"]
delhi_lock_txt = f"{delhi_lock.pm25_change_pct.iloc[0]:+.0f}%" if not delhi_lock.empty else "-"
first, last = sp_summary["first_timestamp"][:10], sp_summary["last_timestamp"][:10]

FIGS = {name: {"light": None, "dark": None} for name in build_figs(THEMES["light"])}
for theme in THEMES:
    for name, fig in build_figs(THEMES[theme]).items():
        FIGS[name][theme] = json.loads(fig.to_json())


def chart(name, title, subtitle, source, extra=""):
    return f"""
<section class="card">
  <h3>{html.escape(title)}</h3>
  <p class="sub">{subtitle}</p>
  <div id="{name}" class="plot"></div>
  <p class="src">Computed with <b>{source}</b></p>
  {extra}
</section>"""


kpis = [
    (f"{int(sp_summary['joined_rows']):,}", "hourly station records processed"),
    (f"{sp_summary['stations_with_data']} · {sp_summary['cities']}", "monitoring stations · cities"),
    (f"{first[:7]} → {last[:7]}", "period covered (CPCB data)"),
    (f"{poor_share:.0f}%", "of station-hours (with AQI) were Poor, Very Poor or Severe"),
    (delhi_lock_txt, "Delhi PM2.5 in the 2020 lockdown vs 2019"),
    (validation, "MapReduce = Pig = Spark = pandas (cross-check)"),
]
kpi_html = "".join(f'<div class="kpi"><div class="kv">{html.escape(v)}</div><div class="kl">{html.escape(l)}</div></div>'
                   for v, l in kpis)

sections = [
    "<h2>1 · Long-term trend</h2>",
    '<div class="grid2">',
    chart("trend", "Annual mean PM2.5 by city", "City value per hour = mean of its reporting stations (CPCB method), "
          "then averaged over the year; shown only where PM2.5 covers at least 50% of the year's hours. "
          "2020 covers Jan-Jun only (and includes the lockdown), so compare it using the chart on the right.",
          "Hadoop MapReduce (cityhour -> yearly chain)",
          details(year_wide)),
    chart("trend_h1", "Jan-Jun mean PM2.5 (like-for-like)", "Same six months of every year, so 2020 is comparable.",
          "PySpark", details(h1_wide)),
    "</div>",
    chart("topn_tbl", "Top-5 most polluted cities each year", "Ranked by annual mean PM2.5 (µg/m³); chained "
          "MapReduce job reading the yearly job's output.", "Hadoop MapReduce (topn job)",
          f'<div class="tblwrap open">{table(topn_wide)}</div>').replace('<div id="topn_tbl" class="plot"></div>', ""),
    "<h2>2 · Seasons and the daily cycle</h2>",
    chart("heat", "Seasonality: mean PM2.5 by city and month", "All years pooled; cities ordered by overall "
          "mean (worst at top). Blank = fewer than 100 valid hours.", "Hadoop MapReduce (monthly job)",
          details(month_wide) + details(season_wide, "Season table (IMD seasons, PySpark)")),
    '<div class="grid2">',
    chart("diurnal_pm25", "Daily cycle of PM2.5", "Average for each hour of the day, all years.",
          "Apache Pig (01_diurnal.pig)", details(diurnal_wide)),
    chart("diurnal_no2", "Daily cycle of NO2 (traffic marker)", "Average for each hour of the day, all years.",
          "Apache Pig (01_diurnal.pig)"),
    "</div>",
    "<h2>3 · How often is the air unhealthy?</h2>",
    chart("bucket", "Share of station-hours in each AQI category", "CPCB AQI classes; Good and Satisfactory are merged "
          "(both AQI ≤ 100, the NAAQS-compliant range). Cities sorted by share of Poor-or-worse hours. "
          f"* Ahmedabad's AQI is inflated by implausible CO readings (mean {co_mean['Ahmedabad']:.1f} mg/m³ "
          f"against at most {co_mean.drop('Ahmedabad').max():.1f} in every other city), so its AQI-based "
          "results are not reliable.",
          "Hadoop MapReduce (bucket job)",
          details(pct.reset_index().rename(columns={"poor_or_worse": "Poor or worse"}), "Table view (% of hours)")),
    '<div class="grid2">',
    chart("severe", "Very Poor or Severe days in 2019", "Days whose mean AQI exceeded 300. * see note on Ahmedabad above.",
          "Spark SQL", details(sp_severe[sp_severe.year == 2019].drop(columns="year"), floatfmt="{:,.2f}")),
    chart("stations", "Top-10 hotspot monitoring stations", "Mean PM2.5 over all valid hours (at least 1000 hours).",
          "Apache Pig (03_top_stations.pig)", details(pig_top)),
    "</div>",
    "<h2>4 · Events: the COVID-19 lockdown and Diwali</h2>",
    chart("lockdown", "Lockdown impact: 25 Mar - 31 May 2020 vs 2019", "Negative = cleaner air in 2020. "
          "City-level averages; where a city added stations between 2019 and 2020 (e.g. Mumbai) use the "
          "matched-station table below.", "Apache Pig (02_lockdown.pig); confirmed by PySpark",
          details(pig_lock) + details(sp_lock_m, "Matched stations only (PySpark, at least 50% valid hours in both years)")),
    '<div class="grid2">',
    chart("diwali", "Diwali spike in PM2.5", "Daily mean PM2.5 from 7 days before to 7 days after Diwali, "
          "averaged over 2015-2019.", "PySpark", details(diwali_wide) + details(sp_diwali_sum, "Per-year summary")),
    chart("weekend", "Weekend effect on NO2", "Weekend vs weekday mean NO2 (negative = lower at weekends); cities with at least half a year of NO2 data.",
          "PySpark", details(sp_week, floatfmt="{:,.2f}")),
    "</div>",
    "<h2>5 · Pollutant relationships and data quality</h2>",
    '<div class="grid2">',
    chart("corr", "Correlation between pollutants", "Pearson r over all hourly records (pairs with both values).",
          "PySpark", details(corr_wide, floatfmt="{:,.3f}")),
    chart("missing", "Missing data per column", "Share of the 2.59 M hourly records with no value.",
          "Hadoop MapReduce (profile job, in-mapper combining)", details(mr_profile, floatfmt="{:,.2f}")),
    "</div>",
]
if "bench" in FIGS:
    sections += ["<h2>6 · Engines compared</h2>",
                 chart("bench", "Same query on three engines", "City x Year averages over 2.59 M rows, "
                       "end-to-end wall-clock time on this single-node cluster (includes job start-up).",
                       "tools/benchmark.py", details(timings) + details(mr_timing, "All MapReduce jobs"))]

page = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Air Quality Trend Analysis of Indian Cities (CPCB 2015-2020)</title>
<style>
:root {{ color-scheme: light; --page:#f9f9f9; --surface:#ffffff; --ink:#191919; --ink2:#666666;
        --ring:rgba(11,11,11,0.10); --grid:#e7e7e7; }}
:root[data-theme="dark"] {{ color-scheme: dark; --page:#0b0b0b; --surface:#191919; --ink:#efefef;
        --ink2:#9c9c9c; --ring:rgba(255,255,255,0.10); --grid:#303030; }}
* {{ box-sizing: border-box; }}
body {{ margin:0; background:var(--page); color:var(--ink); font-family:{FONT}; line-height:1.45; }}
header {{ padding:28px 32px 8px; max-width:1360px; margin:0 auto; display:flex; gap:24px;
          justify-content:space-between; align-items:flex-start; }}
h1 {{ font-size:26px; margin:0 0 6px; font-weight:650; letter-spacing:-0.01em; }}
.lede {{ color:var(--ink2); margin:0; max-width:880px; }}
main {{ max-width:1360px; margin:0 auto; padding:0 32px 48px; }}
h2 {{ font-size:18px; margin:34px 0 12px; font-weight:650; }}
.kpis {{ display:grid; grid-template-columns:repeat(auto-fit,minmax(190px,1fr)); gap:12px; margin-top:18px; }}
.kpi, .card {{ background:var(--surface); border-radius:12px; box-shadow:0 0 0 1px var(--ring); }}
.kpi {{ padding:16px 18px; }}
.kv {{ font-size:26px; font-weight:650; }}
.kl {{ color:var(--ink2); font-size:13px; margin-top:2px; }}
.grid2 {{ display:grid; grid-template-columns:repeat(auto-fit,minmax(560px,1fr)); gap:16px; }}
.card {{ padding:18px 20px 14px; margin-bottom:16px; min-width:0; }}
.card h3 {{ margin:0; font-size:16px; font-weight:650; }}
.sub {{ margin:4px 0 6px; color:var(--ink2); font-size:13px; }}
.src {{ margin:6px 0 0; color:var(--ink2); font-size:12px; }}
details {{ margin-top:8px; font-size:13px; }}
summary {{ cursor:pointer; color:var(--ink2); }}
.tblwrap {{ overflow-x:auto; margin-top:8px; }}
.tbl {{ border-collapse:collapse; font-size:12.5px; font-variant-numeric:tabular-nums; width:100%; }}
.tbl th, .tbl td {{ padding:4px 10px; text-align:right; border-bottom:1px solid var(--grid); white-space:nowrap; }}
.tbl th:first-child, .tbl td:first-child {{ text-align:left; }}
.tbl th {{ color:var(--ink2); font-weight:600; }}
button.theme {{ font:inherit; font-size:13px; color:var(--ink); background:var(--surface); border:0;
               box-shadow:0 0 0 1px var(--ring); border-radius:8px; padding:7px 12px; cursor:pointer; }}
footer {{ color:var(--ink2); font-size:12px; max-width:1360px; margin:0 auto; padding:0 32px 32px; }}
</style>
</head>
<body>
<header>
  <div>
    <h1>Air Quality Trend Analysis of Indian Cities</h1>
    <p class="lede">CPCB hourly monitoring data, {first} to {last}, analysed on a single-node big-data stack:
    <b>HDFS + Hadoop MapReduce</b> (Java), <b>Apache Pig</b> and <b>Apache Spark</b> (PySpark).
    Every chart names the engine that computed it; open "Table view" under any chart for the exact numbers.</p>
  </div>
  <button class="theme" id="themeBtn" type="button" aria-label="Toggle light or dark theme">Dark theme</button>
</header>
<main>
  <div class="kpis">{kpi_html}</div>
  {''.join(sections)}
</main>
<footer>Data: Central Pollution Control Board via Kaggle "Air Quality Data in India (2015-2020)" (CC0).
City values are means of station-hour readings. Generated by dashboard/build_dashboard.py.</footer>
<script>{get_plotlyjs()}</script>
<script>
const FIGS = {json.dumps(FIGS)};
const CONFIG = {{responsive: true, displaylogo: false,
                 modeBarButtonsToRemove: ["lasso2d", "select2d", "autoScale2d", "toggleSpikelines"]}};
function render(theme) {{
  document.documentElement.dataset.theme = theme;
  document.getElementById("themeBtn").textContent = theme === "dark" ? "Light theme" : "Dark theme";
  for (const [id, f] of Object.entries(FIGS)) {{
    const el = document.getElementById(id);
    if (el) Plotly.react(el, f[theme].data, f[theme].layout, CONFIG);
  }}
}}
let theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
document.getElementById("themeBtn").addEventListener("click", () => {{
  theme = theme === "dark" ? "light" : "dark"; render(theme); }});
render(theme);
</script>
</body>
</html>"""

os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, "w", encoding="utf-8") as fh:
    fh.write(page)
print(f"[dashboard] wrote {OUT} ({os.path.getsize(OUT) / 1e6:.1f} MB, {len(FIGS)} charts)")
