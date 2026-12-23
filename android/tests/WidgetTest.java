package kr.haru.moawidgets;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.Arrays;
import org.json.*;

public class WidgetTest {
    static String session(Api api, String token, String name, String password) throws Exception {
        JSONObject data = new JSONObject();
        if (token == null) data.put("remember",true).put("action","login").put("name",name).put("password",password);
        else data.put("action","logout");
        HttpURLConnection c = api.connect("/api/session", token);
        try {
            c.setRequestMethod("POST");
            c.setRequestProperty("Origin", c.getURL().getProtocol() + "://" + c.getURL().getAuthority());
            c.setRequestProperty("Content-Type","application/json");
            c.setDoOutput(true);
            try (OutputStream out = c.getOutputStream()) {
                out.write(data.toString().getBytes(StandardCharsets.UTF_8));
            }
            if (c.getResponseCode() != 204) throw new Api.Failure(c.getResponseCode());
            if (token != null) return null;
            String header = c.getHeaderField("Set-Cookie");
            if (header != null) for (HttpCookie cookie : HttpCookie.parse(header)) {
                if ("haru_session".equals(cookie.getName()) && cookie.getValue().matches("r_[0-9a-f]{64}"))
                    return cookie.getValue();
            }
            throw new IOException("세션을 확인할 수 없습니다.");
        } finally { c.disconnect(); }
    }

    public static void main(String[] args) throws Exception {
        String origin = args[0];
        Api api = new Api(origin);
        String token = session(api, null,"위젯테스트","temporary-login");
        LocalDate day = LocalDate.parse("2026-08-01");
        assert Agenda.link(origin,true).equals(origin + "/?view=calendar&scope=all");
        assert Agenda.link(origin,false).equals(origin + "/?view=tasks");
        JSONArray tasks = api.records(token,day,false);
        assert tasks.length() == 6;
        assert Agenda.todayTasks(tasks,day).equals(Arrays.asList("마감", "오늘", "지연")) : Agenda.todayTasks(tasks,day);
        JSONArray events = api.records(token,day,true);
        Agenda month = new Agenda(day,day,events,2);
        assert month.weeks == 6 && month.offset == 6;
        assert month.bars.stream().anyMatch(b -> b.title.equals("여행") && b.first == 6 && b.last == 6);
        assert month.bars.stream().anyMatch(b -> b.title.equals("여행") && b.first == 7 && b.last == 8 && b.color == 1);
        assert month.extra[6] == 1;
        assert month.bars.stream().anyMatch(b -> b.title.equals("자정") && b.first == 10 && b.last == 10);
        assert month.bars.stream().filter(b -> b.title.equals("반복")).count() == 4;
        assert new Agenda(LocalDate.parse("2026-02-01"),day,new JSONArray(),2).weeks == 4;
        session(api, token,null,null);
        try {
            api.records(token,day,true);
            throw new AssertionError("Logged out session accepted");
        } catch (Api.Failure e) { assert e.status == 401; }
        System.out.println("Widget session, calendar, tasks, links and logout passed");
    }
}
