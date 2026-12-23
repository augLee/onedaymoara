package kr.haru.moawidgets;

import android.graphics.*;
import android.text.TextPaint;
import java.time.LocalDate;

final class MonthImage {
    private static final int BLUE = 0xff345edb, RED = 0xffba4037, INK = 0xff20283b, MUTED = 0xff62718a;
    private static final int[] COLORS = {0xff3451b2,0xff0b7568,0xff6e56cf,0xffbe2a7d,0xffce2c31,
        0xffb5461a,0xff8a5c00,0xff18794e,0xff60646c,0xff1c2024};

    static Bitmap draw(Agenda month, int width, int height, float density, int lanes) {
        // RemoteViews의 비트맵 크기를 제한하면서 위젯의 가로세로 비율을 유지한다.
        float scale = Math.min(density, 900f / Math.max(width, height));
        Bitmap image = Bitmap.createBitmap(Math.round(width * scale), Math.round(height * scale), Bitmap.Config.RGB_565);
        Canvas c = new Canvas(image);
        c.drawColor(Color.WHITE);
        c.scale(scale, scale);
        TextPaint p = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        p.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        p.setTextAlign(Paint.Align.CENTER);
        float cell = width / 7f, row = (height - 20f) / month.weeks;
        float radius = Math.min(13f, row * .25f);
        float band = Math.min(21f, (row - 2*radius - 2) / lanes);
        for (int i = 0; i < 7; i++) {
            p.setTextSize(13);
            p.setColor(i == 0 ? RED : i == 6 ? BLUE : MUTED);
            c.drawText("일월화수목금토".substring(i,i+1), cell*(i+.5f), 15, p);
        }
        for (int i = 0; i < 7*month.weeks; i++) {
            LocalDate date = month.first.plusDays(i - month.offset);
            float x = cell*(i%7+.5f), y = 20 + row*(i/7);
            if (i%7 == 0) {
                p.setColor(0xffe5eaf1);
                c.drawLine(0,y,width,y,p);
            }
            int color = i%7 == 0 ? RED : i%7 == 6 ? BLUE : INK;
            if (date.getMonth() != month.first.getMonth()) color = 0xffadb8c9;
            if (date.equals(month.today)) {
                p.setColor(BLUE);
                c.drawCircle(x,y+radius+1,radius,p);
                color = Color.WHITE;
            }
            p.setColor(color);
            p.setTextSize(radius*1.26f);
            c.drawText(String.valueOf(date.getDayOfMonth()),x,y+radius*1.44f+1,p);
            if (month.extra[i] > 0) {
                p.setColor(MUTED);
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
            p.setColor(COLORS[bar.color]);
            p.setAlpha(36);
            c.drawRoundRect(x,y,right,y+band-1,3,3,p);
            p.setColor(COLORS[bar.color]);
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
