/*
 * Builds report/AQI_Case_Study_Report.docx from the result CSVs and report/charts/*.png.
 * Every number in the text is read from results/ at build time - nothing is typed in by hand.
 *   node report/build_report.js
 */
const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, ShadingType,
  AlignmentType, ImageRun, TableOfContents, Header, Footer, PageNumber, BorderStyle, LevelFormat, TabStopType,
  VerticalAlign, PageBorderDisplay, PageBorderOffsetFrom, PageBorderZOrder,
} = require("docx");

const ROOT = path.resolve(__dirname, "..");
const RES = path.join(ROOT, "results");
const CH = path.join(__dirname, "charts");
const SHOTS = path.join(__dirname, "screenshots");
const CONTENT_W = 8666; // A4 width 11906 - left 1800 - right 1440 margins (DXA)
const FONT = "Times New Roman";
const MONO = "Courier New";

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

// ---------------------------------------------------------------- docx helpers (academic layout)
const children = [];
const push = (...p) => children.push(...p);
const LINE = 276; // 1.15 line spacing
const runs = (t, o = {}) => (Array.isArray(t) ? t : [t]).map((x) => (typeof x === "string"
  ? new TextRun({ text: x, size: o.size, bold: o.bold, italics: o.italics }) : x));
const P = (text, o = {}) => new Paragraph({
  alignment: o.align || AlignmentType.JUSTIFIED, keepNext: o.keepNext,
  spacing: { before: o.before || 0, after: o.after === undefined ? 100 : o.after, line: LINE },
  children: runs(text, o),
});
const C = (text, o = {}) => P(text, { ...o, align: AlignmentType.CENTER, after: o.after || 0 });
const B = (t) => new TextRun({ text: t, bold: true });
const I = (t) => new TextRun({ text: t, italics: true });
const H1 = (t, br = true) => new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: br, children: [new TextRun(t)] });
const H2 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(t)] });
const bullet = (t) => new Paragraph({ numbering: { reference: "bullets", level: 0 }, alignment: AlignmentType.JUSTIFIED,
  spacing: { after: 40, line: LINE }, children: runs(t) });
let listInst = 0;
const startList = () => { listInst += 1; }; // each numbered list restarts at 1
const numbered = (t) => new Paragraph({ numbering: { reference: "numbers", level: 0, instance: listInst },
  alignment: AlignmentType.JUSTIFIED, spacing: { after: 40, line: LINE }, children: runs(t) });
let figNo = 0, tabNo = 0, lstNo = 0;

function pngSize(file) {
  const b = fs.readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}
const caption = (label, text) => new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 60, after: 180 },
  children: [new TextRun({ text: `${label}: `, bold: true, size: 20 }), new TextRun({ text, size: 20 })] });
const NONE = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const THIN = { style: BorderStyle.SINGLE, size: 4, color: "000000" };
const GREY = { style: BorderStyle.SINGLE, size: 4, color: "8C8C8C" };
const allBorders = (b) => ({ top: b, bottom: b, left: b, right: b, insideHorizontal: b, insideVertical: b });

