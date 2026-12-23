package kr.haru.moawidgets;

import android.app.PendingIntent;
import android.appwidget.*;
import android.content.*;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.List;
import org.json.*;

public abstract class Widgets extends AppWidgetProvider {
    public static final class Calendar extends Widgets {}
    public static final class Tasks extends Widgets {}
    private static final String REFRESH = "haru.refresh", PREV = "haru.prev", TODAY = "haru.today", NEXT = "haru.next";
    private static final int FLAGS = PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT;

    private static SharedPreferences months(Context c) {
        return c.getSharedPreferences("widget_months",Context.MODE_PRIVATE);
    }

    private static SharedPreferences loaded(Context c) {
        return c.getSharedPreferences("widget_loaded",Context.MODE_PRIVATE);
    }

    static LocalDate selected(Context c, int id, LocalDate today) {
        String month = months(c).getString(String.valueOf(id),null);
        return month == null ? today : YearMonth.parse(month).atDay(1);
    }

    static void move(Context c, int id, int delta, LocalDate today) {
        YearMonth month = YearMonth.from(selected(c,id,today)).plusMonths(delta);
        if (month.getYear() < 1000 || month.getYear() > 9999) return;
        String value = delta == 0 || month.equals(YearMonth.from(today)) ? null : month.toString();
        months(c).edit().putString(String.valueOf(id),value).apply();
    }

