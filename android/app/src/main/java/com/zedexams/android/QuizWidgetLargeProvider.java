package com.zedexams.android;

/** The large "Question of the day" widget. Drawing lives in {@link QuizWidgets}. */
public class QuizWidgetLargeProvider extends QuizWidgetProvider {
    @Override
    int kind() {
        return QuizWidgets.LARGE;
    }
}