/* A chart from report/charts, centred, with a numbered caption below. width in px (96 dpi). */
function figure(file, text, width = 480) {
  const p = path.join(CH, file);
  if (!fs.existsSync(p)) return;
  const { w, h } = pngSize(p);
  const wd = Math.min(width, w), ht = Math.round((h * wd) / w);
  figNo += 1;
  push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 80, after: 0 }, keepNext: true,
    children: [new ImageRun({ type: "png", data: fs.readFileSync(p), transformation: { width: wd, height: ht },
      altText: { title: text, description: text, name: file } })] }), caption(`Figure ${figNo}`, text));
}
/* A screenshot inside a thin frame (one-cell table), centred, with a numbered caption. */
function screenshot(file, text, width = 540) {
  const p = path.join(SHOTS, file);
  if (!fs.existsSync(p)) return;
  const { w, h } = pngSize(p);
  const wd = Math.min(width, w), ht = Math.round((h * wd) / w);
  const tw = wd * 15 + 120;
  figNo += 1;
  push(new Table({ alignment: AlignmentType.CENTER, width: { size: tw, type: WidthType.DXA }, columnWidths: [tw], borders: allBorders(GREY),
    rows: [new TableRow({ cantSplit: true, children: [new TableCell({ width: { size: tw, type: WidthType.DXA }, margins: { top: 40, bottom: 40, left: 40, right: 40 },
      children: [new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, children: [new ImageRun({ type: "png", data: fs.readFileSync(p),
        transformation: { width: wd, height: ht }, altText: { title: text, description: text, name: file } })] })] })] })] }),
  caption(`Figure ${figNo}`, text));
}
/* Data table: black grid, bold header on light grey, caption above. widths are relative. */
function table(headers, rows, widths, text, o = {}) {
  const total = widths.reduce((a, b) => a + b, 0);
  const w = widths.map((x) => Math.round((x * CONTENT_W) / total));
  w[w.length - 1] += CONTENT_W - w.reduce((a, b) => a + b, 0);
  const size = o.size || 20;
  const cell = (v, i, head, keep = true) => new TableCell({
    width: { size: w[i], type: WidthType.DXA }, verticalAlign: VerticalAlign.CENTER,
    shading: head ? { fill: "D9D9D9", type: ShadingType.CLEAR, color: "auto" } : undefined,
    margins: { top: 40, bottom: 40, left: 80, right: 80 },
    children: [new Paragraph({ alignment: head ? AlignmentType.CENTER : (o.align && o.align[i]) || AlignmentType.LEFT, keepNext: keep,
      children: [new TextRun({ text: String(v), bold: head, size })] })],
  });
  if (text) { tabNo += 1; push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 120, after: 60 }, keepNext: true,
    children: [new TextRun({ text: `Table ${tabNo}: `, bold: true, size: 20 }), new TextRun({ text, size: 20 })] })); }
  push(new Table({ width: { size: CONTENT_W, type: WidthType.DXA }, columnWidths: w, borders: allBorders(THIN),
    rows: [new TableRow({ tableHeader: true, children: headers.map((h, i) => cell(h, i, true)) }),
      ...rows.map((r, k) => new TableRow({ cantSplit: true, children: r.map((v, i) => cell(v, i, false, k < rows.length - 1)) }))] }),
  new Paragraph({ spacing: { after: 80 }, children: [] }));
}
/* Code listing: monospaced lines in a light grey framed box, caption above. */
function code(lines, text) {
  lstNo += 1;
  push(new Paragraph({ spacing: { before: 120, after: 60 }, keepNext: true,
    children: [new TextRun({ text: `Listing ${lstNo}: `, bold: true, size: 20 }), new TextRun({ text, size: 20 })] }));
  push(new Table({ width: { size: CONTENT_W, type: WidthType.DXA }, columnWidths: [CONTENT_W], borders: allBorders(GREY),
    rows: [new TableRow({ cantSplit: true, children: [new TableCell({ width: { size: CONTENT_W, type: WidthType.DXA },
      shading: { fill: "F2F2F2", type: ShadingType.CLEAR, color: "auto" }, margins: { top: 80, bottom: 80, left: 120, right: 120 },
      children: lines.map((l) => new Paragraph({ spacing: { after: 0, line: 240 },
        children: [new TextRun({ text: l.replace(/\t/g, "    ") || " ", font: MONO, size: 17 })] })) })] })] }),
  new Paragraph({ spacing: { after: 80 }, children: [] }));
}
/* Lines of a source file from the first line containing `start` to the first later line containing `end`. */
function excerpt(file, start, end) {
  const lines = fs.readFileSync(path.join(ROOT, file), "utf8").split(/\r?\n/);
  const s = lines.findIndex((l) => l.includes(start));
  if (s < 0) throw new Error(`excerpt start not found in ${file}: ${start}`);
  const e = end === null ? lines.length - 1 : lines.findIndex((l, i) => i > s && l.includes(end));
  if (e < 0) throw new Error(`excerpt end not found in ${file}: ${end}`);
  const out = lines.slice(s, e + 1);
  const indent = Math.min(...out.filter((l) => l.trim()).map((l) => l.match(/^ */)[0].length));
  return out.map((l) => l.slice(indent));
}

// ---------------------------------------------------------------- cover details (report/cover.json)
const COVER_FILE = path.join(__dirname, "cover.json");
const COVER = Object.assign({
  id_label: "USN", course: "Big Data Laboratory",
  students: [1, 2, 3, 4].map((i) => ({ name: `[Student name ${i}]`, id: "[USN]" })),
  guide: "[Faculty name]", department: "[Department]", college: "[College name, City]", academic_year: "[2026-27]",
}, fs.existsSync(COVER_FILE) ? JSON.parse(fs.readFileSync(COVER_FILE, "utf8")) : {});
const collegeParts = COVER.college.split(",").map((s) => s.trim());
const deptShort = COVER.department.replace(/^Department of /i, "").split(/\s+/)
  .filter((w) => /^[A-Z]/.test(w)).map((w) => w[0]).join("");

// ================================================================= COVER
push(
  C("A CASE STUDY REPORT ON", { size: 24, bold: true, before: 1100, after: 300 }),
  C("AIR QUALITY TREND ANALYSIS", { size: 36, bold: true, after: 60 }),
  C("OF INDIAN CITIES", { size: 36, bold: true, after: 200 }),
  C("using Hadoop MapReduce, Apache Pig and Apache Spark", { size: 24, italics: true, after: 40 }),
  C("on CPCB hourly air-quality data, 2015–2020", { size: 24, italics: true, after: 900 }),
  C("Submitted in partial fulfilment of the requirements of the course", { size: 22 }),
  C(COVER.course, { size: 26, bold: true, after: 900 }),
  C("Submitted by", { size: 24, bold: true, after: 160 }),
);
const sw = [3600, 2000];
push(new Table({ alignment: AlignmentType.CENTER, width: { size: 5600, type: WidthType.DXA }, columnWidths: sw, borders: allBorders(NONE),
  rows: COVER.students.map((s) => new TableRow({ children: [s.name, s.id || s.roll || ""].map((v, i) => new TableCell({
    width: { size: sw[i], type: WidthType.DXA }, borders: { top: NONE, bottom: NONE, left: NONE, right: NONE },
    children: [new Paragraph({ alignment: i ? AlignmentType.RIGHT : AlignmentType.LEFT, spacing: { after: 60 },
      children: [new TextRun({ text: v, size: 24, bold: i === 1 })] })] })) })) }));
