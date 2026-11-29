package aqi.profile;

import java.io.IOException;

import org.apache.hadoop.io.LongWritable;
import org.apache.hadoop.io.Text;
import org.apache.hadoop.mapreduce.Mapper;

import aqi.common.AqiCounters;
import aqi.common.AqiRecord;
import aqi.common.PairWritable;

/**
 * Data-quality profile of the raw file (Q0).
 * Uses the "in-mapper combining" pattern: counts are kept in arrays while the split is read
 * and emitted once in cleanup(), so each mapper sends only 14 records to the shuffle.
 * Output key: "index,column"   value: (missing, total)
 */
public class ProfileMapper extends Mapper<LongWritable, Text, Text, PairWritable> {

    private final long[] missing = new long[AqiRecord.NUM_FIELDS];
    private long total;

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
        context.getCounter(AqiCounters.RECORDS).increment(1);
        total++;
        for (int i = AqiRecord.FIRST_NUMERIC; i <= AqiRecord.LAST_NUMERIC; i++) {
            if (!r.has(i)) {
                missing[i]++;
            }
        }
        if (r.bucket.isEmpty()) {
            missing[AqiRecord.BUCKET]++;
        }
    }

    @Override
    protected void cleanup(Context context) throws IOException, InterruptedException {
        if (total == 0) {
            return;
        }
        Text key = new Text();
        PairWritable val = new PairWritable();
        for (int i = AqiRecord.FIRST_NUMERIC; i <= AqiRecord.BUCKET; i++) {
            key.set(String.format("%02d,%s", i, AqiRecord.COLUMNS[i]));
            val.set(missing[i], total);
            context.write(key, val);
        }
    }
}
