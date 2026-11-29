package aqi.bucket;

import org.apache.hadoop.conf.Configuration;
import org.apache.hadoop.conf.Configured;
import org.apache.hadoop.fs.Path;
import org.apache.hadoop.io.LongWritable;
import org.apache.hadoop.io.Text;
import org.apache.hadoop.mapreduce.Job;
import org.apache.hadoop.mapreduce.lib.input.FileInputFormat;
import org.apache.hadoop.mapreduce.lib.output.FileOutputFormat;
import org.apache.hadoop.mapreduce.lib.reduce.LongSumReducer;
import org.apache.hadoop.util.Tool;
import org.apache.hadoop.util.ToolRunner;

import aqi.common.JobUtil;

/**
 * Job 5 - Station-hours spent in each AQI category per city (Q3).
 * LongSumReducer is used both as Combiner and Reducer.
 * Usage: hadoop jar aqi-mr.jar bucket <station_hour input> <output> [stations.csv]
 * Output: City,AQI_Bucket,hours
 */
public class BucketDriver extends Configured implements Tool {

    @Override
    public int run(String[] args) throws Exception {
        if (args.length < 2) {
            System.err.println("Usage: bucket <input> <output> [stations.csv]");
            return 2;
        }
        Configuration conf = getConf();
        JobUtil.useCommaSeparator(conf);
        JobUtil.deleteIfExists(conf, new Path(args[1]));

        Job job = Job.getInstance(conf, "AQI-5 AQI category station-hours");
        job.setJarByClass(BucketDriver.class);
        JobUtil.addStations(job, args.length > 2 ? args[2] : JobUtil.DEFAULT_STATIONS);
        job.setMapperClass(BucketMapper.class);
        job.setCombinerClass(LongSumReducer.class);
        job.setReducerClass(LongSumReducer.class);
        job.setOutputKeyClass(Text.class);
        job.setOutputValueClass(LongWritable.class);
        FileInputFormat.addInputPath(job, new Path(args[0]));
        FileOutputFormat.setOutputPath(job, new Path(args[1]));
        return JobUtil.runAndReport(job, "bucket");
    }

    public static void main(String[] args) throws Exception {
        System.exit(ToolRunner.run(new Configuration(), new BucketDriver(), args));
    }
}
