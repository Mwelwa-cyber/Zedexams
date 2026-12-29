package com.zedexams.android;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;

/**
 * Sets the kept study reminders again when Android has dropped or shifted
 * their alarms: after the phone restarts, after ZedExams is updated, when the
 * clock or time zone is changed, and when the learner allows "Alarms &
 * reminders" (so the alarms already set become on-the-minute ones).
 *
 * Exported only because the system sends these broadcasts from outside the
 * app; every action it listens for is a protected system broadcast that
 * another app cannot send, and it only re-reads this app's own kept list.
 */
public class StudyReminderRestoreReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) return;
        switch (intent.getAction()) {
            case Intent.ACTION_BOOT_COMPLETED:
            case Intent.ACTION_MY_PACKAGE_REPLACED:
            case Intent.ACTION_TIME_CHANGED:
            case Intent.ACTION_TIMEZONE_CHANGED:
            case "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED":
                FestiveIcon.check(context); // its alarm is dropped with the others
                try {
                    // Before the first push after an update, not only once the app is opened.
                    StudyReminderScheduler.ensurePushChannel(context.getApplicationContext());
                    StudyReminderScheduler.restoreAll(context);
                } catch (Throwable t) {
                    Log.w(StudyReminderScheduler.TAG, "Could not restore study reminders", t);
                }
                break;
            default:
                break;
        }
    }
}
