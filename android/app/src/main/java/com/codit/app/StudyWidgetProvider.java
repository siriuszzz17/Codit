package com.codit.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Resources;
import android.os.Build;
import android.os.Bundle;
import android.util.SizeF;
import android.view.View;
import android.widget.RemoteViews;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;
import java.util.regex.Pattern;
import org.json.JSONObject;

/**
 * Widget da tela inicial com sequência, meta do dia e próxima lição.
 *
 * O front (`src/lib/native-widget.ts`) envia um JSON pequeno pela ponte
 * `CoditNative.updateWidget`; aqui ele é validado de novo (tamanho, campos,
 * tipos e faixas) e gravado em `SharedPreferences` privadas. Nada de dado
 * pessoal: só números e o título da lição. Logout/`clearAuthSession` limpa.
 *
 * O toque abre a `MainActivity` com {@link #ACTION_OPEN_FROM_WIDGET}, sem
 * extras: a rota vem destas preferências (validadas na escrita e na leitura),
 * então outro app que dispare a mesma ação só consegue abrir a próxima lição.
 */
public class StudyWidgetProvider extends AppWidgetProvider {

    public static final String ACTION_OPEN_FROM_WIDGET = "com.codit.app.action.OPEN_FROM_WIDGET";

    static final int MAX_PAYLOAD_CHARS = 2048;
    static final int MAX_TITLE_CODE_POINTS = 80;
    static final int MAX_HREF_CHARS = 200;
    static final int MAX_STREAK = 99999;
    static final int MAX_GOAL = 99;
    static final String DEFAULT_HREF = "/trilhas";

    private static final String PREFS = "codit_study_widget";
    private static final String KEY_HAS_DATA = "has_data";
    private static final String KEY_STREAK = "streak";
    private static final String KEY_GOAL_DONE = "goal_done";
    private static final String KEY_GOAL_TARGET = "goal_target";
    private static final String KEY_STUDIED_TODAY = "studied_today";
    private static final String KEY_TITLE = "next_title";
    private static final String KEY_HREF = "next_href";
    private static final String KEY_UPDATED_AT = "updated_at_ms";

    private static final int SMALL_MAX_HEIGHT_DP = 100;

    // Mesma regra de `isSafeWidgetHref` em src/lib/native-widget.ts.
    private static final Pattern SAFE_HREF =
        Pattern.compile("^/trilhas(?:[/?#][A-Za-z0-9\\-._~/?#=&%+!*'()]*)?$");
    private static final Pattern UNSAFE_TEXT =
        Pattern.compile("[\\u0000-\\u001f\\u007f-\\u009f\\u200e\\u200f\\u202a-\\u202e\\u2066-\\u2069]");
    private static final Set<String> ALLOWED_KEYS = new HashSet<>();

    static {
        String[] keys = {
            "v", "streak", "goalDone", "goalTarget", "studiedToday",
            "nextLessonTitle", "nextLessonHref", "updatedAt",
        };
        for (String key : keys) {
            ALLOWED_KEYS.add(key);
        }
    }

    // ------------------------------------------------------------------
    // Escrita (ponte) e limpeza (logout)
    // ------------------------------------------------------------------

    /** Valida e grava o retrato; devolve false (sem gravar) se algo não bater. */
    public static boolean saveFromJson(@NonNull Context context, @Nullable String rawJson) {
        Snapshot snapshot = parse(rawJson);
        if (snapshot == null) {
            return false;
        }
        prefs(context)
            .edit()
            .putBoolean(KEY_HAS_DATA, true)
            .putInt(KEY_STREAK, snapshot.streak)
            .putInt(KEY_GOAL_DONE, snapshot.goalDone)
            .putInt(KEY_GOAL_TARGET, snapshot.goalTarget)
            .putBoolean(KEY_STUDIED_TODAY, snapshot.studiedToday)
            .putString(KEY_TITLE, snapshot.title)
            .putString(KEY_HREF, snapshot.href)
            .putLong(KEY_UPDATED_AT, snapshot.updatedAtMs)
            .apply();
        refreshAll(context);
        return true;
    }

    /** Volta ao estado vazio ("Abra o Codit para começar"). */
    public static void clear(@NonNull Context context) {
        prefs(context).edit().clear().apply();
        refreshAll(context);
    }

    /** Rota interna para abrir no toque; null sem dados. Revalida o que foi lido. */
    @Nullable
    public static String readSafeHref(@NonNull Context context) {
        SharedPreferences prefs = prefs(context);
        if (!prefs.getBoolean(KEY_HAS_DATA, false)) {
            return null;
        }
        String href = prefs.getString(KEY_HREF, null);
        return isSafeHref(href) ? href : DEFAULT_HREF;
    }

