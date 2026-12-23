package kr.haru.moawidgets;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import org.json.*;

final class Api {
    private final String origin;
    Api(String origin) { this.origin = origin; }

    static final class Failure extends IOException {
        final int status;
        Failure(int status) { super("HTTP " + status); this.status = status; }
    }

    HttpURLConnection connect(String path, String token) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(origin + path).openConnection();
        c.setConnectTimeout(8000);
        c.setReadTimeout(10000);
        c.setUseCaches(false);
        c.setInstanceFollowRedirects(false);
        if (token != null) c.setRequestProperty("Cookie", "haru_session=" + token);
        return c;
    }

    JSONArray records(String token, LocalDate day, boolean calendar) throws Exception {
        String view = calendar ? "calendar" : "tasks";
        HttpURLConnection c = connect("/api/records?scope=all&view=" + view + "&date=" + day, token);
        try {
            if (c.getResponseCode() != 200) throw new Failure(c.getResponseCode());
            try (Reader in = new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8)) {
                StringBuilder data = new StringBuilder();
                char[] buf = new char[8192];
                int n;
                while ((n = in.read(buf)) != -1) {
                    if (data.length() + n > 8000000) throw new IOException("응답 크기 초과");
                    data.append(buf, 0, n);
                }
                return new JSONObject(data.toString()).getJSONArray(calendar ? "events" : "tasks");
            }
        } finally { c.disconnect(); }
    }
}
