package com.zedexams.android;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Typeface;
import android.os.Bundle;
import android.text.Layout;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.StaticLayout;
import android.text.TextPaint;
import android.text.style.ForegroundColorSpan;
import android.util.DisplayMetrics;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Calendar;
import java.util.Locale;
import java.util.TimeZone;
import java.util.regex.Pattern;

/**
 * The "Question of the day" home screen widgets (large 4 x 3, small 2 x 2):
 * the learner's own Today's Quiz, answered and marked on the home screen.
 *
 * HOW A TAP IS MARKED
 * ───────────────────
 * Nothing is marked on the phone: the answer key never reaches it before the
 * learner has answered, so Today's Quiz's board stays fair. A tap on an
 * answer draws it as picked ("Checking…"), sends it to the `quizWidget`
 * callable, and draws the verdict that comes back — the same verdict, points
 * and board as the app's quiz page, because the server runs the very same
 * handler (functions/dailyQuiz/quizWidgetFns.js). The first answer is final,
 * as on Home: a second tap on the same question returns the first verdict.
 *
 * SIGNING IN WITHOUT THE APP
 * ──────────────────────────
 * The app's sign-in lives in the web layer, so the widget cannot use it. Once
 * the learner has placed this widget, Home asks the server for a widget key
 * and hands it over through QuizWidgetPlugin; it is kept in this app's private
 * SharedPreferences and wiped on sign-out. Without a key the widget says
 * "Open ZedExams" and does nothing else.
 *
 * WHEN IT FETCHES
 * ───────────────
 * Only when it has no questions for today's Lusaka date (a new day, a new
 * key), on the 30-minute redraw, or when the learner taps Try again. Each tap
 * on an answer is one call. Work runs on a background thread inside the
 * receiver's goAsync() window.
 *
 * CUT-OFF WORDS
 * ─────────────
 * An answer is final and scored, so it is never taken from words the learner
 * cannot read whole. The server keeps long questions out, and each placed
 * widget measures the question and its answers against its own size (fits());
 * one that does not fit is answered in the app.
 *
 * TAPS that leave the widget (Open app, See the board) open MainActivity with
 * an in-app path, exactly like the study widgets (StudyWidgets.open).
 *
 * Plain RemoteViews and platform classes only, so no new dependency.
 */
final class QuizWidgets {

    static final String ACTION_ANSWER = "com.zedexams.android.QUIZ_WIDGET_ANSWER";
    static final String ACTION_SHOW = "com.zedexams.android.QUIZ_WIDGET_SHOW";
    static final String ACTION_NEXT = "com.zedexams.android.QUIZ_WIDGET_NEXT";
    static final String ACTION_RETRY = "com.zedexams.android.QUIZ_WIDGET_RETRY";
    static final String EXTRA_INDEX = "zedQuizIndex";
    static final String EXTRA_QUESTION = "zedQuizQuestion";

    static final int LARGE = 0;
    static final int SMALL = 1;

    /** The project's callable endpoint (functions/index.js: exports.quizWidget, us-central1). */
    private static final String ENDPOINT = "https://us-central1-examsprepzambia.cloudfunctions.net/quizWidget";
    private static final int TIMEOUT_MS = 25000;
    private static final Pattern KEY = Pattern.compile("^[A-Za-z0-9_-]{43}$");
    private static final String[] LETTERS = {"A", "B", "C", "D"};
    private static final int[] LARGE_OPTS = {R.id.zq_opt0, R.id.zq_opt1, R.id.zq_opt2, R.id.zq_opt3};
    private static final int[] SMALL_OPTS = {R.id.zqs_opt0, R.id.zqs_opt1, R.id.zqs_opt2, R.id.zqs_opt3};
    private static final TimeZone LUSAKA = TimeZone.getTimeZone("Africa/Lusaka");
    /** A failed fetch is not retried on its own sooner than this. */
    private static final long RETRY_AFTER_MS = 25L * 60 * 1000;

    private static final String PREFS = "zed_quiz_widget";
    private static final String K_KEY = "key";
    private static final String K_KEY_AT = "keyAt";
    private static final String K_OWNER = "owner";
    private static final String K_QUIZ = "quiz";
    private static final String K_SHOWING = "showing";      // question id whose verdict is on screen
    private static final String K_PENDING_Q = "pendingQ";   // question being checked now
    private static final String K_PENDING_I = "pendingI";
    private static final String K_SMALL_OPEN = "smallOpen"; // small widget showing the answers
    private static final String K_ERROR = "error";          // "", offline, key, refused, server
    private static final String K_ERROR_AT = "errorAt";
    private static final String K_SHOWN_Q = "shownQ";       // for the time a question took
    private static final String K_SHOWN_AT = "shownAt";

