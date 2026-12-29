package com.zedexams.android;

import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.View;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.core.content.ContextCompat;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.splashscreen.SplashScreenViewProvider;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {
    // Keep the AndroidX splash on screen until the WebView paints the app's
    // first frame. Without this, installSplashScreen() dismisses the splash as
    // soon as the activity window is ready — which is the blank navy
    // windowBackground (@color/zed_splash_bg) — and the user then stares at an
    // empty navy screen for the several seconds the WebView takes to cold-start
    // and paint index.html (the "splash shows for some seconds, then opens"
    // report). Holding the branded splash (ZedExams launcher icon on navy) over
    // that gap makes the wait feel intentional and hands off straight to the
    // in-page animated splash (#zx-splash in index.html, un-hidden by
    // /zx-splash.js before the WebView's first paint).
    private volatile boolean keepSplashOnScreen = true;

    // Safety backstop: never trap the user behind the splash if onPageLoaded()
    // never fires (e.g. a WebView load failure). Matches the boot-skeleton's own
    // slow-network expectations without being long enough to feel stuck.
    private static final long SPLASH_TIMEOUT_MS = 5000;

    // How long the phone's opening screen waits for the page to start its animation.
    // public/zx-splash.js ignores the word when it comes later than this.
    private static final long UNCOVER_WAIT_MS = 100;

    // The extra Firebase puts on the intent of a tapped notification.
    private static final String EXTRA_PUSH = "google.message_id";

    // When the page's own process was last lost (elapsedRealtime), for as long
    // as this process lives. Twice within this time closes the app instead of
    // starting it again and again.
    private static final long RESTART_AGAIN_AFTER_MS = 60_000;
    private static long pageLostAt = 0;
    private static boolean pageCrashed = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Register app-local Capacitor plugins BEFORE super.onCreate() so the
        // Bridge picks them up when it initialises. Exposes the reCAPTCHA
        // Enterprise token minter to the WebView (see RecaptchaPlugin) and the
        // public-Downloads writer that makes "Download" save a file instead of
        // opening a share sheet (see DownloadsPlugin), and the crash-report page
        // log (see CrashLogPlugin), and the phone's own ringing study
        // reminders for My timetable (see StudyRemindersPlugin).
        registerPlugin(RecaptchaPlugin.class);
        registerPlugin(DownloadsPlugin.class);
        registerPlugin(CrashLogPlugin.class);
        registerPlugin(StudyRemindersPlugin.class);
        // Home screen widgets: Home's snapshot in, widget taps out
        // (see StudyWidgetPlugin / StudyWidgets).
        registerPlugin(StudyWidgetPlugin.class);
        // "Question of the day" widgets: Home hands them their key
        // (see QuizWidgetPlugin / QuizWidgets).
        registerPlugin(QuizWidgetPlugin.class);
        // How this start came about, for the last page (see AppLaunchPlugin).
        registerPlugin(AppLaunchPlugin.class);

        SplashScreen splashScreen = SplashScreen.installSplashScreen(this);
        splashScreen.setKeepOnScreenCondition(() -> keepSplashOnScreen);
        // Gone at once, not in Android's own half second: the page's opening
        // screen is behind it, on the same navy.
        splashScreen.setOnExitAnimationListener(this::uncoverPage);

        // Enable native edge-to-edge so the WebView draws under fully
        // transparent system bars. @capacitor-community/safe-area then bridges
        // the real bar insets into CSS env(safe-area-inset-*) so content stays
        // clear of the status/navigation bars (Android WebView doesn't report
        // them otherwise).
        EdgeToEdge.enable(this);
        // Reopened from Recents, or restored after Android closed the app:
        // the system hands back the intent the app was first launched with, so
        // an old widget, reminder, notification or link tap would be followed again.
        // Drop it before the plugins read it (StudyWidgetPlugin /
        // StudyRemindersPlugin.load, FirebaseMessagingPlugin.handleOnNewIntent).
        Intent launch = getIntent();
        if (launch != null && (savedInstanceState != null
                || (launch.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0)) {
            launch.removeExtra(StudyWidgets.EXTRA_ROUTE);
            launch.removeExtra(StudyReminderScheduler.EXTRA_PATH);
            launch.removeExtra(EXTRA_PUSH);
            launch.setData(null); // a zedexams.com link (SiteLinkListener.jsx)
        }
        boolean byTap = launch != null
                && (launch.hasExtra(StudyWidgets.EXTRA_ROUTE)
                    || launch.hasExtra(StudyReminderScheduler.EXTRA_PATH)
                    || launch.hasExtra(EXTRA_PUSH)
                    || launch.getData() != null);
        // The opening animation plays on every start. Only the first time the
        // app is opened after installing does it have its sound and play to its
        // end, and never in front of a page somebody tapped for (owner, 24 Dec
        // 2026: it held people about 3 seconds every time). Every other start
        // leaves as soon as the page is ready.
        // OpeningSound itself stays quiet on silent/vibrate/Do Not Disturb/zero
        // media volume, and works off the main thread.
        boolean fullOpening = isFirstOpening() && savedInstanceState == null && !byTap;
        AppLaunchPlugin.opening(fullOpening);
        if (fullOpening) {
            OpeningSound.play(this);
        }
        // Not after a crash of the page: the page that broke it must not open by itself.
        AppLaunchPlugin.started(!pageCrashed && !byTap);
        pageCrashed = false;
        super.onCreate(savedInstanceState);

        // The page says when its own opening screen is drawn, and that lifts this
        // one (AppLaunchPlugin.Opening.drawn). What follows is for a page that
        // never says so: dismiss as soon as the WebView reports the page has
        // finished loading (index.html parsed + boot skeleton painted). This
        // fires on WebViewClient.onPageFinished — after the client-side SPA has
        // its first real frame, not on later in-app route changes.
        //
        // Null-guard: getBridge() returns null when Bridge.init() failed silently
        // (e.g. a plugin's load() threw a Throwable that Capacitor swallowed).
        // In that case the splash falls back to the 5 s SPLASH_TIMEOUT_MS backstop
        // already registered below — still a visible app, just without the
        // WebView-paint trigger. Without this guard the NPE would itself crash the
        // app on launch, masking the underlying plugin-init failure.
        com.getcapacitor.Bridge bridgeRef = getBridge();
        if (bridgeRef != null) {
            // Until its first picture is ready the page's window is one colour:
            // navy, not a white flash between the two opening screens.
            bridgeRef.getWebView().setBackgroundColor(ContextCompat.getColor(this, R.color.zed_splash_bg));
            bridgeRef.addWebViewListener(new WebViewListener() {
                @Override
                public void onPageLoaded(WebView webView) {
                    dismissSplash();
                }

                @Override
                public void onReceivedError(WebView webView) {
                    // A load error would otherwise hold the splash until the
                    // timeout; drop it now so the WebView's own error state shows.
                    dismissSplash();
                }

                @Override
                public boolean onRenderProcessGone(WebView webView, RenderProcessGoneDetail detail) {
                    return startPageAgain(detail);
                }
            });
        } else {
            android.util.Log.e("ZedExams",
                "Bridge is null after super.onCreate() — a plugin may have failed to load. " +
                "Splash will dismiss after SPLASH_TIMEOUT_MS. Check logcat for NoClassDefFoundError.");
        }

        new Handler(Looper.getMainLooper()).postDelayed(this::dismissSplash, SPLASH_TIMEOUT_MS);
    }

    /**
     * Takes the phone's opening screen away. The page is told first, so that its
     * animation starts when it can be seen; a page too busy to answer is not
     * waited for.
     */
    private void uncoverPage(SplashScreenViewProvider phoneSplash) {
        boolean[] gone = {false};
        Runnable takeAway = () -> {
            if (gone[0]) {
                return;
            }
            gone[0] = true;
            // remove() puts the bar icons back to the theme's colour, and by now
            // the page may have chosen its own (statusBarManager.js).
            WindowInsetsControllerCompat bars =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            boolean darkStatus = bars.isAppearanceLightStatusBars();
            boolean darkNavigation = bars.isAppearanceLightNavigationBars();
            phoneSplash.remove();
            bars.setAppearanceLightStatusBars(darkStatus);
            bars.setAppearanceLightNavigationBars(darkNavigation);
        };
        if (getBridge() == null) {
            takeAway.run();
            return;
        }
        WebView page = getBridge().getWebView();
        page.evaluateJavascript(
            "window.ZedSplash && window.ZedSplash.uncover(" + System.currentTimeMillis() + ")",
            done -> page.postOnAnimation(takeAway));
        page.postDelayed(takeAway, UNCOVER_WAIT_MS);
    }

    /**
     * Android stopped the process that draws the page, usually to save memory.
     * Unanswered, that closes the whole app without a word, so build the screen
     * again; LastPage.jsx then opens the page the person was on.
     *
     * @return false when it happens again so soon that starting over is no help:
     *         Android then closes the app, as before.
     */
    private boolean startPageAgain(RenderProcessGoneDetail detail) {
        long now = SystemClock.elapsedRealtime();
        boolean again = pageLostAt != 0 && now - pageLostAt < RESTART_AGAIN_AFTER_MS;
        pageLostAt = now;
        if (again || isFinishing()) {
            return false;
        }
        // Capacitor calls this only on Android 8 and later, where didCrash() exists.
        pageCrashed = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && detail.didCrash();
        recreate();
        return true;
    }

    /**
     * True once: the first time the app is opened after it was installed. An app
     * that was updated from a version without this note was opened before.
     */
    private boolean isFirstOpening() {
        SharedPreferences kept = getSharedPreferences("zed_opening", MODE_PRIVATE);
        if (kept.getBoolean("opened", false)) {
            return false;
        }
        kept.edit().putBoolean("opened", true).apply();
        try {
            PackageInfo app = getPackageManager().getPackageInfo(getPackageName(), 0);
            return app.firstInstallTime == app.lastUpdateTime;
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }

    /** Also called by AppLaunchPlugin, on the main thread. */
    void dismissSplash() {
        if (!keepSplashOnScreen) {
            return;
        }
        keepSplashOnScreen = false;
        // The splash's keep-on-screen condition is re-checked on the content
        // view's next pre-draw pass; nudge one so the splash lifts promptly even
        // if the WebView happens to be idle at this instant.
        View content = findViewById(android.R.id.content);
        if (content != null) {
            content.invalidate();
        }
    }
}
