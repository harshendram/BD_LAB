package aqi.common;

/** Hadoop Counters: data-quality statistics collected while the mappers run. */
public enum AqiCounters {
    RECORDS,          // valid data lines processed
    HEADER,           // header lines skipped (one per input split that starts the file)
    MALFORMED,        // lines with a wrong field count or a bad timestamp
    UNKNOWN_STATION,  // StationId not found in stations.csv (dropped, like an inner join)
    MISSING_PM25,
    MISSING_PM10,
    MISSING_NO2,
    MISSING_AQI,
    MISSING_BUCKET,
    CITY_HOURS        // city-hour lines read by the chained yearly / monthly jobs
}
