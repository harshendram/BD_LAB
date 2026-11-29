package aqi.common;

import java.io.IOException;

import org.apache.hadoop.io.LongWritable;
import org.apache.hadoop.io.Text;
import org.apache.hadoop.mapreduce.Mapper;

/**
 * Base mapper for the jobs that read the OUTPUT of the cityhour job (job chaining):
 *   City,Datetime,avgPM25,avgPM10,avgNO2,avgAQI,stations_reporting
 * Each line is one city-hour; subclasses decide the grouping key (year, month, ...).
 */
public abstract class CityHourInputMapper extends Mapper<LongWritable, Text, Text, StatsWritable> {

    private final Text outKey = new Text();
    private final StatsWritable outVal = new StatsWritable();
    private final String[] metrics = new String[StatsWritable.N];

    @Override
    protected void map(LongWritable offset, Text value, Context context)
            throws IOException, InterruptedException {
        String[] f = value.toString().split(",", -1);
        if (f.length < 2 + StatsWritable.N || f[1].length() < 13) {
            context.getCounter(AqiCounters.MALFORMED).increment(1);
            return;
        }
        context.getCounter(AqiCounters.CITY_HOURS).increment(1);
        System.arraycopy(f, 2, metrics, 0, StatsWritable.N);
        outVal.setFromCityHour(metrics);
        outKey.set(keyFor(f[0], f[1]));
        context.write(outKey, outVal);
    }

    /** Grouping key for one city-hour, e.g. "Delhi,2019". */
    protected abstract String keyFor(String city, String datetime);
}
