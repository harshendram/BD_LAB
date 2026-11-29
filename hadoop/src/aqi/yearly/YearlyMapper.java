package aqi.yearly;

import aqi.common.CityHourInputMapper;

/** Reads city-hours (output of the cityhour job) and emits  key = "City,Year". */
public class YearlyMapper extends CityHourInputMapper {

    @Override
    protected String keyFor(String city, String datetime) {
        return city + "," + datetime.substring(0, 4);
    }
}
