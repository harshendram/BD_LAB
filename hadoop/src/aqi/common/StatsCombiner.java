package aqi.common;

import java.io.IOException;

import org.apache.hadoop.io.Text;
import org.apache.hadoop.mapreduce.Reducer;

/**
 * Combiner: runs on the map side and adds up partial (sum, count) pairs per key, so far fewer
 * records are shuffled across the network to the reducer.
 */
public class StatsCombiner extends Reducer<Text, StatsWritable, Text, StatsWritable> {

    private final StatsWritable total = new StatsWritable();

    @Override
    protected void reduce(Text key, Iterable<StatsWritable> values, Context context)
            throws IOException, InterruptedException {
        total.clear();
        for (StatsWritable v : values) {
            total.merge(v);
        }
        context.write(key, total);
    }
}
