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
            return new JSONObject(body(c)).getJSONArray(calendar ? "events" : "tasks");
        } finally { c.disconnect(); }
    }

    // 웹의 할 일 변경(updateTask)과 같은 요청: 받은 할 일 전체를 version과 함께 PUT한다.
    // 서버의 출처·JSON 검사(invalidRequest)와 version 충돌 검사(409)를 그대로 거친다.
    JSONObject update(String token, JSONObject task) throws Exception {
        HttpURLConnection c = connect("/api/records", token);
        try {
            c.setRequestMethod("PUT");
            c.setRequestProperty("Origin", origin);
            c.setRequestProperty("Content-Type", "application/json");
            c.setDoOutput(true);
            try (OutputStream out = c.getOutputStream()) {
                out.write(task.toString().getBytes(StandardCharsets.UTF_8));
            }
            if (c.getResponseCode() != 200) throw new Failure(c.getResponseCode());
            return new JSONObject(body(c));
        } finally { c.disconnect(); }
    }

    private static String body(HttpURLConnection c) throws IOException {
        try (Reader in = new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8)) {
            StringBuilder data = new StringBuilder();
            char[] buf = new char[8192];
            int n;
            while ((n = in.read(buf)) != -1) {
                if (data.length() + n > 8000000) throw new IOException("응답 크기 초과");
                data.append(buf, 0, n);
            }
            return data.toString();
        }
    }
}
