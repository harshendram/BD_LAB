-- =====================================================================
-- Q7  Pollution hotspot stations
--     Average PM2.5 of every monitoring station (>= 1000 valid hours)
--     and the Top-10 worst stations in India.
-- Run:  pig -x mapreduce -param_file pig\params.txt -f pig\03_top_stations.pig
-- =====================================================================
REGISTER '$PIGGYBANK';
SET default_parallel 4;
SET job.name 'AQI-Pig Q7 hotspot stations';
rmf $OUT/station_pm25
rmf $OUT/top_stations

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
        hourly::station_id      AS station_id,
        stations::station_name  AS station_name,
        stations::city          AS city,
        hourly::pm25            AS pm25;

-- 1. Average PM2.5 per station (nested FOREACH keeps only valid hours)
grp = GROUP rec BY (station_id, station_name, city);
per_station = FOREACH grp {
        valid = FILTER rec BY pm25 IS NOT NULL;
        GENERATE FLATTEN(group)    AS (station_id, station_name, city),
                 AVG(valid.pm25)   AS avg_pm25,
                 COUNT_STAR(valid) AS pm25_hours;
};

-- 2. Ignore stations with too little data, rank the rest
enough  = FILTER per_station BY pm25_hours >= 1000;
ranked  = ORDER enough BY avg_pm25 DESC;
top10   = LIMIT ranked 10;

-- station names contain commas -> replace them before writing CSV
clean_all = FOREACH ranked GENERATE station_id, REPLACE(station_name, ',', ' ') AS station_name,
                                    city, avg_pm25, pm25_hours;
clean_top = FOREACH top10  GENERATE station_id, REPLACE(station_name, ',', ' ') AS station_name,
                                    city, avg_pm25, pm25_hours;

STORE clean_all INTO '$OUT/station_pm25'  USING PigStorage(',');
STORE clean_top INTO '$OUT/top_stations'  USING PigStorage(',');
