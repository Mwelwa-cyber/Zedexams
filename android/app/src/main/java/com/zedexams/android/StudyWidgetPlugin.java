package com.zedexams.android;

import android.content.Intent;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Bridge between the web app and the home screen widgets ({@link StudyWidgets}).
 *
 *   save({ data })      store Home's snapshot (JSON text) and redraw the widgets
 *   clear()             forget it (sign-out): the widgets show "Open ZedExams to see your plan"
 *   takeLaunchRoute()   the in-app path a widget tap launched the app with, once
 *   "widgetOpen" event  { route } when a widget tap brings the running app forward
 *
 * The JS side is src/utils/studyWidgetBridge.js; the name "ZedStudyWidget" must
 * match there (scripts/test-android-study-widget.mjs checks it, since no
 * required CI job compiles the Android project).
 */
@CapacitorPlugin(name = "ZedStudyWidget")
public class StudyWidgetPlugin extends Plugin {

    /** Home's snapshot is a few KB; anything far larger is not one. */
    private static final int MAX_SNAPSHOT_LENGTH = 32000;

    private String pendingRoute;

    @Override
    public void load() {
        if (getActivity() != null) pendingRoute = takeRoute(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        String route = takeRoute(intent);
        if (route == null) return;
        pendingRoute = null;
        JSObject data = new JSObject();
        data.put("route", route);
        notifyListeners("widgetOpen", data, true);
    }

    @PluginMethod
    public void save(PluginCall call) {
        String data = call.getString("data");
        if (data == null || data.isEmpty() || data.length() > MAX_SNAPSHOT_LENGTH) {
            call.reject("No widget snapshot");
            return;
        }
        StudyWidgets.save(getContext(), data);
        call.resolve();
    }

    @PluginMethod
    public void clear(PluginCall call) {
        StudyWidgets.clear(getContext());
        call.resolve();
    }

    @PluginMethod
    public void takeLaunchRoute(PluginCall call) {
        JSObject result = new JSObject();
        result.put("route", pendingRoute);
        pendingRoute = null;
        call.resolve(result);
    }

    /** The route a widget tap put on this intent, consumed so a restart does not repeat it. */
    private static String takeRoute(Intent intent) {
        if (intent == null || !StudyWidgets.ACTION_OPEN.equals(intent.getAction())) return null;
        String route = intent.getStringExtra(StudyWidgets.EXTRA_ROUTE);
        intent.removeExtra(StudyWidgets.EXTRA_ROUTE);
        intent.setAction(Intent.ACTION_MAIN);
        return route == null ? null : StudyWidgets.safeRoute(route);
    }
}
