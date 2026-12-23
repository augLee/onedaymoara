package kr.haru.moawidgets;

import android.content.Context;
import android.webkit.CookieManager;

final class Session {
    // 앱의 HTTPS WebView 쿠키 저장소 하나만 쓴다. 비밀번호나 쿠키 사본을 따로 저장하지 않는다.
    static String read(Context context) {
        String cookies;
        try {
            cookies = CookieManager.getInstance().getCookie(context.getString(R.string.origin) + "/");
        } catch (RuntimeException ignored) {
            return null;
        }
        if (cookies == null) return null;
        for (String item : cookies.split(";")) {
            String pair = item.trim();
            if (pair.matches("haru_session=(r_)?[0-9a-f]{64}")) return pair.substring("haru_session=".length());
        }
        return null;
    }
}
