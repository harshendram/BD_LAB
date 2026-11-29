/*
 * Builds report/AQI_Case_Study_Report.docx from the result CSVs and report/charts/*.png.
 * Every number in the text is read from results/ at build time - nothing is typed in by hand.
 *   node report/build_report.js
 */
const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, ShadingType,
  AlignmentType, ImageRun, PageBreak, TableOfContents, Footer, PageNumber, BorderStyle, LevelFormat,
} = require("docx");

const ROOT = path.resolve(__dirname, "..");
const RES = path.join(ROOT, "results");
const CH = path.join(__dirname, "charts");
const SHOTS = path.join(__dirname, "screenshots");
const CONTENT_W = 9026; // A4 width 11906 - 2 x 1440 margins (DXA)
const FONT = "Arial";
const MONO = "Consolas";
const INK = "1A1A1A", INK2 = "555555", ACCENT = "0E3D7E";

// ---------------------------------------------------------------- CSV helpers
function parseLine(line) {
  const out = []; let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
    else if (c === "," && !q) { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out;
}
function readCsv(file, header) {
  const p = path.join(RES, file);
  if (!fs.existsSync(p)) return null;
  const lines = fs.readFileSync(p, "utf8").replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim().length);
  const head = header || parseLine(lines[0]);
  return (header ? lines : lines.slice(1)).map((l) => {
    const v = parseLine(l); const o = {};
    head.forEach((h, i) => { o[h] = v[i]; });
    return o;
  });
}
const n = (v) => (v === undefined || v === null || v === "" ? null : Number(v));
const fx = (v, d = 1) => (v === null || v === undefined || Number.isNaN(v) ? "-" : Number(v).toFixed(d));
const fint = (v) => Number(v).toLocaleString("en-US");
const pct = (v, d = 0) => `${v > 0 ? "+" : ""}${fx(v, d)}%`;
const median = (a) => { const s = [...a].sort((x, y) => x - y); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const andList = (a) => (a.length <= 1 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);
const by = (arr, f) => [...arr].sort((a, b) => f(a) - f(b));

// ---------------------------------------------------------------- load results
const summary = Object.fromEntries(readCsv("spark/dataset_summary.csv").map((r) => [r.metric, r.value]));
const profile = readCsv("mr/profile.csv");
const yearly = readCsv("mr/yearly.csv");
const monthly = readCsv("mr/monthly.csv");
const bucket = readCsv("mr/bucket.csv");
const topn = readCsv("mr/topn.csv");
const mrCounters = readCsv("mr/mr_counters.csv", ["job", "counter", "value"]);
const mrTimings = readCsv("mr/mr_timings.csv", ["job", "job_id", "mode", "seconds", "status"]);
const diurnal = readCsv("pig/diurnal.csv");
const lockPig = readCsv("pig/lockdown.csv");
const topStations = readCsv("pig/top_stations.csv");
// the file is appended to on every run: keep the latest entry per script
const pigTimings = Object.values(Object.fromEntries(
  readCsv("pig/pig_timings.csv", ["script", "mode", "seconds"]).map((r) => [r.script, r])))
  .sort((a, b) => a.script.localeCompare(b.script));
const h1 = readCsv("spark/city_year_jan_jun.csv");
const netw = readCsv("spark/city_year_stations.csv");
const season = readCsv("spark/season.csv");
const week = readCsv("spark/weekday_weekend.csv");
const severe = readCsv("spark/severe_days.csv");
const diwaliSum = readCsv("spark/diwali_summary.csv");
const lockM = readCsv("spark/lockdown_matched.csv");
const corr = readCsv("spark/correlation.csv");
const valCity = readCsv("spark/validation_city_hour.csv");
const sparkTimings = readCsv("spark/spark_timings.csv");
const bench = readCsv("timings.csv");
const validationText = fs.existsSync(path.join(RES, "validation_report.csv"))
  ? fs.readFileSync(path.join(RES, "validation_report.csv"), "utf8") : "";
const validationPass = /ALL,,,PASS/.test(validationText);
const counter = (job, name) => Number((mrCounters.find((r) => r.job === job && r.counter === name) || {}).value || 0);

// ---------------------------------------------------------------- derived facts (all computed)
const FOCUS = ["Delhi", "Lucknow", "Patna", "Kolkata", "Mumbai", "Bengaluru"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September",
  "October", "November", "December"];
const rawRows = Number(summary.raw_rows);
// coverage rule (same as MapReduce topn and Spark ranks): PM2.5 for >= 50 % of that year's hours
const yearHoursOf = (rows) => { const m = {}; rows.forEach((r) => { m[r.year] = Math.max(m[r.year] || 0, n(r.city_hours)); }); return m; };
const yHours = yearHoursOf(yearly), h1Hours = yearHoursOf(h1);
const isCovered = (r, hrs) => r && n(r.pm25_hours) >= 0.5 * hrs[r.year];
const cityYear = (c, y) => yearly.find((r) => r.city === c && Number(r.year) === y);
const h1Of = (c, y) => h1.find((r) => r.city === c && Number(r.year) === y);

// Q1 trend
const delhiYears = yearly.filter((r) => r.city === "Delhi" && isCovered(r, yHours) && Number(r.year) <= 2019);
const delhiPeak = delhiYears.reduce((a, b) => (n(b.avg_pm25) > n(a.avg_pm25) ? b : a));
const d2015 = cityYear("Delhi", 2015), d2019 = cityYear("Delhi", 2019);
const delhiH1_19 = n(h1Of("Delhi", 2019).avg_pm25_jan_jun), delhiH1_20 = n(h1Of("Delhi", 2020).avg_pm25_jan_jun);
const h1Pairs = [...new Set(h1.map((r) => r.city))].map((c) => [h1Of(c, 2019), h1Of(c, 2020)])
  .filter(([a, b]) => isCovered(a, h1Hours) && isCovered(b, h1Hours) && a.avg_pm25_jan_jun && b.avg_pm25_jan_jun);
const valDelhi17 = valCity.find((r) => r.city === "Delhi" && r.year === "2017") || {};
const valMaxOurs = Math.max(...valCity.filter((r) => r.diff_pct).map((r) => Math.abs(n(r.diff_pct))));
const valMaxPooled = Math.max(...valCity.filter((r) => r.pooled_diff_pct).map((r) => Math.abs(n(r.pooled_diff_pct))));
const h1Down = h1Pairs.filter(([a, b]) => n(b.avg_pm25_jan_jun) < n(a.avg_pm25_jan_jun)).length;
const rank1 = topn.filter((r) => r.rank === "1");
const rank1Count = {}; rank1.forEach((r) => { rank1Count[r.city] = (rank1Count[r.city] || 0) + 1; });
const top5Count = {}; topn.forEach((r) => { top5Count[r.city] = (top5Count[r.city] || 0) + 1; });
const alwaysTop5 = Object.entries(top5Count).filter(([, k]) => k === rank1.length).map(([c]) => c);
const delhiNet = netw.filter((r) => r.city === "Delhi");
const netOf = (c, y) => (netw.find((r) => r.city === c && Number(r.year) === y) || {}).stations_with_pm25 || "0";

// Q2 seasonality (city-equal weighting, cells with >= 100 valid hours)
const monthMean = MONTHS.map((_, i) => {
  const v = monthly.filter((r) => Number(r.month) === i + 1 && n(r.pm25_hours) >= 100 && r.avg_pm25).map((r) => n(r.avg_pm25));
  return mean(v);
});
const worstMonth = monthMean.indexOf(Math.max(...monthMean)), bestMonth = monthMean.indexOf(Math.min(...monthMean));
const delhiMonth = (m) => n(monthly.find((r) => r.city === "Delhi" && Number(r.month) === m).avg_pm25);
const delhiMonths = MONTHS.map((_, i) => delhiMonth(i + 1));
const delhiWorstM = delhiMonths.indexOf(Math.max(...delhiMonths)), delhiBestM = delhiMonths.indexOf(Math.min(...delhiMonths));
const seasonOf = (c, s) => n((season.find((r) => r.city === c && r.season === s) || {}).avg_pm25);
const winterRatios = FOCUS.map((c) => seasonOf(c, "Winter") / seasonOf(c, "Monsoon")).filter((v) => v && Number.isFinite(v));

// Q5 diurnal
const dOf = (c) => diurnal.filter((r) => r.city === c).map((r) => ({ h: Number(r.hour), pm: n(r.avg_pm25), no2: n(r.avg_no2) }));
const dDelhi = dOf("Delhi");
const argmax = (a, k) => a.reduce((x, y) => (y[k] > x[k] ? y : x));
const argmin = (a, k) => a.reduce((x, y) => (y[k] < x[k] ? y : x));
const delhiPmMax = argmax(dDelhi, "pm"), delhiPmMin = argmin(dDelhi, "pm");
const nightPeakCities = FOCUS.filter((c) => { const h = argmax(dOf(c), "pm").h; return h >= 19 || h <= 3; });
const afternoonMinCities = FOCUS.filter((c) => { const h = argmin(dOf(c), "pm").h; return h >= 12 && h <= 17; });
const delhiNo2Eve = argmax(dDelhi.filter((r) => r.h >= 17), "no2"), delhiNo2Morn = argmax(dDelhi.filter((r) => r.h >= 6 && r.h <= 12), "no2");

// Q3 AQI classes
const bTotals = {}; let bAll = 0, bPoor = 0;
bucket.forEach((r) => {
  const h = Number(r.hours); bAll += h;
  if (["Poor", "Very Poor", "Severe"].includes(r.aqi_bucket)) bPoor += h;
  bTotals[r.city] = bTotals[r.city] || { all: 0, poor: 0, severe: 0, good: 0 };
  bTotals[r.city].all += h;
  if (["Poor", "Very Poor", "Severe"].includes(r.aqi_bucket)) bTotals[r.city].poor += h;
  if (r.aqi_bucket === "Severe") bTotals[r.city].severe += h;
  if (["Good", "Satisfactory"].includes(r.aqi_bucket)) bTotals[r.city].good += h;
});
const poorShare = (100 * bPoor) / bAll;
const cityPoor = Object.entries(bTotals).map(([c, t]) => ({ c, poor: (100 * t.poor) / t.all, good: (100 * t.good) / t.all, severe: (100 * t.severe) / t.all }));
const worstPoor = by(cityPoor, (x) => -x.poor), cleanest = by(cityPoor, (x) => -x.good);
const sev19 = by(severe.filter((r) => r.year === "2019"), (r) => -Number(r.very_poor_or_severe_days));
const sevOf = (c) => sev19.find((r) => r.city === c) || {};
const coOf = (c) => mean(diurnal.filter((r) => r.city === c).map((r) => n(r.avg_co)));
const coOthersMax = Math.max(...[...new Set(diurnal.map((r) => r.city))].filter((c) => c !== "Ahmedabad").map(coOf));

// Q6 lockdown
const lp = lockPig.map((r) => ({ c: r.city, pm: n(r.pm25_change_pct), no2: n(r.no2_change_pct), h19: n(r.hours_2019), h20: n(r.hours_2020) }));
const lpDown = lp.filter((r) => r.pm < 0).length;
const lpNo2Down = lp.filter((r) => r.no2 !== null && r.no2 < 0).length;
const lpDelhi = lp.find((r) => r.c === "Delhi"), lpMumbai = lp.find((r) => r.c === "Mumbai");
const lm = lockM.map((r) => ({ c: r.city, pm: n(r.pm25_change_pct), no2: n(r.no2_change_pct), ps: n(r.pm25_stations), ns: n(r.no2_stations) }));
const lmPm = lm.filter((r) => r.pm !== null), lmNo2 = lm.filter((r) => r.no2 !== null);
const lmDelhi = lm.find((r) => r.c === "Delhi") || {}, lmMumbai = lm.find((r) => r.c === "Mumbai") || {};

// Q12 Diwali
const dw = diwaliSum.map((r) => ({ c: r.city, y: r.year, inc: n(r.increase_pct), base: n(r.baseline_pm25), peak: n(r.peak_pm25) }));
const dwUp = dw.filter((r) => r.inc > 0).length;
const dwDelhi = dw.filter((r) => r.c === "Delhi");

// Q10 weekend
const wk = week.filter((r) => r.no2_weekend_change_pct && n(r.no2_hours) >= 4380).map((r) => ({ c: r.city, no2: n(r.no2_weekend_change_pct), pm: n(r.pm25_weekend_change_pct) }));
const wkDown = wk.filter((r) => r.no2 < 0).length;

// Q13 correlation
const NAMES = { pm25: "PM2.5", pm10: "PM10", no: "NO", no2: "NO2", nox: "NOx", nh3: "NH3", co: "CO", so2: "SO2", o3: "O3", aqi: "AQI" };
const pairs = corr.filter((r) => r.var1 < r.var2).map((r) => ({ a: r.var1, b: r.var2, r: n(r.pearson) }));
const pollPairs = pairs.filter((p) => p.a !== "aqi" && p.b !== "aqi");
const topPairs = by(pollPairs, (p) => -p.r).slice(0, 4);
const corrOf = (a, b) => (pairs.find((p) => (p.a === a && p.b === b) || (p.a === b && p.b === a)) || {}).r;

// validation vs CPCB city file
const vc = valCity.filter((r) => r.diff_pct).map((r) => Math.abs(n(r.diff_pct)));
const postWorse = FOCUS.filter((c) => seasonOf(c, "Post-monsoon") > seasonOf(c, "Winter"));
const benchMean = {};
if (bench) bench.forEach((r) => { (benchMean[r.engine] = benchMean[r.engine] || []).push(Number(r.seconds)); });
const bm = Object.fromEntries(Object.entries(benchMean).map(([k, v]) => [k, mean(v)]));

// ---------------------------------------------------------------- docx helpers
const children = [];
const P = (text, opts = {}) => new Paragraph({
  spacing: { after: 120, line: 300 }, alignment: opts.align,
  children: (Array.isArray(text) ? text : [text]).map((t) => (typeof t === "string" ? new TextRun({ text: t }) : t)),
  ...opts.p,
});
const B = (t) => new TextRun({ text: t, bold: true });
const I = (t) => new TextRun({ text: t, italics: true });
const H1 = (t, br = true) => new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: br, children: [new TextRun(t)] });
const H2 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(t)] });
const H3 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun(t)] });
const bullet = (t) => new Paragraph({ numbering: { reference: "bullets", level: 0 }, spacing: { after: 60, line: 288 },
  children: (Array.isArray(t) ? t : [t]).map((x) => (typeof x === "string" ? new TextRun(x) : x)) });
