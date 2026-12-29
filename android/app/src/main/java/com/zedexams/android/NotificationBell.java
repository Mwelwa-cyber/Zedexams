package com.zedexams.android;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ContentResolver;
import android.content.Context;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

/**
 * The one ZedExams notification sound, a soft bell (res/raw/zx_bell.ogg, made
 * by scripts/make-notification-bell.mjs), for study reminders, the Focus room
 * timer and everything our server sends.
 *
 * Android never changes the sound of a channel a phone already has, so a new
 * bell means new channel ids. {@link #replace} carries the learner's own
 * choices (off, silent, their own sound, no vibration) from the old channel to
 * the new one before the old one goes.
 */
final class NotificationBell {
    private NotificationBell() {}

    /**
     * By name, not number: a channel keeps this address for good, and the
     * number of a raw file can change with every build. Reading the name
     * through R also stops the release build dropping the file as unused.
     */
    static Uri uri(Context app) {
        return Uri.parse(ContentResolver.SCHEME_ANDROID_RESOURCE + "://" + app.getPackageName()
                + "/raw/" + app.getResources().getResourceEntryName(R.raw.zx_bell));
    }

    static AudioAttributes attributes() {
        return new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();
    }

    /** Make `fresh`, which rings the bell, in place of the channel `oldId`. Android 8+. */
    static void replace(Context app, NotificationManager nm, String oldId, NotificationChannel fresh) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        fresh.setSound(uri(app), attributes());
        NotificationChannel old = nm.getNotificationChannel(oldId);
        if (old != null) {
            fresh.setImportance(old.getImportance());
            Uri sound = old.getSound();
            if (!isOurs(app, sound)) fresh.setSound(sound, sound == null ? null : attributes());
            if (!old.shouldVibrate()) {
                fresh.setVibrationPattern(null);
                fresh.enableVibration(false);
            }
        }
        nm.createNotificationChannel(fresh);
        if (old != null) nm.deleteNotificationChannel(oldId);
    }

    /** False when the learner picked a sound of their own, or none (null). */
    private static boolean isOurs(Context app, Uri sound) {
        if (sound == null) return false;
        return Settings.System.DEFAULT_NOTIFICATION_URI.equals(sound)
                || (ContentResolver.SCHEME_ANDROID_RESOURCE.equals(sound.getScheme())
                        && app.getPackageName().equals(sound.getAuthority()));
    }
}
