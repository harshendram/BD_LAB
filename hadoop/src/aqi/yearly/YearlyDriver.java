package aqi.yearly;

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
 * Job 3 - City x Year averages of PM2.5, PM10, NO2 and AQI (Q1, long-term trend).
 * Stage 2 of the chain: reads the city-hour output of the cityhour job.
 * Combiner + custom Writable (sum, count) so partial results add up correctly.
 * Usage: hadoop jar aqi-mr.jar yearly <cityhour output dir> <output>
 * Output: City,Year,avgPM25,avgPM10,avgNO2,avgAQI,city_hours,pm25_hours
 */
public class YearlyDriver extends Configured implements Tool {

    @Override
    public int run(String[] args) throws Exception {
        if (args.length < 2) {
            System.err.println("Usage: yearly <cityhour-output> <output>");
            return 2;
        }
        Configuration conf = getConf();
        JobUtil.useCommaSeparator(conf);
        JobUtil.deleteIfExists(conf, new Path(args[1]));

        Job job = Job.getInstance(conf, "AQI-3 City x Year averages");
        job.setJarByClass(YearlyDriver.class);
        job.setMapperClass(YearlyMapper.class);
        job.setCombinerClass(StatsCombiner.class);
        job.setReducerClass(AvgReducer.class);
        job.setMapOutputKeyClass(Text.class);
        job.setMapOutputValueClass(StatsWritable.class);
        job.setOutputKeyClass(Text.class);
        job.setOutputValueClass(Text.class);
        FileInputFormat.addInputPath(job, new Path(args[0]));
        FileOutputFormat.setOutputPath(job, new Path(args[1]));
        return JobUtil.runAndReport(job, "yearly");
    }

    public static void main(String[] args) throws Exception {
        System.exit(ToolRunner.run(new Configuration(), new YearlyDriver(), args));
    }
}