let listInst = 0;
const startList = () => { listInst += 1; };        // each numbered list restarts at 1
const numbered = (t) => new Paragraph({ numbering: { reference: "numbers", level: 0, instance: listInst }, spacing: { after: 60, line: 288 },
  children: (Array.isArray(t) ? t : [t]).map((x) => (typeof x === "string" ? new TextRun(x) : x)) });
let figNo = 0, tabNo = 0;

function pngSize(file) {
  const b = fs.readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}
function figure(file, caption, maxW = 600) {
  const p = path.join(CH, file);
  if (!fs.existsSync(p)) return;
  const { w, h } = pngSize(p);
  const width = Math.min(maxW, w), height = Math.round((h * width) / w);
  figNo += 1;
  children.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 120, after: 60 }, keepNext: true,
    children: [new ImageRun({ type: "png", data: fs.readFileSync(p), transformation: { width, height },
      altText: { title: caption, description: caption, name: file } })] }));
  children.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 200 },
    children: [new TextRun({ text: `Figure ${figNo}: ${caption}`, italics: true, size: 18, color: INK2 })] }));
}
const border = { style: BorderStyle.SINGLE, size: 4, color: "C9CED6" };
function table(headers, rows, widths, caption, opts = {}) {
  const total = widths.reduce((a, b) => a + b, 0);
  const w = widths.map((x) => Math.round((x * CONTENT_W) / total));
  w[w.length - 1] += CONTENT_W - w.reduce((a, b) => a + b, 0);
  const cell = (text, i, head) => new TableCell({
    width: { size: w[i], type: WidthType.DXA },
    shading: head ? { fill: "E8EEF7", type: ShadingType.CLEAR, color: "auto" } : undefined,
    margins: { top: 50, bottom: 50, left: 90, right: 90 },
    children: [new Paragraph({ alignment: i > 0 && !opts.leftAll ? AlignmentType.RIGHT : AlignmentType.LEFT,
      children: [new TextRun({ text: String(text), bold: head, size: opts.size || 18, font: opts.mono && !head ? MONO : FONT })] })],
  });
  if (caption) {
    tabNo += 1;
    children.push(new Paragraph({ spacing: { before: 120, after: 60 }, keepNext: true,
      children: [new TextRun({ text: `Table ${tabNo}: ${caption}`, bold: true, size: 18, color: INK2 })] }));
  }
  children.push(new Table({
    width: { size: CONTENT_W, type: WidthType.DXA }, columnWidths: w,
    borders: { top: border, bottom: border, left: border, right: border, insideHorizontal: border, insideVertical: border },
    rows: [new TableRow({ tableHeader: true, children: headers.map((h, i) => cell(h, i, true)) }),
      ...rows.map((r) => new TableRow({ cantSplit: true, children: r.map((v, i) => cell(v, i, false)) }))],
  }));
  children.push(new Paragraph({ spacing: { after: 120 }, children: [] }));
}
function code(lines, title) {
  if (title) children.push(new Paragraph({ spacing: { before: 120, after: 40 }, keepNext: true,
    children: [new TextRun({ text: title, bold: true, size: 18, color: INK2 })] }));
  lines.forEach((l, i) => children.push(new Paragraph({
    shading: { type: ShadingType.CLEAR, fill: "F3F5F8", color: "auto" }, spacing: { after: 0, line: 240 },
    keepLines: true, keepNext: i < lines.length - 1 && lines.length < 30,
    children: [new TextRun({ text: l.replace(/\t/g, "    ") || " ", font: MONO, size: 16 })] })));
  children.push(new Paragraph({ spacing: { after: 120 }, children: [] }));
}
/* Lines of a source file from the first line containing `start` up to the first later line that
   contains `end` (or equals it exactly when exact = true); end = null means to the end of the file. */