    private static final String K_PENDING_AT = "pendingAt";
    private static final String K_SPENT = "spentMs";        // time taken by today's answered questions
    private static final String K_SPENT_DAY = "spentDay";

    /** An answer still "checking" after this lost its worker: it can be tapped again. */
    private static final long PENDING_FOR_MS = 60L * 1000;
    /** One question counts for at most this long: a widget sits on screen for hours unread. */
    private static final long MAX_QUESTION_MS = 60L * 1000;

    private static final Object LOCK = new Object();

    private QuizWidgets() {}

    // ── Storage (QuizWidgetPlugin) ───────────────────────────────────────

    static boolean isKey(String key) {
        return key != null && KEY.matcher(key).matches();
    }

    static void setKey(Context context, String key, String owner) {
        synchronized (LOCK) {
            prefs(context).edit().clear()
                    .putString(K_KEY, key)
                    .putLong(K_KEY_AT, System.currentTimeMillis())
                    .putString(K_OWNER, owner == null ? "" : owner)
                    .apply();
        }
        updateAll(context);
    }

    static void clear(Context context) {
        synchronized (LOCK) {
            prefs(context).edit().clear().apply();
        }
        updateAll(context);
    }

    /** Forget today's copy so the next redraw fetches it again (an answer was given in the app). */
    static void forgetQuiz(Context context) {
        synchronized (LOCK) {
            prefs(context).edit().remove(K_QUIZ).remove(K_SHOWING).remove(K_ERROR).remove(K_ERROR_AT).apply();
        }
    }

    static boolean hasKey(Context context) {
        return isKey(prefs(context).getString(K_KEY, null));
    }

    static long keyAt(Context context) {
        return prefs(context).getLong(K_KEY_AT, 0);
    }

    static String owner(Context context) {
        return prefs(context).getString(K_OWNER, "");
    }

    static boolean placed(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return false;
        return count(context, manager, QuizWidgetLargeProvider.class) + count(context, manager, QuizWidgetSmallProvider.class) > 0;
    }

