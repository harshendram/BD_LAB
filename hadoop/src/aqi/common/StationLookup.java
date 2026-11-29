package aqi.common;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.apache.hadoop.conf.Configuration;
import org.apache.hadoop.fs.FileSystem;
import org.apache.hadoop.fs.Path;
import org.apache.hadoop.mapreduce.Mapper;

/**
 * Map-side join helper.
 * stations.csv (StationId, StationName, City, State, Status) is small, so the driver ships it to
 * every mapper through the Distributed Cache; each mapper loads it into a HashMap in setup()
 * and looks up the City for every hourly record - no reduce-side join is needed.
 */
public final class StationLookup {

    public static final int ID = 0, NAME = 1, CITY = 2, STATE = 3, STATUS = 4;

    private StationLookup() { }

    /** Loads StationId -> City from the first file in the distributed cache. */
    public static Map<String, String> loadCityMap(Mapper<?, ?, ?, ?>.Context context) throws IOException {
        URI[] cached = context.getCacheFiles();
        if (cached == null || cached.length == 0) {
            throw new IOException("stations.csv was not added to the distributed cache");
        }
        return loadCityMap(cached[0], context.getConfiguration());
    }

    public static Map<String, String> loadCityMap(URI uri, Configuration conf) throws IOException {
        Map<String, String> cityOf = new HashMap<>();
        FileSystem fs = FileSystem.get(uri, conf);
        try (BufferedReader in = new BufferedReader(
                new InputStreamReader(fs.open(new Path(uri)), StandardCharsets.UTF_8))) {
            String line;
            boolean first = true;
            while ((line = in.readLine()) != null) {
                if (first) {               // skip header row
                    first = false;
                    if (line.startsWith("﻿")) {   // stations.csv starts with a UTF-8 BOM
                        line = line.substring(1);
                    }
                    if (line.startsWith("StationId")) {
                        continue;
                    }
                }
                List<String> f = splitCsv(line);
                if (f.size() > CITY && !f.get(ID).trim().isEmpty()) {
                    cityOf.put(f.get(ID).trim(), f.get(CITY).trim());
                }
            }
        }
        return cityOf;
    }

    /** Quote-aware CSV split: station names such as "Secretariat, Amaravati - APPCB" contain commas. */
    public static List<String> splitCsv(String line) {
        List<String> out = new ArrayList<>();
        StringBuilder cur = new StringBuilder();
        boolean inQuotes = false;
        for (int i = 0; i < line.length(); i++) {
            char c = line.charAt(i);
            if (c == '"') {
                if (inQuotes && i + 1 < line.length() && line.charAt(i + 1) == '"') {
                    cur.append('"');       // escaped quote ""
                    i++;
                } else {
                    inQuotes = !inQuotes;
                }
            } else if (c == ',' && !inQuotes) {
                out.add(cur.toString());
                cur.setLength(0);
            } else if (c != '\r') {
                cur.append(c);
            }
        }
        out.add(cur.toString());
        return out;
    }
}