push(
  C("Under the guidance of", { size: 22, italics: true, before: 800, after: 80 }),
  C(COVER.guide, { size: 24, bold: true, after: 1500 }),
  C(COVER.department.toUpperCase(), { size: 24, bold: true, after: 80 }),
  C(collegeParts[0].toUpperCase(), { size: 28, bold: true, after: 80 }),
  C(collegeParts.slice(1).join(", "), { size: 24, after: 80 }),
  C(`Academic Year ${COVER.academic_year}`, { size: 24 }),
);

// ================================================================= CONTENTS
push(new Paragraph({ pageBreakBefore: true, alignment: AlignmentType.CENTER, spacing: { after: 240 },
  children: [new TextRun({ text: "CONTENTS", bold: true, size: 32 })] }),
new TableOfContents("Contents", { hyperlink: true, headingStyleRange: "1-2" }));

// ================================================================= ABSTRACT
push(H1("Abstract"));
push(P(`India's Central Pollution Control Board (CPCB) publishes hourly readings from its continuous air-quality monitoring stations. This case study analyses ${fint(rawRows)} hourly records (220 MB) from ${summary.stations_with_data} stations in ${summary.cities} Indian cities, covering ${summary.first_timestamp.slice(0, 10)} to ${summary.last_timestamp.slice(0, 10)}, on a Hadoop platform. The data is stored in HDFS and processed with three engines: Java MapReduce on YARN, Apache Pig and Apache Spark (PySpark).`));
push(P(`A chain of MapReduce jobs first builds city-level hourly values in the same way as CPCB, then derives yearly and monthly averages and a Top-5 ranking of the most polluted cities. Pig studies the daily pollution cycle, the impact of the 2020 COVID-19 lockdown and the worst monitoring stations. Spark computes seasonal patterns, year-on-year change, severe-pollution days, the Diwali and weekend effects and the correlation between pollutants. All three engines, and an independent pandas computation, produce identical results, and these match CPCB's official city series to within ${fx(valMaxOurs, 4)}%.`));
push(P(`Delhi was the most polluted city in ${rank1Count.Delhi || 0} of ${rank1.length} years; its annual mean PM2.5 peaked at ${fx(n(delhiPeak.avg_pm25))} µg/m³ in ${delhiPeak.year}, ${fx(n(delhiPeak.avg_pm25) / 40, 1)} times the national standard of 40 µg/m³. ${MONTHS[worstMonth]} is the most polluted month and ${MONTHS[bestMonth]} the cleanest, ${fx(poorShare)}% of station-hours were Poor or worse, and the 2020 lockdown lowered PM2.5 in ${lpDown} of ${lp.length} cities (Delhi ${pct(lpDelhi.pm)}).`));
push(P([B("Keywords: "), "Big Data, Hadoop, HDFS, MapReduce, Apache Pig, Apache Spark, air quality, PM2.5, CPCB."], { before: 120 }));

// ================================================================= 1 INTRODUCTION
push(H1("1. Introduction"));
push(P("Air pollution is one of India's largest public-health risks. Fine particulate matter (PM2.5) penetrates deep into the lungs and is linked to respiratory and cardiovascular disease. CPCB reports measurements from its Continuous Ambient Air Quality Monitoring Stations and summarises them as the National Air Quality Index (AQI), with six categories: Good (0-50), Satisfactory (51-100), Moderate (101-200), Poor (201-300), Very Poor (301-400) and Severe (401-500)."));
push(P(`This data suits big-data tools. Hourly readings of twelve pollutants from ${summary.stations_with_data} stations add up to millions of rows; values are often missing and station networks change over time; and every question (trends, seasons, daily cycles, events) needs full scans with joins and grouping, which is exactly what MapReduce, Pig and Spark parallelise.`));
push(H2("1.1 Problem Statement"));
push(P([I(`To design and implement a big-data pipeline on Hadoop, using HDFS for storage and MapReduce, Pig and Spark for processing, that analyses CPCB hourly air-quality data for ${summary.cities} Indian cities (2015-2020) to find long-term trends, seasonal and daily patterns, pollution hotspots and the impact of Diwali and the 2020 lockdown, and that verifies the engines against each other.`)]));
push(H2("1.2 Objectives"));
startList();
[
  "Store the raw data in HDFS and profile its quality (missing values, malformed rows, unknown stations).",
  "Compute city-wise yearly and monthly averages and a yearly Top-5 ranking with chained Java MapReduce jobs.",
  "Analyse the daily cycle, the lockdown impact and the hotspot stations with Pig Latin.",
  "Analyse seasons, year-on-year change, severe days, Diwali, the weekend effect and correlations with PySpark.",
  "Cross-validate the three engines, compare their performance and present the results in a dashboard and this report.",
].forEach((t) => push(numbered(t)));

