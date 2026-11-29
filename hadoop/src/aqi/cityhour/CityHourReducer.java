package aqi.cityhour;

import java.io.IOException;

import org.apache.hadoop.io.Text;
import org.apache.hadoop.mapreduce.Reducer;

import aqi.common.StatsWritable;

/**
 * City value for one hour = mean over the stations that reported in that hour
 * (the same definition CPCB uses for its city-level series).
 * Output: City,Datetime,avgPM25,avgPM10,avgNO2,avgAQI,stations_reporting
 */
public class CityHourReducer extends Reducer<Text, StatsWritable, Text, Text> {

    private final StatsWritable total = new StatsWritable();
    private final Text out = new Text();

    @Override
    protected void reduce(Text key, Iterable<StatsWritable> values, Context context)
            throws IOException, InterruptedException {
        total.clear();
        for (StatsWritable v : values) {
            total.merge(v);
        }
        out.set(total.avgFull(0) + "," + total.avgFull(1) + "," + total.avgFull(2) + ","
                + total.avgFull(3) + "," + total.getRecords());
        context.write(key, out);
    }
}