    static boolean isSafeHref(@Nullable String href) {
        return href != null
            && !href.isEmpty()
            && href.length() <= MAX_HREF_CHARS
            && SAFE_HREF.matcher(href).matches();
    }

    // ------------------------------------------------------------------
    // Validação do JSON recebido pela ponte
    // ------------------------------------------------------------------

    static final class Snapshot {
        int streak;
        int goalDone;
        int goalTarget;
        boolean studiedToday;
        @Nullable String title;
        @Nullable String href;
        long updatedAtMs;
    }

    @Nullable
    static Snapshot parse(@Nullable String rawJson) {
        if (rawJson == null || rawJson.isEmpty() || rawJson.length() > MAX_PAYLOAD_CHARS) {
            return null;
        }
        try {
            JSONObject obj = new JSONObject(rawJson);
            Iterator<String> keys = obj.keys();
            while (keys.hasNext()) {
                if (!ALLOWED_KEYS.contains(keys.next())) {
                    return null;
                }
            }
            Integer version = readInt(obj, "v", 1);
            if (version == null || version != 1) {
                return null;
            }
            Snapshot s = new Snapshot();
            Integer streak = readInt(obj, "streak", MAX_STREAK);
            Integer goalTarget = readInt(obj, "goalTarget", MAX_GOAL);
            Integer goalDone = readInt(obj, "goalDone", MAX_GOAL);
            Object studied = obj.opt("studiedToday");
            if (streak == null || goalTarget == null || goalDone == null || !(studied instanceof Boolean)) {
                return null;
            }
            s.streak = streak;
            s.goalTarget = goalTarget;
            s.goalDone = Math.min(goalDone, goalTarget);
            s.studiedToday = (Boolean) studied;

            Object title = obj.opt("nextLessonTitle");
            if (title == null || title == JSONObject.NULL) {
                s.title = null;
            } else if (title instanceof String) {
                s.title = cleanTitle((String) title);
            } else {
                return null;
            }

            Object href = obj.opt("nextLessonHref");
            if (href == null || href == JSONObject.NULL) {
                s.href = null;
            } else if (href instanceof String && isSafeHref((String) href)) {
                s.href = (String) href;
            } else {
                return null;
            }

            Object updatedAt = obj.opt("updatedAt");
            if (!(updatedAt instanceof String)) {
                return null;
            }
            long updatedAtMs = parseIsoUtc((String) updatedAt);
            if (updatedAtMs <= 0) {
                return null;
            }
            s.updatedAtMs = updatedAtMs;
            return s;
        } catch (Exception err) {
            return null;
        }
    }

    /** Inteiro não negativo até `max`; null se ausente, fracionário ou de outro tipo. */
    @Nullable
    private static Integer readInt(JSONObject obj, String key, int max) {
        Object value = obj.opt(key);
        if (!(value instanceof Integer) && !(value instanceof Long)) {
            return null;
        }
        long number = ((Number) value).longValue();
        if (number < 0 || number > max) {
            return null;
        }
        return (int) number;
    }

    @Nullable
    private static String cleanTitle(String raw) {
        String text = UNSAFE_TEXT.matcher(raw).replaceAll("").replaceAll("\\s+", " ").trim();
        if (text.isEmpty()) {
            return null;
        }
        int count = text.codePointCount(0, text.length());
        if (count > MAX_TITLE_CODE_POINTS) {
            text = text.substring(0, text.offsetByCodePoints(0, MAX_TITLE_CODE_POINTS)).trim();
        }
        return text;
    }

    /** `Date.toISOString()` do JS: `2026-12-10T15:00:00.000Z`. */
    private static long parseIsoUtc(String value) {
        if (value.length() > 40) {
            return -1;
        }
        String[] patterns = {"yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", "yyyy-MM-dd'T'HH:mm:ss'Z'"};
        for (String pattern : patterns) {
            SimpleDateFormat format = new SimpleDateFormat(pattern, Locale.US);
            format.setTimeZone(TimeZone.getTimeZone("UTC"));
            format.setLenient(false);
            try {
                Date date = format.parse(value);
                if (date != null) {
                    return date.getTime();
                }
            } catch (ParseException ignored) {
                // tenta o próximo formato
            }
        }
        return -1;
    }