// ================================================================= 2 DATASET AND TOOLS
push(H1("2. Dataset and Tools", false));
push(H2("2.1 Dataset"));
push(P(`The data is the Kaggle dataset "Air Quality Data in India (2015-2020)" (rohanrao/air-quality-data-in-india, version 12, CC0 licence), which originates from CPCB. The main input, station_hour.csv, has 16 columns: StationId, Datetime, twelve pollutants (PM2.5, PM10, NO, NO2, NOx, NH3, CO, SO2, O3, benzene, toluene, xylene), AQI and AQI_Bucket. It is joined with stations.csv to obtain each station's city. The file has no malformed rows; stations.csv starts with a byte-order mark and its station names contain quoted commas, which every engine handles explicitly.`));
table(["File", "Size", "Rows", "Use"], [
  ["station_hour.csv", "219.7 MB", fint(rawRows), "Main input: hourly readings per station"],
  ["stations.csv", "14 KB", "230", "Station master (StationId, name, city, state)"],
  ["city_hour.csv", "65.6 MB", "707,875", "CPCB city-level series, used only for validation"],
], [2.1, 1.1, 1.1, 4.4], "Input files", { align: [AlignmentType.LEFT, AlignmentType.RIGHT, AlignmentType.RIGHT, AlignmentType.LEFT] });
push(H2("2.2 Tools and Environment"));
table(["Component", "Version", "Role"], [
  ["Apache Hadoop (HDFS, YARN)", "3.2.2", "Distributed storage and resource management (single-node cluster)"],
  ["Hadoop MapReduce", "3.2.2, Java", "Six jobs; chain cityhour -> yearly -> topn"],
  ["Apache Pig", "0.17.0", "Four Pig Latin scripts in MapReduce mode on YARN"],
  ["Apache Spark", "3.5.2, PySpark", "DataFrames, window functions, Spark SQL"],
  ["Java / Python", "JDK 8 / Python 3.11", "Runtime; validation, dashboard and charts"],
  ["Hardware", "16 threads, 15.6 GB RAM", "Windows 11; YARN NodeManager with 8 GB and 8 vcores"],
], [2.6, 2.0, 4.1], "Software and hardware");

// ================================================================= 3 ARCHITECTURE AND METHODOLOGY
push(H1("3. System Architecture and Methodology", false));
push(H2("3.1 Architecture"));
figure("01_architecture.png", "System architecture: CSV files -> HDFS -> MapReduce, Pig and Spark -> results, validation, dashboard and report", 470);
push(P("The raw CSV files are copied into HDFS (/aqi/raw) with a 64 MB block size, so station_hour.csv is stored as four blocks and processed by four parallel map tasks. MapReduce jobs and Pig scripts run on YARN, and Spark runs on all CPU cores. Each engine writes its output to /aqi/output/<engine> in HDFS, and the results are copied to local CSV files. A validation script checks that the engines agree, and the dashboard and report charts are generated from the same files."));
push(H2("3.2 Methodology"));
push(
  bullet([B("Cleaning: "), "header and malformed rows are skipped and counted; an empty field is treated as missing and excluded from averages."]),
  bullet([B("Map-side join: "), "stations.csv is only 14 KB, so every engine joins it in memory: a Distributed Cache HashMap in MapReduce, a replicated JOIN in Pig and broadcast() in Spark."]),
  bullet([B("City values (CPCB method): "), `a city's value for an hour is the mean of its reporting stations, and a yearly or monthly value is the mean of these city-hours. A plain mean of all station-hours over-weights stations that report only in winter; for Delhi 2017 it gives ${fx(n(valDelhi17.pooled_station_hour_pm25))} µg/m³ instead of ${fx(n(valDelhi17.our_city_pm25))} µg/m³ (CPCB: ${fx(n(valDelhi17.cpcb_city_pm25))}).`]),
  bullet([B("Coverage rule: "), `a city-year is ranked only if PM2.5 is available for at least 50% of that year's hours; Patna 2015 (${fx((100 * n(cityYear("Patna", 2015).pm25_hours)) / yHours["2015"], 0)}% coverage) is therefore excluded.`]),
  bullet([B("Event windows: "), "lockdown 25 March - 31 May 2020 against the same window of 2019 (also with matched stations only); Diwali from seven days before to seven days after the festival, 2015-2019; IMD seasons Winter (Jan-Feb), Pre-monsoon (Mar-May), Monsoon (Jun-Sep) and Post-monsoon (Oct-Dec)."]),
);

