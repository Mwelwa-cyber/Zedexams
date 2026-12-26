package com.zedexams.android;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Calendar;
import java.util.Locale;
import java.util.TimeZone;
import java.util.regex.Pattern;

/**
 * The three ZedExams home screen widgets: large (streak, next study step with
 * Continue, today's progress, exam countdown), small (streak and Continue) and
 * slim (the next study time from My timetable).
 *
 * WHERE THE DATA COMES FROM
 * ─────────────────────────
 * A widget runs while the app is closed, so it cannot read Firestore or run
 * the web app's logic. Home builds a small JSON snapshot whenever it has fresh
 * numbers (src/features/learnerHome/lib/studyWidgetSnapshot.js) and hands it
 * over through StudyWidgetPlugin, which keeps it in this app's private
 * SharedPreferences. Everything time-based is worked out HERE from the phone's
 * clock, in Africa/Lusaka time, so the widget stays right offline:
 *   • a snapshot from an earlier day shows nothing as done today;
 *   • the streak is shown only while the snapshot is from today or yesterday
 *     (after that it may have changed, and the app has not said);
 *   • the exam countdown and the next study time are counted from now.
 * The widgets redraw every 30 minutes (updatePeriodMillis, the system's
 * shortest), on every new snapshot, and when added.
 *
 * TAPS open MainActivity with an in-app path in EXTRA_ROUTE; StudyWidgetPlugin
 * hands it to the web app (src/app/StudyWidgetLink.jsx), which navigates. Only
 * pages of the app are ever put in or followed (safeRoute).
 *
 * Without a snapshot the words are "Open ZedExams…", not "Sign in": that is a
 * signed-out phone, but also a widget added before Home was opened once.
 *
 * Plain RemoteViews and platform classes only, so no new dependency.
 */
final class StudyWidgets {

    static final String PREFS = "zed_study_widget";
    static final String KEY_SNAPSHOT = "snapshot";
    static final String ACTION_OPEN = "com.zedexams.android.WIDGET_OPEN";
    static final String EXTRA_ROUTE = "zedWidgetRoute";

    static final int LARGE = 0;
    static final int SMALL = 1;
    static final int REMINDER = 2;

    private static final TimeZone LUSAKA = TimeZone.getTimeZone("Africa/Lusaka");
    private static final Pattern ROUTE = Pattern.compile("^/[A-Za-z0-9/_-]{0,120}(\\?[A-Za-z0-9=&%+._~*-]{1,240})?$");
    private static final String HOME = "/dashboard";
    private static final String[] DAY_SHORT = {"Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"};
    private static final long DAY_MS = 24L * 60 * 60 * 1000;

    private StudyWidgets() {}

    // ── Storage ──────────────────────────────────────────────────────────

    static void save(Context context, String json) {
        prefs(context).edit().putString(KEY_SNAPSHOT, json).apply();
        updateAll(context);
    }

