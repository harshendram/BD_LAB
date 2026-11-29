package aqi.common;

import java.io.DataInput;
import java.io.DataOutput;
import java.io.IOException;

import org.apache.hadoop.io.Writable;

/** Custom Writable holding (missing, total) counts for the data-profile job. */
public class PairWritable implements Writable {

    public long missing;
    public long total;

    public void set(long missing, long total) {
        this.missing = missing;
        this.total = total;
    }

    @Override
    public void write(DataOutput out) throws IOException {
        out.writeLong(missing);
        out.writeLong(total);
    }

    @Override
    public void readFields(DataInput in) throws IOException {
        missing = in.readLong();
        total = in.readLong();
    }
}
