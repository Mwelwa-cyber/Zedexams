package com.zedexams.android;

/** The small "Question of the day" widget. Drawing lives in {@link QuizWidgets}. */
public class QuizWidgetSmallProvider extends QuizWidgetProvider {
    @Override
    int kind() {
        return QuizWidgets.SMALL;
    }
}
