-- =====================================================================
-- Q6  COVID-19 lockdown impact
--     India's national lockdown: 25 Mar 2020 - 31 May 2020.
--     Compare each city's average PM2.5 / NO2 / AQI in that window
--     with the SAME calendar window in 2019.
--     City value per hour = mean of the stations reporting (CPCB method).
-- Run:  pig -x mapreduce -param_file pig\params.txt -f pig\02_lockdown.pig
-- =====================================================================
REGISTER '$PIGGYBANK';
SET default_parallel 4;
SET job.name 'AQI-Pig Q6 lockdown impact';
rmf $OUT/lockdown

raw = LOAD '$INPUT' USING PigStorage(',') AS (
        station_id:chararray, dt:chararray,
        pm25:double, pm10:double, no:double, no2:double, nox:double, nh3:double,
        co:double, so2:double, o3:double, benzene:double, toluene:double, xylene:double,
        aqi:double, aqi_bucket:chararray);
hourly = FILTER raw BY station_id != 'StationId';

stations = LOAD '$STATIONS' USING org.apache.pig.piggybank.storage.CSVExcelStorage(
        ',', 'NO_MULTILINE', 'UNIX', 'SKIP_INPUT_HEADER')
        AS (station_id:chararray, station_name:chararray, city:chararray,
            state:chararray, status:chararray);

joined = JOIN hourly BY station_id, stations BY station_id USING 'replicated';

rec = FOREACH joined GENERATE
        stations::city                AS city,
        hourly::dt                    AS dt,
        SUBSTRING(hourly::dt, 0, 4)   AS year,
        SUBSTRING(hourly::dt, 5, 10)  AS mmdd,      -- "MM-DD", compared as text
        hourly::pm25 AS pm25, hourly::no2 AS no2, hourly::aqi AS aqi;

-- 1. Keep only 25-Mar .. 31-May of 2019 and 2020
win = FILTER rec BY (year == '2019' OR year == '2020')
                AND mmdd >= '03-25' AND mmdd <= '05-31';

-- 2. City value for every hour, then average per (city, year)
by_hour   = GROUP win BY (city, dt);
city_hour = FOREACH by_hour GENERATE
        FLATTEN(group)             AS (city, dt),
        SUBSTRING(group.dt, 0, 4)  AS year,
        AVG(win.pm25) AS pm25, AVG(win.no2) AS no2, AVG(win.aqi) AS aqi;
grp = GROUP city_hour BY (city, year);
per = FOREACH grp GENERATE
        FLATTEN(group)         AS (city, year),
        AVG(city_hour.pm25)    AS pm25,
        AVG(city_hour.no2)     AS no2,
        AVG(city_hour.aqi)     AS aqi,
        COUNT_STAR(city_hour)  AS hours;

-- 3. Put 2019 and 2020 side by side (only cities that have both years)
y2019 = FILTER per BY year == '2019';
y2020 = FILTER per BY year == '2020';
both  = JOIN y2019 BY city, y2020 BY city;

cmp = FOREACH both GENERATE
        y2019::city AS city,
        y2019::pm25 AS pm25_2019, y2020::pm25 AS pm25_2020,
        (y2020::pm25 - y2019::pm25) * 100.0 / y2019::pm25 AS pm25_change_pct,
        y2019::no2  AS no2_2019,  y2020::no2  AS no2_2020,
        (y2020::no2  - y2019::no2)  * 100.0 / y2019::no2  AS no2_change_pct,
        y2019::aqi  AS aqi_2019,  y2020::aqi  AS aqi_2020,
        (y2020::aqi  - y2019::aqi)  * 100.0 / y2019::aqi  AS aqi_change_pct,
        y2019::hours AS hours_2019, y2020::hours AS hours_2020;

sorted = ORDER cmp BY pm25_change_pct;

STORE sorted INTO '$OUT/lockdown' USING PigStorage(',');
