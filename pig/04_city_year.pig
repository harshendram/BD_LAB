-- =====================================================================
-- Q1 (cross-check)  City x Year averages - the same two-stage query as
--     the MapReduce chain (cityhour -> yearly), used to validate results
--     across engines and to benchmark Pig against MapReduce and Spark.
--     Stage 1: city value per hour  = mean over the stations reporting
--     Stage 2: city value per year  = mean over that year's city-hours
-- Run:  pig -x mapreduce -param_file pig\params.txt -f pig\04_city_year.pig
-- =====================================================================
REGISTER '$PIGGYBANK';
SET default_parallel 4;
SET job.name 'AQI-Pig Q1 city x year';
rmf $OUT/city_year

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
        stations::city AS city, hourly::dt AS dt,
        hourly::pm25 AS pm25, hourly::pm10 AS pm10, hourly::no2 AS no2, hourly::aqi AS aqi;

-- Stage 1: one value per city per hour (AVG ignores stations with no reading)
by_hour   = GROUP rec BY (city, dt);
city_hour = FOREACH by_hour GENERATE
        FLATTEN(group)            AS (city, dt),
        SUBSTRING(group.dt, 0, 4) AS year,
        AVG(rec.pm25) AS pm25, AVG(rec.pm10) AS pm10,
        AVG(rec.no2)  AS no2,  AVG(rec.aqi)  AS aqi;

-- Stage 2: average of the city-hours of each year
by_year   = GROUP city_hour BY (city, year);
city_year = FOREACH by_year GENERATE
        FLATTEN(group)          AS (city, year),
        AVG(city_hour.pm25)     AS avg_pm25,
        AVG(city_hour.pm10)     AS avg_pm10,
        AVG(city_hour.no2)      AS avg_no2,
        AVG(city_hour.aqi)      AS avg_aqi,
        COUNT_STAR(city_hour)   AS city_hours,
        COUNT(city_hour.pm25)   AS pm25_hours;
sorted = ORDER city_year BY city, year;

STORE sorted INTO '$OUT/city_year' USING PigStorage(',');
