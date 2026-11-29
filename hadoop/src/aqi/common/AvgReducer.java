package aqi.common;

import java.io.IOException;

import org.apache.hadoop.io.Text;
import org.apache.hadoop.mapreduce.Reducer;

/**
 * Final reducer shared by the "yearly" and "monthly" jobs (input values are city-hours).
 * Output line (separator = ","):
 *   key , avgPM25 , avgPM10 , avgNO2 , avgAQI , city_hours , pm25_hours
 */
public class AvgReducer extends Reducer<Text, StatsWritable, Text, Text> {

    private final StatsWritable total = new StatsWritable();
    private final Text out = new Text();

    @Override
    protected void reduce(Text key, Iterable<StatsWritable> values, Context context)
            throws IOException, InterruptedException {
        total.clear();
        for (StatsWritable v : values) {
            total.merge(v);
        }
        out.set(total.avg(0) + "," + total.avg(1) + "," + total.avg(2) + "," + total.avg(3)
                + "," + total.getRecords() + "," + total.getCount(0));
        context.write(key, out);
    }
}
