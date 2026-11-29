package aqi.topn;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

import org.apache.hadoop.io.Text;
import org.apache.hadoop.mapreduce.Reducer;

/**
 * For each year: keeps only cities with PM2.5 in at least aqi.topn.mincoverage (default 50 %)
 * of that year's hours, sorts them by average PM2.5 (highest first) and writes the top N.
 * "That year's hours" = the largest city_hours of any city in the year (8760 for a full year,
 * about 4369 for 2020, whose data ends on 1 July) - so a city whose few measured weeks fell in
 * winter cannot top the ranking.
 */
public class TopNReducer extends Reducer<Text, Text, Text, Text> {

    private int n;
    private double minCoverage;
    private final Text out = new Text();

    @Override
    protected void setup(Context context) {
        n = context.getConfiguration().getInt("aqi.topn.n", 5);
        minCoverage = context.getConfiguration().getDouble("aqi.topn.mincoverage", 0.5);
    }

    @Override
    protected void reduce(Text year, Iterable<Text> values, Context context)
            throws IOException, InterruptedException {
        List<String[]> rows = new ArrayList<>();
        long yearHours = 0;
        for (Text v : values) {
            String[] f = v.toString().split(",");      // copy: Hadoop reuses the Text object
            rows.add(f);
            yearHours = Math.max(yearHours, Long.parseLong(f[3]));
        }
        List<String[]> eligible = new ArrayList<>();
        for (String[] f : rows) {
            if (Long.parseLong(f[2]) >= minCoverage * yearHours) {
                eligible.add(f);
            }
        }
        eligible.sort((a, b) -> Double.compare(Double.parseDouble(b[1]), Double.parseDouble(a[1])));
        for (int i = 0; i < Math.min(n, eligible.size()); i++) {
            out.set((i + 1) + "," + eligible.get(i)[0] + "," + eligible.get(i)[1]);
            context.write(year, out);
        }
    }
}
