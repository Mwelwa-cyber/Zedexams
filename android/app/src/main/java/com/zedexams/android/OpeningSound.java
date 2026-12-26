package com.zedexams.android;

import android.app.NotificationManager;
import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.util.Log;

/**
 * Plays the short ZedExams opening sound (res/raw/zx_opening_sound.ogg, about
 * 1.6 s) with the whole opening animation, which is shown only the first time
 * the app is opened after installing (MainActivity). Every later start is silent.
 *
 * Learners open the app in class, so the sound stays quiet unless the phone is
 * plainly set to make noise: ringer on normal (not silent or vibrate), Do Not
 * Disturb off, and media volume above zero. It also stays quiet when another
 * app is already playing audio, and it never requests audio focus, so it can't
 * pause someone's music.
 *
 * MediaPlayer.create() prepares synchronously, so it runs on a short-lived
 * background thread and launch is never held up by it. Every failure is
 * swallowed: a missing sound must never stop the app from opening.
 */
final class OpeningSound {
    private static final String TAG = "ZedOpeningSound";

    private OpeningSound() {}

    static void play(Context context) {
        final Context appContext = context.getApplicationContext();
        try {
            if (!shouldPlay(appContext)) {
                return;
            }
        } catch (Throwable t) {
            Log.w(TAG, "Skipping opening sound: could not read audio settings", t);
            return;
        }

        Thread worker = new Thread(() -> {
            MediaPlayer player = null;
            try {
                AudioAttributes attributes = new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build();
                AudioManager audio = (AudioManager) appContext.getSystemService(Context.AUDIO_SERVICE);
                if (audio == null) {
                    return;
                }
                int sessionId = audio.generateAudioSessionId();
                player = MediaPlayer.create(appContext, R.raw.zx_opening_sound, attributes, sessionId);
                if (player == null) {
                    return;
                }
                final MediaPlayer started = player;
                started.setOnCompletionListener(MediaPlayer::release);
                started.setOnErrorListener((mp, what, extra) -> {
                    mp.release();
                    return true;
                });
                started.start();
                player = null; // released by the completion/error listener from here on
            } catch (Throwable t) {
                Log.w(TAG, "Opening sound failed to play", t);
            } finally {
                if (player != null) {
                    try {
                        player.release();
                    } catch (Throwable ignored) {
                        // Nothing left to clean up.
                    }
                }
            }
        }, "ZedOpeningSound");
        worker.setDaemon(true);
        worker.start();
    }

    private static boolean shouldPlay(Context context) {
        AudioManager audio = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
        if (audio == null) {
            return false;
        }
        if (audio.getRingerMode() != AudioManager.RINGER_MODE_NORMAL) {
            return false;
        }
        if (audio.getStreamVolume(AudioManager.STREAM_MUSIC) == 0) {
            return false;
        }
        if (audio.isMusicActive()) {
            return false;
        }
        NotificationManager notifications =
                (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (notifications != null) {
            int filter = notifications.getCurrentInterruptionFilter();
            // UNKNOWN (some OEM builds) is treated as "not in Do Not Disturb";
            // the ringer-mode check above still covers silent and vibrate.
            if (filter == NotificationManager.INTERRUPTION_FILTER_PRIORITY
                    || filter == NotificationManager.INTERRUPTION_FILTER_ALARMS
                    || filter == NotificationManager.INTERRUPTION_FILTER_NONE) {
                return false;
            }
        }
        return true;
    }
}
