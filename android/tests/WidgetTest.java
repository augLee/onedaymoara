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

        // 위젯 완료 체크: 웹과 같은 PUT으로 저장하고, 예전 version은 409로 거부된다.
        JSONObject today = null, late = null;
        for (JSONObject task : Agenda.todayItems(tasks,day)) {
            if (task.getString("title").equals("오늘")) today = task;
            if (task.getString("title").equals("지연")) late = task;
        }
        JSONObject saved = api.update(token,new JSONObject(today.toString()).put("completed",true));
        assert !saved.getString("version").equals(today.getString("version"));
        assert Agenda.todayTasks(api.records(token,day,false),day).equals(Arrays.asList("마감","지연"));
        assert Agenda.doneToday(api.records(token,day,false),new java.util.HashSet<>(Arrays.asList(today.getString("id")))).size() == 1;
        try {
            api.update(token,new JSONObject(today.toString()).put("completed",false));
            throw new AssertionError("Stale version accepted");
        } catch (Api.Failure e) { assert e.status == 409 : e.status; }
        api.update(token,new JSONObject(saved.toString()).put("completed",false));
        assert Agenda.todayTasks(api.records(token,day,false),day).contains("오늘");

        // 세부 체크리스트 항목 체크가 저장된다.
        JSONArray checklist = new JSONArray().put(new JSONObject().put("title","준비").put("done",true))
            .put(new JSONObject().put("title","출발").put("done",false));
        api.update(token,new JSONObject(late.toString()).put("checklist",checklist));
        for (JSONObject task : Agenda.todayItems(api.records(token,day,false),day)) {
            if (!task.getString("title").equals("지연")) continue;
            assert task.getJSONArray("checklist").getJSONObject(0).getBoolean("done");
            assert !task.getJSONArray("checklist").getJSONObject(1).getBoolean("done");
            late = task;
        }

        session(api, token,null,null);
        try {
            api.records(token,day,true);
            throw new AssertionError("Logged out session accepted");
        } catch (Api.Failure e) { assert e.status == 401; }
        try {
            api.update(token,new JSONObject(late.toString()).put("completed",true));
            throw new AssertionError("Logged out update accepted");
        } catch (Api.Failure e) { assert e.status == 401 : e.status; }
        System.out.println("Widget session, calendar, tasks, task updates, links and logout passed");
    }
}
