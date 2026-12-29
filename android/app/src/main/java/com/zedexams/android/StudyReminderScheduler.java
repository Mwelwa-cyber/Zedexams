package com.zedexams.android;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.Calendar;
import java.util.TimeZone;
import java.util.regex.Pattern;

/**
 * The ringing study reminders of My timetable (Z-Study), kept and set by the
 * PHONE itself — no server sends them, so they go off with no internet and
 * while ZedExams is closed.
 *
 * WHAT IS KEPT
 * ────────────
 * The web layer hands over one entry per study slot per weekday
 * (src/features/studyTimetable/lib/phoneReminders.js):
 *   { key, weekday (0 = Monday … 6 = Sunday), minute (0–1439), title, text, path, link }
 * `path` is a plain page; `link` may also name a topic (isSafeLink). The list
 * also keeps its owner, the account it was set for: a phone is often shared, and
 * a tap must not take one child to another child's page.
 * The list is kept in this app's own SharedPreferences, so a restart, an app
 * update or a time change can set the alarms again without the web layer
 * (StudyReminderRestoreReceiver). Entry i uses alarm/notification id
 * REQUEST_BASE + i; the count of the previous list is kept so a shorter new
 * list cancels every old alarm.
 *
 * WHEN IT GOES OFF
 * ────────────────
 * Times are Zambian time (Africa/Lusaka), the same clock the website's
 * reminders and Home's Today's plan use, whatever zone the phone is set to.
 * Each entry has one alarm at a time: the next time its weekday and minute
 * come round. When it fires, StudyReminderReceiver rings and sets the same
 * entry for a week later.
 *
 * On the minute needs "Alarms & reminders" allowed for ZedExams (Android 12+:
 * AlarmManager.canScheduleExactAlarms). Without it the alarm is set inexact
 * and Android may run it a few minutes late. A full-screen alarm is NOT used:
 * Play allows that only for alarm-clock and calling apps.
 *
 * HOW IT RINGS
 * ────────────
 * Its own notification channel, high importance, with the ZedExams bell
 * ({@link NotificationBell}) on the notification-event stream, so silent
 * mode, vibrate and Do Not Disturb can still keep it quiet. The notification
 * is FLAG_INSISTENT: the sound repeats until the learner taps it or its Stop
 * button, opens the notification shade, or RING_TIMEOUT_MS passes (then it is
 * removed, so a phone left alone does not ring for the whole evening). With
 * ZedExams on screen it rings once: the page shows its own card.
 *
 * A channel's sound cannot be changed once the channel exists on a phone, so a
 * new sound file needs new channel ids (bump the _v numbers here and in
 * StudyReminderFocus, and in the manifest for the push channel).
 *
 * Every failure is caught and logged: a reminder must never crash the app.
 */
final class StudyReminderScheduler {
    static final String TAG = "ZedStudyReminders";

    static final String CHANNEL_ID = "zx_study_ring_v2";
    /** Rang with the opening sound, until the bell of December 2026. */
    private static final String OLD_CHANNEL_ID = "zx_study_ring_v1";
    static final String EXTRA_INDEX = "zx_study_index";
    static final String EXTRA_KEY = "zx_study_key";
    static final String EXTRA_PATH = "zx_study_path";
    static final String EXTRA_OWNER = "zx_study_owner";
    static final String ACTION_RING = "com.zedexams.android.STUDY_REMINDER";
    static final String ACTION_STOP = "com.zedexams.android.STUDY_REMINDER_STOP";

    /** The channel of pushes from our server, also named in the manifest. */
    static final String PUSH_CHANNEL_ID = "zx_push_v2";
    /** Played the phone's own notification sound, until the bell of December 2026. */
    private static final String OLD_PUSH_CHANNEL_ID = "zx_push_v1";
    /** The one Firebase made for them before that, called "Miscellaneous". */
    private static final String FIREBASE_CHANNEL_ID = "fcm_fallback_notification_channel";

    static final int REQUEST_BASE = 7300;
    static final int MAX_ENTRIES = 280; // 40 slots x 7 days, the timetable's own limit
    static final long RING_TIMEOUT_MS = 10L * 60L * 1000L;

    private static final String PREFS = "zx_study_reminders";
    private static final String KEY_LIST = "list";
    private static final String KEY_COUNT = "count";
    private static final String KEY_OWNER = "owner";
    private static final TimeZone ZONE = TimeZone.getTimeZone("Africa/Lusaka");

    private StudyReminderScheduler() {}

    // ── The kept list ───────────────────────────────────────────────

