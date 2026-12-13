package com.zedexams.android;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.firebase.crashlytics.FirebaseCrashlytics;

/**
 * Writes one line to the Crashlytics log, which is sent ONLY with a crash or
 * ANR report — never on its own.
 *
 * WHY THIS EXISTS
 * ───────────────
 * A native crash report showed the stack and the phone but nothing about what
 * the learner was doing: the app is one Android activity hosting a WebView, so
 * every page of the app is the same native screen. The web layer now calls
 * {@code log} with the page path on each navigation (src/utils/crashPageLog.js),
 * so a report's "Logs" tab lists the pages visited before the crash.
 *
 * WHY NOT GOOGLE ANALYTICS BREADCRUMBS
 * ────────────────────────────────────
 * Analytics would record every session for every user, and the privacy policy
 * says product analytics stays off until a user opts in. It would also only see
 * this one activity, not the app's pages. A Crashlytics log line leaves the
 * phone only inside a crash report, which the policy already covers.
 *
 * NEVER THROWS
 * ────────────
 * Without google-services.json (a developer build) Firebase is not initialised
 * and {@code FirebaseCrashlytics.getInstance()} throws. Logging is a diagnostic
 * extra, so every failure resolves quietly.
 */
@CapacitorPlugin(name = "ZedCrashLog")
public class CrashLogPlugin extends Plugin {

    // Crashlytics keeps the last 64 KB of log lines per session; a path is
    // short, but cap it so a malformed caller cannot crowd the log.
    private static final int MAX_MESSAGE_LENGTH = 200;

    @PluginMethod
    public void log(PluginCall call) {
        String message = call.getString("message", "");
        if (message != null && !message.isEmpty()) {
            if (message.length() > MAX_MESSAGE_LENGTH) {
                message = message.substring(0, MAX_MESSAGE_LENGTH);
            }
            try {
                FirebaseCrashlytics.getInstance().log(message);
            } catch (Exception ignored) {
                // Firebase not initialised in this build — nothing to log to.
            }
        }
        call.resolve();
    }
}
