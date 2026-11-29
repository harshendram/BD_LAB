package aqi.common;

import java.io.DataInput;
import java.io.DataOutput;
import java.io.IOException;
import java.util.Locale;

import org.apache.hadoop.io.Writable;

/**
 * Custom Hadoop Writable carrying partial sums so averages can be combined safely.
 * An average of averages is wrong; (sum, count) pairs can be added in any order, which lets
 * the same logic run in the Combiner (map side) and the Reducer.
 *
 * Tracked metrics: PM2.5, PM10, NO2, AQI  + total record count.
 */
public class StatsWritable implements Writable {

    public static final int[] METRIC_COLUMNS = {AqiRecord.PM25, AqiRecord.PM10, AqiRecord.NO2, AqiRecord.AQI};
    public static final int N = METRIC_COLUMNS.length;

    private final double[] sum = new double[N];
    private final long[] count = new long[N];
    private long records;

    public void clear() {
        for (int i = 0; i < N; i++) {
            sum[i] = 0;
            count[i] = 0;
        }
        records = 0;
    }

    /** Resets this object to hold exactly one hourly record. */
    public void setFrom(AqiRecord r) {
        clear();
        records = 1;
        for (int i = 0; i < N; i++) {
            int col = METRIC_COLUMNS[i];
            if (r.has(col)) {
                sum[i] = r.values[col];
                count[i] = 1;
            }
        }
    }

    /**
     * Resets this object to hold one CITY-HOUR read from the output of the cityhour job:
     * values = {avgPM25, avgPM10, avgNO2, avgAQI} as text ("" = no station reported it that hour).
     */
    public void setFromCityHour(String[] values) {
        clear();
        records = 1;
        for (int i = 0; i < N; i++) {
            String s = values[i].trim();
            if (!s.isEmpty()) {
                sum[i] = Double.parseDouble(s);
                count[i] = 1;
            }
        }
    }

    /** Full-precision average used for the intermediate city-hour output. */
    public String avgFull(int metric) {
        return count[metric] == 0 ? "" : String.format(Locale.ROOT, "%.6f", sum[metric] / count[metric]);
    }

    public void merge(StatsWritable o) {
        for (int i = 0; i < N; i++) {
            sum[i] += o.sum[i];
            count[i] += o.count[i];
        }
        records += o.records;
    }

    public long getRecords() {
        return records;
    }

    public long getCount(int metric) {
        return count[metric];
    }

    /** Average of metric i formatted with 4 decimals, or "" when there were no valid values. */
    public String avg(int metric) {
        return count[metric] == 0 ? "" : String.format(Locale.ROOT, "%.4f", sum[metric] / count[metric]);
    }

    @Override
    public void write(DataOutput out) throws IOException {
        for (int i = 0; i < N; i++) {
            out.writeDouble(sum[i]);
            out.writeLong(count[i]);
        }
        out.writeLong(records);
    }

    @Override
    public void readFields(DataInput in) throws IOException {
        for (int i = 0; i < N; i++) {
            sum[i] = in.readDouble();
            count[i] = in.readLong();
        }
        records = in.readLong();
    }
}
