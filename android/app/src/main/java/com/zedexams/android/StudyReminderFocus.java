package com.zedexams.android;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.util.Log;

/**
 * The end of a Focus room phase, rung by the phone. With the screen off
 * Android pauses the page, so its own clock and sound stop; this one alarm
 * says "Break time" or "Time to study again" in its place.
 *
 * The page sets it when the timer starts and takes it away on pause, reset,
 * sign-out and whenever it sounds the cue itself
 * (src/features/focusRoom/hooks/useFocusAlarm.js). It rings once, never
 * repeating: the learner may be in class or asleep.
 *
 * Nothing is kept: a restarted phone forgets it, as it does the timer's sound.
 */
final class StudyReminderFocus {
    static final String ACTION_FOCUS = "com.zedexams.android.FOCUS_ALARM";
    static final String CHANNEL_ID = "zx_focus_v2";
    /** Rang with the opening sound, until the bell of December 2026. */
    static final String OLD_CHANNEL_ID = "zx_focus_v1";

    // Clear of StudyReminderScheduler's REQUEST_BASE + MAX_ENTRIES.
    private static final int REQUEST = 7600;
    private static final long LONGEST_MS = 3L * 60L * 60L * 1000L;
    private static final String EXTRA_TEXT = "zx_focus_text";
    private static final String PATH = "/focus";

    private StudyReminderFocus() {}

    /** Ring once at `at` (milliseconds, the phone's clock), in place of any earlier one. */
    static boolean set(Context context, long at, String text, String owner) {
        Context app = context.getApplicationContext();
        clear(app);
        long now = System.currentTimeMillis();
        if (at <= now || at > now + LONGEST_MS) return false;
        if (text == null || text.isEmpty() || text.length() > 120) return false;
        PendingIntent pi = alarmIntent(app, text, owner, PendingIntent.FLAG_UPDATE_CURRENT);
        return pi != null && StudyReminderScheduler.setAlarm(app, at, pi);
    }

    /** Take away the alarm and, once it has rung, its notification. */
    static void clear(Context context) {
        Context app = context.getApplicationContext();
        try {
            PendingIntent pi = alarmIntent(app, null, null, PendingIntent.FLAG_NO_CREATE);
            AlarmManager alarms = (AlarmManager) app.getSystemService(Context.ALARM_SERVICE);
            if (pi != null) {
                if (alarms != null) alarms.cancel(pi);
                pi.cancel();
            }
            NotificationManager nm = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.cancel(REQUEST);
        } catch (Throwable t) {
            Log.w(StudyReminderScheduler.TAG, "Could not clear the Focus room alarm", t);
        }
    }

    private static PendingIntent alarmIntent(Context app, String text, String owner, int flags) {
        Intent intent = new Intent(app, StudyReminderReceiver.class);
        intent.setAction(ACTION_FOCUS);
        if (text != null) intent.putExtra(EXTRA_TEXT, text);
        if (owner != null) intent.putExtra(StudyReminderScheduler.EXTRA_OWNER, owner);
        return PendingIntent.getBroadcast(app, REQUEST, intent, flags | PendingIntent.FLAG_IMMUTABLE);
    }

    /** The Focus room's channel (Android 8+). Creating it again is harmless. */
    static void ensureChannel(Context app, NotificationManager nm) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID, "Focus room timer", NotificationManager.IMPORTANCE_DEFAULT);
        channel.setDescription("Rings once when study time or a break ends.");
        channel.enableVibration(true);
        NotificationBell.replace(app, nm, OLD_CHANNEL_ID, channel);
    }

    /** The alarm went off. With the app on screen the page sounds the cue itself. */
    static void ring(Context app, Intent alarm) {
        if (StudyRemindersPlugin.isOnScreen()) return;
        String text = alarm.getStringExtra(EXTRA_TEXT);
        if (text == null || text.isEmpty()) return;
        try {
            NotificationManager nm = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            Notification.Builder builder;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ensureChannel(app, nm);
                builder = new Notification.Builder(app, CHANNEL_ID);
                builder.setTimeoutAfter(StudyReminderScheduler.RING_TIMEOUT_MS);
            } else {
                builder = new Notification.Builder(app)
                        .setSound(NotificationBell.uri(app), NotificationBell.attributes())
                        .setVibrate(new long[] {0, 400});
            }
            builder.setSmallIcon(R.drawable.ic_stat_study_reminder)
                    .setContentTitle("Focus room")
                    .setContentText(text)
                    .setCategory(Notification.CATEGORY_REMINDER)
                    .setContentIntent(StudyReminderScheduler.openIntent(app, REQUEST, PATH,
                            alarm.getStringExtra(StudyReminderScheduler.EXTRA_OWNER)))
                    .setAutoCancel(true)
                    .setShowWhen(true);
            nm.notify(REQUEST, builder.build());
        } catch (Throwable t) {
            // Includes a SecurityException when notifications are not allowed.
            Log.w(StudyReminderScheduler.TAG, "Could not ring the Focus room alarm", t);
        }
    }
}
