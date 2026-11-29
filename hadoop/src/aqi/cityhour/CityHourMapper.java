package aqi.cityhour;

import java.io.IOException;

import org.apache.hadoop.io.Text;

import aqi.common.AqiRecord;
import aqi.common.JoinedRecordMapper;
import aqi.common.StatsWritable;

/** Emits  key = "City,Datetime"   value = StatsWritable(one station reading for that hour). */
public class CityHourMapper extends JoinedRecordMapper<Text, StatsWritable> {

    private final Text outKey = new Text();
    private final StatsWritable outVal = new StatsWritable();

    @Override
    protected void process(AqiRecord r, String city, Context context)
            throws IOException, InterruptedException {
        outKey.set(city + "," + r.datetime);
        outVal.setFrom(r);
        context.write(outKey, outVal);
    }
}