    // ------------------------------------------------------------------
    // Ciclo de vida do widget
    // ------------------------------------------------------------------

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        for (int id : appWidgetIds) {
            render(context, manager, id);
        }
    }

    @Override
    public void onAppWidgetOptionsChanged(
        Context context,
        AppWidgetManager manager,
        int appWidgetId,
        Bundle newOptions
    ) {
        render(context, manager, appWidgetId);
    }

    static void refreshAll(@NonNull Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) {
            return;
        }
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, StudyWidgetProvider.class));
        for (int id : ids) {
            render(context, manager, id);
        }
    }

    private static void render(Context context, AppWidgetManager manager, int appWidgetId) {
        try {
            RemoteViews views;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                // Android 12+: o launcher escolhe o layout pelo tamanho real.
                Map<SizeF, RemoteViews> bySize = new HashMap<>();
                bySize.put(new SizeF(110f, 40f), build(context, false));
                bySize.put(new SizeF(110f, SMALL_MAX_HEIGHT_DP), build(context, true));
                views = new RemoteViews(bySize);
            } else {
                Bundle options = manager.getAppWidgetOptions(appWidgetId);
                int minHeight = options == null
                    ? 0
                    : options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0);
                views = build(context, minHeight >= SMALL_MAX_HEIGHT_DP);
            }
            manager.updateAppWidget(appWidgetId, views);
        } catch (RuntimeException ignored) {
            // Launcher indisponível ou widget removido no meio da atualização.
        }
    }

    private static RemoteViews build(Context context, boolean large) {
        RemoteViews views = new RemoteViews(
            context.getPackageName(),
            large ? R.layout.codit_study_widget_large : R.layout.codit_study_widget_small
        );
        views.setOnClickPendingIntent(R.id.widget_root, openAppIntent(context));

        SharedPreferences prefs = prefs(context);
        Resources res = context.getResources();
        if (!prefs.getBoolean(KEY_HAS_DATA, false)) {
            views.setViewVisibility(R.id.widget_content, View.GONE);
            views.setViewVisibility(R.id.widget_empty, View.VISIBLE);
            return views;
        }
        views.setViewVisibility(R.id.widget_content, View.VISIBLE);
        views.setViewVisibility(R.id.widget_empty, View.GONE);

        int streak = prefs.getInt(KEY_STREAK, 0);
        views.setTextViewText(R.id.widget_streak, String.valueOf(streak));
        views.setTextViewText(
            R.id.widget_streak_label,
            res.getQuantityString(R.plurals.codit_widget_days, streak)
        );

        // Virada de dia: "estudou hoje" gravado ontem vira "estude hoje" e a meta zera.
        boolean sameDay = isSameLocalDay(prefs.getLong(KEY_UPDATED_AT, 0L), System.currentTimeMillis());
        boolean studiedToday = sameDay && prefs.getBoolean(KEY_STUDIED_TODAY, false);
        views.setTextViewText(
            R.id.widget_status,
            res.getString(studiedToday ? R.string.codit_widget_studied_today : R.string.codit_widget_study_today)
        );

        int goalTarget = prefs.getInt(KEY_GOAL_TARGET, 0);
        int goalDone = sameDay ? prefs.getInt(KEY_GOAL_DONE, 0) : 0;
        if (goalTarget > 0) {
            views.setViewVisibility(R.id.widget_goal_row, View.VISIBLE);
            views.setProgressBar(R.id.widget_goal_bar, goalTarget, Math.min(goalDone, goalTarget), false);
            views.setTextViewText(
                R.id.widget_goal_text,
                res.getString(R.string.codit_widget_goal_progress, goalDone, goalTarget)
            );
        } else {
            views.setViewVisibility(R.id.widget_goal_row, View.GONE);
        }

        if (large) {
            String title = prefs.getString(KEY_TITLE, null);
            views.setTextViewText(
                R.id.widget_next_title,
                title != null ? title : res.getString(R.string.codit_widget_continue_track)
            );
        }
        return views;
    }

    static boolean isSameLocalDay(long firstMs, long secondMs) {
        if (firstMs <= 0) {
            return false;
        }
        Calendar a = Calendar.getInstance();
        a.setTimeInMillis(firstMs);
        Calendar b = Calendar.getInstance();
        b.setTimeInMillis(secondMs);
        return a.get(Calendar.YEAR) == b.get(Calendar.YEAR)
            && a.get(Calendar.DAY_OF_YEAR) == b.get(Calendar.DAY_OF_YEAR);
    }

    private static PendingIntent openAppIntent(Context context) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setAction(ACTION_OPEN_FROM_WIDGET);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getActivity(context, 4201, intent, flags);
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
