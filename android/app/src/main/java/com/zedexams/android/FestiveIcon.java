package com.zedexams.android;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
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
 * NEVER WHILE THE APP IS ON SCREEN. When the alias the app was opened by is
 * disabled, Android removes the app from Recents, and with it what is on
 * screen, even with DONT_KILL_APP. Only the everyday icon is ever disabled, so
 * only a switch FROM it (once or twice a year) does that. That one waits until
 * the app has been left for IDLE_MS, so somebody who only looks at a message
 * comes back to their page. Every other switch is made as the app is left.
 *
 * WHEN IT LOOKS: each time the app leaves the screen, by one alarm (the end of
 * the wait, or the next date), and after a restart, an update or a clock change
 * (StudyReminderRestoreReceiver). The alarm is inexact and does not wake a
 * sleeping phone.
 *
 * PHONES THAT STOP EVERYTHING when the app is swiped away drop the alarm too,
 * and a swipe need not call onDestroy() (Android 14 does, 11 did not). So the
 * wait is written down: if it was over and the icon is still the old one when
 * the app is next left, the switch is made there and then.
 *
 * This class is also the alarm's receiver. Every failure is caught and logged:
 * an icon must never crash the app.
 */
public class FestiveIcon extends BroadcastReceiver {
    private static final String TAG = "ZedFestiveIcon";
    private static final String ACTION_CHECK = "com.zedexams.android.FESTIVE_ICON";
    private static final int REQUEST = 7290; // below StudyReminderScheduler.REQUEST_BASE
    static final long IDLE_MS = 5L * 60L * 1000L;
    private static final String PREFS = "zed_festive_icon";
    private static final String KEY_WAITING = "waiting_since";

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
        leftAt = closed || waitedBefore(context) ? 0 : SystemClock.elapsedRealtime();
        check(context);
    }

    /** Switch if another icon is due and nobody is using the app, then set the next look. */
    static void check(Context context) {
        Context app = context.getApplicationContext();
        try {
            long now = System.currentTimeMillis();
            String due = FestiveSeasons.iconAt(now);
            if (!isShown(app, due)) {
                long wait = msUntilIdle(isOn(app, FestiveSeasons.NORMAL));
                if (wait > 0) {
                    SharedPreferences kept = prefs(app);
                    if (!kept.contains(KEY_WAITING)) kept.edit().putLong(KEY_WAITING, now).apply();
                    lookAgain(app, now + wait);
                    return;
                }
                show(app, due);
            }
            if (prefs(app).contains(KEY_WAITING)) prefs(app).edit().remove(KEY_WAITING).apply();
            lookAgain(app, FestiveSeasons.nextChange(now));
        } catch (Throwable t) {
            Log.w(TAG, "Could not check the launcher icon", t);
        }
    }

    /** An earlier wait is over and nothing came of it: this phone drops our alarm. */
    private static boolean waitedBefore(Context context) {
        try {
            long since = prefs(context).getLong(KEY_WAITING, 0);
            return since > 0 && Math.abs(System.currentTimeMillis() - since) >= IDLE_MS;
        } catch (Throwable t) {
            return false;
        }
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static long msUntilIdle(boolean closesApp) {
        if (onScreen) return IDLE_MS;
        if (!closesApp || leftAt == 0) return 0;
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
