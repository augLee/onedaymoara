package kr.haru.moawidgets;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.webkit.*;
import java.time.LocalDate;

public final class Setup extends Activity {
    private WebView web;
    private View loading, retry;
    private String origin;
    private String lastSession;
    private boolean failed;

    // 외부 인텐트의 URL은 로드하지 않고 허용된 화면과 날짜로 주소를 다시 만든다.
    static String destination(String origin, Intent intent) {
        if ("haru.tasks".equals(intent.getAction())) return Agenda.link(origin,false);
        if ("haru.calendar".equals(intent.getAction())) {
            String date = intent.getStringExtra("date");
            if (date != null && date.matches("[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}")) {
                try { return Agenda.link(origin,true) + "&date=" + LocalDate.parse(date); }
                catch (java.time.DateTimeException ignored) {}
            }
        }
        return origin + "/";
    }

    private boolean allowed(Uri uri) {
        return "https".equals(uri.getScheme()) && Uri.parse(origin).getEncodedAuthority().equals(uri.getEncodedAuthority());
    }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        setContentView(R.layout.setup);
        origin = getString(R.string.origin);
        web = findViewById(R.id.web);
        loading = findViewById(R.id.loading);
        retry = findViewById(R.id.retry);
        getSharedPreferences("account",MODE_PRIVATE).edit().clear().apply();
        WebSettings settings = web.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setDomStorageEnabled(true);
        settings.setJavaScriptEnabled(true);
        settings.setUserAgentString(settings.getUserAgentString() + " HaruMoaAndroid/2");
        CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
        lastSession = Session.read(this);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !allowed(request.getUrl());
            }

            @Override public void onPageStarted(WebView view, String url, Bitmap favicon) {
                failed = false;
                retry.setVisibility(View.GONE);
                loading.setVisibility(View.VISIBLE);
            }

            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) unavailable();
            }

            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse error) {
                if (request.isForMainFrame()) unavailable();
            }

            @Override public void onPageFinished(WebView view, String url) {
                loading.setVisibility(View.GONE);
                if (failed || !allowed(Uri.parse(url))) return;
                view.setVisibility(View.VISIBLE);
                String token = Session.read(Setup.this);
                if (!java.util.Objects.equals(token,lastSession)) {
                    view.clearHistory();
                    if (token == null) Widgets.signedOut(Setup.this);
                    lastSession = token;
                }
                sync();
            }
        });
        retry.setOnClickListener(v -> web.loadUrl(destination(origin,getIntent())));
        web.loadUrl(destination(origin,getIntent()));
    }

    private void unavailable() {
        failed = true;
        web.setVisibility(View.GONE);
        loading.setVisibility(View.GONE);
        retry.setVisibility(View.VISIBLE);
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (!Intent.ACTION_MAIN.equals(intent.getAction())) web.loadUrl(destination(origin,intent));
    }

    private void sync() {
        CookieManager.getInstance().flush();
        SyncJob.schedule(this);
    }

    @Override protected void onPause() {
        super.onPause();
        sync();
    }

    @Override public void onBackPressed() {
        if (!failed && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }
}
