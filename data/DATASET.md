# Dataset facts (measured on the downloaded files, 29 Nov 2026)

Source: Kaggle "Air Quality Data in India (2015 - 2020)" by Vopani (`rohanrao/air-quality-data-in-india`),
version 12. Data from the Central Pollution Control Board (CPCB, https://cpcb.nic.in). Licence: CC0 Public Domain.

| File | Bytes | Data rows | Notes |
|---|---:|---:|---|
| station_hour.csv | 219,675,434 | 2,589,083 | **main input**: 110 stations, hourly |
| stations.csv | 14,467 | 230 | station master (127 cities); starts with a UTF-8 BOM; StationName has quoted commas |
| city_hour.csv | 65,648,581 | 707,875 | CPCB city-level hourly values, 26 cities (validation only) |
| city_day.csv | 2,574,056 | - | not used |
| station_day.csv | 8,634,105 | - | not used |

**station_hour.csv**
- Header: `StationId,Datetime,PM2.5,PM10,NO,NO2,NOx,NH3,CO,SO2,O3,Benzene,Toluene,Xylene,AQI,AQI_Bucket`
- 16 fields on every line, no quoted values, LF line endings, no BOM.
- Datetime format `yyyy-MM-dd HH:mm:ss`. Range: 2015-01-01 01:00:00 to 2020-07-01 00:00:00.
- Malformed lines: 0. Bad timestamps: 0.
- Missing values are empty fields. 22.0% of rows have no AQI or AQI_Bucket.
- All 110 StationIds exist in stations.csv. They cover 26 cities.
- Rows per year: 2015: 177,232 · 2016: 234,909 · 2017: 322,686 · 2018: 615,388 · 2019: 776,778 · 2020: 462,090 (Jan to Jun only).
- AQI_Bucket counts:

  | AQI_Bucket | Rows |
  |---|---:|
  | Moderate | 675,008 |
  | Satisfactory | 530,164 |
  | Very Poor | 301,150 |
  | Poor | 239,990 |
  | Good | 152,113 |
  | Severe | 120,468 |
  | (empty) | 570,190 |

- Rows per city:
  - Delhi: 1,087,388 (42%)
  - Bengaluru: 287,564
  - Hyderabad: 209,831
  - Chennai: 153,648
  - Lucknow: 146,210
  - Mumbai: 131,750
  - Smallest: Aizawl, 2,680

**CPCB AQI categories:** Good 0-50 · Satisfactory 51-100 · Moderate 101-200 · Poor 201-300 · Very Poor 301-400 · Severe 401-500.

In HDFS, `station_hour.csv` is stored with a 64 MB block size: 4 blocks, so a MapReduce job gets 4 input splits and 4 map tasks.
