package aqi.profile;

import java.io.IOException;
import java.util.Locale;

import org.apache.hadoop.io.Text;
import org.apache.hadoop.mapreduce.Reducer;

import aqi.common.PairWritable;

/** Output: index,column,total_rows,missing_rows,missing_pct */
public class ProfileReducer extends Reducer<Text, PairWritable, Text, Text> {

    private final Text out = new Text();

    @Override
    protected void reduce(Text key, Iterable<PairWritable> values, Context context)
            throws IOException, InterruptedException {
        long missing = 0, total = 0;
        for (PairWritable v : values) {
            missing += v.missing;
            total += v.total;
        }
        double pct = total == 0 ? 0 : 100.0 * missing / total;
        out.set(total + "," + missing + "," + String.format(Locale.ROOT, "%.2f", pct));
        context.write(key, out);
    }
}