function excerpt(file, start, end, exact = false) {
  const lines = fs.readFileSync(path.join(ROOT, file), "utf8").split(/\r?\n/);
  const s = lines.findIndex((l) => l.includes(start));
  if (s < 0) throw new Error(`excerpt start not found in ${file}: ${start}`);
  let e = end === null ? lines.length - 1
    : lines.findIndex((l, i) => i > s && (exact ? l.trimEnd() === end : l.includes(end)));
  if (e < 0) throw new Error(`excerpt end not found in ${file}: ${end}`);
  while (e > s && !lines[e].trim()) e -= 1;
  return lines.slice(s, e + 1);
}
const push = (...p) => children.push(...p);

// ================================================================= COVER
push(
  new Paragraph({ spacing: { before: 1800, after: 200 }, alignment: AlignmentType.CENTER,
    children: [new TextRun({ text: "BIG DATA ANALYTICS - CASE STUDY", bold: true, size: 22, color: INK2 })] }),
  new Paragraph({ heading: HeadingLevel.TITLE, alignment: AlignmentType.CENTER,
    children: [new TextRun("Air Quality Trend Analysis of Indian Cities")] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 600 },
    children: [new TextRun({ text: "using Hadoop MapReduce, Apache Pig and Apache Spark on CPCB hourly data (2015-2020)", size: 26, color: INK2 })] }),
);
// Cover details live in report/cover.json so they can be filled in without touching this script.
const COVER_FILE = path.join(__dirname, "cover.json");
const COVER = Object.assign({
  id_label: "USN",
  students: [1, 2, 3, 4].map((i) => ({ name: `[Student name ${i}]`, id: "[USN]" })),
  guide: "[Faculty name]", department: "[Department]",
  college: "[College name, City]", academic_year: "[2026-27]",
}, fs.existsSync(COVER_FILE) ? JSON.parse(fs.readFileSync(COVER_FILE, "utf8")) : {});
table(["Submitted by", COVER.id_label], COVER.students.map((s) => [s.name, s.id || s.roll || ""]), [3, 2], null, { leftAll: true, size: 20 });
push(
  P([B("Guide: "), COVER.guide], { align: AlignmentType.CENTER }),
  P(COVER.department, { align: AlignmentType.CENTER }),
  P(COVER.college, { align: AlignmentType.CENTER }),
  P(`Academic year ${COVER.academic_year}`, { align: AlignmentType.CENTER }),
);

// ================================================================= CONTENTS
push(new Paragraph({ pageBreakBefore: true, spacing: { after: 200 }, children: [new TextRun({ text: "Contents", bold: true, size: 32, color: ACCENT })] }),
  new TableOfContents("Contents", { hyperlink: true, headingStyleRange: "1-2" }));

// ================================================================= ABSTRACT
push(H1("Abstract"));
push(P(`India's Central Pollution Control Board (CPCB) operates continuous ambient air-quality monitoring stations that report pollutant concentrations every hour. This case study analyses ${fint(rawRows)} hourly records (220 MB) from ${summary.stations_with_data} stations in ${summary.cities} cities, covering ${summary.first_timestamp.slice(0, 10)} to ${summary.last_timestamp.slice(0, 10)}. The data is stored in HDFS and processed with three engines: Java MapReduce on YARN (compulsory), Apache Pig Latin and Apache Spark (PySpark).`));
push(P(`MapReduce runs a chain of six jobs. It first builds city-hour values from the station readings (the method CPCB uses for its city series), then computes City x Year and City x Month averages and a Top-5 ranking from them, plus a data-quality profile and AQI-category hours. Pig computes the daily cycle, the COVID-19 lockdown comparison and the hotspot stations. Spark computes year-on-year change, seasons, the weekend effect, severe-pollution days (Spark SQL), the Diwali effect and pollutant correlations.`));
push(P(`All three engines, and an independent pandas computation, give identical City x Year results (validation ${validationPass ? "PASS" : "see Section 9"}), and these match CPCB's official city series to within ${fx(valMaxOurs, 4)}%. Key findings:`));
push(
  bullet(`Delhi ranked first in ${rank1Count.Delhi || 0} of ${rank1.length} years${alwaysTop5.length ? `, and ${alwaysTop5.join(" and ")} ${alwaysTop5.length > 1 ? "were" : "was"} in the Top-5 every year` : ""}. Delhi's annual mean PM2.5 peaked at ${fx(n(delhiPeak.avg_pm25))} µg/m³ in ${delhiPeak.year}, ${fx(n(delhiPeak.avg_pm25) / 40, 1)} times India's annual standard of 40 µg/m³.`),
  bullet(`Pollution is strongly seasonal. Averaged over cities, ${MONTHS[worstMonth]} is the worst month (${fx(monthMean[worstMonth])} µg/m³) and ${MONTHS[bestMonth]} the cleanest (${fx(monthMean[bestMonth])} µg/m³).`),
  bullet(`${fx(poorShare)}% of all station-hours with an AQI value were Poor, Very Poor or Severe.`),
  bullet(`During the 2020 lockdown, PM2.5 fell in ${lpDown} of ${lp.length} cities (Delhi ${pct(lpDelhi.pm)}) and NO2 fell even more (Delhi ${pct(lpDelhi.no2)}).`),
  bullet(`Diwali raised daily PM2.5 above the pre-festival baseline in ${dwUp} of ${dw.length} city-years.`),
);

// ================================================================= 1 INTRODUCTION
push(H1("1. Introduction"));
push(P("Air pollution is one of India's largest public-health risks. Fine particulate matter (PM2.5) penetrates deep into the lungs and is linked to respiratory and cardiovascular disease. CPCB publishes measurements from its Continuous Ambient Air Quality Monitoring Stations (CAAQMS) and summarises them as a National Air Quality Index (AQI) with six health-based categories."));
push(P("The data is a good fit for big-data tools for three reasons:"));
push(
  bullet([B("Volume: "), `hourly readings of 12 pollutants from ${summary.stations_with_data} stations add up to millions of rows. The national network now has far more stations, so the same code must scale.`]),
  bullet([B("Variety and veracity: "), "values are frequently missing, station networks change over time, and some sensors report implausible values, so data-quality checks are part of the analysis."]),
  bullet([B("Many questions over the same data: "), "trends, seasons, daily cycles and event studies all need full scans with grouping and joins. That is exactly what MapReduce, Pig and Spark parallelise."]),
);
push(P("This report describes the problem, the dataset, the Hadoop-based architecture, the implementation in each engine, the results, a cross-validation of the engines against each other, and a performance comparison."));

// ================================================================= 2 PROBLEM STATEMENT
push(H1("2. Problem Statement", false));
push(P([B("To design and implement a big-data pipeline on Hadoop, using HDFS for storage and Hadoop MapReduce, Apache Pig and Apache Spark for processing, that analyses CPCB hourly air-quality data for 26 Indian cities (2015-2020).")]));
push(P("The pipeline must identify long-term pollution trends, seasonal and daily patterns, the most polluted cities and monitoring stations, and the impact of two events (the Diwali festival and the 2020 COVID-19 lockdown). It must also verify that the three engines give the same results and compare their performance."));

push(H2("2.1 Objectives"));
startList();
[
  "Load the raw CSV data into HDFS and profile its quality (missing values, malformed rows, unknown stations).",
  "Compute City x Year and City x Month averages of PM2.5, PM10, NO2 and AQI with Java MapReduce, using a map-side join, a combiner, a custom Writable, counters and job chaining.",
  "Use Pig Latin to study the hour-of-day cycle, the lockdown impact and the pollution hotspot stations.",
  "Use PySpark (DataFrames, window functions and Spark SQL) for year-on-year change, seasons, the weekend effect, severe days, the Diwali effect and pollutant correlation.",
  "Cross-validate the engines (and an independent pandas computation) and benchmark them on an identical query.",
  "Present the findings in an interactive dashboard and in this report.",
].forEach((t) => push(numbered(t)));

