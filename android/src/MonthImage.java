package kr.haru.moawidgets;

import android.graphics.*;
import android.text.TextPaint;
import java.time.LocalDate;

final class MonthImage {
    // 밝은 화면과 다크 모드 색. 일정 색 번호(0~9)는 lib/colors.ts의 palette 순서와 같다.
    private static final class Theme {
        final int surface, blue, red, ink, muted, line, outside, todayInk, barAlpha;
        final int[] colors;
        Theme(int surface, int blue, int red, int ink, int muted, int line, int outside, int todayInk,
              int barAlpha, int[] colors) {
            this.surface = surface; this.blue = blue; this.red = red; this.ink = ink; this.muted = muted;
            this.line = line; this.outside = outside; this.todayInk = todayInk; this.barAlpha = barAlpha;
            this.colors = colors;
        }
    }
    private static final Theme LIGHT = new Theme(0xffffffff,0xff345edb,0xffba4037,0xff20283b,0xff62718a,
        0xffe5eaf1,0xffadb8c9,0xffffffff,36,new int[]{0xff3451b2,0xff0b7568,0xff6e56cf,0xffbe2a7d,0xffce2c31,
        0xffb5461a,0xff8a5c00,0xff18794e,0xff60646c,0xff1c2024});
    private static final Theme DARK = new Theme(0xff171b23,0xff8ea8ff,0xffff8a80,0xffe6e9f0,0xff9aa5b8,
        0xff2a3140,0xff5d6676,0xff171b23,64,new int[]{0xff9eb1ff,0xff0bd8b6,0xffbaa7ff,0xffff8dcc,0xffff9592,
        0xffffa057,0xfff5e147,0xff3dd68c,0xffedeef0,0xffb0b4ba});

    static Bitmap draw(Agenda month, int width, int height, float density, int lanes, boolean night) {
        Theme t = night ? DARK : LIGHT;
        // RemoteViews의 비트맵 크기를 제한하면서 위젯의 가로세로 비율을 유지한다.
        float scale = Math.min(density, 900f / Math.max(width, height));
        Bitmap image = Bitmap.createBitmap(Math.round(width * scale), Math.round(height * scale), Bitmap.Config.RGB_565);
        Canvas c = new Canvas(image);
        c.drawColor(t.surface);
        c.scale(scale, scale);
        TextPaint p = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        p.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        p.setTextAlign(Paint.Align.CENTER);
        float cell = width / 7f, row = (height - 20f) / month.weeks;
        float radius = Math.min(13f, row * .25f);
        float band = Math.min(21f, (row - 2*radius - 2) / lanes);
        for (int i = 0; i < 7; i++) {
            p.setTextSize(13);
            p.setColor(i == 0 ? t.red : i == 6 ? t.blue : t.muted);
            c.drawText("일월화수목금토".substring(i,i+1), cell*(i+.5f), 15, p);
        }
        for (int i = 0; i < 7*month.weeks; i++) {
            LocalDate date = month.first.plusDays(i - month.offset);
            float x = cell*(i%7+.5f), y = 20 + row*(i/7);
            if (i%7 == 0) {
                p.setColor(t.line);
                c.drawLine(0,y,width,y,p);
            }
            int color = i%7 == 0 ? t.red : i%7 == 6 ? t.blue : t.ink;
            if (date.getMonth() != month.first.getMonth()) color = t.outside;
            if (date.equals(month.today)) {
                p.setColor(t.blue);
                c.drawCircle(x,y+radius+1,radius,p);
                color = t.todayInk;
            }
            p.setColor(color);
            p.setTextSize(radius*1.26f);
            c.drawText(String.valueOf(date.getDayOfMonth()),x,y+radius*1.44f+1,p);
            if (month.extra[i] > 0) {
                p.setColor(t.muted);
                p.setTextSize(8);
                p.setTextAlign(Paint.Align.RIGHT);
                c.drawText("+" + month.extra[i], (i%7 + 1)*cell - 2, y + Math.min(10f, radius + 1), p);
                p.setTextAlign(Paint.Align.CENTER);
            }
        }
        p.setTextAlign(Paint.Align.LEFT);

        for (Agenda.Bar bar : month.bars) {
            float x = (bar.first%7)*cell + 1;
            float y = 20 + row*(bar.first/7) + 2*radius + 2 + bar.lane*band;
            float right = (bar.last%7+1)*cell - 1;
            p.setColor(t.colors[bar.color]);
            p.setAlpha(t.barAlpha);
            c.drawRoundRect(x,y,right,y+band-1,3,3,p);
            p.setColor(t.colors[bar.color]);
            String text = bar.title.replace('\n',' ');
            float available = right-x-4;
            float size = Math.min(13, band*.76f);
            p.setTextSize(size);
            if (p.measureText(text) > available) {
                p.setTextSize(Math.min(size, Math.max(10f, size*available/p.measureText(text))));
            }
            if (p.measureText(text) > available) {
                int count = p.breakText(text,true,available-p.measureText("…"),null);
                if (count > 0 && Character.isHighSurrogate(text.charAt(count-1))) count--;
                text = text.substring(0,count).trim()+"…";
            }
            c.save();
            c.clipRect(x,y,right,y+band-1);
            c.drawText(text,x+2,y+(band-1-p.ascent()-p.descent())/2,p);
            c.restore();
        }
        return image;
    }
}
