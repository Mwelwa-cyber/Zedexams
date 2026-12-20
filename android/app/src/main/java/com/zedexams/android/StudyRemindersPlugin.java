package com.zedexams.android;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.app.NotificationManager;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.regex.Pattern;

/**
 * The web layer's handle on the phone's own study reminders
 * (StudyReminderScheduler). Used only by My timetable
 * (src/features/studyTimetable/lib/phoneRing.js); the website never sees it.
 *
 *   setReminders({ reminders })  keep this list and set its alarms
 *   clearReminders()             forget them all (switched off, signed out)
 *   getStatus()                  { notifications, onTime, onTimeSetting, count }
 *   requestNotifications()       Android 13+ asks; older phones report the setting
 *   openOnTimeSettings()         the "Alarms & reminders" page for ZedExams (Android 12+)
 *   openNotificationSettings()   ZedExams' notification settings
 *
 * Tapping a reminder opens the app and fires the retained event
 * "reminderTapped" { path }, so the page can go to that subject even when the
 * tap started the app (the listener is added after the web layer loads).
 */
@CapacitorPlugin(
    name = "ZedStudyReminders",
    permissions = {
        @Permission(strings = { Manifest.permission.POST_NOTIFICATIONS }, alias = StudyRemindersPlugin.NOTIFICATIONS)
    }
)
public class StudyRemindersPlugin extends Plugin {
    static final String NOTIFICATIONS = "notifications";

    // An app path such as /subjects/mathematics; nothing that could leave the app.
    private static final Pattern SAFE_PATH = Pattern.compile("^/[a-z0-9][a-z0-9/_-]{0,80}$");

    static boolean isSafePath(String path) {
        return path != null && SAFE_PATH.matcher(path).matches() && !path.contains("//");
    }

    @Override
    public void load() {
        if (getActivity() != null) takeTap(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        takeTap(intent);
    }

    private void takeTap(Intent intent) {
        if (intent == null || !intent.hasExtra(StudyReminderScheduler.EXTRA_PATH)) return;
        String path = intent.getStringExtra(StudyReminderScheduler.EXTRA_PATH);
        intent.removeExtra(StudyReminderScheduler.EXTRA_PATH);
        if (!isSafePath(path)) return;
        JSObject data = new JSObject();
        data.put("path", path);
        notifyListeners("reminderTapped", data, true);
    }

    @PluginMethod
    public void setReminders(PluginCall call) {
        JSArray list = call.getArray("reminders", new JSArray());
        int set = StudyReminderScheduler.replaceAll(getContext(), list);
        JSObject out = status();
        out.put("set", set);
        call.resolve(out);
    }

    @PluginMethod
    public void clearReminders(PluginCall call) {
        StudyReminderScheduler.clearAll(getContext());
        call.resolve(status());
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        call.resolve(status());
    }

    @PluginMethod
    public void requestNotifications(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && getPermissionState(NOTIFICATIONS) != PermissionState.GRANTED) {
            requestPermissionForAlias(NOTIFICATIONS, call, "notificationsAnswered");
            return;
        }
        call.resolve(status());
    }

    @PermissionCallback
    private void notificationsAnswered(PluginCall call) {
        call.resolve(status());
    }

    @PluginMethod
    public void openOnTimeSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            call.resolve(status());
            return;
        }
        try {
            Intent intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);
            intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve(status());
        } catch (Exception e) {
            call.reject("Could not open the Alarms & reminders setting", e);
        }
    }

    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        try {
            Intent intent;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                intent.putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
            } else {
                intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve(status());
        } catch (Exception e) {
            call.reject("Could not open the notification settings", e);
        }
    }

    private JSObject status() {
        Context context = getContext();
        JSObject out = new JSObject();
        out.put(NOTIFICATIONS, notificationState(context));
        out.put("onTime", StudyReminderScheduler.canRingOnTime(context));
        out.put("onTimeSetting", Build.VERSION.SDK_INT >= Build.VERSION_CODES.S);
        out.put("count", StudyReminderScheduler.count(context));
        return out;
    }

    /** 'granted', 'denied' or 'prompt' (Android 13+ has not asked yet). */
    private String notificationState(Context context) {
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        boolean enabled = nm == null || nm.areNotificationsEnabled();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            PermissionState state = getPermissionState(NOTIFICATIONS);
            if (state == PermissionState.GRANTED) return enabled ? "granted" : "denied";
            if (state == PermissionState.DENIED) return "denied";
            return "prompt";
        }
        return enabled ? "granted" : "denied";
    }
}