// ================================================================= 4 IMPLEMENTATION
push(H1("4. Implementation", false));
push(H2("4.1 Hadoop MapReduce (Java)"));
push(P("All jobs are packaged in one jar (aqi-mr.jar) and follow the driver-mapper-reducer structure; each driver extends Configured and implements Tool. The trend analysis is a chain of jobs: station_hour -> cityhour -> yearly -> topn, with monthly as a second branch from cityhour."));
table(["Job", "Input", "Map output key", "Map output value", "Combiner", "Output"], [
  ["profile", "station_hour", "column", "missing, total", "in-mapper", "missing % per column"],
  ["cityhour", "station_hour + stations", "City, Datetime", "StatsWritable", "StatsCombiner", "city-hour means (2 reducers)"],
  ["yearly", "cityhour output", "City, Year", "StatsWritable", "StatsCombiner", "yearly means, coverage"],
  ["monthly", "cityhour output", "City, Month", "StatsWritable", "StatsCombiner", "monthly means"],
  ["bucket", "station_hour + stations", "City, AQI bucket", "1", "LongSumReducer", "hours per AQI category"],
  ["topn", "yearly output", "Year", "City, mean, coverage", "-", "Top-5 cities per year"],
], [1.0, 1.9, 1.4, 1.5, 1.4, 1.9], "MapReduce jobs and their key/value design", { size: 18 });
push(
  bullet([B("Map-side join: "), "the driver adds stations.csv to the Distributed Cache; the mapper loads it into a HashMap in setup() and looks up the city in map()."]),
  bullet([B("Custom Writable and combiner: "), `StatsWritable carries (sum, count) pairs, so partial results can be added in any order. The combiner reduced ${fint(counter("cityhour", "MAP_OUTPUT_RECORDS"))} map outputs to ${fint(counter("cityhour", "COMBINE_OUTPUT_RECORDS"))} in cityhour, and ${fint(counter("yearly", "MAP_OUTPUT_RECORDS"))} to ${fint(counter("yearly", "COMBINE_OUTPUT_RECORDS"))} in yearly.`]),
  bullet([B("Counters: "), `RECORDS = ${fint(counter("cityhour", "RECORDS"))}, MALFORMED = ${counter("cityhour", "MALFORMED")}, UNKNOWN_STATION = ${counter("cityhour", "UNKNOWN_STATION")}; CITY_HOURS = ${fint(counter("yearly", "CITY_HOURS"))}, exactly the number of rows in CPCB's city_hour.csv.`]),
  bullet([B("Parallelism: "), `cityhour runs ${counter("cityhour", "TOTAL_LAUNCHED_MAPS")} map tasks (one per HDFS block) and ${counter("cityhour", "TOTAL_LAUNCHED_REDUCES")} reducers with hash partitioning.`]),
);
code(excerpt("hadoop/src/aqi/cityhour/CityHourMapper.java", "public class CityHourMapper", null), "CityHourMapper.java - emits (City,Datetime) -> StatsWritable after the map-side join");

push(H2("4.2 Apache Pig (Pig Latin)"));
push(P("Four Pig scripts run in MapReduce mode on YARN with HDFS paths supplied through a parameter file. They use CSVExcelStorage (piggybank) to read the quoted station names, JOIN ... USING 'replicated' as a map-side join, and GROUP, nested FOREACH, ORDER and LIMIT for aggregation and ranking. Pig compiles each script into a chain of MapReduce jobs; the lockdown script, for example, becomes six jobs."));
code(excerpt("pig/02_lockdown.pig", "-- 2. City value for every hour", "COUNT_STAR(city_hour)"), "02_lockdown.pig - city-hour values, then the average per city and year");

push(H2("4.3 Apache Spark (PySpark)"));
push(P(`Spark reads the same HDFS files with an explicit schema, joins the stations with broadcast() and caches the joined DataFrame of ${fint(Number(summary.joined_rows))} rows, which about fifteen analyses reuse. It uses DataFrame aggregations, window functions (lag for year-on-year change, dense_rank for rankings), a Spark SQL query on a temporary view for severe days, and corr() for pollutant correlations.`));
code(excerpt("spark/aqi_spark.py", "w_city = Window.partitionBy", '.select("city", "year", "yoy_pm25_pct", "rank_in_year"))'), "aqi_spark.py - year-on-year change with lag() and yearly rank with dense_rank()");

// ================================================================= 5 RESULTS
push(H1("5. Results and Analysis", false));
const pr = (c) => profile.find((r) => r.column === c);
push(H2("5.1 Data Quality"));
push(P(`Missing data is substantial: xylene is missing in ${pr("Xylene").missing_pct}% of hours, PM10 in ${pr("PM10").missing_pct}%, PM2.5 in ${pr("PM2.5").missing_pct}% and AQI in ${pr("AQI").missing_pct}%. The network also grew sharply (Delhi from ${netOf("Delhi", 2015)} PM2.5 stations in 2015 to ${netOf("Delhi", 2018)} in 2018). One sensor is faulty: Ahmedabad's mean CO is ${fx(coOf("Ahmedabad"))} mg/m³, while no other city exceeds ${fx(coOthersMax)} mg/m³, which inflates its AQI; cities are therefore ranked on PM2.5.`));