    /** Replace the kept list and set its alarms. Returns how many were set. */
    static int replaceAll(Context context, JSONArray entries, String owner) {
        Context app = context.getApplicationContext();
        cancelAll(app);
        JSONArray clean = new JSONArray();
        if (entries != null) {
            for (int i = 0; i < entries.length() && clean.length() < MAX_ENTRIES; i++) {
                JSONObject e = entries.optJSONObject(i);
                if (isValid(e)) clean.put(e);
            }
        }
        prefs(app).edit()
                .putString(KEY_LIST, clean.toString())
                .putInt(KEY_COUNT, clean.length())
                .putString(KEY_OWNER, owner)
                .apply();
        if (clean.length() > 0) ensureChannel(app);
        int set = 0;
        for (int i = 0; i < clean.length(); i++) {
            if (scheduleNext(app, i, clean.optJSONObject(i))) set++;
        }
        return set;
    }

    /** Forget every reminder and cancel its alarm (switched off, signed out). */
    static void clearAll(Context context) {
        Context app = context.getApplicationContext();
        cancelAll(app);
        prefs(app).edit().remove(KEY_LIST).remove(KEY_OWNER).putInt(KEY_COUNT, 0).apply();
    }

    /** Set every kept alarm again (after a restart, an update, a time change). */
    static int restoreAll(Context context) {
        Context app = context.getApplicationContext();
        JSONArray list = readList(app);
        if (list.length() == 0) return 0;
        ensureChannel(app);
        int set = 0;
        for (int i = 0; i < list.length(); i++) {
            if (scheduleNext(app, i, list.optJSONObject(i))) set++;
        }
        return set;
    }

    static int count(Context context) {
        return readList(context.getApplicationContext()).length();
    }

    /** The kept entry at `index`, only if it still has `key` (else null: a stale alarm). */
    static JSONObject entryAt(Context context, int index, String key) {
        JSONArray list = readList(context.getApplicationContext());
        if (index < 0 || index >= list.length()) return null;
        JSONObject e = list.optJSONObject(index);
        if (e == null || key == null || !key.equals(e.optString("key", ""))) return null;
        return e;
    }

