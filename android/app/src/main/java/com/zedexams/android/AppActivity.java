package com.zedexams.android;

/**
 * The app's one screen as Android knows it. Everything it does is in
 * MainActivity; this class exists for its name.
 *
 * The launcher icons are activity-aliases of it (FestiveIcon), and the everyday
 * one is called ".MainActivity", as the screen itself was up to 1.6.0, so the
 * icons already on home screens keep working. That alias is switched off while a
 * festive icon shows. So code that opens the app must name AppActivity.class,
 * which is always on, never MainActivity.class.
 */
public class AppActivity extends MainActivity {
    @Override
    public void onStart() {
        super.onStart();
        FestiveIcon.entered();
    }

    @Override
    public void onStop() {
        super.onStop();
        FestiveIcon.left(this, false);
    }

    @Override
    public void onDestroy() {
        boolean closed = isFinishing();
        super.onDestroy();
        if (closed) FestiveIcon.left(this, true);
    }
}
