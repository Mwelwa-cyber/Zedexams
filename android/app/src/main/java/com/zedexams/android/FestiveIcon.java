package com.zedexams.android;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.SystemClock;
import android.util.Log;

/**
 * Puts the festive launcher icon on the home screen for its days and the
 * everyday one back afterwards (dates: FestiveSeasons). The phone does it by
 * itself, with no server.
 *
 * Android has no call for "change my icon". Each icon is an activity-alias in
 * AndroidManifest.xml, all opening the same AppActivity, and exactly one of
 * them is switched on.
 *
 * NEVER WHILE THE APP IS IN USE. When the alias the app was opened by is
 * disabled, Android removes the app from Recents, and with it what is on
 * screen, even with DONT_KILL_APP. So a switch waits until the app has been off
 * the screen for IDLE_MS, or was closed.
 *
 * WHEN IT LOOKS: each time the app leaves the screen, by one alarm for the next
 * date, and after a restart, an update or a clock change
 * (StudyReminderRestoreReceiver). The alarm is inexact and does not wake a
 * sleeping phone.
 *
 * This class is also the alarm's receiver. Every failure is caught and logged:
 * an icon must never crash the app.
 */
public class FestiveIcon extends BroadcastReceiver {
    private static final String TAG = "ZedFestiveIcon";
    private static final String ACTION_CHECK = "com.zedexams.android.FESTIVE_ICON";
    private static final int REQUEST = 7290; // below StudyReminderScheduler.REQUEST_BASE
    static final long IDLE_MS = 30L * 60L * 1000L;

    // As long as this process lives. A new process has nothing on screen.
    private static volatile boolean onScreen = false;
    private static volatile long leftAt = 0; // elapsedRealtime, 0 = not left since the start

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent != null && ACTION_CHECK.equals(intent.getAction())) check(context);
    }

    /** The app came on screen (AppActivity). */
    static void entered() {
        onScreen = true;
    }

    /** The app left the screen; `closed` when it will not come back as it was. */
    static void left(Context context, boolean closed) {
        onScreen = false;
        leftAt = closed ? 0 : SystemClock.elapsedRealtime();
        check(context);
    }

    /** Switch if another icon is due and nobody is using the app, then set the next look. */
    static void check(Context context) {
        Context app = context.getApplicationContext();
        try {
            long now = System.currentTimeMillis();
            String due = FestiveSeasons.iconAt(now);
            if (!isShown(app, due)) {
                long wait = msUntilIdle();
                if (wait > 0) {
                    lookAgain(app, now + wait);
                    return;
                }
                show(app, due);
            }
            lookAgain(app, FestiveSeasons.nextChange(now));
        } catch (Throwable t) {
            Log.w(TAG, "Could not check the launcher icon", t);
        }
    }

    private static long msUntilIdle() {
        if (onScreen) return IDLE_MS;
        if (leftAt == 0) return 0;
        return Math.max(0, leftAt + IDLE_MS - SystemClock.elapsedRealtime());
    }

    /** True when `icon` is on and every other one is off. */
    private static boolean isShown(Context app, String icon) {
        if (!isOn(app, icon)) return false;
        if (!icon.equals(FestiveSeasons.NORMAL) && isOn(app, FestiveSeasons.NORMAL)) return false;
        for (String other : FESTIVE) {
            if (!other.equals(icon) && isOn(app, other)) return false;
        }
        return true;
    }

    /**
     * Every festive alias in the manifest, also one whose season was taken out
     * of FestiveSeasons: a phone may still be showing it.
     */
    static final String[] FESTIVE = { "IconIndependence", "IconChristmas", "IconNewYear" };

    /** The new one on first: there is never a moment without any icon. */
    private static void show(Context app, String icon) {
        set(app, icon, true);
        if (!icon.equals(FestiveSeasons.NORMAL)) set(app, FestiveSeasons.NORMAL, false);
        for (String other : FESTIVE) {
            if (!other.equals(icon)) set(app, other, false);
        }
    }

    // In the manifest the everyday icon is on and the festive ones are off. Going
    // back to that is DEFAULT, not ENABLED or DISABLED: Android clears away only
    // what is explicitly disabled.

    private static boolean isOn(Context app, String icon) {
        int state = app.getPackageManager().getComponentEnabledSetting(name(app, icon));
        return state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED
                || (state == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT && icon.equals(FestiveSeasons.NORMAL));
    }

    private static void set(Context app, String icon, boolean on) {
        if (isOn(app, icon) == on) return;
        boolean normal = icon.equals(FestiveSeasons.NORMAL);
        int state = on == normal
                ? PackageManager.COMPONENT_ENABLED_STATE_DEFAULT
                : on ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED : PackageManager.COMPONENT_ENABLED_STATE_DISABLED;
        app.getPackageManager().setComponentEnabledSetting(name(app, icon), state, PackageManager.DONT_KILL_APP);
    }

    private static ComponentName name(Context app, String icon) {
        return new ComponentName(app.getPackageName(), "com.zedexams.android." + icon);
    }

    private static void lookAgain(Context app, long at) {
        AlarmManager alarms = (AlarmManager) app.getSystemService(Context.ALARM_SERVICE);
        if (alarms == null || at <= 0) return;
        Intent intent = new Intent(app, FestiveIcon.class);
        intent.setAction(ACTION_CHECK);
        alarms.set(AlarmManager.RTC, at, PendingIntent.getBroadcast(app, REQUEST, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
    }
}