    private static JSONArray readList(Context app) {
        String raw = prefs(app).getString(KEY_LIST, null);
        if (raw == null) return new JSONArray();
        try {
            return new JSONArray(raw);
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    private static SharedPreferences prefs(Context app) {
        return app.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static boolean isValid(JSONObject e) {
        if (e == null) return false;
        int weekday = e.optInt("weekday", -1);
        int minute = e.optInt("minute", -1);
        String key = e.optString("key", "");
        String text = e.optString("text", "");
        return weekday >= 0 && weekday <= 6 && minute >= 0 && minute <= 1439
                && !key.isEmpty() && key.length() <= 60
                && !text.isEmpty() && text.length() <= 200;
    }

    // ── Alarms ──────────────────────────────────────────────────────

    /** True when this phone lets ZedExams set alarms that go off on the minute. */
    static boolean canRingOnTime(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true;
        try {
            AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            return alarms != null && alarms.canScheduleExactAlarms();
        } catch (Throwable t) {
            return false;
        }
    }

    /** Set one alarm: on the minute when the phone allows it, else as near as Android will. */
    static boolean setAlarm(Context app, long at, PendingIntent pi) {
        try {
            AlarmManager alarms = (AlarmManager) app.getSystemService(Context.ALARM_SERVICE);
            if (alarms == null) return false;
            if (canRingOnTime(app)) {
                try {
                    alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                    return true;
                } catch (SecurityException denied) {
                    // The permission was taken away between the check and the call.
                }
            }
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            return true;
        } catch (Throwable t) {
            Log.w(TAG, "Could not set an alarm", t);
            return false;
        }
    }

    /** Set entry `index` for the next time its weekday and minute come round. */
    static boolean scheduleNext(Context app, int index, JSONObject entry) {
        if (!isValid(entry)) return false;
        try {
            long at = nextTrigger(entry.optInt("weekday"), entry.optInt("minute"), System.currentTimeMillis());
            PendingIntent pi = alarmIntent(app, index, entry.optString("key"), PendingIntent.FLAG_UPDATE_CURRENT);
            return pi != null && setAlarm(app, at, pi);
        } catch (Throwable t) {
            Log.w(TAG, "Could not set a study reminder", t);
            return false;
        }
    }

    private static void cancelAll(Context app) {
        int previous = prefs(app).getInt(KEY_COUNT, 0);
        int upTo = Math.max(previous, readList(app).length());
        AlarmManager alarms = (AlarmManager) app.getSystemService(Context.ALARM_SERVICE);
        NotificationManager notifications = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
        for (int i = 0; i < upTo && i < MAX_ENTRIES; i++) {
            try {
                PendingIntent pi = alarmIntent(app, i, null, PendingIntent.FLAG_NO_CREATE);
                if (pi != null && alarms != null) {
                    alarms.cancel(pi);
                    pi.cancel();
                }
                if (notifications != null) notifications.cancel(REQUEST_BASE + i);
            } catch (Throwable t) {
                Log.w(TAG, "Could not cancel a study reminder", t);
            }
        }
    }

    /**
     * The alarm's PendingIntent. Its identity is the request code (and the
     * action and component), not the extras, so FLAG_NO_CREATE finds the alarm
     * of entry `index` whatever key it was set with.
     */
    private static PendingIntent alarmIntent(Context app, int index, String key, int flags) {
        Intent intent = new Intent(app, StudyReminderReceiver.class);
        intent.setAction(ACTION_RING);
        intent.putExtra(EXTRA_INDEX, index);
        if (key != null) intent.putExtra(EXTRA_KEY, key);
        return PendingIntent.getBroadcast(app, REQUEST_BASE + index, intent, flags | PendingIntent.FLAG_IMMUTABLE);
    }

    /**
     * The next time, after `now`, that Zambian time reads `weekday` (0 =
     * Monday) at `minute` past midnight. A time already passed this week, or
     * less than 30 seconds away, goes to next week.
     */
    static long nextTrigger(int weekday, int minute, long now) {
        Calendar cal = Calendar.getInstance(ZONE);
        cal.setTimeInMillis(now);
        cal.set(Calendar.HOUR_OF_DAY, minute / 60);
        cal.set(Calendar.MINUTE, minute % 60);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        // Calendar: SUNDAY = 1 … SATURDAY = 7. Ours: Monday = 0 … Sunday = 6.
        int wanted = ((weekday + 1) % 7) + 1;
        int today = cal.get(Calendar.DAY_OF_WEEK);
        cal.add(Calendar.DAY_OF_YEAR, (wanted - today + 7) % 7);
        if (cal.getTimeInMillis() <= now + 30_000L) cal.add(Calendar.DAY_OF_YEAR, 7);
        return cal.getTimeInMillis();
    }

    // ── The ring ────────────────────────────────────────────────────

    /** The study reminders channel (Android 8+). Creating it again is harmless. */
    static void ensureChannel(Context app) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        try {
            NotificationManager nm = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID, "Study reminders", NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("Rings when a study slot in My timetable starts.");
            channel.enableVibration(true);
            channel.setVibrationPattern(new long[] {0, 400, 300, 400});
            NotificationBell.replace(app, nm, OLD_CHANNEL_ID, channel);
        } catch (Throwable t) {
            Log.w(TAG, "Could not create the study reminders channel", t);
        }
    }

    /**
     * The channel server pushes arrive on (Android 8+). It takes the place of
     * the one before the bell, or of Firebase's own "Miscellaneous"; if the
     * learner had turned that one down or off, this one starts the same way.
     *
     * Runs on every start and after an app update, so it also moves the other
     * two channels to the bell, on a phone that has them.
     */
    static void ensurePushChannel(Context app) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        try {
            NotificationManager nm = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            NotificationChannel channel = new NotificationChannel(
                    PUSH_CHANNEL_ID, "ZedExams news and reminders", NotificationManager.IMPORTANCE_DEFAULT);
            channel.setDescription("Study and exam reminders, your account, and app news.");
            boolean hadPush = nm.getNotificationChannel(OLD_PUSH_CHANNEL_ID) != null;
            NotificationBell.replace(app, nm, hadPush ? OLD_PUSH_CHANNEL_ID : FIREBASE_CHANNEL_ID, channel);
            if (nm.getNotificationChannel(OLD_CHANNEL_ID) != null) ensureChannel(app);
            if (nm.getNotificationChannel(StudyReminderFocus.OLD_CHANNEL_ID) != null) {
                StudyReminderFocus.ensureChannel(app, nm);
            }
        } catch (Throwable t) {
            Log.w(TAG, "Could not create the push channel", t);
        }
    }

    /** False when the learner turned off this one kind of notification in the phone's settings. */
    static boolean channelOn(Context app, String id) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true;
        try {
            NotificationManager nm = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
            NotificationChannel channel = nm == null ? null : nm.getNotificationChannel(id);
            return channel == null || channel.getImportance() != NotificationManager.IMPORTANCE_NONE;
        } catch (Throwable t) {
            return true;
        }
    }