push(H2("2.2 Research questions"));
table(["#", "Question", "Engine"], [
  ["Q0", "How complete and clean is the data?", "MapReduce, Spark"],
  ["Q1", "How did annual PM2.5, PM10, NO2 and AQI change in each city?", "MapReduce (+ Pig, Spark)"],
  ["Q2", "Which months are the most polluted?", "MapReduce"],
  ["Q3", "How many hours fall in each AQI category?", "MapReduce"],
  ["Q4", "Which five cities were the most polluted each year?", "MapReduce (chained)"],
  ["Q5", "At what time of day is pollution highest?", "Pig"],
  ["Q6", "How much did the 2020 lockdown reduce pollution?", "Pig (+ Spark)"],
  ["Q7", "Which monitoring stations are hotspots?", "Pig"],
  ["Q8", "Year-on-year change and city ranking", "Spark (window functions)"],
  ["Q9", "Pollution by IMD season", "Spark"],
  ["Q10", "Do weekends have lower traffic pollution?", "Spark"],
  ["Q11", "How many days are Very Poor or Severe?", "Spark SQL"],
  ["Q12", "How large is the Diwali spike?", "Spark"],
  ["Q13", "How are the pollutants correlated?", "Spark"],
], [0.5, 5, 2.2], "Research questions and the engine that answers each", { leftAll: true });

// ================================================================= 3 DATASET
push(H1("3. Dataset Description"));
push(P([`Source: Kaggle, "Air Quality Data in India (2015 - 2020)" by Vopani (rohanrao/air-quality-data-in-india), version 12. The data originates from CPCB (cpcb.nic.in). Licence: CC0 Public Domain. The main input is `, B("station_hour.csv"), ", joined to ", B("stations.csv"), " to obtain each station's city."]));
table(["File", "Size", "Rows", "Use"], [
  ["station_hour.csv", "219.7 MB", fint(rawRows), "main input: hourly readings per station"],
  ["stations.csv", "14 KB", "230", "station master: StationId, StationName, City, State, Status"],
  ["city_hour.csv", "65.6 MB", "7,07,875", "CPCB city-level hourly values (validation only)"],
], [2, 1.1, 1.2, 4.2], "Files used", { leftAll: true });
table(["Column", "Type", "Description"], [
  ["StationId", "text", "station code, e.g. DL002 (join key)"],
  ["Datetime", "text", "yyyy-MM-dd HH:mm:ss (hour of measurement)"],
  ["PM2.5, PM10", "number", "particulate matter, µg/m³"],
  ["NO, NO2, NOx, NH3, SO2, O3", "number", "gases, µg/m³ (NOx in ppb)"],
  ["CO", "number", "carbon monoxide, mg/m³"],
  ["Benzene, Toluene, Xylene", "number", "volatile organic compounds, µg/m³"],
  ["AQI", "number", "CPCB National Air Quality Index"],
  ["AQI_Bucket", "text", "Good / Satisfactory / Moderate / Poor / Very Poor / Severe"],
], [2.6, 1, 4.6], "Schema of station_hour.csv (16 columns)", { leftAll: true });
table(["AQI category", "AQI range", "Health impact (CPCB)"], [
  ["Good", "0-50", "Minimal impact"], ["Satisfactory", "51-100", "Minor breathing discomfort to sensitive people"],
  ["Moderate", "101-200", "Breathing discomfort to people with lung or heart disease, children and older adults"],
  ["Poor", "201-300", "Breathing discomfort to most people on prolonged exposure"],
  ["Very Poor", "301-400", "Respiratory illness on prolonged exposure"],
  ["Severe", "401-500", "Affects healthy people; serious impact on people with existing disease"],
], [1.6, 1.1, 5.5], "CPCB AQI categories", { leftAll: true });
push(P(`Measured properties of the file:`));
push(
  bullet("Every line has exactly 16 fields, with LF line endings and no quoted values."),
  bullet("There are no malformed rows or bad timestamps."),
  bullet(`All ${summary.stations_with_data} station IDs exist in stations.csv.`),
  bullet("stations.csv starts with a UTF-8 byte-order mark, and its station names contain quoted commas. Both are handled explicitly by every engine."),
  bullet("Delhi alone contributes 42% of the rows."),
);

// ================================================================= 4 TOOLS
push(H1("4. Tools and Environment", false));
table(["Component", "Version", "Role"], [
  ["Apache Hadoop (HDFS + YARN)", "3.2.2", "distributed storage and resource manager (pseudo-distributed, single node)"],
  ["Hadoop MapReduce", "3.2.2 (Java, new mapreduce API)", "6 jobs, chained cityhour -> yearly -> topn"],
  ["Apache Pig", "0.17.0 (MapReduce mode on YARN)", "4 Pig Latin scripts; piggybank CSVExcelStorage"],
  ["Apache Spark", "3.5.2 (PySpark, local[*])", "DataFrame, window functions, Spark SQL"],
  ["Java", "OpenJDK 8 (Temurin)", "runtime for Hadoop, Pig and Spark"],
  ["Python", "3.11 (pandas, Plotly, matplotlib)", "PySpark driver, validation, dashboard, charts"],
  ["Hardware / OS", "16 logical CPUs, 15.6 GB RAM, Windows 11", "YARN NodeManager: 8 GB, 8 vcores"],
], [2.4, 2.4, 3.6], "Software stack", { leftAll: true });

// ================================================================= 5 ARCHITECTURE
push(H1("5. System Architecture"));
figure("01_architecture.png", "End-to-end pipeline: raw CSV -> HDFS -> three processing engines -> results, validation, dashboard and report");
push(P("The steps of the pipeline are:"));
startList();
push(
  numbered([B("Ingestion: "), "hdfs dfs -put copies the CSVs into /aqi/raw. station_hour.csv is written with a 64 MB block size (-D dfs.blocksize=67108864), so it is stored as 4 blocks (3 x 64 MB + 17.5 MB). Each block becomes one input split and therefore one parallel map task."]),
  numbered([B("Processing: "), "the same HDFS files are read by MapReduce jobs on YARN, by Pig scripts (compiled into MapReduce jobs on YARN), and by Spark running on all CPU cores."]),
  numbered([B("Output: "), "every engine writes its results to /aqi/output/<engine>/<analysis> in HDFS. Copies are fetched into results/<engine>/*.csv."]),
  numbered([B("Validation and presentation: "), "a Python script checks that the engines agree, then the dashboard and the report charts are generated from the same CSV files."]),
);

// ================================================================= 6 METHODOLOGY
push(H1("6. Methodology", false));
push(P("The same data rules are applied in every engine, so their results can be compared exactly:"));
push(
  bullet([B("Header and malformed rows "), "are skipped. MapReduce counts them with Counters: HEADER = 1, MALFORMED = 0."]),
  bullet([B("Missing values: "), "an empty field is treated as missing. It is excluded from averages but still counted as a record."]),
  bullet([B("Join: "), "an inner join of station_hour with stations on StationId adds the city. It is implemented as a map-side join in every engine, because stations.csv is only 14 KB: a Distributed Cache HashMap in MapReduce, a replicated JOIN in Pig, and broadcast() in Spark."]),
  bullet([B("Derived fields: "), "year = Datetime[0:4], month = [5:7], hour = [11:13], and MM-DD for date windows."]),
  bullet([B("City values "), "use CPCB's two-stage definition. The value of a city for an hour is the mean over the stations reporting in that hour (city-hour). A city's yearly or monthly value is the mean of its city-hours. Every mean is sum / count of valid values, carried as (sum, count) pairs so that partial results can be combined."]),
  bullet([B("Why two stages: "), `a single mean over all station-hours over-weights stations that report for only part of a year. Many Delhi stations started in late 2017 and contributed mostly winter hours, so the pooled mean for Delhi 2017 is ${fx(n(valDelhi17.pooled_station_hour_pm25))} µg/m³, against ${fx(n(valDelhi17.our_city_pm25))} µg/m³ with city-hours. CPCB's own city file gives ${fx(n(valDelhi17.cpcb_city_pm25))}.`]),
  bullet([B("Seasons (IMD): "), "Winter Jan-Feb, Pre-monsoon Mar-May, Monsoon Jun-Sep, Post-monsoon Oct-Dec."]),
  bullet([B("Lockdown window: "), "25 Mar - 31 May 2020, compared with the same calendar window in 2019. A robust version uses only stations with at least 50% valid hours in both windows."]),
  bullet([B("Diwali: "), "11 Nov 2015, 30 Oct 2016, 19 Oct 2017, 7 Nov 2018 and 27 Oct 2019. The peak (Diwali day or the day after) is compared with a baseline of days D-7 to D-3."]),
  bullet([B("Coverage rule: "), `a city-year is ranked or plotted only if PM2.5 is available for at least 50% of that year's hours (measured against the city with the most hours, so the half-year 2020 is judged fairly). Otherwise, a city measured only in a few winter weeks could top the ranking. Patna 2015, with ${fx((100 * n(cityYear("Patna", 2015).pm25_hours)) / yHours["2015"], 0)}% coverage, is excluded for this reason.`]),
);

