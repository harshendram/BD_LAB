package aqi;

import org.apache.hadoop.util.ProgramDriver;

import aqi.bucket.BucketDriver;
import aqi.cityhour.CityHourDriver;
import aqi.monthly.MonthlyDriver;
import aqi.profile.ProfileDriver;
import aqi.topn.TopNDriver;
import aqi.yearly.YearlyDriver;

/**
 * Entry point of aqi-mr.jar (Main-Class in Manifest.txt).
 *   hadoop jar aqi-mr.jar <job> <args...>
 * Chain:  station_hour --cityhour--> city-hours --yearly--> city-year --topn--> ranking
 *                                              \--monthly--> city-month
 */
public class AqiDriver {

    public static void main(String[] args) throws Throwable {
        ProgramDriver pgd = new ProgramDriver();
        pgd.addClass("profile", ProfileDriver.class, "Q0 data profile: missing % per column");
        pgd.addClass("cityhour", CityHourDriver.class, "stage 1: station readings -> city-hour means (map-side join)");
        pgd.addClass("yearly", YearlyDriver.class, "Q1 City x Year averages (input = cityhour output)");
        pgd.addClass("monthly", MonthlyDriver.class, "Q2 City x Month averages (input = cityhour output)");
        pgd.addClass("bucket", BucketDriver.class, "Q3 station-hours per AQI category per city");
        pgd.addClass("topn", TopNDriver.class, "Q4 top-N polluted cities per year (input = yearly output)");
        System.exit(pgd.run(args));
    }
}
