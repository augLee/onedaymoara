package kr.haru.moawidgets;

import java.time.*;
import java.util.*;
import org.json.*;

final class Agenda {
    static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    static String link(String origin, boolean calendar) {
        return origin + (calendar ? "/?view=calendar&scope=all" : "/?view=tasks");
    }

    static List<String> todayTasks(JSONArray tasks, LocalDate today) throws JSONException {
        List<String> titles = new ArrayList<>();
        for (JSONObject task : todayItems(tasks, today)) titles.add(task.getString("title"));
        return titles;
    }

    // 시작일 또는 마감일이 오늘까지인 미완료 할 일.
    static List<JSONObject> todayItems(JSONArray tasks, LocalDate today) throws JSONException {
        List<JSONObject> items = new ArrayList<>();
        for (int i = 0; i < tasks.length(); i++) {
            JSONObject task = tasks.getJSONObject(i);
            if (task.getBoolean("completed")) continue;
            String when = task.isNull("when") ? "" : task.optString("when", "");
            String due = task.isNull("due") ? "" : task.optString("due", "");
            if (arrived(when, today) || arrived(due, today)) items.add(task);
        }
        return items;
    }

    // 서버에는 완료 시각이 없으므로, 위젯이 오늘 완료 처리한 id 중 아직 완료 상태인 것만 고른다.
    static List<JSONObject> doneToday(JSONArray tasks, Set<String> ids) throws JSONException {
        List<JSONObject> items = new ArrayList<>();
        for (int i = 0; i < tasks.length(); i++) {
            JSONObject task = tasks.getJSONObject(i);
            if (task.getBoolean("completed") && ids.contains(task.optString("id"))) items.add(task);
        }
        return items;
    }

    private static boolean arrived(String value, LocalDate today) {
        return value.length() == 10 && value.compareTo(today.toString()) <= 0;
    }

    static final class Bar {
        final int first, last, color;
        final String title;
        int lane;
        Bar(int first, int last, JSONObject event) throws JSONException {
            this.first = first;
            this.last = last;
            title = event.getString("title");
            int selected = event.optInt("color", -1);
            color = selected >= 0 && selected <= 9 ? selected : (event.optBoolean("shared") ? 1 : 0);
        }
    }

    final LocalDate today, first;
    final int offset, weeks;
    final int[] extra = new int[42];
    final List<Bar> bars = new ArrayList<>();

    Agenda(LocalDate selected, LocalDate today, JSONArray events, int lanes) throws JSONException {
        this.today = today;
        first = selected.withDayOfMonth(1);
        offset = first.getDayOfWeek().getValue() % 7;
        weeks = (offset + first.lengthOfMonth() + 6) / 7;
        List<Bar> spans = new ArrayList<>();
        List<JSONObject> ordered = new ArrayList<>();
        for (int i = 0; i < events.length(); i++) ordered.add(events.getJSONObject(i));
        // 개인 및 공동 일정은 API에서 별도로 정렬되므로 합친 뒤 웹 달력과 같은 우선순위를 적용한다.
        ordered.sort(Comparator.comparing((JSONObject e) -> !e.optBoolean("allDay"))
            .thenComparing(e -> e.optString("start")));
        for (JSONObject event : ordered) {
            boolean allDay = event.getBoolean("allDay");
            String start = event.getString("start"), end = event.getString("end");
            LocalDate from = allDay ? LocalDate.parse(start) : Instant.parse(start).atZone(SEOUL).toLocalDate();
            // 서버의 종료 시점은 포함되지 않는다. 자정에 끝나면 전날까지만 그린다.
            LocalDate to = allDay ? LocalDate.parse(end).minusDays(1)
                : Instant.parse(end).minusNanos(1).atZone(SEOUL).toLocalDate();
            int a = offset + (int)Math.max(0, from.toEpochDay() - first.toEpochDay());
            int b = offset + (int)Math.min(first.lengthOfMonth()-1, to.toEpochDay() - first.toEpochDay());
            while (a <= b) {
                int last = Math.min(b, a + 6 - a % 7);
                spans.add(new Bar(a, last, event));
                a = last + 1;
            }
        }
        spans.sort((a,b) -> a.first != b.first ? a.first - b.first : b.last - a.last);
        int[] ends = new int[lanes];
        Arrays.fill(ends, -1);
        for (Bar bar : spans) {
            int lane = 0;
            while (lane < lanes && ends[lane] >= bar.first) lane++;
            if (lane == lanes) {
                for (int d = bar.first; d <= bar.last; d++) extra[d]++;
            } else {
                ends[lane] = bar.last;
                bar.lane = lane;
                bars.add(bar);
            }
        }
    }
}
