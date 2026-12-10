package com.rivoagent.v4;

import android.app.Activity;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceError;

public final class MainActivity extends Activity {
    private WebView splash;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().getDecorView();
        int background = Color.rgb(240, 244, 247);
        getWindow().setStatusBarColor(background);
        getWindow().setNavigationBarColor(background);
        if (Build.VERSION.SDK_INT >= 29) {
            getWindow().setNavigationBarContrastEnforced(false);
            getWindow().setStatusBarContrastEnforced(false);
        }
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            getWindow().getInsetsController().setSystemBarsAppearance(
                WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                    | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS,
                WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                    | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS);
        } else {
            int flags = View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= 26) {
                flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            } else {
                getWindow().setNavigationBarColor(Color.BLACK);
            }
            getWindow().getDecorView().setSystemUiVisibility(flags);
        }
        if (Build.VERSION.SDK_INT >= 31) {
            getSplashScreen().setOnExitAnimationListener(provider -> provider.remove());
        }
        splash = new WebView(this);
        splash.setBackgroundColor(background);
        splash.getSettings().setJavaScriptEnabled(true);
        splash.getSettings().setAllowContentAccess(false);
        splash.getSettings().setBlockNetworkLoads(!BuildConfig.DEBUG);
        splash.setWebViewClient(new WebViewClient() {
            @Override
            public void onReceivedError(WebView view, WebResourceRequest request,
                    WebResourceError error) {
                if (BuildConfig.DEBUG && request.isForMainFrame()) {
                    view.loadData("<html><body style='background:#f0f4f7;font-family:sans-serif;"
                        + "padding:32px'>Run npm start in rivoagent-v4 to connect.</body></html>",
                        "text/html", "UTF-8");
                }
            }
        });
        splash.setOverScrollMode(View.OVER_SCROLL_NEVER);
        splash.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets bars = insets.getInsets(
                    WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            } else {
                view.setPadding(insets.getSystemWindowInsetLeft(),
                    insets.getSystemWindowInsetTop(), insets.getSystemWindowInsetRight(),
                    insets.getSystemWindowInsetBottom());
            }
            return insets;
        });
        setContentView(splash);
        splash.loadUrl(BuildConfig.DEBUG
            ? "http://127.0.0.1:8081/index.html"
            : "file:///android_asset/index.html");
        splash.requestApplyInsets();
    }

    @Override
    protected void onDestroy() {
        splash.destroy();
        super.onDestroy();
    }
}
