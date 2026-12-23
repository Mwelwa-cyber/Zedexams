package com.zedexams.android;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;

/**
 * Shared receiver for the two "Question of the day" widgets. Taps on the
 * widget come back here as broadcasts (QuizWidgets.ACTION_*); the network
 * work runs on a background thread inside goAsync(), so the system keeps the
 * receiver alive until the answer is marked and the widget redrawn.
 */
abstract class QuizWidgetProvider extends AppWidgetProvider {

    abstract int kind();

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        if (appWidgetIds == null || appWidgetIds.length == 0) return;
        for (int id : appWidgetIds) manager.updateAppWidget(id, QuizWidgets.build(context, manager, kind(), id));
        // A new day, or a key handed over while the app was open: fetch today's questions.
        if (QuizWidgets.needsFetch(context, System.currentTimeMillis())) {
            inBackground(() -> QuizWidgets.fetch(context.getApplicationContext()));
        }
    }

    /** Resized: what fits on it has changed. */
    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int appWidgetId, Bundle newOptions) {
        manager.updateAppWidget(appWidgetId, QuizWidgets.build(context, manager, kind(), appWidgetId));
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent == null ? null : intent.getAction();
        final Context app = context.getApplicationContext();
        if (QuizWidgets.ACTION_ANSWER.equals(action)) {
            final String questionId = intent.getStringExtra(QuizWidgets.EXTRA_QUESTION);
            final int index = intent.getIntExtra(QuizWidgets.EXTRA_INDEX, -1);
            if (questionId == null || index < 0) return;
            inBackground(() -> QuizWidgets.answer(app, questionId, index));
        } else if (QuizWidgets.ACTION_SHOW.equals(action)) {
            QuizWidgets.showAnswers(app);
        } else if (QuizWidgets.ACTION_NEXT.equals(action)) {
            QuizWidgets.next(app);
        } else if (QuizWidgets.ACTION_RETRY.equals(action)) {
            inBackground(() -> QuizWidgets.retry(app));
        } else {
            super.onReceive(context, intent);
        }
    }

    private void inBackground(Runnable work) {
        final PendingResult pending = goAsync();
        new Thread(() -> {
            try {
                work.run();
            } catch (RuntimeException ignored) {
                // A widget must never crash the app; the next redraw tries again.
            } finally {
                pending.finish();
            }
        }, "zed-quiz-widget").start();
    }
}