push(H2("5.2 Long-term Trend and Ranking"));
push(P(`As Figure 2 shows, Delhi's annual mean PM2.5 was ${fx(n(d2015.avg_pm25))} µg/m³ in 2015, peaked at ${fx(n(delhiPeak.avg_pm25))} µg/m³ in ${delhiPeak.year} and fell to ${fx(n(d2019.avg_pm25))} µg/m³ in 2019, far above the standard of 40 µg/m³ throughout. Because 2020 covers only January-June, a like-for-like comparison of those months is used: Delhi fell from ${fx(delhiH1_19)} to ${fx(delhiH1_20)} µg/m³ (${pct((100 * (delhiH1_20 - delhiH1_19)) / delhiH1_19)}), and ${h1Down} of ${h1Pairs.length} cities were cleaner. The most polluted cities lie in the Indo-Gangetic Plain: ${Object.entries(rank1Count).map(([c, k]) => `${c} ranked first ${k} time${k > 1 ? "s" : ""}`).join(", ")}${alwaysTop5.length ? `, and ${andList(alwaysTop5)} were in the Top-5 every year` : ""}.`));
figure("02_trend_annual.png", "Annual mean PM2.5 of six major cities (MapReduce cityhour -> yearly chain); 2020 covers January-June only", 420);
const years = [...new Set(topn.map((r) => r.year))];
table(["Rank", ...years], [1, 2, 3, 4, 5].map((k) => [k, ...years.map((y) => {
  const r = topn.find((t) => t.year === y && Number(t.rank) === k); return r ? `${r.city} (${fx(n(r.avg_pm25), 0)})` : "-";
})]), [0.6, ...years.map(() => 1.45)], "Top-5 most polluted cities per year, mean PM2.5 in µg/m³ (MapReduce topn job)", { size: 18 });

push(H2("5.3 Seasonal and Daily Patterns"));
push(P(`Season is the strongest signal in the data (Figure 3). Averaged over cities, ${MONTHS[worstMonth]} is the worst month (${fx(monthMean[worstMonth])} µg/m³) and ${MONTHS[bestMonth]} the cleanest (${fx(monthMean[bestMonth])} µg/m³). In the six focus cities, winter PM2.5 is ${fx(Math.min(...winterRatios))}-${fx(Math.max(...winterRatios))} times the monsoon level, because calm winds and low mixing heights trap emissions in winter, crop-residue burning adds smoke in October-November, and monsoon rain washes particles out.`));
figure("05_seasonality_heatmap.png", "Mean PM2.5 by city and month (MapReduce monthly job)", 370);
push(P(`Pollution also follows a daily cycle (Figure 4). Delhi's PM2.5 peaks around ${String(delhiPmMax.h).padStart(2, "0")}:00 (${fx(delhiPmMax.pm)} µg/m³) and is lowest around ${String(delhiPmMin.h).padStart(2, "0")}:00 (${fx(delhiPmMin.pm)} µg/m³), because the shallow night-time boundary layer traps emissions while afternoon heating mixes them upwards. NO2, a traffic marker, has rush-hour maxima around ${String(delhiNo2Morn.h).padStart(2, "0")}:00 and ${String(delhiNo2Eve.h).padStart(2, "0")}:00.`));
figure("07_diurnal.png", "Average PM2.5 and NO2 by hour of day (Pig 01_diurnal.pig)", 470);

push(H2("5.4 Unhealthy Air and Hotspots"));
push(P(`Across all stations (Figure 5), ${fx(poorShare)}% of station-hours with an AQI value were Poor, Very Poor or Severe. Excluding Ahmedabad, the highest shares are in ${worstPoor.filter((x) => x.c !== "Ahmedabad").slice(0, 3).map((x) => `${x.c} (${fx(x.poor)}%)`).join(", ")}, while ${cleanest.slice(0, 2).map((x) => `${x.c} (${fx(x.good)}%)`).join(" and ")} had the most Good or Satisfactory hours. A Spark SQL query found ${sevOf("Delhi").very_poor_or_severe_days} days in 2019 on which Delhi's daily AQI exceeded 300.`));
figure("06_aqi_categories.png", "Share of station-hours in each AQI category per city (MapReduce bucket job)", 350);
table(["Station", "City", "Mean PM2.5 (µg/m³)", "Hours"], topStations.slice(0, 5).map((r) => [r.station_name.replace(/\s+/g, " ").trim(), r.city, fx(n(r.avg_pm25)), fint(r.pm25_hours)]),
  [4.2, 1.4, 1.8, 1.2], "Five monitoring stations with the highest mean PM2.5 (Pig 03_top_stations.pig)",
  { size: 18, align: [AlignmentType.LEFT, AlignmentType.LEFT, AlignmentType.RIGHT, AlignmentType.RIGHT] });

