package com.zedexams.android;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Tells the page how the app was started, so it knows whether it may open the
 * last page again (src/app/LastPage.jsx). A widget, a study reminder, a
 * notification or a link asks for its own page, and that page wins.
 *
 * It also tells the opening screen (public/zx-splash.js) whether to play its
 * animation to the end. That is asked before the page is drawn, and a plugin call
 * answers only later, so it goes through window.ZedOpening, which answers at once.
 *
 * And it opens a page of our website in the browser (src/utils/openInBrowser.js).
 */
@CapacitorPlugin(name = "ZedAppLaunch")
public class AppLaunchPlugin extends Plugin {

    /** Set by MainActivity on every start, used up by the first question. */
    private static volatile boolean plain = false;

    static void started(boolean byItself) {
        plain = byItself;
    }

    /** Set by MainActivity on every start, used up by the first page. */
    private static volatile boolean full = false;

    static void opening(boolean wholeAnimation) {
        full = wholeAnimation;
    }

    /** Capacitor loads the plugins before the page, so the page always finds it. */
    @Override
    public void load() {
        getBridge().getWebView().addJavascriptInterface(new Opening(), "ZedOpening");
    }

    /** What the page's opening screen can ask and say. The page calls it off the main thread. */
    public final class Opening {

        /** True for the first page of the app's first start after installing. */
        @JavascriptInterface
        public boolean takeFull() {
            boolean answer = full;
            full = false;
            return answer;
        }

        /** The opening screen is on the page: once it is drawn, the phone's own one lifts. */
        @JavascriptInterface
        public void drawn() {
            WebView page = getBridge().getWebView();
            page.post(() -> page.postVisualStateCallback(0, new WebView.VisualStateCallback() {
                @Override
                public void onComplete(long requestId) {
                    if (getActivity() instanceof MainActivity) {
                        ((MainActivity) getActivity()).dismissSplash();
                    }
                }
            }));
        }
    }

    /** Resolves {plain}: true once per start from the icon or the recent-apps list. */
    @PluginMethod
    public void takeLaunch(PluginCall call) {
        JSObject result = new JSObject();
        result.put("plain", plain);
        plain = false;
        call.resolve(result);
    }

    private static final String SITE = "https://zedexams.com/";

    /**
     * Opens {url}, a zedexams.com page, in the phone's browser. Asked for the
     * plain way, the phone hands our own address straight back to this app. The
     * selector asks for whatever opens any web address, and that is a browser.
     */
    @PluginMethod
    public void openInBrowser(PluginCall call) {
        String url = call.getString("url");
        if (url == null || !url.startsWith(SITE)) {
            call.reject("Not a ZedExams page");
            return;
        }
        Intent anyWebPage = new Intent(Intent.ACTION_VIEW, Uri.fromParts("http", "", null));
        anyWebPage.addCategory(Intent.CATEGORY_BROWSABLE);
        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
        open.addCategory(Intent.CATEGORY_BROWSABLE);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        open.setSelector(anyWebPage);
        try {
            getContext().startActivity(open);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No browser on this phone");
        }
    }
}
