package com.zedexams.android;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;

/** The small ZedExams home screen widget. Drawing lives in {@link StudyWidgets}. */
public class StudyWidgetSmallProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        if (appWidgetIds == null || appWidgetIds.length == 0) return;
        android.widget.RemoteViews views = StudyWidgets.build(context, StudyWidgets.SMALL);
        for (int id : appWidgetIds) manager.updateAppWidget(id, views);
    }
}
