package aqi.profile;

import org.apache.hadoop.conf.Configuration;
import org.apache.hadoop.conf.Configured;
import org.apache.hadoop.fs.Path;
import org.apache.hadoop.io.Text;
import org.apache.hadoop.mapreduce.Job;
import org.apache.hadoop.mapreduce.lib.input.FileInputFormat;
import org.apache.hadoop.mapreduce.lib.output.FileOutputFormat;
import org.apache.hadoop.util.Tool;
import org.apache.hadoop.util.ToolRunner;

import aqi.common.JobUtil;
import aqi.common.PairWritable;

/**
 * Job 1 - Data profile (Q0): missing-value percentage of every pollutant column.
 * Usage: hadoop jar aqi-mr.jar profile <station_hour input> <output>
 */
public class ProfileDriver extends Configured implements Tool {

    @Override
    public int run(String[] args) throws Exception {
        if (args.length < 2) {
            System.err.println("Usage: profile <input> <output>");
            return 2;
        }
        Configuration conf = getConf();
        JobUtil.useCommaSeparator(conf);
        JobUtil.deleteIfExists(conf, new Path(args[1]));

        Job job = Job.getInstance(conf, "AQI-1 Data Profile");
        job.setJarByClass(ProfileDriver.class);
        job.setMapperClass(ProfileMapper.class);
        job.setReducerClass(ProfileReducer.class);
        job.setMapOutputKeyClass(Text.class);
        job.setMapOutputValueClass(PairWritable.class);
        job.setOutputKeyClass(Text.class);
        job.setOutputValueClass(Text.class);
        FileInputFormat.addInputPath(job, new Path(args[0]));
        FileOutputFormat.setOutputPath(job, new Path(args[1]));
        return JobUtil.runAndReport(job, "profile");
    }

    public static void main(String[] args) throws Exception {
        System.exit(ToolRunner.run(new Configuration(), new ProfileDriver(), args));
    }
}
