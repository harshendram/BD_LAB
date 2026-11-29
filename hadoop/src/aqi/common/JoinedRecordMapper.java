package aqi.common;

import java.io.IOException;
import java.util.Map;

import org.apache.hadoop.io.LongWritable;
import org.apache.hadoop.io.Text;
import org.apache.hadoop.mapreduce.Mapper;

/**
 * Base mapper for the analysis jobs:
 *   1. setup(): loads stations.csv from the Distributed Cache (map-side join table)
 *   2. map():   skips header / malformed lines, joins StationId -> City, updates Counters,
 *               then hands the clean record to process() implemented by each job.
 * Records whose StationId is not in stations.csv are dropped (same rule as an inner join
 * in Pig and Spark, so all three engines see exactly the same rows).
 */
public abstract class JoinedRecordMapper<KOUT, VOUT> extends Mapper<LongWritable, Text, KOUT, VOUT> {

    protected Map<String, String> cityOf;

    @Override
    protected void setup(Context context) throws IOException, InterruptedException {
        cityOf = StationLookup.loadCityMap(context);
    }

    @Override
    protected void map(LongWritable offset, Text value, Context context)
            throws IOException, InterruptedException {
        String line = value.toString();
        if (line.trim().isEmpty()) {
            return;
        }
        if (AqiRecord.isHeader(line)) {
            context.getCounter(AqiCounters.HEADER).increment(1);
            return;
        }
        AqiRecord r = AqiRecord.parse(line);
        if (r == null) {
            context.getCounter(AqiCounters.MALFORMED).increment(1);
            return;
        }
        String city = cityOf.get(r.stationId);
        if (city == null) {
            context.getCounter(AqiCounters.UNKNOWN_STATION).increment(1);
            return;
        }
        context.getCounter(AqiCounters.RECORDS).increment(1);
        if (!r.has(AqiRecord.PM25)) context.getCounter(AqiCounters.MISSING_PM25).increment(1);
        if (!r.has(AqiRecord.PM10)) context.getCounter(AqiCounters.MISSING_PM10).increment(1);
        if (!r.has(AqiRecord.NO2))  context.getCounter(AqiCounters.MISSING_NO2).increment(1);
        if (!r.has(AqiRecord.AQI))  context.getCounter(AqiCounters.MISSING_AQI).increment(1);
        if (r.bucket.isEmpty())     context.getCounter(AqiCounters.MISSING_BUCKET).increment(1);
        process(r, city, context);
    }

    /** Job-specific logic: emit key/value pairs for one clean, joined record. */
    protected abstract void process(AqiRecord r, String city, Context context)
            throws IOException, InterruptedException;
}