    private static int count(Context context, AppWidgetManager manager, Class<?> provider) {
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, provider));
        return ids == null ? 0 : ids.length;
    }

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    // ── Work (receivers) ─────────────────────────────────────────────────

    /** Does the widget need today's questions from the server? */
    static boolean needsFetch(Context context, long nowMs) {
        SharedPreferences p = prefs(context);
        if (!isKey(p.getString(K_KEY, null))) return false;
        String error = p.getString(K_ERROR, "");
        if ("key".equals(error)) return false;
        if (!error.isEmpty() && nowMs - p.getLong(K_ERROR_AT, 0) < RETRY_AFTER_MS) return false;
        JSONObject quiz = quiz(p);
        return quiz == null || !today(nowMs).equals(quiz.optString("date", "")) || missingScore(quiz);
    }

    /** Every question answered, but the reply with the score never arrived. */
    private static boolean missingScore(JSONObject quiz) {
        if (!quiz.optBoolean("ranked", false) || currentQuestion(quiz) != null) return false;
        JSONObject result = quiz.optJSONObject("result");
        return result == null || !result.optBoolean("finished", false);
    }

    /** Is an answer being checked right now? A marker left by a killed run runs out. */
    private static boolean isPending(SharedPreferences p, long nowMs) {
        if (p.getString(K_PENDING_Q, "").isEmpty()) return false;
        long age = nowMs - p.getLong(K_PENDING_AT, 0);
        return age >= 0 && age < PENDING_FOR_MS;
    }

    /** Fetch today's questions. Call off the main thread. */
    static void fetch(Context context) {
        String key = prefs(context).getString(K_KEY, null);
        if (!isKey(key)) return;
        try {
            JSONObject data = new JSONObject();
            data.put("key", key);
            data.put("action", "today");
            JSONObject quiz = call(data).optJSONObject("quiz");
            if (quiz == null) throw new CallError("server", "");
            synchronized (LOCK) {
                SharedPreferences p = prefs(context);
                JSONObject old = quiz(p);
                SharedPreferences.Editor e = p.edit()
                        .putString(K_QUIZ, quiz.toString())
                        .remove(K_ERROR).remove(K_ERROR_AT).remove(K_PENDING_Q).remove(K_PENDING_I).remove(K_PENDING_AT);
                // A new day starts clean.
                if (old == null || !old.optString("date", "").equals(quiz.optString("date", ""))) {
                    e.remove(K_SHOWING).remove(K_SMALL_OPEN);
                }
                e.apply();
            }
        } catch (CallError err) {
            fail(context, err.kind);
        } catch (Exception err) {
            fail(context, "server");
        }
        updateAll(context);
    }

    /** A tap on answer `index` of question `questionId`. Call off the main thread. */
    static void answer(Context context, String questionId, int index) {
        String key;
        String day;
        long spent;
        synchronized (LOCK) {
            SharedPreferences p = prefs(context);
            key = p.getString(K_KEY, null);
            JSONObject quiz = quiz(p);
            JSONObject current = quiz == null ? null : currentQuestion(quiz);
            long nowMs = System.currentTimeMillis();
            // Only the question on screen, once, and never while another is being checked.
            if (!isKey(key) || current == null || !current.optString("id").equals(questionId)
                    || index < 0 || index >= optionCount(current)
                    || isPending(p, nowMs)) {
                return;
            }
            long shownAt = questionId.equals(p.getString(K_SHOWN_Q, "")) ? p.getLong(K_SHOWN_AT, 0) : 0;
            long took = shownAt > 0 ? Math.max(0, Math.min(nowMs - shownAt, MAX_QUESTION_MS)) : 0;
            // The server keeps only the last answer's time, as the whole quiz's
            // (it breaks ties on the board), so every answer sends the total.
            day = quiz.optString("date", "");
            spent = (day.equals(p.getString(K_SPENT_DAY, "")) ? p.getLong(K_SPENT, 0) : 0) + took;
            p.edit().putString(K_PENDING_Q, questionId).putInt(K_PENDING_I, index).putLong(K_PENDING_AT, nowMs)
                    .remove(K_ERROR).remove(K_ERROR_AT).apply();
        }
        updateAll(context);

        boolean needsScore = false;
        try {
            JSONObject data = new JSONObject();
            data.put("key", key);
            data.put("action", "answer");
            data.put("questionId", questionId);
            data.put("chosen", index);
            data.put("elapsedMs", spent);
            JSONObject verdict = call(data).optJSONObject("answer");
            if (verdict == null) throw new CallError("server", "");
            synchronized (LOCK) {
                SharedPreferences p = prefs(context);
                JSONObject quiz = quiz(p);
                if (quiz != null) {
                    JSONArray answered = quiz.optJSONArray("answered");
                    if (answered == null) answered = new JSONArray();
                    if (findAnswer(quiz, questionId) == null) answered.put(verdict);
                    quiz.put("answered", answered);
                    JSONObject result = verdict.optJSONObject("result");
                    if (result != null) quiz.put("result", result);
                    needsScore = missingScore(quiz);
                }
                SharedPreferences.Editor e = p.edit()
                        .remove(K_PENDING_Q).remove(K_PENDING_I).remove(K_PENDING_AT)
                        .putString(K_SHOWING, questionId)
                        .putLong(K_SPENT, spent).putString(K_SPENT_DAY, day);
                if (quiz != null) e.putString(K_QUIZ, quiz.toString());
                e.apply();
            }
        } catch (CallError err) {
            synchronized (LOCK) {
                prefs(context).edit().remove(K_PENDING_Q).remove(K_PENDING_I).remove(K_PENDING_AT).apply();
            }
            fail(context, err.kind);
        } catch (Exception err) {
            synchronized (LOCK) {
                prefs(context).edit().remove(K_PENDING_Q).remove(K_PENDING_I).remove(K_PENDING_AT).apply();
            }
            fail(context, "server");
        }
        updateAll(context);
        // The first reply to the last answer was lost: ask for the score.
        if (needsScore) fetch(context);
    }

    /** Next question: put the verdict away. */
    static void next(Context context) {
        synchronized (LOCK) {
            prefs(context).edit().remove(K_SHOWING).remove(K_SMALL_OPEN).apply();
        }
        updateAll(context);
    }

    /** Small widget: show the answers. */
    static void showAnswers(Context context) {
        synchronized (LOCK) {
            prefs(context).edit().putBoolean(K_SMALL_OPEN, true).apply();
        }
        updateAll(context);
    }

    /** Try again after a failure: clears the wait and fetches. */
    static void retry(Context context) {
        synchronized (LOCK) {
            prefs(context).edit().remove(K_ERROR).remove(K_ERROR_AT).apply();
        }
        updateAll(context);
        fetch(context);
    }

    private static void fail(Context context, String kind) {
        synchronized (LOCK) {
            SharedPreferences.Editor e = prefs(context).edit()
                    .putString(K_ERROR, kind)
                    .putLong(K_ERROR_AT, System.currentTimeMillis());
            // A refused key is gone for good: the app issues a new one.
            if ("key".equals(kind)) e.remove(K_KEY).remove(K_QUIZ).remove(K_SHOWING);
            e.apply();
        }
    }

    /** One POST to the callable. Returns its `result`. */
    private static JSONObject call(JSONObject data) throws Exception {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(ENDPOINT).openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(TIMEOUT_MS);
            conn.setReadTimeout(TIMEOUT_MS);
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            byte[] body = new JSONObject().put("data", data).toString().getBytes(StandardCharsets.UTF_8);
            try (OutputStream out = conn.getOutputStream()) {
                out.write(body);
            }
            int status = conn.getResponseCode();
            String text = read(status >= 400 ? conn.getErrorStream() : conn.getInputStream());
            JSONObject json = text.isEmpty() ? new JSONObject() : new JSONObject(text);
            if (status >= 400 || json.has("error")) {
                JSONObject error = json.optJSONObject("error");
                String code = error == null ? "" : error.optString("status", "");
                JSONObject details = error == null ? null : error.optJSONObject("details");
                if ("UNAUTHENTICATED".equals(code) || (details != null && "widget-key".equals(details.optString("reason")))) {
                    throw new CallError("key", code);
                }
                if ("PERMISSION_DENIED".equals(code) || "FAILED_PRECONDITION".equals(code)) {
                    throw new CallError("refused", code);
                }
                throw new CallError("server", code);
            }
            JSONObject result = json.optJSONObject("result");
            if (result == null) throw new CallError("server", "no result");
            return result;
        } catch (IOException e) {
            throw new CallError("offline", e.getClass().getSimpleName());
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static String read(InputStream in) throws IOException {
        if (in == null) return "";
        try (InputStream stream = in; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            int total = 0;
            while ((n = stream.read(buf)) != -1) {
                total += n;
                if (total > 512 * 1024) throw new IOException("reply too large");
                out.write(buf, 0, n);
            }
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    static final class CallError extends Exception {
        final String kind;
        CallError(String kind, String message) {
            super(message);
            this.kind = kind;
        }
    }

    // ── What is on screen ────────────────────────────────────────────────

    private static JSONObject quiz(SharedPreferences p) {
        String raw = p.getString(K_QUIZ, null);
        if (raw == null) return null;
        try {
            return new JSONObject(raw);
        } catch (Exception e) {
            return null;
        }
    }

    /** The first question with no answer yet, or null when all are answered. */
    static JSONObject currentQuestion(JSONObject quiz) {
        JSONArray questions = quiz.optJSONArray("questions");
        if (questions == null) return null;
        for (int i = 0; i < questions.length(); i++) {
            JSONObject q = questions.optJSONObject(i);
            if (q != null && findAnswer(quiz, q.optString("id")) == null) return q;
        }
        return null;
    }

    static JSONObject findAnswer(JSONObject quiz, String questionId) {
        JSONArray answered = quiz.optJSONArray("answered");
        if (answered == null || questionId == null) return null;
        for (int i = 0; i < answered.length(); i++) {
            JSONObject a = answered.optJSONObject(i);
            if (a != null && questionId.equals(a.optString("questionId"))) return a;
        }
        return null;
    }

    private static JSONObject findQuestion(JSONObject quiz, String questionId) {
        JSONArray questions = quiz.optJSONArray("questions");
        if (questions == null) return null;
        for (int i = 0; i < questions.length(); i++) {
            JSONObject q = questions.optJSONObject(i);
            if (q != null && q.optString("id").equals(questionId)) return q;
        }
        return null;
    }

    private static int indexOf(JSONObject quiz, String questionId) {
        JSONArray questions = quiz.optJSONArray("questions");
        if (questions == null) return 0;
        for (int i = 0; i < questions.length(); i++) {
            JSONObject q = questions.optJSONObject(i);
            if (q != null && q.optString("id").equals(questionId)) return i;
        }
        return 0;
    }

    private static int optionCount(JSONObject question) {
        if (!question.optBoolean("answerable", false)) return 0;
        JSONArray options = question.optJSONArray("options");
        return options == null ? 0 : Math.min(options.length(), LETTERS.length);
    }

    private static String option(JSONObject question, int i) {
        JSONArray options = question.optJSONArray("options");
        return options == null ? "" : options.optString(i, "");
    }

    /** Everything the two layouts need, worked out once. */
    static final class Screen {
        int mode;                 // what the widget shows, one of the M_ values
        String count = "";
        String meta = "";
        String question = "";
        String foot = "";
        String result = "";
        boolean right;
        String reason = "";
        String button = "";
        String route = "/dashboard";
        JSONObject current;       // the question being answered (M_QUESTION)
        int pending = -1;
        String nextLabel = "Next question";
        boolean nextOpens;        // the "next" button leaves the widget (practice / app-only)
    }

    static final int M_MESSAGE = 0;   // a message and one button (sign in, loading, done…)
    static final int M_QUESTION = 1;  // a question and its answers
    static final int M_VERDICT = 2;   // right or wrong, with the reason

    static Screen state(Context context, long nowMs) {
        Screen v = new Screen();
        SharedPreferences p = prefs(context);
        String error = p.getString(K_ERROR, "");
        if (!isKey(p.getString(K_KEY, null))) {
            v.mode = M_MESSAGE;
            v.question = "Open ZedExams once to start your daily questions.";
            v.foot = "Today's Quiz, on your home screen";
            v.button = "Open ZedExams";
            return v;
        }
        JSONObject quiz = quiz(p);
        boolean fresh = quiz != null && today(nowMs).equals(quiz.optString("date", ""));
        if (!fresh) {
            v.mode = M_MESSAGE;
            if ("offline".equals(error)) {
                v.question = "No internet. Today's question shows once you're online.";
                v.button = "Try again";
                v.route = null;
            } else if ("refused".equals(error)) {
                v.question = "Open ZedExams to see Today's Quiz.";
                v.button = "Open ZedExams";
            } else if (!error.isEmpty()) {
                v.question = "We couldn't load today's question just now.";
                v.button = "Try again";
                v.route = null;
            } else {
                v.question = "Getting today's question…";
                v.button = "Open ZedExams";
            }
            v.foot = "Today's Quiz";
            return v;
        }

        JSONArray questions = quiz.optJSONArray("questions");
        int total = questions == null ? 0 : questions.length();

        // Practice days are not marked, so they are played in the app.
        if (!quiz.optBoolean("ranked", false)) {
            v.mode = M_MESSAGE;
            v.question = "No ranked quiz today. Practise five in ZedExams.";
            v.foot = "Practice doesn't count towards the board";
            v.button = "Practise";
            v.route = "/daily";
            return v;
        }

        String showing = p.getString(K_SHOWING, "");
        JSONObject shown = showing.isEmpty() ? null : findAnswer(quiz, showing);
        JSONObject shownQ = shown == null ? null : findQuestion(quiz, showing);
        if (shown != null && shownQ != null) {
            v.mode = M_VERDICT;
            int n = indexOf(quiz, showing);
            v.count = (n + 1) + " of " + total;
            v.meta = meta(shownQ);
            v.question = shownQ.optString("text", "");
            if (shown.optBoolean("voided", false)) {
                v.right = true;
                v.result = "This question was removed";
                v.reason = "Everyone gets the points for it.";
            } else if (shown.optBoolean("correct", false)) {
                v.right = true;
                int i = shown.optInt("chosen", -1);
                v.result = "✓ Correct! " + letterAndText(shownQ, i) + " · +10";
                v.reason = shown.optString("explanation", "");
            } else {
                int c = shown.optInt("correctIndex", -1);
                v.result = c >= 0 && c < optionCount(shownQ)
                        ? "✗ Not quite: it's " + letterAndText(shownQ, c)
                        : "✗ Not quite";
                v.reason = shown.optString("explanation", "");
            }
            if (v.reason.isEmpty()) v.reason = v.right ? "Nicely done." : "Have another look at this one later.";
            JSONObject after = currentQuestion(quiz);
            v.nextLabel = after == null ? "See your score" : "Next question";
            v.foot = "Question " + (n + 1) + " of " + total;
            return v;
        }

        JSONObject current = currentQuestion(quiz);
        if (current == null) {
            JSONObject result = quiz.optJSONObject("result");
            v.mode = M_MESSAGE;
            if (missingScore(quiz)) {
                // Never a made-up zero: the score is on the server.
                v.question = "All " + total + " answered. Your score hasn't loaded yet.";
                v.foot = "offline".equals(error) ? "No internet. Connect and try again." : "Today's Quiz";
                v.button = "Try again";
                v.route = null;
                return v;
            }
            int credited = result == null ? 0 : result.optInt("credited", 0);
            int points = result == null ? 0 : result.optInt("points", 0);
            v.question = credited + " out of " + total + " today";
            v.foot = "+" + points + " points on this week's board · new questions tomorrow";
            v.button = "See the board";
            v.route = "/daily/leaderboard";
            return v;
        }

        int n = indexOf(quiz, current.optString("id"));
        v.count = (n + 1) + " of " + total;
        v.meta = meta(current);
        v.question = current.optString("text", "");
        if (optionCount(current) == 0) {
            // Too long or not multiple choice: answered in the app, never cut off here.
            return answeredInApp(v);
        }
        v.mode = M_QUESTION;
        v.current = current;
        boolean sameQuestion = p.getString(K_PENDING_Q, "").equals(current.optString("id"));
        boolean pending = isPending(p, nowMs);
        if (sameQuestion && pending) v.pending = p.getInt(K_PENDING_I, -1);
        if (v.pending >= 0) v.foot = "Checking…";
        else if ("offline".equals(error)) v.foot = "No internet. Connect and tap your answer again.";
        else if (!error.isEmpty() || (sameQuestion && !pending)) v.foot = "That didn't go through. Tap your answer again.";
        else v.foot = "Today's Quiz · tap an answer";

        // Remember when this question first appeared, for the time it took.
        if (!current.optString("id").equals(p.getString(K_SHOWN_Q, ""))) {
            p.edit().putString(K_SHOWN_Q, current.optString("id")).putLong(K_SHOWN_AT, nowMs).apply();
        }
        return v;
    }

    private static Screen answeredInApp(Screen v) {
        v.mode = M_MESSAGE;
        v.current = null;
        v.question = v.question.isEmpty() ? "This question needs the app." : v.question;
        v.foot = "This one is answered in the app";
        v.button = "Answer in ZedExams";
        v.route = "/daily";
        return v;
    }

    private static String meta(JSONObject q) {
        String subject = q.optString("subject", "");
        String source = q.optString("source", "");
        if (subject.isEmpty()) return source;
        return source.isEmpty() ? subject : subject + " · " + source;
    }

    private static String letterAndText(JSONObject q, int i) {
        if (i < 0 || i >= LETTERS.length) return "";
        String text = option(q, i);
        return text.isEmpty() ? LETTERS[i] : LETTERS[i] + "  " + text;
    }

    // ── Drawing ──────────────────────────────────────────────────────────

    static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;
        update(context, manager, QuizWidgetLargeProvider.class, LARGE);
        update(context, manager, QuizWidgetSmallProvider.class, SMALL);
    }

    private static void update(Context context, AppWidgetManager manager, Class<?> provider, int kind) {
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, provider));
        if (ids == null || ids.length == 0) return;
        for (int id : ids) manager.updateAppWidget(id, build(context, manager, kind, id));
    }

    /** What one placed widget shows: two of the same kind can be different sizes. */
    static RemoteViews build(Context context, AppWidgetManager manager, int kind, int widgetId) {
        Screen v;
        synchronized (LOCK) {
            v = state(context, System.currentTimeMillis());
        }
        if (v.mode == M_QUESTION && v.pending < 0 && !fits(context, manager.getAppWidgetOptions(widgetId), kind, v)) {
            v = answeredInApp(v);
        }
        return kind == SMALL ? small(context, v) : large(context, v);
    }

    /**
     * Can the question and every answer be read whole on a widget this size?
     * Measures with the text sizes, line limits, margins and paddings of
     * zed_quiz_large.xml / zed_quiz_small.xml; change them together.
     */
    private static boolean fits(Context context, Bundle options, int kind, Screen v) {
        DisplayMetrics dm = context.getResources().getDisplayMetrics();
        boolean land = dm.widthPixels > dm.heightPixels;
        boolean isLarge = kind == LARGE;
        // Android reports portrait as min width x max height, landscape as the other pair.
        int w = options == null ? 0 : options.getInt(land
                ? AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH : AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH);
        int h = options == null ? 0 : options.getInt(land
                ? AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT : AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT);
        if (w <= 0) w = isLarge ? 250 : 110; // the launcher did not say: the smallest it is placed at

        int inner = w - (isLarge ? 32 : 20);
        int optionWidth = isLarge ? (inner - 6) / 2 - 18 : (inner - 4) / 2 - 10;
        int questionHeight = textHeight(dm, v.question, isLarge ? 15 : 12, inner, isLarge ? 3 : 4);
        if (questionHeight < 0) return false;

        int count = optionCount(v.current);
        int rowHeight = 0;
        for (int i = 0; i < count; i++) {
            int height = textHeight(dm, LETTERS[i] + "  " + option(v.current, i), isLarge ? 13 : 11, optionWidth, 2);
            if (height < 0) return false;
            rowHeight = Math.max(rowHeight, height);
        }
        if (h <= 0) return true;

        // The rows share the height evenly, so the tallest answer sets both.
        int rows = count > 2 ? 2 : 1;
        int titleLine = lineHeight(dm, 12);
        if (isLarge) {
            int icon = px(dm, 22);
            int fixed = px(dm, 24 + 4 + 8 + 6 + (rows - 1) * 6)
                    + Math.max(icon, lineHeight(dm, 13)) + titleLine
                    + (v.meta.isEmpty() ? 0 : px(dm, 6) + titleLine);
            return fixed + questionHeight + rows * rowHeight <= px(dm, h);
        }
        // Small: the question and the answers take turns in the same space.
        int fixed = px(dm, 20 + 4) + titleLine;
        int asking = fixed + px(dm, 6 + 34) + questionHeight;
        int answering = fixed + px(dm, (rows - 1) * 4) + rows * rowHeight;
        return Math.max(asking, answering) <= px(dm, h);
    }

    /** The height in pixels of `text` in bold at `sp`, or -1 when it needs more than `maxLines`. */
    private static int textHeight(DisplayMetrics dm, String text, int sp, int widthDp, int maxLines) {
        // A little narrower than the view: some launchers draw widgets in a wider font.
        int width = (int) (px(dm, widthDp) * 0.96f);
        if (width <= 0) return -1;
        StaticLayout layout = StaticLayout.Builder.obtain(text, 0, text.length(), paint(dm, sp), width)
                .setBreakStrategy(Layout.BREAK_STRATEGY_HIGH_QUALITY)
                .setHyphenationFrequency(Layout.HYPHENATION_FREQUENCY_NONE)
                .build();
        return layout.getLineCount() > maxLines ? -1 : layout.getHeight();
    }

    private static int lineHeight(DisplayMetrics dm, int sp) {
        return textHeight(dm, "Ag", sp, 100, 1);
    }

    private static TextPaint paint(DisplayMetrics dm, int sp) {
        TextPaint paint = new TextPaint(TextPaint.ANTI_ALIAS_FLAG);
        paint.setTypeface(Typeface.DEFAULT_BOLD);
        paint.setTextSize(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, sp, dm));
        return paint;
    }

    private static int px(DisplayMetrics dm, float dp) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, dp, dm));
    }

    private static RemoteViews large(Context context, Screen v) {
        RemoteViews r = new RemoteViews(context.getPackageName(), R.layout.zed_quiz_large);
        r.setOnClickPendingIntent(R.id.zq_root, StudyWidgets.open(context, "/dashboard", 31));
        r.setTextViewText(R.id.zq_count, v.count);
        r.setViewVisibility(R.id.zq_count, v.count.isEmpty() ? View.GONE : View.VISIBLE);
        r.setTextViewText(R.id.zq_meta, v.meta);
        r.setViewVisibility(R.id.zq_meta, v.meta.isEmpty() ? View.GONE : View.VISIBLE);
        r.setTextViewText(R.id.zq_question, v.question);
        r.setTextViewText(R.id.zq_foot, v.foot);

        if (v.mode == M_QUESTION) {
            r.setViewVisibility(R.id.zq_opts, View.VISIBLE);
            r.setViewVisibility(R.id.zq_after, View.GONE);
            drawOptions(context, r, LARGE_OPTS, v, LARGE, 70);
            return r;
        }

        r.setViewVisibility(R.id.zq_opts, View.GONE);
        r.setViewVisibility(R.id.zq_after, View.VISIBLE);
        if (v.mode == M_VERDICT) {
            r.setViewVisibility(R.id.zq_result, View.VISIBLE);
            r.setViewVisibility(R.id.zq_reason, View.VISIBLE);
            r.setTextViewText(R.id.zq_result, v.result);
            r.setInt(R.id.zq_result, "setBackgroundResource", v.right ? R.drawable.zed_quiz_opt_right : R.drawable.zed_quiz_opt_wrong);
            r.setTextColor(R.id.zq_result, context.getColor(v.right ? R.color.zed_quiz_right_ink : R.color.zed_quiz_wrong_ink));
            r.setTextViewText(R.id.zq_reason, v.reason);
            r.setTextViewText(R.id.zq_next, v.nextLabel);
            r.setOnClickPendingIntent(R.id.zq_next, broadcast(context, LARGE, ACTION_NEXT, 41, null, -1));
            r.setViewVisibility(R.id.zq_open, View.VISIBLE);
            r.setOnClickPendingIntent(R.id.zq_open, StudyWidgets.open(context, "/daily", 32));
            return r;
        }

        // A message and one button.
        r.setViewVisibility(R.id.zq_result, View.GONE);
        r.setViewVisibility(R.id.zq_reason, View.INVISIBLE);
        r.setViewVisibility(R.id.zq_open, View.GONE);
        r.setTextViewText(R.id.zq_next, v.button);
        r.setOnClickPendingIntent(R.id.zq_next, v.route == null
                ? broadcast(context, LARGE, ACTION_RETRY, 42, null, -1)
                : StudyWidgets.open(context, v.route, 33));
        return r;
    }

    private static RemoteViews small(Context context, Screen v) {
        RemoteViews r = new RemoteViews(context.getPackageName(), R.layout.zed_quiz_small);
        r.setOnClickPendingIntent(R.id.zqs_root, StudyWidgets.open(context, "/dashboard", 51));
        boolean failed = v.mode == M_QUESTION && v.pending < 0 && !v.foot.startsWith("Today");
        boolean open = v.mode == M_QUESTION
                && (v.pending >= 0 || failed || prefs(context).getBoolean(K_SMALL_OPEN, false));

        if (open) {
            r.setTextViewText(R.id.zqs_title, v.pending >= 0 ? "Checking…" : (failed ? "Didn't send. Tap again" : "Tap your answer"));
            r.setViewVisibility(R.id.zqs_question, View.GONE);
            r.setViewVisibility(R.id.zqs_opts, View.VISIBLE);
            r.setViewVisibility(R.id.zqs_button, View.GONE);
            drawOptions(context, r, SMALL_OPTS, v, SMALL, 80);
            return r;
        }

        r.setViewVisibility(R.id.zqs_opts, View.GONE);
        r.setViewVisibility(R.id.zqs_question, View.VISIBLE);
        r.setViewVisibility(R.id.zqs_button, View.VISIBLE);
        if (v.mode == M_QUESTION) {
            r.setTextViewText(R.id.zqs_title, v.count.isEmpty() ? "Daily question" : "Daily question · " + v.count);
            r.setTextViewText(R.id.zqs_question, v.question);
            r.setTextViewText(R.id.zqs_button, "Show answers");
            r.setOnClickPendingIntent(R.id.zqs_button, broadcast(context, SMALL, ACTION_SHOW, 61, null, -1));
        } else if (v.mode == M_VERDICT) {
            // The colour is on the words, not the view: a view keeps its colour,
            // so the next question's title stayed green or red.
            SpannableString verdict = new SpannableString(v.right ? "✓ Correct!" : "✗ Not quite");
            verdict.setSpan(new ForegroundColorSpan(
                    context.getColor(v.right ? R.color.zed_quiz_right_line : R.color.zed_quiz_wrong_line)),
                    0, verdict.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            r.setTextViewText(R.id.zqs_title, verdict);
            r.setTextViewText(R.id.zqs_question, v.result.replaceFirst("^[✓✗] ", ""));
            r.setTextViewText(R.id.zqs_button, v.nextLabel);
            r.setOnClickPendingIntent(R.id.zqs_button, broadcast(context, SMALL, ACTION_NEXT, 62, null, -1));
        } else {
            r.setTextViewText(R.id.zqs_title, "Daily question");
            r.setTextViewText(R.id.zqs_question, v.question);
            r.setTextViewText(R.id.zqs_button, shortLabel(v.button));
            r.setOnClickPendingIntent(R.id.zqs_button, v.route == null
                    ? broadcast(context, SMALL, ACTION_RETRY, 63, null, -1)
                    : StudyWidgets.open(context, v.route, 52));
        }
        return r;
    }

    private static String shortLabel(String label) {
        if ("Open ZedExams".equals(label) || "Answer in ZedExams".equals(label)) return "Open";
        return label;
    }

    private static void drawOptions(Context context, RemoteViews r, int[] ids, Screen v, int kind, int requestBase) {
        int count = optionCount(v.current);
        String qid = v.current.optString("id");
        for (int i = 0; i < ids.length; i++) {
            if (i >= count) {
                r.setViewVisibility(ids[i], i % 2 == 1 && i - 1 < count ? View.INVISIBLE : View.GONE);
                continue;
            }
            r.setViewVisibility(ids[i], View.VISIBLE);
            r.setTextViewText(ids[i], LETTERS[i] + "  " + option(v.current, i));
            r.setInt(ids[i], "setBackgroundResource",
                    i == v.pending ? R.drawable.zed_quiz_opt_pick : R.drawable.zed_quiz_opt_idle);
            r.setOnClickPendingIntent(ids[i], broadcast(context, kind, ACTION_ANSWER, requestBase + i, qid, i));
        }
        // A two-answer question needs only the first row.
        if (kind == LARGE) r.setViewVisibility(R.id.zq_row1, count > 2 ? View.VISIBLE : View.GONE);
        else r.setViewVisibility(R.id.zqs_row1, count > 2 ? View.VISIBLE : View.GONE);
    }

    /**
     * A tap handled by the widget itself. The question id rides along so a tap
     * on an answer that has since been replaced on screen is ignored, and the
     * request code differs per button so each keeps its own extras.
     */
    private static PendingIntent broadcast(Context context, int kind, String action, int requestCode, String questionId, int index) {
        Class<?> provider = kind == SMALL ? QuizWidgetSmallProvider.class : QuizWidgetLargeProvider.class;
        Intent intent = new Intent(context, provider);
        intent.setAction(action);
        if (questionId != null) intent.putExtra(EXTRA_QUESTION, questionId);
        if (index >= 0) intent.putExtra(EXTRA_INDEX, index);
        return PendingIntent.getBroadcast(
                context, requestCode, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    // ── Helpers ──────────────────────────────────────────────────────────

    /** Today's date in Lusaka, the day Today's Quiz runs on. */
    static String today(long nowMs) {
        Calendar c = Calendar.getInstance(LUSAKA, Locale.US);
        c.setTimeInMillis(nowMs);
        return String.format(Locale.US, "%04d-%02d-%02d",
                c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH));
    }
}
