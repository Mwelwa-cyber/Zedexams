package com.zedexams.android;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Bridge between the web app and the "Question of the day" widgets
 * ({@link QuizWidgets}).
 *
 *   status()                  { placed, hasKey, keyAgeDays, owner }
 *   setKey({ key, owner })    the widget key Home got from issueQuizWidgetKey,
 *                             and a tag for whose it is (a hash, not the uid)
 *   clear()                   forget everything (sign-out)
 *   refresh()                 fetch today's questions again (after an answer
 *                             given in the app, so the widget agrees)
 *
 * The JS side is src/utils/quizWidgetBridge.js; the name "ZedQuizWidget" must
 * match there (scripts/test-android-quiz-widget.mjs checks it).
 */
@CapacitorPlugin(name = "ZedQuizWidget")
public class QuizWidgetPlugin extends Plugin {

    private static final long DAY_MS = 24L * 60 * 60 * 1000;

    @PluginMethod
    public void status(PluginCall call) {
        JSObject result = new JSObject();
        result.put("placed", QuizWidgets.placed(getContext()));
        boolean hasKey = QuizWidgets.hasKey(getContext());
        result.put("hasKey", hasKey);
        long at = QuizWidgets.keyAt(getContext());
        result.put("keyAgeDays", hasKey && at > 0 ? (System.currentTimeMillis() - at) / DAY_MS : -1);
        result.put("owner", QuizWidgets.owner(getContext()));
        call.resolve(result);
    }

    @PluginMethod
    public void setKey(PluginCall call) {
        String key = call.getString("key");
        String owner = call.getString("owner", "");
        if (!QuizWidgets.isKey(key) || owner == null || owner.length() > 64) {
            call.reject("Not a widget key");
            return;
        }
        QuizWidgets.setKey(getContext(), key, owner);
        refreshInBackground();
        call.resolve();
    }

    @PluginMethod
    public void clear(PluginCall call) {
        QuizWidgets.clear(getContext());
        call.resolve();
    }

    @PluginMethod
    public void refresh(PluginCall call) {
        if (QuizWidgets.hasKey(getContext()) && QuizWidgets.placed(getContext())) {
            QuizWidgets.forgetQuiz(getContext());
            refreshInBackground();
        }
        call.resolve();
    }

    private void refreshInBackground() {
        final android.content.Context app = getContext().getApplicationContext();
        if (!QuizWidgets.placed(app)) return;
        new Thread(() -> {
            try {
                QuizWidgets.fetch(app);
            } catch (RuntimeException ignored) {
                // The next redraw tries again.
            }
        }, "zed-quiz-widget-refresh").start();
    }
}
