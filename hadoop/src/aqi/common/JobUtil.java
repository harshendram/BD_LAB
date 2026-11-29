package aqi.common;

import java.io.File;
import java.io.FileWriter;
import java.io.IOException;
import java.io.PrintWriter;
import java.util.Locale;

import org.apache.hadoop.conf.Configuration;
import org.apache.hadoop.fs.FileSystem;
import org.apache.hadoop.fs.Path;
import org.apache.hadoop.mapreduce.Counters;
import org.apache.hadoop.mapreduce.Job;
import org.apache.hadoop.mapreduce.JobCounter;
import org.apache.hadoop.mapreduce.TaskCounter;

/** Small helpers shared by all drivers. */
public final class JobUtil {

    public static final String DEFAULT_STATIONS = "/aqi/raw/stations/stations.csv";
    /** Optional: -D aqi.report.dir=C:\...\results\mr  -> appends timings and counters as CSV. */
    public static final String REPORT_DIR = "aqi.report.dir";

    private static final TaskCounter[] TASK_COUNTERS = {
        TaskCounter.MAP_INPUT_RECORDS, TaskCounter.MAP_OUTPUT_RECORDS,
        TaskCounter.COMBINE_INPUT_RECORDS, TaskCounter.COMBINE_OUTPUT_RECORDS,
        TaskCounter.REDUCE_INPUT_RECORDS, TaskCounter.REDUCE_OUTPUT_RECORDS,
        TaskCounter.SPILLED_RECORDS, TaskCounter.MAP_OUTPUT_BYTES
    };
    private static final JobCounter[] JOB_COUNTERS = {
        JobCounter.TOTAL_LAUNCHED_MAPS, JobCounter.TOTAL_LAUNCHED_REDUCES, JobCounter.DATA_LOCAL_MAPS
    };

    private JobUtil() { }

    /** Output files become plain CSV: key,value instead of key<TAB>value. */
    public static void useCommaSeparator(Configuration conf) {
        conf.set("mapreduce.output.textoutputformat.separator", ",");
        // deterministic task counts for the demo: no speculative duplicate attempts
        conf.setBoolean("mapreduce.map.speculative", false);
        conf.setBoolean("mapreduce.reduce.speculative", false);
    }

    /** Removes an old output directory so the job can be re-run (Hadoop refuses to overwrite). */
    public static void deleteIfExists(Configuration conf, Path out) throws IOException {
        FileSystem fs = out.getFileSystem(conf);
        if (fs.exists(out)) {
            System.out.println("[AQI] removing old output " + out);
            fs.delete(out, true);
        }
    }

    /** Ships stations.csv to every mapper through the Distributed Cache (map-side join). */
    public static void addStations(Job job, String stationsPath) throws IOException {
        Path p = new Path(stationsPath);
        FileSystem fs = p.getFileSystem(job.getConfiguration());
        if (!fs.exists(p)) {
            throw new IOException("stations file not found: " + p);
        }
        job.addCacheFile(fs.makeQualified(p).toUri());
    }

    /** Runs the job, then prints elapsed time and the data-quality counters. */
    public static int runAndReport(Job job, String name) throws Exception {
        long start = System.currentTimeMillis();
        boolean ok = job.waitForCompletion(true);
        double secs = (System.currentTimeMillis() - start) / 1000.0;
        Counters c = job.getCounters();
        System.out.println("==================================================");
        System.out.printf(Locale.ROOT, "[AQI] job=%s status=%s seconds=%.1f%n", name, ok ? "SUCCEEDED" : "FAILED", secs);
        for (AqiCounters k : AqiCounters.values()) {
            long v = c.findCounter(k).getValue();
            if (v != 0) {
                System.out.printf("[AQI]   %-16s %d%n", k.name(), v);
            }
        }
        System.out.println("==================================================");
        writeReport(job, name, ok, secs, c);
        return ok ? 0 : 1;
    }

    private static void writeReport(Job job, String name, boolean ok, double secs, Counters c) {
        String dir = job.getConfiguration().get(REPORT_DIR);
        if (dir == null || dir.isEmpty()) {
            return;
        }
        File d = new File(dir);
        d.mkdirs();
        String mode = job.getConfiguration().get("mapreduce.framework.name", "local");
        try (PrintWriter t = new PrintWriter(new FileWriter(new File(d, "mr_timings.csv"), true));
             PrintWriter k = new PrintWriter(new FileWriter(new File(d, "mr_counters.csv"), true))) {
            t.printf(Locale.ROOT, "%s,%s,%s,%.1f,%s%n", name, job.getJobID(), mode, secs, ok ? "SUCCEEDED" : "FAILED");
            for (AqiCounters a : AqiCounters.values()) {
                k.printf("%s,%s,%d%n", name, a.name(), c.findCounter(a).getValue());
            }
            for (TaskCounter tc : TASK_COUNTERS) {
                k.printf("%s,%s,%d%n", name, tc.name(), c.findCounter(tc).getValue());
            }
            for (JobCounter jc : JOB_COUNTERS) {
                k.printf("%s,%s,%d%n", name, jc.name(), c.findCounter(jc).getValue());
            }
        } catch (IOException e) {
            System.err.println("[AQI] could not write report files: " + e.getMessage());
        }
    }
}
