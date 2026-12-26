package com.zedexams.android;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;

import org.json.JSONObject;

/**
 * A study reminder's alarm went off (see StudyReminderScheduler): ring, then
 * set the same entry for the same weekday and minute next week.
 *
 * The alarm carries only the entry's index and key. The entry is read back
 * from the kept list, so an alarm left over from a list that has since
 * changed (another slot now sits at that index) does nothing. Not exported:
 * only this app's own AlarmManager PendingIntent reaches it.
 *
 * ACTION_STOP ends a ring: the notification's Stop button, and on Android 7
 * the alarm for a ring nobody answered. ACTION_FOCUS is the end of a Focus room
 * phase (StudyReminderFocus).
 */
public class StudyReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent != null && StudyReminderScheduler.ACTION_STOP.equals(intent.getAction())) {
            StudyReminderScheduler.stopRing(context.getApplicationContext(),
                    intent.getIntExtra(StudyReminderScheduler.EXTRA_INDEX, -1));
            return;
        }
        if (intent != null && StudyReminderFocus.ACTION_FOCUS.equals(intent.getAction())) {
            StudyReminderFocus.ring(context.getApplicationContext(), intent);
            return;
        }
        if (intent == null || !StudyReminderScheduler.ACTION_RING.equals(intent.getAction())) return;
        try {
            Context app = context.getApplicationContext();
            int index = intent.getIntExtra(StudyReminderScheduler.EXTRA_INDEX, -1);
            String key = intent.getStringExtra(StudyReminderScheduler.EXTRA_KEY);
            JSONObject entry = StudyReminderScheduler.entryAt(app, index, key);
            if (entry == null) return;
            StudyReminderScheduler.ring(app, index, entry);
            StudyReminderScheduler.scheduleNext(app, index, entry);
        } catch (Throwable t) {
            Log.w(StudyReminderScheduler.TAG, "Study reminder alarm failed", t);
        }
    }
}