    static void clear(Context context) {
        prefs(context).edit().remove(KEY_SNAPSHOT).apply();
        updateAll(context);
    }

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** Redraw every placed ZedExams widget from the stored snapshot. */
    static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;
        update(context, manager, StudyWidgetLargeProvider.class, LARGE);
        update(context, manager, StudyWidgetSmallProvider.class, SMALL);
        update(context, manager, StudyWidgetReminderProvider.class, REMINDER);
    }

    private static void update(Context context, AppWidgetManager manager, Class<?> provider, int kind) {
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, provider));
        if (ids == null || ids.length == 0) return;
        RemoteViews views = build(context, kind);
        for (int id : ids) manager.updateAppWidget(id, views);
    }

    // ── What the snapshot means right now ────────────────────────────────

    /** The snapshot read against the clock. Defaults are the signed-out view. */
    static final class State {
        boolean signedIn;
        int streak = -1;          // -1: not known (snapshot too old)
        int done;
        int total;
        JSONObject next;          // first row not done today, or null
        int weekDays;
        String examText = "";
        String reminderText = "";
        boolean reminderNow;
    }

    static State read(Context context, long nowMs) {
        State state = new State();
        String raw = prefs(context).getString(KEY_SNAPSHOT, null);
        if (raw == null) return state;
        JSONObject snap;
        try {
            snap = new JSONObject(raw);
        } catch (Exception e) {
            return state;
        }
        if (!snap.optBoolean("signedIn", false)) return state;
        state.signedIn = true;

        Calendar now = Calendar.getInstance(LUSAKA, Locale.US);
        now.setTimeInMillis(nowMs);
        String today = dayKey(now);
        String yesterday = dayKey(shifted(now, -1));
        int weekday = (now.get(Calendar.DAY_OF_WEEK) + 5) % 7; // Monday 0 … Sunday 6
        String monday = dayKey(shifted(now, -weekday));
        int minutes = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE);

        String snapDay = snap.optString("dayKey", "");
        boolean sameDay = today.equals(snapDay);
        if (sameDay || yesterday.equals(snapDay)) state.streak = Math.max(0, snap.optInt("streak", 0));
        state.weekDays = monday.equals(snap.optString("weekStart", "")) ? Math.max(0, snap.optInt("weekDays", 0)) : 0;

        JSONArray plan = snap.optJSONArray("plan");
        if (plan != null) {
            for (int i = 0; i < plan.length(); i++) {
                JSONObject row = plan.optJSONObject(i);
                if (row == null) continue;
                state.total++;
                if (sameDay && row.optBoolean("done", false)) state.done++;
                else if (state.next == null) state.next = row;
            }
        }

        JSONObject exam = snap.optJSONObject("exam");
        if (exam != null) {
            long at = exam.optLong("atMs", 0);
            if (at > nowMs) {
                long days = (at - nowMs + DAY_MS - 1) / DAY_MS;
                String word = days == 1 ? "day" : "days";
                state.examText = exam.optBoolean("estimate", false)
                        ? "Exams in about " + days + " " + word
                        : "Exam in " + days + " " + word;
            }
        }

        nextReminder(state, snap.optJSONArray("slots"), weekday, minutes);
        return state;
    }

    /** The next study time from My timetable: running now, later today, or the next day it repeats. */
    private static void nextReminder(State state, JSONArray slots, int weekday, int minutes) {
        if (slots == null || slots.length() == 0) return;
        for (int offset = 0; offset < 8; offset++) {
            int day = (weekday + offset) % 7;
            JSONObject best = null;
            for (int i = 0; i < slots.length(); i++) {
                JSONObject slot = slots.optJSONObject(i);
                if (slot == null || !repeatsOn(slot, day)) continue;
                int start = slot.optInt("start", -1);
                int len = slot.optInt("len", 0);
                if (start < 0 || len <= 0) continue;
                if (offset == 0 && start + len <= minutes) continue; // already over today
                if (best == null || start < best.optInt("start")) best = slot;
            }
            if (best == null) continue;
            int start = best.optInt("start");
            String when;
            if (offset == 0 && start <= minutes) {
                when = "Now";
                state.reminderNow = true;
            } else if (offset == 0) {
                when = time(start);
            } else if (offset == 1) {
                when = "Tomorrow " + time(start);
            } else {
                when = DAY_SHORT[day] + " " + time(start);
            }
            String subject = best.optString("subject", "");
            String topic = best.optString("topic", "");
            String what = topic.isEmpty() ? subject : subject + ": " + topic;
            state.reminderText = when + " · " + what + " · " + best.optInt("len") + " min";
            return;
        }
    }

    private static boolean repeatsOn(JSONObject slot, int day) {
        JSONArray days = slot.optJSONArray("days");
        if (days == null) return false;
        for (int i = 0; i < days.length(); i++) if (days.optInt(i, -1) == day) return true;
        return false;
    }

    // ── Drawing ──────────────────────────────────────────────────────────

    static RemoteViews build(Context context, int kind) {
        State s = read(context, System.currentTimeMillis());
        if (kind == SMALL) return small(context, s);
        if (kind == REMINDER) return reminder(context, s);
        return large(context, s);
    }

    private static RemoteViews large(Context context, State s) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.zed_widget_large);
        v.setOnClickPendingIntent(R.id.zw_root, open(context, HOME, 1));

        if (!s.signedIn) {
            v.setViewVisibility(R.id.zw_streak, View.GONE);
            v.setTextViewText(R.id.zw_sub, "Your streak shows here");
            v.setTextViewText(R.id.zw_title, "Open ZedExams to see your plan");
            v.setTextViewText(R.id.zw_button, "Open");
            v.setOnClickPendingIntent(R.id.zw_button, open(context, HOME, 2));
            v.setViewVisibility(R.id.zw_footer, View.GONE);
            return v;
        }

        if (s.streak >= 0) {
            v.setViewVisibility(R.id.zw_streak, View.VISIBLE);
            v.setTextViewText(R.id.zw_streak_text, s.streak + "-day streak");
            v.setOnClickPendingIntent(R.id.zw_streak, open(context, "/progress", 3));
        } else {
            v.setViewVisibility(R.id.zw_streak, View.GONE);
        }

        if (s.next == null) {
            v.setTextViewText(R.id.zw_sub, s.total > 0 ? s.done + " of " + s.total + " done today" : "Today’s plan");
            v.setTextViewText(R.id.zw_title, s.total > 0 ? "Today’s plan is done. Well done!" : "Open ZedExams to see your plan");
            v.setTextViewText(R.id.zw_button, "Open ZedExams");
            v.setOnClickPendingIntent(R.id.zw_button, open(context, HOME, 2));
        } else {
            String title = s.next.optString("title", "");
            String detail = s.next.optString("detail", "");
            int mins = s.next.optInt("mins", 0);
            String minsText = mins > 0 ? " · " + mins + " min" : "";
            if (s.streak == 0 && s.done == 0) {
                v.setTextViewText(R.id.zw_sub, "Next: " + detail + minsText);
                v.setTextViewText(R.id.zw_title, "Study today to start a new streak");
                v.setTextViewText(R.id.zw_button, "Start");
            } else {
                v.setTextViewText(R.id.zw_sub, "Next · " + title + minsText);
                v.setTextViewText(R.id.zw_title, detail.isEmpty() ? title : detail);
                v.setTextViewText(R.id.zw_button, "Continue");
            }
            v.setOnClickPendingIntent(R.id.zw_button, open(context, planRoute(s.next), 2));
        }

        v.setViewVisibility(R.id.zw_footer, View.VISIBLE);
        v.setTextViewText(R.id.zw_done, s.done + " of " + s.total + " done today");
        v.setProgressBar(R.id.zw_progress, Math.max(1, s.total), s.done, false);
        if (!s.examText.isEmpty()) {
            v.setViewVisibility(R.id.zw_right, View.VISIBLE);
            v.setTextViewText(R.id.zw_right, s.examText);
            v.setOnClickPendingIntent(R.id.zw_right, open(context, "/timetable", 4));
        } else if (s.weekDays > 0) {
            v.setViewVisibility(R.id.zw_right, View.VISIBLE);
            v.setTextViewText(R.id.zw_right, s.weekDays + (s.weekDays == 1 ? " study day" : " study days") + " this week");
            v.setOnClickPendingIntent(R.id.zw_right, open(context, "/progress", 3));
        } else {
            v.setViewVisibility(R.id.zw_right, View.GONE);
        }
        return v;
    }

    private static RemoteViews small(Context context, State s) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.zed_widget_small);
        v.setOnClickPendingIntent(R.id.zws_root, open(context, HOME, 11));

        if (!s.signedIn) {
            v.setViewVisibility(R.id.zws_streak, View.GONE);
            v.setTextViewText(R.id.zws_next, "Open ZedExams to see your plan");
            v.setTextViewText(R.id.zws_button, "Open");
            v.setOnClickPendingIntent(R.id.zws_button, open(context, HOME, 12));
            return v;
        }

        if (s.streak >= 0) {
            v.setViewVisibility(R.id.zws_streak, View.VISIBLE);
            v.setTextViewText(R.id.zws_count, String.valueOf(s.streak));
            v.setTextViewText(R.id.zws_days, s.streak == 1 ? "day" : "days");
            v.setOnClickPendingIntent(R.id.zws_streak, open(context, "/progress", 13));
        } else {
            v.setViewVisibility(R.id.zws_streak, View.GONE);
        }

        if (s.next == null) {
            v.setTextViewText(R.id.zws_next, s.total > 0 ? "Today’s plan is done" : "Your study plan");
            v.setTextViewText(R.id.zws_button, "Open");
            v.setOnClickPendingIntent(R.id.zws_button, open(context, HOME, 12));
        } else {
            v.setTextViewText(R.id.zws_next, "Next: " + shortName(s.next));
            v.setTextViewText(R.id.zws_button, s.streak == 0 && s.done == 0 ? "Start" : "Continue");
            v.setOnClickPendingIntent(R.id.zws_button, open(context, planRoute(s.next), 12));
        }
        return v;
    }

    private static RemoteViews reminder(Context context, State s) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.zed_widget_reminder);
        if (!s.signedIn) {
            v.setTextViewText(R.id.zwr_label, "My timetable");
            v.setTextViewText(R.id.zwr_text, "Open ZedExams to see your study times");
            v.setOnClickPendingIntent(R.id.zwr_root, open(context, HOME, 21));
            return v;
        }
        if (s.reminderText.isEmpty()) {
            v.setTextViewText(R.id.zwr_label, "My timetable");
            v.setTextViewText(R.id.zwr_text, "Set your study times");
        } else {
            v.setTextViewText(R.id.zwr_label, s.reminderNow ? "Study time now" : "Next study time");
            v.setTextViewText(R.id.zwr_text, s.reminderText);
        }
        v.setOnClickPendingIntent(R.id.zwr_root, open(context, "/study-timetable", 21));
        return v;
    }

    /** "Integrated Science note", "Take a quiz", "Past papers". */
    private static String shortName(JSONObject row) {
        String title = row.optString("title", "");
        if ("note".equals(row.optString("key")) && !title.isEmpty() && !"Read a note".equals(title)) {
            return title + " note";
        }
        return title.isEmpty() ? "your next step" : title;
    }

    // ── Helpers ──────────────────────────────────────────────────────────

    /**
     * Where a plan row goes: `link` names the topic, `to` is the plain page it
     * is on (all an app before `link` could open).
     */
    private static String planRoute(JSONObject row) {
        return row.optString("link", row.optString("to", HOME));
    }

    static String safeRoute(String route) {
        if (route == null || !ROUTE.matcher(route).matches() || route.contains("//")) return HOME;
        return route;
    }

    /** Open the app on an in-app page. Also used by the question of the day widget (QuizWidgets). */
    static PendingIntent open(Context context, String route, int requestCode) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setAction(ACTION_OPEN);
        intent.putExtra(EXTRA_ROUTE, safeRoute(route));
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(
                context, requestCode, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static String dayKey(Calendar c) {
        return String.format(Locale.US, "%04d-%02d-%02d",
                c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH));
    }

    private static Calendar shifted(Calendar from, int days) {
        Calendar c = (Calendar) from.clone();
        c.add(Calendar.DAY_OF_MONTH, days);
        return c;
    }

    private static String time(int minutes) {
        int m = ((minutes % 1440) + 1440) % 1440;
        return String.format(Locale.US, "%02d:%02d", m / 60, m % 60);
    }
}