    /** A tap that opens the app on `path`, and says whose reminder it was. */
    static PendingIntent openIntent(Context app, int requestCode, String path, String owner) {
        Intent open = new Intent(app, AppActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (isSafeLink(path)) open.putExtra(EXTRA_PATH, path);
        if (owner != null) open.putExtra(EXTRA_OWNER, owner);
        return PendingIntent.getActivity(app, requestCode, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    // A page of the app such as /subjects/mathematics, with or without a topic
    // (/study-topic?subject=mathematics&topic=sets); nothing that could leave it.
    // The web layer checks the same (src/shared/utils/appLink.js).
    private static final Pattern SAFE_LINK =
            Pattern.compile("^/[a-z0-9][a-z0-9/_-]{0,80}(\\?[A-Za-z0-9=&%+._~*-]{1,240})?$");

    static boolean isSafeLink(String path) {
        return path != null && SAFE_LINK.matcher(path).matches() && !path.contains("//");
    }

    /** Ring for entry `index` now. */
    static void ring(Context app, int index, JSONObject entry) {
        try {
            NotificationManager nm = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            ensureChannel(app);

            String link = entry.optString("link", "");
            PendingIntent tap = openIntent(app, REQUEST_BASE + index,
                    isSafeLink(link) ? link : entry.optString("path", ""),
                    prefs(app).getString(KEY_OWNER, null));

            String title = entry.optString("title", "ZedExams");
            if (title.isEmpty()) title = "ZedExams";
            String text = entry.optString("text", "");

            Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(app, CHANNEL_ID)
                    : new Notification.Builder(app);
            builder.setSmallIcon(R.drawable.ic_stat_study_reminder)
                    .setContentTitle(title)
                    .setContentText(text)
                    .setStyle(new Notification.BigTextStyle().bigText(text))
                    .setCategory(Notification.CATEGORY_REMINDER)
                    .setContentIntent(tap)
                    .addAction(new Notification.Action.Builder(
                            Icon.createWithResource(app, R.drawable.ic_stat_study_reminder),
                            "Stop", stopIntent(app, index)).build())
                    .setAutoCancel(true)
                    .setShowWhen(true)
                    .setWhen(System.currentTimeMillis());
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                builder.setTimeoutAfter(RING_TIMEOUT_MS);
            } else {
                // Before channels, sound and priority are set on the notification.
                builder.setPriority(Notification.PRIORITY_HIGH)
                        .setSound(NotificationBell.uri(app), NotificationBell.attributes())
                        .setVibrate(new long[] {0, 400, 300, 400});
            }
            Notification notification = builder.build();
            // Keep ringing until it is tapped, stopped or the shade is opened,
            // but only once while ZedExams is on screen. Android 7 has no
            // setTimeoutAfter, so an alarm takes the reminder down instead; if
            // that alarm cannot be set, it rings once.
            boolean onScreen = StudyRemindersPlugin.isOnScreen();
            if (!onScreen && (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O || scheduleStop(app, index))) {
                notification.flags |= Notification.FLAG_INSISTENT;
            }
            nm.notify(REQUEST_BASE + index, notification);
        } catch (Throwable t) {
            // Includes a SecurityException when notifications are not allowed.
            Log.w(TAG, "Could not ring a study reminder", t);
        }
    }

    /** Android 7: take reminder `index` down after RING_TIMEOUT_MS. */
    private static boolean scheduleStop(Context app, int index) {
        try {
            AlarmManager alarms = (AlarmManager) app.getSystemService(Context.ALARM_SERVICE);
            if (alarms == null) return false;
            alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,
                    System.currentTimeMillis() + RING_TIMEOUT_MS, stopIntent(app, index));
            return true;
        } catch (Throwable t) {
            Log.w(TAG, "Could not set the end of a study reminder", t);
            return false;
        }
    }

    private static PendingIntent stopIntent(Context app, int index) {
        Intent intent = new Intent(app, StudyReminderReceiver.class);
        intent.setAction(ACTION_STOP);
        intent.putExtra(EXTRA_INDEX, index);
        return PendingIntent.getBroadcast(app, REQUEST_BASE + index, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** The ring is over: Stop was pressed, or nobody answered (ACTION_STOP). */
    static void stopRing(Context app, int index) {
        if (index < 0 || index >= MAX_ENTRIES) return;
        try {
            NotificationManager nm = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.cancel(REQUEST_BASE + index);
        } catch (Throwable t) {
            Log.w(TAG, "Could not stop a study reminder", t);
        }
    }
}