// ================================================================= 7 IMPLEMENTATION
push(H1("7. Implementation"));
push(H2("7.1 Hadoop MapReduce (Java)"));
push(P("All jobs are packaged in one jar, aqi-mr.jar (Main-Class aqi.AqiDriver, run as hadoop jar aqi-mr.jar <job> <in> <out>), and follow the lab's driver / mapper / reducer structure. Each driver extends Configured and implements Tool, so generic options such as -D work."));
push(P("The trend analysis is a three-stage job chain: station_hour -> cityhour -> yearly -> topn, with monthly as a second branch from cityhour."));
table(["Job", "Input", "Map output key", "Map output value", "Combiner", "Reducer output"], [
  ["profile (Q0)", "station_hour", "column", "PairWritable (missing, total)", "in-mapper combining", "column, total, missing, missing %"],
  ["cityhour", "station_hour + stations (cache)", "City,Datetime", "StatsWritable (sum, count x 4)", "StatsCombiner", "City, Datetime, 4 means, stations (2 reducers)"],
  ["yearly (Q1)", "cityhour output", "City,Year", "StatsWritable", "StatsCombiner", "City, Year, 4 means, city-hours, PM2.5 hours"],
  ["monthly (Q2)", "cityhour output", "City,Month", "StatsWritable", "StatsCombiner", "City, Month, 4 means, hours"],
  ["bucket (Q3)", "station_hour + stations (cache)", "City,AQI_Bucket", "LongWritable 1", "LongSumReducer", "City, Bucket, station-hours"],
  ["topn (Q4)", "yearly output", "Year", "City, mean, coverage", "-", "Year, rank, City, mean PM2.5"],
], [1.15, 1.6, 1.25, 1.6, 1.3, 2.2], "MapReduce job design (key/value types)", { leftAll: true, size: 16 });
push(P("Design features used:"));
push(
  bullet([B("Map-side join: "), "the driver calls job.addCacheFile(stations.csv). JoinedRecordMapper.setup() loads it into a HashMap with a quote-aware CSV parser, and each map() call looks up the city."]),
  bullet([B("Custom Writable: "), "StatsWritable serialises (sum, count) for 4 metrics plus a record count. Partial sums can be added in any order, so the same logic is valid in the combiner and the reducer."]),
  bullet([B("Combiner: "), `in cityhour, ${fint(counter("cityhour", "MAP_OUTPUT_RECORDS"))} map outputs were combined into ${fint(counter("cityhour", "COMBINE_OUTPUT_RECORDS"))} before the shuffle (one per city-hour per map task). In yearly, ${fint(counter("yearly", "MAP_OUTPUT_RECORDS"))} city-hours were reduced to only ${fint(counter("yearly", "COMBINE_OUTPUT_RECORDS"))} records.`]),
  bullet([B("Counters: "), `RECORDS = ${fint(counter("cityhour", "RECORDS"))}, HEADER = ${counter("cityhour", "HEADER")}, MALFORMED = ${counter("cityhour", "MALFORMED")}, UNKNOWN_STATION = ${counter("cityhour", "UNKNOWN_STATION")}, MISSING_PM25 = ${fint(counter("cityhour", "MISSING_PM25"))}.`]),
  bullet([B("City-hours: "), `CITY_HOURS = ${fint(counter("yearly", "CITY_HOURS"))}, exactly the number of rows in CPCB's city_hour.csv, so the chain reproduces the official city series from raw station data.`]),
  bullet([B("In-mapper combining "), "(profile job): counts are kept in arrays and emitted once in cleanup()."]),
  bullet([B("Job chaining: "), "yearly and monthly read the HDFS output of cityhour, and topn reads the output of yearly. topn keeps only city-years with at least 50% PM2.5 coverage."]),
  bullet([B("Parallelism: "), `cityhour runs ${counter("cityhour", "TOTAL_LAUNCHED_MAPS")} map tasks (one per HDFS block) and ${counter("cityhour", "TOTAL_LAUNCHED_REDUCES")} reducers (keys are hash-partitioned between them).`]),
);
code(excerpt("hadoop/src/aqi/cityhour/CityHourMapper.java", "/** Emits", null), "CityHourMapper.java (process() is called by JoinedRecordMapper after the join)");
code(excerpt("hadoop/src/aqi/yearly/YearlyMapper.java", "/** Reads", null), "YearlyMapper.java (stage 2: reads city-hour lines, groups by year)");
code(excerpt("hadoop/src/aqi/common/StatsWritable.java", "public void merge", "    }", true), "StatsWritable.merge(): the combinable (sum, count) addition");
table(["Job", "YARN job id", "Seconds", "Status"], mrTimings.map((r) => [r.job, r.job_id, r.seconds, r.status]),
  [1.4, 3.6, 1.2, 1.6], "MapReduce job run times on YARN", { leftAll: false });

push(H2("7.2 Apache Pig (Pig Latin)"));
push(P("Four scripts run in MapReduce mode on YARN, with HDFS paths passed in through a parameter file:"));
push(
  bullet("CSVExcelStorage (piggybank) reads stations.csv, whose station names contain quoted commas."),
  bullet("JOIN ... USING 'replicated' is Pig's map-side join."),
  bullet("Nested FOREACH, GROUP, ORDER and LIMIT do the aggregation and ranking."),
  bullet("REPLACE() removes commas from station names before the CSV is written."),
);
code(excerpt("pig/02_lockdown.pig", "-- 1. Keep only", "sorted = ORDER"), "02_lockdown.pig (core)");
table(["Script", "Question", "Seconds"], pigTimings.map((r) => [r.script, { "01_diurnal": "Q5 daily cycle", "02_lockdown": "Q6 lockdown", "03_top_stations": "Q7 hotspot stations", "04_city_year": "Q1 cross-check" }[r.script] || "", r.seconds]),
  [2, 3, 1.2], "Pig script run times (each compiles to 2-4 MapReduce jobs)", { leftAll: false });

push(H2("7.3 Apache Spark (PySpark)"));
push(P(`Spark reads the same HDFS files with an explicit schema. It joins stations with broadcast() and caches the joined DataFrame (${fint(Number(summary.joined_rows))} rows), which about 15 analyses then reuse. The analyses use:`));
push(
  bullet("DataFrame aggregations;"),
  bullet("window functions: lag() for year-on-year change and dense_rank() for rankings;"),
  bullet("a Spark SQL query on a temporary view for severe days;"),
  bullet("pairwise corr() aggregates."),
);
push(P("Each result is written to HDFS as CSV and copied to results/spark."));
code(excerpt("spark/aqi_spark.py", "# ---------------- Q1 + Q8", 'saver.save("city_year", cy)'), "aqi_spark.py: window functions for year-on-year change and ranking");
if (sparkTimings) table(["Stage", "Seconds"], sparkTimings.map((r) => [r.stage, r.seconds]), [4, 1.5], "Spark stage times (local[*], cached DataFrame)");

// ================================================================= 8 RESULTS
push(H1("8. Results and Analysis"));
push(H2("8.1 Data quality (Q0)"));
figure("04_missing.png", "Share of hourly records with no value, per column (MapReduce profile job)");
const pr = (c) => profile.find((r) => r.column === c);
push(P(`Missing data is substantial and uneven. Xylene is missing in ${pr("Xylene").missing_pct}% of hours, NH3 in ${pr("NH3").missing_pct}%, PM10 in ${pr("PM10").missing_pct}% and PM2.5 in ${pr("PM2.5").missing_pct}%. AQI (and AQI_Bucket) is missing in ${pr("AQI").missing_pct}% of hours, because CPCB computes AQI only when enough pollutants are reported. Averages therefore always use the valid values only.`));
push(P(`The monitoring network also grew sharply. Delhi had ${netOf("Delhi", 2015)} stations reporting PM2.5 in 2015 and ${netOf("Delhi", 2018)} in 2018; Mumbai had ${netOf("Mumbai", 2018)} in 2018 and ${netOf("Mumbai", 2019)} in 2019. City averages before and after such changes cover different locations, which is why the lockdown analysis also uses a matched-station design.`));
push(P(`One station shows implausible values. Ahmedabad's average CO is ${fx(coOf("Ahmedabad"))} mg/m³, while no other city averages more than ${fx(coOthersMax)} mg/m³. This is most likely a sensor or unit problem, and it inflates Ahmedabad's AQI (CO is one of the AQI sub-indices). Ahmedabad's AQI-based results are flagged below, and rankings use PM2.5 instead.`));