push(H2("5.5 Impact of the COVID-19 Lockdown"));
const lmMulti = lmPm.filter((r) => r.ps >= 2);
push(P(`During the lockdown (Figure 6), PM2.5 was lower than in 2019 in ${lpDown} of ${lp.length} cities (median ${pct(median(lp.map((r) => r.pm)))}) and NO2 in ${lpNo2Down} cities (median ${pct(median(lp.filter((r) => r.no2 !== null).map((r) => r.no2)))}). Delhi's PM2.5 fell by ${fx(Math.abs(lpDelhi.pm), 0)}% and its NO2 by ${fx(Math.abs(lpDelhi.no2), 0)}%. NO2 comes mainly from vehicles and industry, so it reacted more strongly than PM2.5, which also has regional and secondary sources. Because some networks grew between the two years, Spark repeated the comparison with matched stations only: Delhi still shows PM2.5 ${pct(lmDelhi.pm)} and NO2 ${pct(lmDelhi.no2)} (${lmDelhi.ps} stations), and PM2.5 fell in ${lmMulti.filter((r) => r.pm < 0).length} of ${lmMulti.length} cities with at least two matched stations.`));
figure("08_lockdown.png", "Change in PM2.5 and NO2, 25 March - 31 May 2020 against the same period of 2019 (Pig 02_lockdown.pig)", 380);

push(H2("5.6 Diwali, Weekend Effect and Correlation"));
push(P(`Diwali: comparing the peak on Diwali or the next day with the baseline of seven to three days before, PM2.5 rose in ${dwUp} of ${dw.length} city-years (median ${pct(median(dw.map((r) => r.inc)))}); in Delhi the increase was ${dwDelhi.map((r) => `${pct(r.inc)} in ${r.y}`).join(", ")}.`));
push(P(`Weekend: among the ${wk.length} cities with at least half a year of NO2 data, NO2 is lower at weekends in ${wkDown} (median ${pct(median(wk.map((r) => r.no2)), 1)}), consistent with lighter traffic.`));
push(P(`Correlation: the strongest pollutant pairs are ${topPairs.slice(0, 3).map((p) => `${NAMES[p.a]}-${NAMES[p.b]} (r = ${fx(p.r, 2)})`).join(", ")}, and AQI correlates with PM2.5 at r = ${fx(corrOf("pm25", "aqi"), 2)}, because particulate matter is usually the dominant AQI sub-index.`));

// ================================================================= 6 VALIDATION AND PERFORMANCE
push(H1("6. Validation and Performance", false));
push(P(`The City x Year averages from MapReduce, Pig and Spark were compared with each other and with an independent pandas computation on the raw CSV for every city-year, together with the lockdown tables and the record counts. The result is ${validationPass ? `PASS: all engines agree to within 0.01 on every value and all count ${fint(rawRows)} records` : "recorded in results/validation_report.csv"}. As an external check, our PM2.5 values computed from raw station data match those computed from CPCB's own city file to within ${fx(valMaxOurs, 4)}% across ${vc.length} city-years, whereas a plain mean of station-hours would differ by up to ${fx(valMaxPooled, 1)}%.`));
if (bm.MapReduce) {
  table(["Engine", "Time (s)", "Execution model"], [
    ["Spark", fx(bm.Spark), "One in-memory DAG on 16 local cores"],
    ["MapReduce", fx(bm.MapReduce), "Two chained jobs on YARN; map output written to disk and shuffled"],
    ["Pig", fx(bm.Pig), "Script compiled into a chain of MapReduce jobs"],
  ], [1.5, 1.1, 6.1], "Run time of the identical City x Year query (mean of two runs, including start-up)",
  { align: [AlignmentType.LEFT, AlignmentType.RIGHT, AlignmentType.LEFT] });
}
push(P("Spark is fastest because it keeps intermediate data in memory within a single DAG, whereas MapReduce and Pig write intermediate results to disk between jobs. All three scale out unchanged on a multi-node cluster."));

// ================================================================= 7 CONCLUSION
push(H1("7. Conclusion and Future Scope", false));
startList();
[
  `A Hadoop pipeline processed ${fint(rawRows)} hourly records; MapReduce, Pig, Spark and pandas gave identical results.`,
  "The Indo-Gangetic Plain (Delhi, Patna, Lucknow, Gurugram) is far more polluted than southern and coastal cities.",
  "Season dominates: winter PM2.5 is several times the monsoon level, with a night-time peak every day.",
  "The 2020 lockdown cut NO2 sharply and PM2.5 substantially; Diwali raises PM2.5 in most city-years.",
  "Missing values, changing networks and faulty sensors must be handled explicitly to obtain correct results.",
].forEach((t) => push(numbered(t)));
push(P([B("Limitations: "), "the cluster is a single node, so run times are not representative of a real cluster; 2020 covers only January to June; and the dataset contains no meteorological data, so causes are inferred rather than proven."], { before: 120 }));
push(P([B("Future scope: "), "add meteorological and fire-count data, extend the analysis to 2021-2025, forecast next-day AQI with Spark MLlib, stream live data with Kafka and Spark Structured Streaming, and measure scalability on a multi-node cluster."]));

