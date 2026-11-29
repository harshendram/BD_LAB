-- =====================================================================
-- Q5  Diurnal (hour-of-day) pollution profile per city
--     When during the day is the air worst?  (traffic rush hours,
--     night-time temperature inversion)
--     City value per hour = mean of the stations reporting (CPCB method),
--     then averaged per hour of the day.
-- Run:  pig -x mapreduce -param_file pig\params.txt -f pig\01_diurnal.pig
-- =====================================================================
REGISTER '$PIGGYBANK';
SET default_parallel 4;
SET job.name 'AQI-Pig Q5 diurnal profile';
rmf $OUT/diurnal

-- 1. Load hourly station readings (empty fields become null when cast to double)
raw = LOAD '$INPUT' USING PigStorage(',') AS (
        station_id:chararray, dt:chararray,
        pm25:double, pm10:double, no:double, no2:double, nox:double, nh3:double,
        co:double, so2:double, o3:double, benzene:double, toluene:double, xylene:double,
        aqi:double, aqi_bucket:chararray);
hourly = FILTER raw BY station_id != 'StationId';            -- drop the CSV header

-- 2. Load station master (names contain quoted commas -> CSVExcelStorage)
stations = LOAD '$STATIONS' USING org.apache.pig.piggybank.storage.CSVExcelStorage(
        ',', 'NO_MULTILINE', 'UNIX', 'SKIP_INPUT_HEADER')
        AS (station_id:chararray, station_name:chararray, city:chararray,
            state:chararray, status:chararray);

-- 3. Map-side (replicated) join: the small stations table is held in memory
joined = JOIN hourly BY station_id, stations BY station_id USING 'replicated';

rec = FOREACH joined GENERATE
        stations::city AS city, hourly::dt AS dt,
        hourly::pm25 AS pm25, hourly::no2 AS no2, hourly::co AS co;

-- 4. City value for every hour (mean over reporting stations)
by_hour   = GROUP rec BY (city, dt);
city_hour = FOREACH by_hour GENERATE
        FLATTEN(group)              AS (city, dt),
        SUBSTRING(group.dt, 11, 13) AS hour,
        AVG(rec.pm25) AS pm25, AVG(rec.no2) AS no2, AVG(rec.co) AS co;

-- 5. Average per (city, hour of day)
grp     = GROUP city_hour BY (city, hour);
diurnal = FOREACH grp GENERATE
            FLATTEN(group)         AS (city, hour),
            AVG(city_hour.pm25)    AS avg_pm25,
            AVG(city_hour.no2)     AS avg_no2,
            AVG(city_hour.co)      AS avg_co,
            COUNT_STAR(city_hour)  AS city_hours;
sorted  = ORDER diurnal BY city, hour;

STORE sorted INTO '$OUT/diurnal' USING PigStorage(',');
