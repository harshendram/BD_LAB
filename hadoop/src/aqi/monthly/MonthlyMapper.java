package aqi.monthly;

import aqi.common.CityHourInputMapper;

/** Reads city-hours (output of the cityhour job) and emits  key = "City,Month(01-12)". */
public class MonthlyMapper extends CityHourInputMapper {

    @Override
    protected String keyFor(String city, String datetime) {
        return city + "," + datetime.substring(5, 7);
    }
}
