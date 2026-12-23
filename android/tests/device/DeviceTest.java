package kr.haru.moawidgets;

import android.app.Application;
import android.appwidget.*;
import android.content.*;
import android.graphics.*;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.webkit.*;
import android.widget.*;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.*;
import org.robolectric.shadows.ShadowAppWidgetManager;
import org.json.*;
import java.time.*;
import java.io.*;
import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=34, qualifiers="ko-w390dp-h844dp-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class DeviceTest {
    private final Application app = RuntimeEnvironment.getApplication();
    private final String origin = app.getString(R.string.origin);
    private final LocalDate day = LocalDate.parse("2026-12-23");

    @Test public void sharedSession() {
        String token = "r_" + "a".repeat(64);
        CookieManager.getInstance().setCookie(origin+"/","haru_session="+token+"; Secure; HttpOnly; Path=/; SameSite=Strict");
        assertEquals(token,Session.read(app));
        Intent intent = new Intent("haru.tasks").setData(Uri.parse("https://invalid.example/"));
        Setup setup = Robolectric.buildActivity(Setup.class,intent).setup().get();
        WebView web = setup.findViewById(R.id.web);
        assertEquals(origin+"/?view=tasks",web.getUrl());
        assertFalse(web.getSettings().getAllowFileAccess());
        assertTrue(web.getSettings().getUserAgentString().contains("HaruMoaAndroid/"));
        assertEquals(origin+"/",Setup.destination(origin,new Intent("haru.calendar").putExtra("date","2026-99-99")));
    }

    @Test public void rendererGoneKeepsAppAlive() {
        Setup setup = Robolectric.buildActivity(Setup.class,new Intent(Intent.ACTION_MAIN)).setup().get();
        WebView web = setup.findViewById(R.id.web);
        WebViewClient client = shadowOf(web).getWebViewClient();
        assertTrue(client.onRenderProcessGone(web,null));
        assertNull(setup.findViewById(R.id.web));
        Button retry = setup.findViewById(R.id.retry);
        assertEquals(View.VISIBLE,retry.getVisibility());
        assertEquals("화면 오류 · 다시 열기",retry.getText().toString());
        setup.onBackPressed();
    }

    @Test public void darkMonthImage() throws Exception {
        Agenda month = new Agenda(day,day,new JSONArray(),1);
        int light = MonthImage.draw(month,300,300,2f,1,false).getPixel(3,100);
        int dark = MonthImage.draw(month,300,300,2f,1,true).getPixel(3,100);
        assertTrue(Color.red(light) > 240 && Color.blue(light) > 240);
        assertTrue(Color.red(dark) < 40 && Color.green(dark) < 40 && Color.blue(dark) < 50);
    }

    @Test @Config(qualifiers="+night") public void nightResources() {
        assertTrue(Widgets.night(app));
        assertEquals(0xff171b23,app.getColor(R.color.surface));
    }

    private static java.util.List<String> texts(View view) {
        LinearLayout rows = view.findViewById(R.id.rows);
        java.util.List<String> out = new java.util.ArrayList<>();
        for (int i = 0; i < rows.getChildCount(); i++)
            out.add(((TextView) rows.getChildAt(i).findViewById(R.id.task)).getText().toString());
        return out;
    }

    private static void preview(View view, String name) throws Exception {
        String out = System.getProperty("preview");
        if (out == null) return;
        int w = 700, h = 500;
        view.measure(View.MeasureSpec.makeMeasureSpec(w,View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(h,View.MeasureSpec.EXACTLY));
        view.layout(0,0,w,h);
        Bitmap bmp = Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        view.draw(new Canvas(bmp));
        try (FileOutputStream file = new FileOutputStream(out+"/"+name+".png")) {
            bmp.compress(Bitmap.CompressFormat.PNG,100,file);
        }
    }

    @Test public void taskCheckAndFold() throws Exception {
        AppWidgetManager m = AppWidgetManager.getInstance(app);
        ShadowAppWidgetManager manager = shadowOf(m);
        int id = manager.createWidget(Widgets.Tasks.class,R.layout.widget);
        Bundle options = new Bundle();
        options.putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH,350);
        options.putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT,250);
        m.updateAppWidgetOptions(id,options);
        JSONArray data = new JSONArray()
            .put(new JSONObject().put("kind","task").put("id","a").put("version","v1").put("title","장보기")
                .put("when",day.toString()).put("completed",false).put("memo","우유, 계란")
                .put("checklist",new JSONArray().put(new JSONObject().put("title","우유").put("done",false))
                    .put(new JSONObject().put("title","계란").put("done",true))))
            .put(new JSONObject().put("kind","task").put("id","b").put("version","v1").put("title","운동")
                .put("when",day.toString()).put("completed",false).put("checklist",new JSONArray()));
        java.util.List<JSONObject> writes = new java.util.ArrayList<>();
        TaskWidget.writer = (c, token, task) -> { writes.add(task); return new JSONObject().put("version","v2"); };
        CookieManager.getInstance().setCookie(origin+"/","haru_session="+"b".repeat(64)+"; Secure; Path=/");
        TaskWidget.store(app,id,data,day.atTime(9,30).atZone(Agenda.SEOUL));
        TaskWidget.redraw(app,id);
        Widgets tasks = new Widgets.Tasks();
        assertEquals(java.util.Arrays.asList("장보기","운동"),texts(manager.getViewFor(id)));

        // 제목을 누르면 메모와 세부 체크리스트가 펼쳐지고 다시 누르면 접힌다.
        tasks.onReceive(app,TaskWidget.intent(app,id,TaskWidget.EXPAND,"a",0));
        assertEquals(java.util.Arrays.asList("장보기","우유, 계란","우유","계란","운동"),texts(manager.getViewFor(id)));
        preview(manager.getViewFor(id),"tasks-open");
        assertEquals("▾",((TextView)((LinearLayout)manager.getViewFor(id).findViewById(R.id.rows)).getChildAt(0)
            .findViewById(R.id.chevron)).getText().toString());

        // 세부 항목은 한 번에 체크되어 저장된다.
        tasks.onReceive(app,TaskWidget.intent(app,id,TaskWidget.ITEM,"a",0));
        SyncJob.IO.submit(() -> {}).get();
        assertEquals(1,writes.size());
        assertTrue(writes.get(0).getJSONArray("checklist").getJSONObject(0).getBoolean("done"));
        tasks.onReceive(app,TaskWidget.intent(app,id,TaskWidget.EXPAND,"a",0));
        assertEquals(java.util.Arrays.asList("장보기","운동"),texts(manager.getViewFor(id)));

        // 첫 탭은 확인만 요청하고, 두 번째 탭에서 완료를 저장한다.
        tasks.onReceive(app,TaskWidget.intent(app,id,TaskWidget.CHECK,"b",0));
        SyncJob.IO.submit(() -> {}).get();
        assertEquals(1,writes.size());
        assertEquals("한 번 더 누르면 완료",texts(manager.getViewFor(id)).get(1));
        preview(manager.getViewFor(id),"tasks-confirm");
        tasks.onReceive(app,TaskWidget.intent(app,id,TaskWidget.CHECK,"b",0));
        SyncJob.IO.submit(() -> {}).get();
        assertEquals(2,writes.size());
        assertTrue(writes.get(1).getBoolean("completed"));
        assertEquals("v1",writes.get(1).getString("version"));
        assertEquals(java.util.Arrays.asList("장보기","완료 1  ▸"),texts(manager.getViewFor(id)));

        // 완료 묶음을 펼쳐 체크를 되돌린다.
        tasks.onReceive(app,TaskWidget.intent(app,id,TaskWidget.SECTION,"",0));
        assertEquals(java.util.Arrays.asList("장보기","완료 1  ▾","운동"),texts(manager.getViewFor(id)));
        preview(manager.getViewFor(id),"tasks-done");
        tasks.onReceive(app,TaskWidget.intent(app,id,TaskWidget.UNDO,"b",0));
        SyncJob.IO.submit(() -> {}).get();
        assertEquals(3,writes.size());
        assertFalse(writes.get(2).getBoolean("completed"));
        assertEquals("v2",writes.get(2).getString("version"));
        assertEquals(java.util.Arrays.asList("장보기","운동"),texts(manager.getViewFor(id)));

        // 다른 곳에서 먼저 바뀌었으면(409) 안내하고 다시 받아 온다.
        TaskWidget.writer = (c, token, task) -> { throw new Api.Failure(409); };
        tasks.onReceive(app,TaskWidget.intent(app,id,TaskWidget.ITEM,"a",1));
        SyncJob.IO.submit(() -> {}).get();
        assertEquals("다른 곳에서 변경됨",((TextView)manager.getViewFor(id).findViewById(R.id.stamp)).getText().toString());
    }

    @Test public void navigation() {
        Widgets.move(app,1,1,day);
        assertEquals(LocalDate.parse("2027-01-01"),Widgets.selected(app,1,day));
        assertEquals(day,Widgets.selected(app,2,day));
        Widgets.move(app,1,-1,day);
        assertEquals(day,Widgets.selected(app,1,day));
        Widgets.move(app,1,-1,day);
        Widgets.move(app,1,0,day);
        assertEquals(day,Widgets.selected(app,1,day));
    }

    @Test public void render() throws Exception {
        AppWidgetManager m=AppWidgetManager.getInstance(app);
        ShadowAppWidgetManager manager=shadowOf(m);
        for(int height:new int[]{550,160,250}) {
            boolean cal=height==550;
            int id=manager.createWidget(cal ? Widgets.Calendar.class : Widgets.Tasks.class,R.layout.widget);
            Bundle options=new Bundle();
            options.putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH,350);
            options.putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT,height);
            m.updateAppWidgetOptions(id,options);
            JSONArray data=new JSONArray();
            String[] titles={"부산 여행 숙소 예약","회의 자료 정리","저녁 약속","가족 모임","세탁소 들르기","운동하기","식당 예약하기","장보기"};
            int[] dates={7,11,23,26,18,2,23,29};
            for(int i=0;i<titles.length;i++){
                LocalDate start=day.withDayOfMonth(dates[i]);
                data.put(new JSONObject().put("title",titles[i]).put("start",start.toString())
                    .put("end",start.plusDays(i==0?3:1).toString()).put("allDay",true)
                    .put("completed",false).put("when",day.toString()).put("color",i));
            }
            Widgets.display(app,id,cal,day,data,day.atTime(9,30).atZone(Agenda.SEOUL),null,false);
            View view=manager.getViewFor(id);
            int w=700,h=height*2;
            view.measure(View.MeasureSpec.makeMeasureSpec(w,View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(h,View.MeasureSpec.EXACTLY));
            view.layout(0,0,w,h);
            if (cal) {
                view.findViewById(R.id.grid).performClick();
                view.findViewById(R.id.root).performClick();
                assertNull(shadowOf(app).getNextStartedActivity());
                // 월 이동 버튼은 손가락으로 누르기 쉬운 48dp(xhdpi에서 96px) 너비다.
                assertEquals(96,view.findViewById(R.id.prev).getWidth());
                assertEquals(96,view.findViewById(R.id.next).getWidth());
                assertTrue(view.findViewById(R.id.next).performClick());
                assertTrue(shadowOf(app).getBroadcastIntents().stream().anyMatch(i -> "haru.next".equals(i.getAction())));
            } else {
                LinearLayout rows=view.findViewById(R.id.rows);
                assertEquals(height==160 ? 4 : 7,rows.getChildCount());
                for (int i=0;i<rows.getChildCount();i++) assertEquals(52,rows.getChildAt(i).getHeight());
            }
            String out=System.getProperty("preview");
            if (out!=null) {
                Bitmap bmp=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
                view.draw(new Canvas(bmp));
                try (FileOutputStream file=new FileOutputStream(out+"/"+(cal?"calendar":height==160?"tasks":"tasks-tall")+".png")) {
                    bmp.compress(Bitmap.CompressFormat.PNG,100,file);
                }
            }
            assertTrue(view.findViewById(cal?R.id.title:R.id.root).performClick());
            Intent opened=shadowOf(app).getNextStartedActivity();
            assertEquals(Setup.class.getName(),opened.getComponent().getClassName());
            assertEquals(Agenda.link(origin,cal)+(cal?"&date="+day:""),Setup.destination(origin,opened));
            // 제목이 좁아져도 로고로 앱을 열 수 있다.
            assertTrue(view.findViewById(R.id.brand).performClick());
            assertEquals(Setup.class.getName(),shadowOf(app).getNextStartedActivity().getComponent().getClassName());
            Widgets.signedOut(app);
            View next=manager.getViewFor(id);
            assertEquals(View.GONE,next.findViewById(R.id.grid).getVisibility());
            assertEquals(0,((LinearLayout)next.findViewById(R.id.rows)).getChildCount());
        }
    }
}
