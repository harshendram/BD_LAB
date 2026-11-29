package aqi.cityhour;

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
import aqi.common.StatsCombiner;
import aqi.common.StatsWritable;

/**
 * Job 2 - City-hour averages (stage 1 of the trend chain).
 * Station readings -> one value per city per hour (mean over reporting stations).
 * Map-side join with stations.csv (Distributed Cache) + Combiner + custom Writable.
 * Why: a plain mean over all station-hours over-weights stations that only report part of
 * a year (e.g. new Delhi stations that started in winter 2017), so the trend is computed
 * from city-hours instead - exactly how CPCB builds its city series.
 * Usage: hadoop jar aqi-mr.jar cityhour <station_hour input> <output> [stations.csv]
 * Output: City,Datetime,avgPM25,avgPM10,avgNO2,avgAQI,stations_reporting
 */
public class CityHourDriver extends Configured implements Tool {

    @Override
    public int run(String[] args) throws Exception {
        if (args.length < 2) {
            System.err.println("Usage: cityhour <input> <output> [stations.csv]");
            return 2;
        }
        Configuration conf = getConf();
        JobUtil.useCommaSeparator(conf);
        JobUtil.deleteIfExists(conf, new Path(args[1]));

        Job job = Job.getInstance(conf, "AQI-2 City-hour averages");
        job.setJarByClass(CityHourDriver.class);
        JobUtil.addStations(job, args.length > 2 ? args[2] : JobUtil.DEFAULT_STATIONS);
        job.setMapperClass(CityHourMapper.class);
        job.setCombinerClass(StatsCombiner.class);
        job.setReducerClass(CityHourReducer.class);
        job.setNumReduceTasks(2);
        job.setMapOutputKeyClass(Text.class);
        job.setMapOutputValueClass(StatsWritable.class);
        job.setOutputKeyClass(Text.class);
        job.setOutputValueClass(Text.class);
        FileInputFormat.addInputPath(job, new Path(args[0]));
        FileOutputFormat.setOutputPath(job, new Path(args[1]));
        return JobUtil.runAndReport(job, "cityhour");
    }

    public static void main(String[] args) throws Exception {
        System.exit(ToolRunner.run(new Configuration(), new CityHourDriver(), args));
    }
}