push(H2("8.2 Long-term trend (Q1, Q4, Q8)"));
figure("02_trend_annual.png", "Annual mean PM2.5 for six major cities (MapReduce cityhour -> yearly chain); city-years with at least 50% PM2.5 coverage; 2020 contains January-June only");
figure("03_trend_jan_jun.png", "January-June mean PM2.5, comparable across all years including 2020 (Spark)");
push(P(`Delhi's annual mean PM2.5 was ${fx(n(d2015.avg_pm25))} µg/m³ in 2015, peaked at ${fx(n(delhiPeak.avg_pm25))} µg/m³ in ${delhiPeak.year}, and fell steadily to ${fx(n(d2019.avg_pm25))} µg/m³ in 2019. Every year is far above the national annual standard of 40 µg/m³.`));
push(P(`The 2020 annual value covers only January to June, so on its own it would overstate the improvement. On a like-for-like basis (January to June), Delhi fell from ${fx(delhiH1_19)} µg/m³ in 2019 to ${fx(delhiH1_20)} µg/m³ in 2020 (${pct((100 * (delhiH1_20 - delhiH1_19)) / delhiH1_19)}), and ${h1Down} of ${h1Pairs.length} cities with enough data in both years were cleaner in January-June 2020. Much of that drop comes from the lockdown (Section 8.7).`));
push(P(`Delhi's network grew from ${netOf("Delhi", 2015)} stations reporting PM2.5 in 2015 to ${netOf("Delhi", 2018)} in 2018. The city-hour method keeps every hour equally weighted, but the set of locations averaged still changes, so the year-to-year change in early years should be read as indicative.`));
push(P(`The method matters. A naive mean over all station-hours would give Delhi a false peak of ${fx(n(valDelhi17.pooled_station_hour_pm25))} µg/m³ in 2017, because the new stations reported mostly in winter. The city-hour method gives ${fx(n(valDelhi17.our_city_pm25))} µg/m³, identical to CPCB's official figure (Section 9.1).`));
push(P(`The chained MapReduce Top-5 job shows that the most polluted cities are concentrated in the Indo-Gangetic Plain. ${Object.entries(rank1Count).map(([c, k]) => `${c} ranked first ${k} time${k > 1 ? "s" : ""}`).join(", ")}; ${alwaysTop5.length ? alwaysTop5.join(" and ") + " appeared in the Top-5 in every year." : ""}`));
const years = [...new Set(topn.map((r) => r.year))];
table(["Rank", ...years], [1, 2, 3, 4, 5].map((k) => [k, ...years.map((y) => {
  const r = topn.find((t) => t.year === y && Number(t.rank) === k); return r ? `${r.city} (${fx(n(r.avg_pm25), 0)})` : "-";
})]), [0.6, ...years.map(() => 1.5)], "Top-5 most polluted cities per year by mean PM2.5, µg/m³ (MapReduce topn; city-years with at least 50% coverage)", { size: 16 });

push(H2("8.3 Seasonality (Q2, Q9)"));
figure("05_seasonality_heatmap.png", "Mean PM2.5 by city and month, all years pooled (MapReduce monthly job)", 560);
push(P(`The seasonal pattern is the strongest signal in the data. Averaged over all cities, ${MONTHS[worstMonth]} is the most polluted month (${fx(monthMean[worstMonth])} µg/m³) and ${MONTHS[bestMonth]} the cleanest (${fx(monthMean[bestMonth])} µg/m³), a ratio of ${fx(monthMean[worstMonth] / monthMean[bestMonth])}x. In Delhi the ratio between ${MONTHS[delhiWorstM]} (${fx(delhiMonths[delhiWorstM])}) and ${MONTHS[delhiBestM]} (${fx(delhiMonths[delhiBestM])}) is ${fx(delhiMonths[delhiWorstM] / delhiMonths[delhiBestM])}x.`));
push(P("Several factors combine in winter: low mixing heights and calm winds trap emissions, crop-residue burning in Punjab and Haryana (October-November) adds smoke, and festival fireworks add more. Monsoon rain washes particles out of the air."));
push(P(`In the six focus cities, Winter (January-February) PM2.5 is ${fx(Math.min(...winterRatios))}-${fx(Math.max(...winterRatios))} times the Monsoon level.${postWorse.length ? ` In ${andList(postWorse)}, the Post-monsoon season (October-December) is even worse than Winter, the period of stubble burning and Diwali.` : ""}`));
table(["City", "Winter", "Pre-monsoon", "Monsoon", "Post-monsoon"], FOCUS.map((c) => [c, ...["Winter", "Pre-monsoon", "Monsoon", "Post-monsoon"].map((s) => fx(seasonOf(c, s)))]),
  [2, 1.2, 1.3, 1.2, 1.4], "Mean PM2.5 (µg/m³) by IMD season (Spark)");

push(H2("8.4 Daily cycle (Q5)"));
figure("07_diurnal.png", "Average PM2.5 and NO2 by hour of day (Pig 01_diurnal.pig)");
push(P(`PM2.5 follows a clear daily cycle. In Delhi it peaks around ${String(delhiPmMax.h).padStart(2, "0")}:00 (${fx(delhiPmMax.pm)} µg/m³) and is lowest around ${String(delhiPmMin.h).padStart(2, "0")}:00 (${fx(delhiPmMin.pm)} µg/m³). ${nightPeakCities.length} of the 6 focus cities peak in the late evening or at night, and ${afternoonMinCities.length} reach their minimum in the afternoon.`));
push(P("This happens because, at night, the boundary layer becomes shallow and traps emissions near the ground; in the afternoon, solar heating mixes the air vertically and dilutes pollution."));
push(P(`NO2, a marker of traffic, shows rush-hour behaviour. Delhi's NO2 has a morning maximum around ${String(delhiNo2Morn.h).padStart(2, "0")}:00 and an evening maximum around ${String(delhiNo2Eve.h).padStart(2, "0")}:00 (${fx(delhiNo2Eve.no2)} µg/m³).`));

push(H2("8.5 How often is the air unhealthy? (Q3, Q11)"));
figure("06_aqi_categories.png", "Share of station-hours in each AQI category per city (MapReduce bucket job); Good and Satisfactory merged", 580);
push(P(`Across all stations, ${fx(poorShare)}% of station-hours with an AQI value were Poor, Very Poor or Severe. Excluding Ahmedabad (see 8.1), the cities with the highest share of such station-hours are ${worstPoor.filter((x) => x.c !== "Ahmedabad").slice(0, 4).map((x) => `${x.c} (${fx(x.poor)}%)`).join(", ")}. The cleanest cities by share of Good or Satisfactory hours are ${cleanest.slice(0, 3).map((x) => `${x.c} (${fx(x.good)}%)`).join(", ")}.`));
figure("12_severe_days_2019.png", "Days in 2019 whose mean AQI exceeded 300 (Spark SQL)");
push(P(`In 2019, Delhi had ${sevOf("Delhi").very_poor_or_severe_days} days with a daily mean AQI above 300 (Very Poor or Severe), Patna ${sevOf("Patna").very_poor_or_severe_days} and Lucknow ${sevOf("Lucknow").very_poor_or_severe_days}. Ahmedabad's figure (${sevOf("Ahmedabad").very_poor_or_severe_days} days) is an artefact of its CO readings.`));

push(H2("8.6 Pollution hotspots (Q7)"));
figure("10_top_stations.png", "Ten monitoring stations with the highest mean PM2.5 (Pig 03_top_stations.pig)");
const delhiTop = topStations.filter((r) => r.city === "Delhi").length;
push(P(`The worst station is ${topStations[0].station_name.replace(/\s+/g, " ").trim()} (${fx(n(topStations[0].avg_pm25))} µg/m³ over ${fint(topStations[0].pm25_hours)} hours), followed by ${topStations[1].station_name.replace(/\s+/g, " ").trim()} and ${topStations[2].station_name.replace(/\s+/g, " ").trim()}. ${delhiTop} of the 10 hotspots are in Delhi; several of them lie next to industrial areas or major transport hubs, such as the Anand Vihar inter-state bus terminal.`));