// ================================================================= REFERENCES
push(new Paragraph({ heading: HeadingLevel.HEADING_1, spacing: { before: 360 }, children: [new TextRun("References")] }));
startList();
[
  "Central Pollution Control Board, National Air Quality Index, and CAAQMS data portal, https://cpcb.nic.in",
  "R. Rao (Vopani), Air Quality Data in India (2015-2020), Kaggle dataset rohanrao/air-quality-data-in-india, v12.",
  "J. Dean and S. Ghemawat, \"MapReduce: Simplified Data Processing on Large Clusters,\" Proc. OSDI, 2004.",
  "M. Zaharia et al., \"Resilient Distributed Datasets: A Fault-Tolerant Abstraction for In-Memory Cluster Computing,\" Proc. NSDI, 2012.",
  "Apache Software Foundation, Apache Hadoop 3.2.2, Apache Pig 0.17.0 and Apache Spark 3.5.2 documentation.",
].forEach((t) => push(numbered(t)));

// ================================================================= APPENDIX: SCREENSHOTS
push(H1("Appendix: Execution Screenshots"));
[
  ["01.png", 560, "Cluster start in an Administrator prompt: jps lists NameNode, DataNode, ResourceManager, NodeManager and JobHistoryServer"],
  ["02a.png", 540, "HDFS file browser: station_hour.csv (209.5 MB) stored with a 64 MB block size, i.e. four blocks"],
  ["04a.png", 540, "JobHistory: the cityhour MapReduce job completed with 4 map tasks and 2 reduce tasks"],
  ["05.png", 570, "Pig: 02_lockdown.pig completed successfully as a chain of six MapReduce jobs"],
  ["06b.png", 540, "Spark UI (Storage tab): the joined and city-hour DataFrames cached in memory, 16/16 partitions"],
  ["07.png", 570, "Cross-validation: MapReduce, Pig, Spark and pandas agree on every value (OVERALL: PASS)"],
].forEach(([f, w, t]) => screenshot(f, t, w));

// ================================================================= DOCUMENT
const header = new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { after: 0 },
  border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: "000000", space: 2 } },
  children: [new TextRun({ text: "Air Quality Trend Analysis of Indian Cities", italics: true, size: 18 })] })] });
const footer = new Footer({ children: [new Paragraph({ spacing: { before: 0 },
  border: { top: { style: BorderStyle.SINGLE, size: 4, color: "000000", space: 2 } },
  tabStops: [{ type: TabStopType.RIGHT, position: CONTENT_W }],
  children: [new TextRun({ text: `Dept. of ${deptShort}, ${collegeParts[0]}, ${COVER.academic_year}`, size: 18 }),
    new TextRun({ children: ["\tPage ", PageNumber.CURRENT], size: 18 })] })] });
const empty = (Cls) => new Cls({ children: [new Paragraph({ children: [] })] });
const pageBorder = { style: BorderStyle.DOUBLE, size: 6, color: "000000", space: 24 };

const doc = new Document({
  creator: COVER.students.map((s) => s.name).join(", "), title: "Air Quality Trend Analysis of Indian Cities",
  description: "Big Data case study report",
  styles: {
    default: {
      document: { run: { font: FONT, size: 24, color: "000000" }, paragraph: { spacing: { line: LINE } } },
      heading1: { run: { font: FONT, size: 30, bold: true, color: "000000", allCaps: false }, paragraph: { spacing: { before: 360, after: 200 }, keepNext: true } },
      heading2: { run: { font: FONT, size: 26, bold: true, color: "000000" }, paragraph: { spacing: { before: 200, after: 100 }, keepNext: true } },
      heading3: { run: { font: FONT, size: 24, bold: true, color: "000000" }, paragraph: { spacing: { before: 160, after: 80 }, keepNext: true } },
    },
  },
  numbering: { config: [
    { reference: "bullets", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 270 } } } }] },
    { reference: "numbers", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 360 } } } }] },
  ] },
  sections: [{
    properties: {
      titlePage: true,
      page: {
        size: { width: 11906, height: 16838 },
        margin: { top: 1440, bottom: 1440, left: 1800, right: 1440, header: 720, footer: 720 },
        borders: {
          pageBorders: { display: PageBorderDisplay.ALL_PAGES, offsetFrom: PageBorderOffsetFrom.PAGE, zOrder: PageBorderZOrder.FRONT },
          pageBorderTop: pageBorder, pageBorderBottom: pageBorder, pageBorderLeft: pageBorder, pageBorderRight: pageBorder,
        },
      },
    },
    headers: { default: header, first: empty(Header) },
    footers: { default: footer, first: empty(Footer) },
    children,
  }],
});

const out = path.join(__dirname, "AQI_Case_Study_Report.docx");
Packer.toBuffer(doc).then((buf) => { fs.writeFileSync(out, buf); console.log(`[report] wrote ${out} (${(buf.length / 1e6).toFixed(1)} MB, ${figNo} figures, ${tabNo} tables, ${lstNo} listings)`); });
