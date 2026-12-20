package ru.su35.mobile;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

public class MainActivity extends Activity {
    private static final String AMETHYST = "org.angelauramc.amethyst";
    private static final String AMETHYST_DEBUG = "org.angelauramc.amethyst.debug";
    private static final int BG = Color.rgb(8, 10, 13);
    private static final int CARD = Color.rgb(18, 22, 28);
    private static final int ACCENT = Color.rgb(217, 163, 107);
    private LinearLayout root;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(BG);
        getWindow().setNavigationBarColor(BG);
        buildUi();
    }

    private void buildUi() {
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(20), dp(18), dp(20), dp(28));
        root.setBackgroundColor(BG);
        scroll.addView(root);
        setContentView(scroll);

        TextView eyebrow = text("SU35 CLIENT  /  MOBILE", 12, ACCENT, true);
        root.addView(eyebrow, params(-1, -2, 0, 0, 0, 8));

        TextView title = text("Minecraft.\nВ твоём кармане.", 31, Color.WHITE, true);
        root.addView(title, params(-1, -2, 0, 0, 0, 8));

        TextView subtitle = text("Мобильная панель SU35 для Minecraft Java. Установи игровой движок, настрой управление и запускай свою сборку.", 14, 0xFF9BA4AF, false);
        root.addView(subtitle, params(-1, -2, 0, 0, 0, 20));

        LinearLayout status = card();
        TextView statusTitle = text("ИГРОВОЙ ДВИЖОК", 11, ACCENT, true);
        status.addView(statusTitle);
        TextView statusBody = text(isAmethystInstalled() ? "Amethyst обнаружен. Можно открыть Minecraft Java." : "Нужен Amethyst — совместимый Android runtime для Minecraft Java.", 14, Color.WHITE, false);
        statusBody.setPadding(0, dp(8), 0, dp(12));
        status.addView(statusBody);
        Button play = button(isAmethystInstalled() ? "▶  ЗАПУСТИТЬ MINECRAFT" : "УСТАНОВИТЬ ИГРОВОЙ ДВИЖОК");
        play.setOnClickListener(v -> {
            if (isAmethystInstalled()) launchAmethyst();
            else openEnginePage();
        });
        status.addView(play);
        root.addView(status, params(-1, -2, 0, 0, 0, 14));

        addSection("МОЁ УПРАВЛЕНИЕ", "Сенсорный пресет для телефона: джойстик, прыжок, атака, использование предмета, инвентарь и приседание.");
        Button controls = button("Импортировать SU35 Touch Controls");
        controls.setOnClickListener(v -> importTouchPreset());
        root.addView(controls, params(-1, dp(54), 0, 0, 0, 18));

        addSection("КАТАЛОГИ", "Открывай каталоги модов, шейдеров и ресурспаков. Установка в игровые папки будет подключаться через выбранный runtime.");
        addAction("Моды", "Каталог проектов Modrinth", "https://modrinth.com/mods");
        addAction("Шейдеры", "Шейдерпаки для совместимых версий", "https://modrinth.com/shaders");
        addAction("Ресурспаки", "Текстуры и наборы ресурсов", "https://modrinth.com/resourcepacks");

        TextView note = text("SU35 MOBILE 0.1.0  •  Android 8.0+", 11, 0xFF69727D, false);
        note.setGravity(Gravity.CENTER);
        root.addView(note, params(-1, -2, 0, dp(24), 0, 0));
    }

    private void addSection(String title, String body) {
        TextView heading = text(title, 12, ACCENT, true);
        root.addView(heading, params(-1, -2, 0, 0, 0, 6));
        TextView description = text(body, 13, 0xFF9BA4AF, false);
        root.addView(description, params(-1, -2, 0, 0, 0, 10));
    }

    private void addAction(String title, String description, String url) {
        LinearLayout item = card();
        item.setOrientation(LinearLayout.HORIZONTAL);
        item.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout labels = new LinearLayout(this);
        labels.setOrientation(LinearLayout.VERTICAL);
        labels.addView(text(title, 16, Color.WHITE, true));
        TextView sub = text(description, 12, 0xFF9BA4AF, false);
        sub.setPadding(0, dp(4), 0, 0);
        labels.addView(sub);
        item.addView(labels, new LinearLayout.LayoutParams(0, -2, 1));
        TextView arrow = text("↗", 22, ACCENT, true);
        item.addView(arrow);
        item.setOnClickListener(v -> openUrl(url));
        root.addView(item, params(-1, -2, 0, 0, 0, 9));
    }

    private void launchAmethyst() {
        Intent launch = getPackageManager().getLaunchIntentForPackage(AMETHYST);
        if (launch == null) launch = getPackageManager().getLaunchIntentForPackage(AMETHYST_DEBUG);
        if (launch == null) {
            Toast.makeText(this, "Не удалось открыть Amethyst. Проверь установку.", Toast.LENGTH_LONG).show();
            return;
        }
        try {
            startActivity(launch);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "Игровой движок не найден.", Toast.LENGTH_LONG).show();
        }
    }

    private boolean isAmethystInstalled() {
        try {
            getPackageManager().getPackageInfo(AMETHYST, 0);
            return true;
        } catch (Exception ignored) {
            try {
                getPackageManager().getPackageInfo(AMETHYST_DEBUG, 0);
                return true;
            } catch (Exception ignoredAgain) {
                return false;
            }
        }
    }

    private void openEnginePage() {
        openUrl("https://github.com/AngelAuraMC/Amethyst-Android");
        Toast.makeText(this, "Установи Amethyst, затем вернись в SU35.", Toast.LENGTH_LONG).show();
    }

    private void importTouchPreset() {
        try {
            File directory = new File(getCacheDir(), "controls");
            if (!directory.exists() && !directory.mkdirs()) throw new IllegalStateException("Не удалось создать временную папку.");
            File preset = new File(directory, "SU35-Touch.json");
            JSONObject layout = createTouchLayout();
            try (FileOutputStream stream = new FileOutputStream(preset)) {
                stream.write(layout.toString().getBytes(StandardCharsets.UTF_8));
            }
            Uri uri = FileProvider.getUriForFile(this, "ru.su35.mobile.fileprovider", preset);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setClassName(AMETHYST, "net.kdt.pojavlaunch.ImportControlActivity");
            intent.setDataAndType(uri, "application/json");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "Сначала установи Amethyst, чтобы импортировать управление.", Toast.LENGTH_LONG).show();
            openEnginePage();
        } catch (Exception e) {
            Toast.makeText(this, "Не получилось подготовить управление: " + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    private JSONObject createTouchLayout() throws Exception {
        JSONObject layout = new JSONObject();
        layout.put("version", 8);
        layout.put("scaledAt", 100.0f);
        JSONArray buttons = new JSONArray();
        buttons.put(control("ПРЫЖОК", new int[]{32,0,0,0}, "${right} - ${margin} * 2 - ${width}", "${bottom} - ${margin} * 2 - ${height}", 66, 66, false, false));
        buttons.put(control("АТАКА", new int[]{-3,0,0,0}, "${right} - ${margin} * 2 - ${width}", "${bottom} - ${margin} * 3 - ${height} * 2", 66, 66, false, true));
        buttons.put(control("ИСПОЛЬЗОВАТЬ", new int[]{-4,0,0,0}, "${right} - ${margin} * 3 - ${width} * 2", "${bottom} - ${margin} * 2 - ${height}", 62, 62, false, true));
        buttons.put(control("ИНВЕНТАРЬ", new int[]{69,0,0,0}, "${right} - ${margin} * 2 - ${width}", "${margin} * 2", 56, 48, false, true));
        buttons.put(control("ПРИСЕСТЬ", new int[]{340,0,0,0}, "${right} - ${margin} * 3 - ${width} * 2", "${bottom} - ${margin} * 3 - ${height} * 2", 62, 62, true, false));
        buttons.put(control("МЕНЮ", new int[]{-9,0,0,0}, "${right} - ${margin}", "${margin}", 64, 42, false, true));
        layout.put("mControlDataList", buttons);
        layout.put("mDrawerDataList", new JSONArray());

        JSONArray joysticks = new JSONArray();
        JSONObject joystick = control("ДВИЖЕНИЕ", new int[]{0,0,0,0}, "${margin}", "${bottom} - ${margin} * 2 - ${height}", 132, 132, false, false);
        joystick.put("forwardLock", true);
        joystick.put("absolute", false);
        joysticks.put(joystick);
        layout.put("mJoystickDataList", joysticks);
        return layout;
    }

    private JSONObject control(String name, int[] keys, String x, String y, float width, float height, boolean toggle, boolean swipe) throws Exception {
        JSONObject item = new JSONObject();
        item.put("name", name);
        JSONArray keycodes = new JSONArray();
        for (int key : keys) keycodes.put(key);
        item.put("keycodes", keycodes);
        item.put("dynamicX", x);
        item.put("dynamicY", y);
        item.put("width", width);
        item.put("height", height);
        item.put("isToggle", toggle);
        item.put("opacity", 0.88f);
        item.put("bgColor", 1291845632);
        item.put("strokeColor", -2518165);
        item.put("strokeWidth", 2.0f);
        item.put("cornerRadius", 100.0f);
        item.put("displayInGame", true);
        item.put("displayInMenu", false);
        item.put("isSwipeable", swipe);
        item.put("passThruEnabled", false);
        return item;
    }

    private void openUrl(String url) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        } catch (Exception e) {
            Toast.makeText(this, "Не удалось открыть ссылку.", Toast.LENGTH_SHORT).show();
        }
    }

    private LinearLayout card() {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(16), dp(16), dp(16), dp(16));
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(CARD);
        bg.setCornerRadius(dp(18));
        bg.setStroke(dp(1), 0xFF303640);
        card.setBackground(bg);
        return card;
    }

    private Button button(String label) {
        Button button = new Button(this);
        button.setText(label);
        button.setTextColor(Color.rgb(20, 17, 14));
        button.setTextSize(12);
        button.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        button.setAllCaps(false);
        button.setBackground(round(ACCENT, 14));
        button.setPadding(dp(10), 0, dp(10), 0);
        return button;
    }

    private GradientDrawable round(int color, int radius) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(color);
        d.setCornerRadius(dp(radius));
        return d;
    }

    private TextView text(String value, int size, int color, boolean bold) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(size);
        view.setTextColor(color);
        if (bold) view.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return view;
    }

    private LinearLayout.LayoutParams params(int width, int height, int left, int top, int right, int bottom) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(width < 0 ? width : dp(width), height < 0 ? height : dp(height));
        p.setMargins(dp(left), dp(top), dp(right), dp(bottom));
        return p;
    }

    private int dp(float value) {
        return (int) (value * getResources().getDisplayMetrics().density + 0.5f);
    }
}