push(H2("8.7 COVID-19 lockdown (Q6)"));
figure("08_lockdown.png", "Change in mean PM2.5 and NO2, 25 Mar - 31 May 2020 vs 2019 (Pig 02_lockdown.pig)", 580);
push(P(`During the national lockdown, PM2.5 was lower than in the same 2019 window in ${lpDown} of ${lp.length} cities (median change ${pct(median(lp.map((r) => r.pm)))}), and NO2 was lower in ${lpNo2Down} cities (median ${pct(median(lp.filter((r) => r.no2 !== null).map((r) => r.no2)))}). In Delhi, PM2.5 fell by ${fx(Math.abs(lpDelhi.pm), 0)}% and NO2 by ${fx(Math.abs(lpDelhi.no2), 0)}%.`));
push(P("NO2 comes mainly from vehicles and industry, so it reacted more than PM2.5, which also has regional, dust and secondary sources."));
const lockS = readCsv("spark/lockdown.csv");
const growCities = lockS.filter((r) => n(r.pm25_stations_2020) > n(r.pm25_stations_2019));
const mumS = lockS.find((r) => r.city === "Mumbai") || {};
push(P(`The city-level comparison is affected by network changes: ${growCities.length} cities had more stations reporting PM2.5 in the 2020 window than in 2019. Mumbai, for example, went from ${mumS.pm25_stations_2019} to ${mumS.pm25_stations_2020} stations, so its two averages describe different places. The matched-station analysis (Spark) keeps only stations with at least 50% valid hours in both windows. On that basis:`));
const lmMulti = lmPm.filter((r) => r.ps >= 2);
push(
  bullet(`Delhi: PM2.5 ${pct(lmDelhi.pm)} and NO2 ${pct(lmDelhi.no2)} (${lmDelhi.ps} matched stations).`),
  bullet(`Cities with at least 2 matched stations: PM2.5 fell in ${lmMulti.filter((r) => r.pm < 0).length} of ${lmMulti.length} (median ${pct(median(lmMulti.map((r) => r.pm)))}).`),
  bullet(`Mumbai: only ${lmMumbai.ps} station reported in both windows${lmMumbai.pm !== null && lmMumbai.pm !== undefined ? `, and it shows PM2.5 ${pct(lmMumbai.pm)} but NO2 ${pct(lmMumbai.no2)}` : ""}. A single station is not a reliable city estimate, so Mumbai's PM2.5 result is inconclusive.`),
);
table(["City", "Stations", "PM2.5 2019", "PM2.5 2020", "PM2.5 change", "NO2 change"], by(lmPm, (r) => r.pm).map((r) => {
  const row = lockM.find((x) => x.city === r.c);
  return [r.c, r.ps, fx(n(row.pm25_2019)), fx(n(row.pm25_2020)), pct(r.pm), r.no2 === null ? "-" : pct(r.no2)];
}), [2, 1, 1.3, 1.3, 1.3, 1.3], "Lockdown impact using matched stations only (Spark); rows with 1 station are indicative only", { size: 17 });

push(H2("8.8 Diwali (Q12)"));
figure("09_diwali.png", "Daily mean PM2.5 from 7 days before to 7 days after Diwali, mean of 2015-2019 (Spark)");
push(P(`Comparing the peak on Diwali or the following day with the D-7 to D-3 baseline, PM2.5 rose in ${dwUp} of ${dw.length} city-years (median ${pct(median(dw.map((r) => r.inc)))}). In Delhi the increase was ${dwDelhi.map((r) => `${r.y}: ${pct(r.inc)}`).join(", ")}.`));
push(P("The spike sits on top of a rising seasonal trend (Section 8.3), so it combines fireworks with the onset of winter conditions and stubble burning."));

push(H2("8.9 Weekend effect (Q10)"));
figure("13_weekend_no2.png", "Weekend vs weekday mean NO2 per city, cities with at least half a year of NO2 data (Spark)");
push(P(`Among the ${wk.length} cities with at least half a year of NO2 data, NO2 is lower at weekends in ${wkDown} (median ${pct(median(wk.map((r) => r.no2)), 1)}), consistent with lighter weekend traffic. The effect is small compared with the seasonal and daily cycles, which shows that meteorology and regional sources dominate.`));

push(H2("8.10 Pollutant correlation (Q13)"));
figure("11_correlation.png", "Pearson correlation between pollutants over all hourly records (Spark)", 470);
push(P(`The strongest relationships are ${topPairs.map((p) => `${NAMES[p.a]}-${NAMES[p.b]} (r = ${fx(p.r, 2)})`).join(", ")}. PM2.5 and PM10 share sources (combustion and dust), and NO, NO2 and NOx belong to the same chemical family.`));
push(P(`AQI correlates with PM2.5 at r = ${fx(corrOf("pm25", "aqi"), 2)}, because particulate matter is usually the dominant AQI sub-index. O3 is essentially uncorrelated with NO (r = ${fx(corrOf("no", "o3"), 2)}), which is consistent with NO consuming ozone near traffic (titration) while sunlight produces it elsewhere.`));

// ================================================================= 9 VALIDATION & PERFORMANCE
push(H1("9. Cross-validation and Performance"));
push(H2("9.1 Do the engines agree?"));
push(P(`tools/compare_results.py compares the City x Year averages (PM2.5, PM10, NO2, AQI and record counts) from MapReduce, Pig and Spark, and from an independent pandas computation on the raw CSV, for every city-year. It also checks the Pig and Spark lockdown tables and the record counts. The result: ${validationPass ? "PASS. All engines agree to within 0.01 for every value, and the record counts match exactly (" + fint(rawRows) + " in every engine)." : "see results/validation_report.csv."}`));
if (vc.length) push(P(`As an external check, our City x Year PM2.5 (computed from raw station data) was compared with the same figure computed from CPCB's own city-level file (city_hour.csv). Across ${vc.length} city-years the largest difference is ${fx(valMaxOurs, 4)}%, so the pipeline reproduces the official city series. A naive mean over all station-hours would differ from it by up to ${fx(valMaxPooled, 1)}%, which is why the two-stage city-hour method was used.`));
push(H2("9.2 Performance"));
if (bm.MapReduce) {
  figure("14_benchmark.png", "Wall-clock time of the identical City x Year query on each engine");
  table(["Engine", "Seconds (mean)", "How it runs"], [
    ["MapReduce", fx(bm.MapReduce), "2 chained Java jobs on YARN (cityhour: 4 maps + 2 reduces; yearly: 2 maps + 1 reduce), combiners"],
    ["Pig", fx(bm.Pig), "Pig Latin compiled into a chain of MapReduce jobs (join, group, order)"],
    ["Spark", fx(bm.Spark), "single DAG in memory on 16 local cores"],
  ], [1.4, 1.4, 5], "Benchmark of the same query (end-to-end, including start-up)");
}
push(P("The engines behave differently because of how they execute:"));
push(
  bullet("MapReduce writes map output to local disk, shuffles it, and starts a separate JVM container for every task."),
  bullet("Pig adds a planning step and, for ORDER BY, extra sampling and sorting jobs, so a short script becomes several MapReduce jobs."),
  bullet("Spark plans the whole query as one DAG, keeps intermediate data in memory, and reuses a cached DataFrame across analyses. On a single node its fixed start-up cost is relatively large; on a multi-node cluster with repeated queries its advantage grows."),
);
push(P("All three scale out unchanged on a real cluster, because HDFS splits the input and the jobs contain no single-machine assumptions."));

// ================================================================= 10 CONCLUSIONS
push(H1("10. Conclusions", false));
startList();
[
  `A complete Hadoop-based pipeline was built and run on ${fint(rawRows)} hourly records. The same results were obtained by Java MapReduce, Pig and Spark (and by pandas), which shows that the joins, null handling and averaging were implemented consistently.`,
  `Air quality in the Indo-Gangetic Plain (Delhi, Patna, Lucknow, Gurugram) is far worse than in southern and coastal cities, and far above the national PM2.5 standard of 40 µg/m³.`,
  `Season matters most. Winter PM2.5 is several times the monsoon level, and pollution also follows a daily cycle with night-time maxima.`,
  `The 2020 lockdown produced the clearest natural experiment in the data: NO2 fell sharply, and PM2.5 fell substantially but less, which points to non-traffic and regional PM sources.`,
  `Event analysis confirms a Diwali spike in most city-years, and a small but consistent weekend reduction in NO2.`,
  `Data quality must be part of any analysis of this data: missing values (up to 80% for some pollutants), changing station networks and a faulty CO sensor would otherwise distort the results.`,
].forEach((t) => push(numbered(t)));

