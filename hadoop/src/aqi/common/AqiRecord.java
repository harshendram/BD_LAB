package aqi.common;

/**
 * One parsed line of station_hour.csv (CPCB hourly data, Kaggle rohanrao/air-quality-data-in-india).
 *
 * Column layout (16 fields, no quoted values in this file):
 *  0 StationId | 1 Datetime (yyyy-MM-dd HH:mm:ss) | 2 PM2.5 | 3 PM10 | 4 NO | 5 NO2 | 6 NOx | 7 NH3
 *  8 CO | 9 SO2 | 10 O3 | 11 Benzene | 12 Toluene | 13 Xylene | 14 AQI | 15 AQI_Bucket
 *
 * An empty field means "not measured"; it is stored as NaN and ignored by every average.
 */
public class AqiRecord {

    public static final String[] COLUMNS = {
        "StationId", "Datetime", "PM2.5", "PM10", "NO", "NO2", "NOx", "NH3",
        "CO", "SO2", "O3", "Benzene", "Toluene", "Xylene", "AQI", "AQI_Bucket"
    };
    public static final int NUM_FIELDS = 16;
    public static final int FIRST_NUMERIC = 2, LAST_NUMERIC = 14;
    public static final int PM25 = 2, PM10 = 3, NO2 = 5, CO = 8, AQI = 14, BUCKET = 15;

    public String stationId;
    public String datetime;
    public String year;   // "2019"
    public String month;  // "01".."12"
    public String hour;   // "00".."23"
    public String bucket; // Good / Satisfactory / Moderate / Poor / Very Poor / Severe, or "" if missing
    public final double[] values = new double[NUM_FIELDS];

    /** The CSV header line starts with the first column name. */
    public static boolean isHeader(String line) {
        return line.startsWith("StationId");
    }

    /** Parses one line; returns null when the line is malformed (wrong field count or bad timestamp). */
    public static AqiRecord parse(String line) {
        String[] f = line.split(",", -1);           // -1 keeps trailing empty fields
        if (f.length != NUM_FIELDS) {
            return null;
        }
        String dt = f[1].trim();
        if (dt.length() < 13 || dt.charAt(4) != '-' || dt.charAt(7) != '-') {
            return null;
        }
        AqiRecord r = new AqiRecord();
        r.stationId = f[0].trim();
        r.datetime = dt;
        r.year = dt.substring(0, 4);
        r.month = dt.substring(5, 7);
        r.hour = dt.substring(11, 13);
        for (int i = FIRST_NUMERIC; i <= LAST_NUMERIC; i++) {
            r.values[i] = parseOrNaN(f[i]);
        }
        r.bucket = f[BUCKET].trim();                // trim() also removes a Windows '\r'
        return r;
    }

    public boolean has(int column) {
        return !Double.isNaN(values[column]);
    }

    private static double parseOrNaN(String s) {
        s = s.trim();
        if (s.isEmpty()) {
            return Double.NaN;
        }
        try {
            return Double.parseDouble(s);
        } catch (NumberFormatException e) {
            return Double.NaN;
        }
    }
}