    @Override public void onUpdate(Context c, AppWidgetManager manager, int[] ids) {
        SyncJob.schedule(c);
    }
    @Override public void onAppWidgetOptionsChanged(Context c, AppWidgetManager manager, int id, Bundle options) {
        SyncJob.schedule(c);
    }
    @Override public void onDeleted(Context c, int[] ids) {
        for (int id : ids) {
            months(c).edit().remove(String.valueOf(id)).apply();
            loaded(c).edit().remove(String.valueOf(id)).apply();
        }
    }
    @Override public void onReceive(Context c, Intent intent) {
        String action = intent.getAction();
        if (REFRESH.equals(action)) SyncJob.schedule(c);
        else if (this instanceof Calendar && (PREV.equals(action) || NEXT.equals(action) || TODAY.equals(action))) {
            int id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID,0);
            if (id <= 0) return;
            LocalDate today = LocalDate.now(Agenda.SEOUL);
            move(c,id,PREV.equals(action) ? -1 : NEXT.equals(action) ? 1 : 0,today);
            loaded(c).edit().remove(String.valueOf(id)).apply();
            display(c,id,true,selected(c,id,today),null,null,"일정을 불러오는 중…",false);
            SyncJob.schedule(c);
        } else super.onReceive(c,intent);
    }

    static void refresh(Context c) {
        String token;
        try { token = Session.read(c); }
        catch (Session.Unavailable error) {
            // WebView 문제로 로그인 정보를 못 읽은 것이므로 로그아웃 처리하지 않고 이미 표시된 화면을 유지한다.
            for (boolean calendar : new boolean[]{true,false}) {
                for (int id : ids(c,calendar)) {
                    if (loaded(c).getBoolean(String.valueOf(id),false)) continue;
                    display(c,id,calendar,calendar ? selected(c,id,LocalDate.now(Agenda.SEOUL)) : LocalDate.now(Agenda.SEOUL),
                        null,null,"시스템 WebView를 확인해 주세요. 눌러서 하루모아 열기",true);
                }
            }
            return;
        }
        if (token == null) { signedOut(c); return; }
        ZonedDateTime now = ZonedDateTime.now(Agenda.SEOUL);
        Api api = new Api(c.getString(R.string.origin));
        for (boolean calendar : new boolean[]{true,false}) {
            for (int id : ids(c,calendar)) {
                if (Thread.currentThread().isInterrupted()) return;
                LocalDate date = calendar ? selected(c,id,now.toLocalDate()) : now.toLocalDate();
                try {
                    JSONArray items = api.records(token,date,calendar);
                    if (!sameSession(c,token) || Thread.currentThread().isInterrupted()) return;
                    if (calendar && !date.equals(selected(c,id,now.toLocalDate()))) continue;
                    display(c,id,calendar,date,items,now,null,false);
                    loaded(c).edit().putBoolean(String.valueOf(id),true).apply();
                } catch (Exception error) {
                    if (!sameSession(c,token) || Thread.currentThread().isInterrupted()) return;
                    if (error instanceof Api.Failure && ((Api.Failure)error).status == 401) {
                        signedOut(c);
                        return;
                    }
                    if (!loaded(c).getBoolean(String.valueOf(id),false)) {
                        display(c,id,calendar,date,null,null,"불러오지 못했습니다. ↻로 다시 시도하세요.",false);
                    }
                }
            }
        }
    }

    // 쿠키 저장소를 읽지 못하면 계정이 바뀌었을 수도 있으므로 이번 갱신을 중단한다.
    private static boolean sameSession(Context c, String token) {
        try { return token.equals(Session.read(c)); }
        catch (Session.Unavailable error) { return false; }
    }

    // 시스템 다크 모드. 달력은 비트맵으로 그리므로 레이아웃 색 리소스와 별도로 판단한다.
    static boolean night(Context c) {
        return (c.getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK)
            == android.content.res.Configuration.UI_MODE_NIGHT_YES;
    }

    static void signedOut(Context c) {
        months(c).edit().clear().apply();
        loaded(c).edit().clear().apply();
        for (boolean calendar : new boolean[]{true,false}) {
            for (int id : ids(c,calendar)) {
                display(c,id,calendar,LocalDate.now(Agenda.SEOUL),null,null,"눌러서 하루모아에 로그인하세요.",true);
            }
        }
    }

    private static int[] ids(Context c, boolean calendar) {
        return AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c,calendar ? Calendar.class : Tasks.class));
    }

    private static PendingIntent command(Context c, boolean calendar, int id, String action) {
        Intent intent = new Intent(c,calendar ? Calendar.class : Tasks.class).setAction(action);
        intent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID,id);
        return PendingIntent.getBroadcast(c,id,intent,FLAGS);
    }

    static void display(Context c, int id, boolean calendar, LocalDate date, JSONArray items,
                        ZonedDateTime now, String notice, boolean login) {
        AppWidgetManager manager = AppWidgetManager.getInstance(c);
        Bundle size = manager.getAppWidgetOptions(id);
        int width = Math.max(225,size.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH,340));
        int height = Math.max(calendar ? 250 : 110,size.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT,calendar ? 540 : 160));
        RemoteViews v = new RemoteViews(c.getPackageName(),R.layout.widget);
        Intent target = new Intent(c,Setup.class).setAction(calendar ? "haru.calendar" : "haru.tasks");
        target.putExtra("date",date.toString());
        PendingIntent open = PendingIntent.getActivity(c,id,target,FLAGS);
        // 달력은 제목만 앱을 연다. 본문을 잘못 눌러도 홈 화면을 유지한다.
        v.setOnClickPendingIntent(R.id.root,calendar && !login ? null : open);
        v.setOnClickPendingIntent(R.id.title,open);
        v.setViewVisibility(R.id.nav,calendar && !login ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.stamp,calendar ? View.GONE : View.VISIBLE);
        v.setViewVisibility(R.id.refresh,login ? View.GONE : View.VISIBLE);
        v.setViewVisibility(R.id.grid,View.GONE);
        v.setViewVisibility(R.id.rows,View.GONE);
        v.setViewVisibility(R.id.message,View.VISIBLE);
        v.setTextViewText(R.id.stamp,"");
        v.setImageViewBitmap(R.id.grid,null);
        v.setContentDescription(R.id.grid,"");
        v.removeAllViews(R.id.rows);
        v.setOnClickPendingIntent(R.id.refresh,command(c,calendar,id,REFRESH));
        if (calendar) {
            v.setOnClickPendingIntent(R.id.prev,command(c,true,id,PREV));
            v.setOnClickPendingIntent(R.id.today,command(c,true,id,TODAY));
            v.setOnClickPendingIntent(R.id.next,command(c,true,id,NEXT));
        }
        String label = calendar ? date.getYear()+"년 "+date.getMonthValue()+"월 ↗\uFE0E" : "오늘 할 일";
        v.setTextViewText(R.id.title,label);
        v.setContentDescription(R.id.title,label+" 열기");
        if (notice != null) v.setTextViewText(R.id.message,notice);
        else try {
            v.setViewVisibility(R.id.message,View.GONE);
            if (calendar) {
                LocalDate first = date.withDayOfMonth(1);
                int weeks = (first.getDayOfWeek().getValue() % 7 + first.lengthOfMonth() + 6) / 7;
                int lanes = height >= (weeks >= 6 ? 540 : 510) ? 3 : height >= (weeks >= 6 ? 360 : 315) ? 2 : 1;
                Agenda month = new Agenda(date,now.toLocalDate(),items,lanes);
                v.setImageViewBitmap(R.id.grid,MonthImage.draw(month,width-22,height-56,
                    c.getResources().getDisplayMetrics().density,lanes,night(c)));
                v.setContentDescription(R.id.grid,"일정 "+items.length()+"건");
                v.setViewVisibility(R.id.grid,View.VISIBLE);
            } else {
                v.setTextViewText(R.id.stamp,now.format(DateTimeFormatter.ofPattern("HH:mm")));
                List<String> tasks = Agenda.todayTasks(items,now.toLocalDate());
                v.setTextViewText(R.id.title,"오늘 할 일  "+tasks.size());
                if (tasks.isEmpty()) {
                    v.setViewVisibility(R.id.message,View.VISIBLE);
                    v.setTextViewText(R.id.message,"오늘 남은 할 일이 없습니다.");
                } else {
                    v.setViewVisibility(R.id.rows,View.VISIBLE);
                    android.util.DisplayMetrics metrics = c.getResources().getDisplayMetrics();
                    float line = android.util.TypedValue.applyDimension(android.util.TypedValue.COMPLEX_UNIT_SP,26,metrics) / metrics.density;
                    int capacity = Math.max(1,Math.min(12,(int)((height-56)/line)));
                    boolean overflow = tasks.size() > capacity && capacity > 1;
                    int shown = overflow ? capacity - 1 : Math.min(tasks.size(),capacity);
                    for (int i=0; i<shown; i++) {
                        RemoteViews row = new RemoteViews(c.getPackageName(),R.layout.task);
                        row.setTextViewText(R.id.task,tasks.get(i));
                        v.addView(R.id.rows,row);
                    }
                    if (overflow) {
                        RemoteViews more = new RemoteViews(c.getPackageName(),R.layout.task);
                        more.setTextViewText(R.id.task,"외 "+(tasks.size()-shown)+"건");
                        more.setTextColor(R.id.task,c.getColor(R.color.muted));
                        more.setTextViewCompoundDrawablesRelative(R.id.task,0,0,0,0);
                        v.addView(R.id.rows,more);
                    }
                }
            }
        } catch (JSONException | DateTimeException error) {
            v.setViewVisibility(R.id.message,View.VISIBLE);
            v.setTextViewText(R.id.message,"데이터 형식을 확인해 주세요.");
        }
        manager.updateAppWidget(id,v);
    }
}