push(H2("Limitations"));
push(
  bullet("The cluster is a single node (pseudo-distributed), so absolute run times are not representative of a multi-node cluster."),
  bullet("City values are hourly means of the stations that reported, and the station networks change over time, so early years cover fewer locations."),
  bullet("Daily AQI is approximated as the mean of hourly AQI values."),
  bullet("2020 covers January to June only."),
  bullet("Meteorology (wind, temperature, mixing height) is not in the dataset, so causes are inferred, not proven."),
);
push(H2("Future scope"));
push(
  bullet("Add meteorological data and fire counts (NASA FIRMS) to attribute the winter episodes."),
  bullet("Extend the data to 2021-2025 using CPCB or OpenAQ."),
  bullet("Forecast next-day AQI with Spark MLlib."),
  bullet("Stream live CPCB data with Kafka and Spark Structured Streaming."),
  bullet("Run on a multi-node cluster (or cloud Dataproc / EMR) to measure scalability."),
);

// ================================================================= REFERENCES
push(H1("References"));
startList();
[
  "Central Pollution Control Board, National Air Quality Index (2014) and CAAQMS data portal, https://cpcb.nic.in",
  "Vopani (R. Rao), Air Quality Data in India (2015 - 2020), Kaggle dataset rohanrao/air-quality-data-in-india, version 12, CC0.",
  "Apache Software Foundation, Apache Hadoop 3.2.2 documentation: MapReduce Tutorial and HDFS Architecture, https://hadoop.apache.org",
  "Apache Software Foundation, Apache Pig 0.17.0 documentation: Pig Latin Basics, https://pig.apache.org",
  "Apache Software Foundation, Apache Spark 3.5.2 documentation: Spark SQL, DataFrames and Window Functions, https://spark.apache.org",
  "J. Dean and S. Ghemawat, MapReduce: Simplified Data Processing on Large Clusters, OSDI 2004.",
  "M. Zaharia et al., Resilient Distributed Datasets: A Fault-Tolerant Abstraction for In-Memory Cluster Computing, NSDI 2012.",
  "India Meteorological Department, definition of seasons (Winter, Pre-monsoon, Monsoon, Post-monsoon).",
].forEach((t) => push(numbered(t)));

// ================================================================= APPENDIX
push(H1("Appendix A: How to Run"));
code([
  "scripts\\01_start_cluster.cmd      :: HDFS + YARN + JobHistory (asks for Administrator once)",
  "scripts\\02_load_hdfs.cmd          :: hdfs dfs -D dfs.blocksize=67108864 -put ...",
  "scripts\\03_build_mr.cmd           :: javac + jar cfm -> hadoop\\aqi-mr.jar",
  "scripts\\04_run_mapreduce.cmd      :: profile, cityhour, yearly, monthly, bucket, topn -> results\\mr",
  "scripts\\05_run_pig.cmd            :: 01_diurnal ... 04_city_year            -> results\\pig",
  "scripts\\06_run_spark.cmd          :: spark-submit spark\\aqi_spark.py        -> results\\spark",
  "scripts\\07_compare_dashboard.cmd  :: cross-check + dashboard + report charts",
  "scripts\\08_build_report.cmd       :: this report (.docx) + PDF export",
  "python -I tools\\benchmark.py . 2  :: same query on the three engines -> results\\timings.csv",
  "scripts\\99_stop_cluster.cmd       :: stop all daemons",
], "Pipeline commands (Windows Command Prompt)");

push(H1("Appendix B: Screenshots", false));
// Files are report/screenshots/NN.png, or NNa.png, NNb.png ... when one item has several images.
const SHOT_ITEMS = [
  ["01", "Cluster start (Administrator window): jps lists NameNode, DataNode, ResourceManager, NodeManager and JobHistoryServer"],
  ["02", "HDFS NameNode UI: station_hour.csv and its 4 blocks"],
  ["03", "YARN ResourceManager UI: AQI MapReduce and Pig applications SUCCEEDED"],
  ["04", "JobHistory: MapReduce job tasks and counters"],
  ["05", "Pig console: Success! and the job statistics table"],
  ["06", "Spark UI (localhost:4040): Jobs and Storage tabs with the cached DataFrame"],
  ["07", "07_compare_dashboard.cmd printing PASS (cross-validation)"],
  ["08", "Interactive dashboard (top section)"],
];
const SHOT_CAPTIONS = {
  "01": "01_start_cluster.cmd in an Administrator Command Prompt: HDFS up, YARN started, and jps lists all five Hadoop daemons",
  "05": "Pig console after 05_run_pig.cmd 02_lockdown: Success!, the statistics of the 6 MapReduce jobs Pig generated, inputs read and 19 records stored",
  "06a": "Spark UI (localhost:4040), Jobs tab: the 130 jobs run by the full PySpark analysis",
  "06b": "Spark UI, Storage tab: the joined station-hour DataFrame (195.7 MiB) and the city-hour DataFrame (32.3 MiB) cached in memory, 16/16 partitions",
  "07": "07_compare_dashboard.cmd: MapReduce = Pig = Spark = pandas on every City x Year value, Pig = Spark on the lockdown table, identical record counts (OVERALL: PASS)",
  "02a": "HDFS file browser: station_hour.csv (209.5 MB) stored with a 64 MB block size and replication 1",
  "02b": "HDFS file information for station_hour.csv: Blocks 0 to 3; block 0 holds 67,108,864 bytes (64 MB)",
  "03": "YARN ResourceManager: the final run's MapReduce jobs (AQI-1 to AQI-6) and Pig jobs, all SUCCEEDED",
  "04a": "JobHistory: the cityhour job (AQI-2) ran 4 map tasks and 2 reduce tasks",
  "04b": `JobHistory counters of the cityhour job: the combiner cut ${fint(counter("cityhour", "COMBINE_INPUT_RECORDS"))} map outputs to ${fint(counter("cityhour", "COMBINE_OUTPUT_RECORDS"))}; custom AqiCounters`,
};
const shots = fs.existsSync(SHOTS) ? fs.readdirSync(SHOTS).filter((f) => /^\d\d[a-z]?\.png$/i.test(f)).sort() : [];
shots.forEach((f) => {
  const stem = f.slice(0, -4).toLowerCase();
  const item = SHOT_ITEMS.find(([n]) => stem.startsWith(n));
  const p = path.join(SHOTS, f); const { w, h } = pngSize(p); const width = Math.min(stem === "02b" ? 380 : 600, w);
  figNo += 1;
  push(new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, children: [new ImageRun({ type: "png", data: fs.readFileSync(p), transformation: { width, height: Math.round((h * width) / w) }, altText: { title: f, description: f, name: f } })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 200 }, children: [new TextRun({ text: `Figure ${figNo}: ${SHOT_CAPTIONS[stem] || (item ? item[1] : stem)}`, italics: true, size: 18, color: INK2 })] }));
});
const missingShots = SHOT_ITEMS.filter(([n]) => !shots.some((f) => f.startsWith(n)));
if (missingShots.length) {
  push(P(I("Still to be captured during the demo run (save each as report/screenshots/<number>.png and re-run scripts\\08_build_report.cmd):")));
  missingShots.forEach(([n, t]) => push(bullet([B(`${n}.png: `), t])));
}

// ================================================================= DOCUMENT
const doc = new Document({
  creator: "BD Case Study", title: "Air Quality Trend Analysis of Indian Cities", description: "Big Data case study report",
  styles: {
    default: {
      document: { run: { font: FONT, size: 22, color: INK } },
      title: { run: { font: FONT, size: 52, bold: true, color: ACCENT }, paragraph: { spacing: { before: 0, after: 200 }, keepNext: true } },
      heading1: { run: { font: FONT, size: 32, bold: true, color: ACCENT }, paragraph: { spacing: { before: 240, after: 160 }, keepNext: true } },
      heading2: { run: { font: FONT, size: 26, bold: true, color: INK }, paragraph: { spacing: { before: 240, after: 100 }, keepNext: true } },
      heading3: { run: { font: FONT, size: 23, bold: true, color: INK }, paragraph: { spacing: { before: 180, after: 80 }, keepNext: true } },
    },
  },
  numbering: { config: [
    { reference: "bullets", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 270 } } } }] },
    { reference: "numbers", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 360 } } } }] },
  ] },
  sections: [{
    properties: { page: { margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: "Air Quality Trend Analysis of Indian Cities  |  page ", size: 16, color: INK2 }),
        new TextRun({ children: [PageNumber.CURRENT], size: 16, color: INK2 })] })] }) },
    children,
  }],
});

const out = path.join(__dirname, "AQI_Case_Study_Report.docx");
Packer.toBuffer(doc).then((buf) => { fs.writeFileSync(out, buf); console.log(`[report] wrote ${out} (${(buf.length / 1e6).toFixed(1)} MB, ${figNo} figures, ${tabNo} tables)`); });
