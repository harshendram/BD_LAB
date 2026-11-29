package aqi.monthly;

import org.apache.hadoop.conf.Configuration;
import org.apache.hadoop.conf.Configured;
import org.apache.hadoop.fs.Path;
import org.apache.hadoop.io.Text;
import org.apache.hadoop.mapreduce.Job;
import org.apache.hadoop.mapreduce.lib.input.FileInputFormat;
import org.apache.hadoop.mapreduce.lib.output.FileOutputFormat;
import org.apache.hadoop.util.Tool;
import org.apache.hadoop.util.ToolRunner;

import aqi.common.AvgReducer;
import aqi.common.JobUtil;
import aqi.common.StatsCombiner;
import aqi.common.StatsWritable;

/**
 * Job 4 - City x Month averages (Q2, seasonality), all years pooled.
 * Stage 2 of the chain: reads the city-hour output of the cityhour job.
 * Usage: hadoop jar aqi-mr.jar monthly <cityhour output dir> <output>
 * Output: City,Month,avgPM25,avgPM10,avgNO2,avgAQI,city_hours,pm25_hours
 */
public class MonthlyDriver extends Configured implements Tool {

    @Override
    public int run(String[] args) throws Exception {
        if (args.length < 2) {
            System.err.println("Usage: monthly <cityhour-output> <output>");
            return 2;
        }
        Configuration conf = getConf();
        JobUtil.useCommaSeparator(conf);
        JobUtil.deleteIfExists(conf, new Path(args[1]));

        Job job = Job.getInstance(conf, "AQI-4 City x Month seasonality");
        job.setJarByClass(MonthlyDriver.class);
        job.setMapperClass(MonthlyMapper.class);
        job.setCombinerClass(StatsCombiner.class);
        job.setReducerClass(AvgReducer.class);
        job.setMapOutputKeyClass(Text.class);
        job.setMapOutputValueClass(StatsWritable.class);
        job.setOutputKeyClass(Text.class);
        job.setOutputValueClass(Text.class);
        FileInputFormat.addInputPath(job, new Path(args[0]));
        FileOutputFormat.setOutputPath(job, new Path(args[1]));
        return JobUtil.runAndReport(job, "monthly");
    }

    public static void main(String[] args) throws Exception {
        System.exit(ToolRunner.run(new Configuration(), new MonthlyDriver(), args));
    }
}
