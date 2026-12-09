package com.codit.app;

import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;

/**
 * Troca o ícone do launcher entre os aliases do AndroidManifest
 * (`LauncherDefault` e `LauncherChristmas`).
 *
 * O front-end só registra o pedido; a troca acontece quando o app sai da tela
 * (`MainActivity.onStop`), porque alguns launchers fecham o app ou recriam o
 * atalho quando o componente de entrada muda.
 */
final class LauncherIconSwitcher {

    static final String VARIANT_DEFAULT = "default";
    static final String VARIANT_CHRISTMAS = "christmas";

    private static final String PREFS = "codit_launcher_icon";
    private static final String KEY_VARIANT = "variant";
    private static final String ALIAS_DEFAULT = "com.codit.app.LauncherDefault";
    private static final String ALIAS_CHRISTMAS = "com.codit.app.LauncherChristmas";

    private LauncherIconSwitcher() {}

    static void request(Context context, String variant) {
        String normalized = VARIANT_CHRISTMAS.equals(variant) ? VARIANT_CHRISTMAS : VARIANT_DEFAULT;
        prefs(context).edit().putString(KEY_VARIANT, normalized).apply();
    }

    static void applyPending(Context context) {
        String wanted = prefs(context).getString(KEY_VARIANT, null);
        if (wanted == null) {
            return;
        }
        boolean christmas = VARIANT_CHRISTMAS.equals(wanted);
        String packageName = context.getPackageName();
        ComponentName enable = new ComponentName(packageName, christmas ? ALIAS_CHRISTMAS : ALIAS_DEFAULT);
        ComponentName disable = new ComponentName(packageName, christmas ? ALIAS_DEFAULT : ALIAS_CHRISTMAS);
        PackageManager pm = context.getPackageManager();
        try {
            if (isEnabled(pm, enable, !christmas) && !isEnabled(pm, disable, christmas)) {
                return;
            }
            // Habilita o novo antes de desabilitar o antigo: nunca fica sem ícone.
            pm.setComponentEnabledSetting(
                enable, PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP);
            pm.setComponentEnabledSetting(
                disable, PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP);
        } catch (RuntimeException ignored) {
            // Alias ausente (build antigo) ou launcher sem suporte: mantém o ícone atual.
        }
    }

    private static boolean isEnabled(PackageManager pm, ComponentName component, boolean manifestDefault) {
        int state = pm.getComponentEnabledSetting(component);
        if (state == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT) {
            return manifestDefault;
        }
        return state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED;
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
