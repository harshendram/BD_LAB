package aqi.topn;

import java.io.IOException;

import org.apache.hadoop.io.LongWritable;
import org.apache.hadoop.io.Text;
import org.apache.hadoop.mapreduce.Mapper;

/**
 * Reads the OUTPUT of the yearly job (job chaining):
 *   City,Year,avgPM25,avgPM10,avgNO2,avgAQI,city_hours,pm25_hours
 * and regroups it by year:  key = Year   value = "City,avgPM25,pm25_hours,city_hours".
 * The reducer decides which city-years have enough data to be ranked.
 */
public class TopNMapper extends Mapper<LongWritable, Text, Text, Text> {

    private final Text outKey = new Text();
    private final Text outVal = new Text();

    @Override
    protected void map(LongWritable offset, Text value, Context context)
            throws IOException, InterruptedException {
        String[] f = value.toString().split(",", -1);
        if (f.length < 8 || f[2].isEmpty()) {
            return;                                   // no PM2.5 at all in this city-year
        }
        outKey.set(f[1]);
        outVal.set(f[0] + "," + f[2] + "," + f[7].trim() + "," + f[6].trim());
        context.write(outKey, outVal);
    }
}
