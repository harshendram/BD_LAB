package aqi.bucket;

import java.io.IOException;

import org.apache.hadoop.io.LongWritable;
import org.apache.hadoop.io.Text;

import aqi.common.AqiRecord;
import aqi.common.JoinedRecordMapper;

/** WordCount pattern: emits ("City,AQI_Bucket", 1) for every hour that has an AQI category. */
public class BucketMapper extends JoinedRecordMapper<Text, LongWritable> {

    private static final LongWritable ONE = new LongWritable(1);
    private final Text outKey = new Text();

    @Override
    protected void process(AqiRecord r, String city, Context context)
            throws IOException, InterruptedException {
        if (r.bucket.isEmpty()) {
            return;
        }
        outKey.set(city + "," + r.bucket);
        context.write(outKey, ONE);
    }
}
