package kr.haru.moawidgets;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.*;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.StrikethroughSpan;
import android.view.View;
import android.widget.RemoteViews;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import org.json.*;

// 할 일 위젯의 완료 체크, 접기·펴기, 완료 묶음. 서버에는 웹과 같은 PUT /api/records로만 쓴다.
final class TaskWidget {
    static final String EXPAND = "haru.task.expand", CHECK = "haru.task.check", UNDO = "haru.task.undo",
        ITEM = "haru.task.item", SECTION = "haru.task.section";
    static final long CONFIRM_MILLIS = 3000;
    private static final int FLAGS = PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT;

    // 서버 저장 호출. 기기 테스트에서 가짜로 바꿀 수 있게 분리한다.
    interface Writer { JSONObject update(Context c, String token, JSONObject task) throws Exception; }
    static Writer writer = (c, token, task) -> new Api(c.getString(R.string.origin)).update(token, task);

    private static SharedPreferences state(Context c) {
        return c.getSharedPreferences("widget_tasks", Context.MODE_PRIVATE);
    }

    static boolean handles(String action) {
        return EXPAND.equals(action) || CHECK.equals(action) || UNDO.equals(action)
            || ITEM.equals(action) || SECTION.equals(action);
    }

    // 줄마다 다른 PendingIntent가 되도록 data URI에 위젯·동작·할 일·항목 번호를 넣는다.
    static Intent intent(Context c, int widget, String action, String task, int index) {
        return new Intent(c, Widgets.Tasks.class).setAction(action)
            .setData(Uri.parse("haru://task/" + widget + "/" + action + "/" + Uri.encode(task) + "/" + index))
            .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widget).putExtra("task", task).putExtra("index", index);
    }

    private static PendingIntent command(Context c, int widget, String action, String task, int index) {
        return PendingIntent.getBroadcast(c, widget, intent(c, widget, action, task, index), FLAGS);
    }

    // 서버에서 받은 목록을 저장해 두고, 탭할 때 네트워크 없이 즉시 다시 그린다.
    static void store(Context c, int widget, JSONArray items, ZonedDateTime fetched) {
        state(c).edit().putString("cache." + widget, items.toString())
            .putString("fetched." + widget, fetched.toString()).remove("error." + widget).apply();
    }

    static void clear(Context c, int widget) {
        SharedPreferences.Editor e = state(c).edit();
        for (String key : new String[]{"cache.", "fetched.", "error.", "expanded.", "armed.", "armedAt.",
            "doneOpen.", "done.", "doneDate."}) e.remove(key + widget);
        e.apply();
    }

    static void clearAll(Context c) { state(c).edit().clear().apply(); }

    static void redraw(Context c, int widget) {
        SharedPreferences s = state(c);
        String cache = s.getString("cache." + widget, null), fetched = s.getString("fetched." + widget, null);
        if (cache == null || fetched == null) { SyncJob.schedule(c); return; }
        try {
            ZonedDateTime time = ZonedDateTime.parse(fetched);
            Widgets.display(c, widget, false, time.toLocalDate(), new JSONArray(cache), time, null, false);
        } catch (JSONException | DateTimeException error) {
            SyncJob.schedule(c);
        }
    }

    private static Set<String> doneIds(Context c, int widget, LocalDate today) {
        SharedPreferences s = state(c);
        if (!today.toString().equals(s.getString("doneDate." + widget, null))) return new HashSet<>();
        return new HashSet<>(s.getStringSet("done." + widget, Collections.emptySet()));
    }

    private static void saveDone(Context c, int widget, LocalDate today, Set<String> ids) {
        state(c).edit().putString("doneDate." + widget, today.toString()).putStringSet("done." + widget, ids).apply();
    }

    private static String armed(SharedPreferences s, int widget) {
        long at = s.getLong("armedAt." + widget, 0);
        long age = System.currentTimeMillis() - at;
        return age >= 0 && age <= CONFIRM_MILLIS ? s.getString("armed." + widget, null) : null;
    }

    // ---------- 탭 처리 ----------

    static void receive(BroadcastReceiver receiver, Context c, Intent intent) {
        int widget = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 0);
        String id = intent.getStringExtra("task");
        if (widget <= 0) return;
        String action = intent.getAction();
        SharedPreferences s = state(c);
        if (SECTION.equals(action)) {
            s.edit().putBoolean("doneOpen." + widget, !s.getBoolean("doneOpen." + widget, false)).apply();
            redraw(c, widget);
            return;
        }
        if (id == null) return;
        JSONArray items;
        String fetched = s.getString("fetched." + widget, null);
        try { items = new JSONArray(s.getString("cache." + widget, "[]")); }
        catch (JSONException error) { SyncJob.schedule(c); return; }
        JSONObject task = find(items, id);
        if (task == null || fetched == null) { SyncJob.schedule(c); return; }
        LocalDate today = ZonedDateTime.parse(fetched).toLocalDate();
        try {
            if (EXPAND.equals(action)) {
                boolean open = id.equals(s.getString("expanded." + widget, null));
                s.edit().putString("expanded." + widget, open ? null : id).remove("armed." + widget).apply();
                redraw(c, widget);
            } else if (CHECK.equals(action)) {
                if (!id.equals(armed(s, widget))) {
                    // 첫 탭: 완료하지 않고 '한 번 더 누르면 완료'를 보여 준 뒤 3초가 지나면 원래대로 돌린다.
                    s.edit().putString("armed." + widget, id).putLong("armedAt." + widget, System.currentTimeMillis()).apply();
                    redraw(c, widget);
                    BroadcastReceiver.PendingResult pending = receiver.goAsync();
                    new Handler(Looper.getMainLooper()).postDelayed(() -> {
                        if (armed(state(c), widget) == null) redraw(c, widget);
                        if (pending != null) pending.finish();
                    }, CONFIRM_MILLIS + 200);
                    return;
                }
                Set<String> done = doneIds(c, widget, today);
                done.add(id);
                saveDone(c, widget, today, done);
                s.edit().remove("armed." + widget).apply();
                if (id.equals(s.getString("expanded." + widget, null))) s.edit().remove("expanded." + widget).apply();
                task.put("completed", true);
                save(receiver, c, widget, items, task);
            } else if (UNDO.equals(action)) {
                Set<String> done = doneIds(c, widget, today);
                done.remove(id);
                saveDone(c, widget, today, done);
                task.put("completed", false);
                save(receiver, c, widget, items, task);
            } else if (ITEM.equals(action)) {
                JSONArray checklist = task.optJSONArray("checklist");
                int index = intent.getIntExtra("index", -1);
                if (checklist == null || index < 0 || index >= checklist.length()) return;
                JSONObject entry = checklist.getJSONObject(index);
                entry.put("done", !entry.optBoolean("done"));
                save(receiver, c, widget, items, task);
            }
        } catch (JSONException error) {
            SyncJob.schedule(c);
        }
    }

    private static JSONObject find(JSONArray items, String id) {
        for (int i = 0; i < items.length(); i++) {
            JSONObject task = items.optJSONObject(i);
            if (task != null && id.equals(task.optString("id"))) return task;
        }
        return null;
    }

    // 화면을 먼저 바꾸고(낙관적 갱신) 직렬 실행기에서 저장한다. 실패하면 안내 후 서버 상태로 다시 맞춘다.
    private static void save(BroadcastReceiver receiver, Context c, int widget, JSONArray items, JSONObject task) {
        SharedPreferences s = state(c);
        s.edit().putString("cache." + widget, items.toString()).remove("error." + widget).apply();
        redraw(c, widget);
        BroadcastReceiver.PendingResult pending = receiver.goAsync();
        JSONObject body;
        try { body = new JSONObject(task.toString()); }
        catch (JSONException error) { if (pending != null) pending.finish(); return; }
        String id = task.optString("id");
        SyncJob.IO.submit(() -> {
            try {
                String token;
                try { token = Session.read(c); }
                catch (Session.Unavailable error) { fail(c, widget, "WebView 확인 필요"); return; }
                if (token == null) { Widgets.signedOut(c); return; }
                JSONObject saved = writer.update(c, token, body);
                // 다른 탭이 이미 캐시를 바꿨을 수 있으므로 최신 캐시에 version만 반영한다.
                JSONArray latest = new JSONArray(state(c).getString("cache." + widget, "[]"));
                JSONObject current = find(latest, id);
                if (current != null && saved.has("version")) {
                    current.put("version", saved.get("version"));
                    state(c).edit().putString("cache." + widget, latest.toString()).apply();
                }
            } catch (Api.Failure error) {
                if (error.status == 401) Widgets.signedOut(c);
                else fail(c, widget, error.status == 409 ? "다른 곳에서 변경됨" : "저장 실패");
            } catch (Exception error) {
                fail(c, widget, "저장 실패");
            } finally {
                if (pending != null) pending.finish();
            }
        });
    }

    private static void fail(Context c, int widget, String message) {
        state(c).edit().putString("error." + widget, message).apply();
        redraw(c, widget);
        SyncJob.schedule(c);
    }

    // ---------- 렌더링 ----------

    private static CharSequence struck(String text) {
        SpannableString value = new SpannableString(text);
        value.setSpan(new StrikethroughSpan(), 0, text.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        return value;
    }

    // 펼친 세부 줄과 완료 묶음도 기존 줄 수 한도(capacity) 안에 넣고, 넘치면 '외 N건'으로 줄인다.
    static void render(Context c, RemoteViews v, int widget, JSONArray items, ZonedDateTime now,
                       int capacity, PendingIntent open) throws JSONException {
        SharedPreferences s = state(c);
        String pkg = c.getPackageName();
        String error = s.getString("error." + widget, null);
        v.setTextViewText(R.id.stamp, error != null ? error : now.format(DateTimeFormatter.ofPattern("HH:mm")));
        LocalDate today = now.toLocalDate();
        List<JSONObject> tasks = Agenda.todayItems(items, today);
        List<JSONObject> done = Agenda.doneToday(items, doneIds(c, widget, today));
        v.setTextViewText(R.id.title, "오늘 할 일  " + tasks.size());
        if (tasks.isEmpty() && done.isEmpty()) {
            v.setViewVisibility(R.id.message, View.VISIBLE);
            v.setTextViewText(R.id.message, "오늘 남은 할 일이 없습니다.");
            return;
        }
        v.setViewVisibility(R.id.rows, View.VISIBLE);
        String expanded = s.getString("expanded." + widget, null), armed = armed(s, widget);
        boolean doneOpen = s.getBoolean("doneOpen." + widget, false);

        List<RemoteViews> lines = new ArrayList<>();
        List<Integer> rowOf = new ArrayList<>(); // 각 줄이 몇 번째 할 일까지 보여 주는지
        for (int t = 0; t < tasks.size(); t++) {
            JSONObject task = tasks.get(t);
            String id = task.optString("id");
            String memo = task.isNull("memo") ? "" : task.optString("memo", "").trim();
            JSONArray checklist = task.optJSONArray("checklist");
            boolean details = !memo.isEmpty() || (checklist != null && checklist.length() > 0);
            boolean isOpen = details && id.equals(expanded), isArmed = id.equals(armed);

            RemoteViews row = new RemoteViews(pkg, R.layout.task_row);
            String title = task.optString("title");
            row.setTextViewText(R.id.task, isArmed ? "한 번 더 누르면 완료" : title);
            if (isArmed) {
                row.setTextColor(R.id.task, c.getColor(R.color.accent));
                row.setImageViewResource(R.id.check, R.drawable.check_armed);
            }
            row.setContentDescription(R.id.check, isArmed ? title + " 완료하려면 한 번 더 누르기" : title + " 완료");
            row.setOnClickPendingIntent(R.id.check, command(c, widget, CHECK, id, 0));
            if (details) {
                row.setTextViewText(R.id.chevron, isOpen ? "▾" : "▸");
                PendingIntent toggle = command(c, widget, EXPAND, id, 0);
                row.setOnClickPendingIntent(R.id.task, toggle);
                row.setOnClickPendingIntent(R.id.chevron, toggle);
                row.setContentDescription(R.id.chevron, isOpen ? "접기" : "펼치기");
            } else {
                row.setViewVisibility(R.id.chevron, View.INVISIBLE);
                row.setOnClickPendingIntent(R.id.task, open);
            }
            lines.add(row);
            rowOf.add(t + 1);
            if (!isOpen) continue;
            if (!memo.isEmpty()) {
                RemoteViews note = new RemoteViews(pkg, R.layout.task_memo);
                note.setTextViewText(R.id.task, memo.replace('\n', ' '));
                note.setOnClickPendingIntent(R.id.task, open);
                lines.add(note);
                rowOf.add(t + 1);
            }
            if (checklist != null) for (int i = 0; i < checklist.length(); i++) {
                JSONObject entry = checklist.getJSONObject(i);
                boolean checked = entry.optBoolean("done");
                String text = entry.optString("title");
                RemoteViews sub = new RemoteViews(pkg, R.layout.task_sub);
                sub.setTextViewText(R.id.task, checked ? struck(text) : text);
                if (checked) {
                    sub.setImageViewResource(R.id.check, R.drawable.check_done);
                    sub.setTextColor(R.id.task, c.getColor(R.color.muted));
                }
                sub.setContentDescription(R.id.check, text + (checked ? " 체크 해제" : " 체크"));
                sub.setOnClickPendingIntent(R.id.row, command(c, widget, ITEM, id, i));
                lines.add(sub);
                rowOf.add(t + 1);
            }
        }
        if (!done.isEmpty()) {
            RemoteViews section = new RemoteViews(pkg, R.layout.task_section);
            section.setTextViewText(R.id.task, "완료 " + done.size() + (doneOpen ? "  ▾" : "  ▸"));
            section.setContentDescription(R.id.task, "오늘 완료 " + done.size() + "건 " + (doneOpen ? "접기" : "펼치기"));
            section.setOnClickPendingIntent(R.id.task, command(c, widget, SECTION, "", 0));
            lines.add(section);
            rowOf.add(tasks.size());
            if (doneOpen) for (JSONObject task : done) {
                String title = task.optString("title");
                RemoteViews row = new RemoteViews(pkg, R.layout.task_row_done);
                row.setTextViewText(R.id.task, struck(title));
                row.setViewVisibility(R.id.chevron, View.INVISIBLE);
                row.setContentDescription(R.id.check, title + " 완료 취소");
                row.setOnClickPendingIntent(R.id.check, command(c, widget, UNDO, task.optString("id"), 0));
                row.setOnClickPendingIntent(R.id.task, open);
                lines.add(row);
                rowOf.add(tasks.size());
            }
        }

        int shown = lines.size() > capacity && capacity > 1 ? capacity - 1 : Math.min(lines.size(), capacity);
        for (int i = 0; i < shown; i++) v.addView(R.id.rows, lines.get(i));
        int hidden = shown == 0 ? tasks.size() : tasks.size() - rowOf.get(shown - 1);
        if (shown < lines.size() && capacity > 1) {
            // 색은 레이아웃의 색 리소스로 지정해 다크 모드 전환을 런처가 바로 반영하게 한다.
            RemoteViews more = new RemoteViews(pkg, R.layout.task_more);
            more.setTextViewText(R.id.task, hidden > 0 ? "외 " + hidden + "건" : "더 보기");
            more.setOnClickPendingIntent(R.id.task, open);
            v.addView(R.id.rows, more);
        }
    }
}
