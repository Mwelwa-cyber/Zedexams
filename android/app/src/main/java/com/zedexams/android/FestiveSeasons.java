package com.zedexams.android;

import java.util.Calendar;
import java.util.TimeZone;

/**
 * Which launcher icon belongs to which days. Plain Java, no Android, so the
 * rules can be tried on their own. FestiveIcon does the switching.
 *
 * TO CHANGE THE DATES edit the numbers in SEASONS: from (month, day) to (month,
 * day), both days included, every year, in Zambian time. The dates are inside
 * the app, so a change reaches phones with the next Play Store version.
 *
 * TO STOP A SEASON remove its line here, but LEAVE its <activity-alias> in
 * AndroidManifest.xml. A phone that is showing that icon while it updates would
 * otherwise be left with no ZedExams icon at all.
 */
final class FestiveSeasons {
    static final class Season {
        final String icon;
        final int from; // month * 100 + day
        final int to;

        Season(String icon, int fromMonth, int fromDay, int toMonth, int toDay) {
            this.icon = icon;
            this.from = fromMonth * 100 + fromDay;
            this.to = toMonth * 100 + toDay;
        }

        /** A season may run over the end of the year. */
        boolean holds(int day) {
            return from <= to ? day >= from && day <= to : day >= from || day <= to;
        }
    }

    /**
     * The everyday icon. It keeps the name the app's screen had up to 1.6.0:
     * the icons already on people's home screens point to that name.
     */
    static final String NORMAL = "MainActivity";

    /** The names are those of the activity-aliases in AndroidManifest.xml. */
    static final Season[] SEASONS = {
        new Season("IconIndependence", 10, 20, 10, 25),
        new Season("IconChristmas", 12, 15, 12, 27),
        new Season("IconNewYear", 12, 28, 1, 5),
    };

    static final TimeZone ZONE = TimeZone.getTimeZone("Africa/Lusaka");

    private FestiveSeasons() {}

    /** The icon for the Zambian day that `now` falls on. */
    static String iconAt(long now) {
        Calendar cal = Calendar.getInstance(ZONE);
        cal.setTimeInMillis(now);
        return iconOn(cal);
    }

    private static String iconOn(Calendar cal) {
        int day = (cal.get(Calendar.MONTH) + 1) * 100 + cal.get(Calendar.DAY_OF_MONTH);
        for (Season season : SEASONS) {
            if (season.holds(day)) return season.icon;
        }
        return NORMAL;
    }

    /** The next midnight in Zambia after which another icon belongs on the phone, or -1. */
    static long nextChange(long now) {
        Calendar cal = Calendar.getInstance(ZONE);
        cal.setTimeInMillis(now);
        String today = iconOn(cal);
        cal.set(Calendar.HOUR_OF_DAY, 0);
        cal.set(Calendar.MINUTE, 0);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        for (int i = 0; i < 366; i++) {
            cal.add(Calendar.DAY_OF_YEAR, 1);
            if (!iconOn(cal).equals(today)) return cal.getTimeInMillis();
        }
        return -1;
    }
}
