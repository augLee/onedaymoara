package kr.haru.moawidgets;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.*;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.time.LocalDate;

public final class Setup extends Activity {
    private WebView web;
    private View loading;
    private Button retry;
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
        origin = getString(R.string.origin);
        getSharedPreferences("account",MODE_PRIVATE).edit().clear().apply();
        try {
            setContentView(R.layout.setup);
            web = findViewById(R.id.web);
            loading = findViewById(R.id.loading);
            retry = findViewById(R.id.retry);
            configure();
        } catch (RuntimeException | LinkageError error) {
            // 시스템 WebView가 없거나 업데이트 중이거나 앱과 맞지 않으면 여기서 실패한다. 종료하지 않고 안내한다.
            if (web != null) {
                try { web.destroy(); } catch (RuntimeException | LinkageError ignored) {}
                web = null;
            }
            webViewUnavailable();
        }
    }

    private void configure() {
        WebSettings settings = web.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setDomStorageEnabled(true);
        settings.setJavaScriptEnabled(true);
        settings.setUserAgentString(settings.getUserAgentString() + " HaruMoaAndroid/2");
        CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
        lastSession = currentSession(null);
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

            // WebView 렌더러가 죽었을 때 true를 돌려주지 않으면 Android가 앱 프로세스까지 종료한다.
            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                if (view == web) rendererGone();
                return true;
            }

            @Override public void onPageFinished(WebView view, String url) {
                loading.setVisibility(View.GONE);
                if (failed || !allowed(Uri.parse(url))) return;
                view.setVisibility(View.VISIBLE);
                String token = currentSession(lastSession);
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

    // 쿠키 저장소를 읽지 못하면 로그아웃으로 오인하지 않도록 이전 값을 유지한다.
    private String currentSession(String fallback) {
        try { return Session.read(this); }
        catch (Session.Unavailable error) { return fallback; }
    }

    private void unavailable() {
        failed = true;
        web.setVisibility(View.GONE);
        loading.setVisibility(View.GONE);
        retry.setText("연결 실패 · 다시 시도");
        retry.setVisibility(View.VISIBLE);
    }

    private void rendererGone() {
        failed = true;
        ViewGroup parent = (ViewGroup) web.getParent();
        if (parent != null) parent.removeView(web);
        try { web.destroy(); } catch (RuntimeException ignored) {}
        web = null;
        loading.setVisibility(View.GONE);
        retry.setText("화면 오류 · 다시 열기");
        retry.setOnClickListener(v -> recreate());
        retry.setVisibility(View.VISIBLE);
    }

    private void webViewUnavailable() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(0xffffffff);
        int pad = Math.round(24 * getResources().getDisplayMetrics().density);
        box.setPadding(pad,pad,pad,pad);
        box.setFitsSystemWindows(true);

        TextView text = new TextView(this);
        text.setText("시스템 WebView를 불러오지 못했습니다.\n\n설정 > 애플리케이션에서 ‘Android System WebView’를 "
            + "업데이트하거나, 최근 업데이트를 제거한 뒤 다시 열어 주세요.");
        text.setTextColor(0xff20283b);
        text.setTextSize(16);
        text.setGravity(Gravity.CENTER);
        box.addView(text);

        box.addView(action("WebView 업데이트",v -> open(
            Uri.parse("market://details?id=com.google.android.webview"),
            Uri.parse("https://play.google.com/store/apps/details?id=com.google.android.webview"))));
        box.addView(action("다시 열기",v -> recreate()));
        box.addView(action("브라우저에서 열기 (위젯 로그인은 연결되지 않음)",
            v -> open(Uri.parse(destination(origin,getIntent())),null)));
        setContentView(box);
    }

    private Button action(String label, View.OnClickListener listener) {
        Button button = new Button(this);
        button.setText(label);
        button.setAllCaps(false);
        button.setOnClickListener(listener);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.WRAP_CONTENT);
        params.topMargin = Math.round(12 * getResources().getDisplayMetrics().density);
        button.setLayoutParams(params);
        return button;
    }

    private void open(Uri uri, Uri fallback) {
        try { startActivity(new Intent(Intent.ACTION_VIEW,uri)); }
        catch (ActivityNotFoundException error) {
            if (fallback != null) open(fallback,null);
        }
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (web != null && !Intent.ACTION_MAIN.equals(intent.getAction())) web.loadUrl(destination(origin,intent));
    }

    private void sync() {
        try { CookieManager.getInstance().flush(); }
        catch (RuntimeException | LinkageError ignored) {}
        SyncJob.schedule(this);
    }

    @Override protected void onPause() {
        super.onPause();
        if (web != null) sync();
    }

    @Override public void onBackPressed() {
        if (web != null && !failed && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override protected void onDestroy() {
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
