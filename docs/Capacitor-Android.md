# Capacitor & Android Nativo — Codit (`TCC-Codit`)

## 1. Configuração Capacitor & Build Android (`v0.1.33`)

- **`capacitor.config.ts`:** `appId: "com.codit.app"`, `appName: "Codit"`, `webDir: "out"`, `server.androidScheme: "https"`, `SystemBars.insetsHandling: "disable"`, `LocalNotifications` (`ic_stat_codit`, `#8B6BFF`), `PushNotifications.presentationOptions: []`.
- **`android/app/build.gradle`:** `versionCode 34`, `versionName "0.1.33"`, `outputFileName = "Codit-mobile.apk"`, `com.google.firebase:firebase-messaging:25.0.1` + `google-services.json`.
- Antes de `npm run android:sync`, configure `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` no ambiente de build; o APK contém a configuração presente durante `npm run build`.
- **Ponte `window.CoditNative` (`MainActivity.java` & `src/lib/codit-native-bridge.ts`):**
  - Safe-area/IME (`getInsets`), Screen Share `MediaProjection` (`isScreenCaptureSupported`, `startScreenCapture`, `stopScreenCapture`, `getScreenFrameSeq`, `getScreenFrameDataUrl`, `getScreenDimensions`), Sessão REST (`syncAuthSession`, `clearAuthSession`), Notificações/Chamadas (`showRichNotification`, `dismissNotificationTag`, `startOrUpdateCallNotification`, `stopCallNotification`, `consumePendingNavigationHref`).
  - Eventos WebView: `codit:native-screen-{started,stopped,cancelled,error}`, `codit:native-call-action`, `codit:native-reply-sent`, `codit:native-notification-reply`, `codit:native-navigate`.

---

## 2. Permissões & Serviços (`AndroidManifest.xml`)

- **Permissões:** `INTERNET`, `ACCESS_WIFI_STATE`, `POST_NOTIFICATIONS`, `VIBRATE`, `WAKE_LOCK`, `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`, `CAMERA`, `FOREGROUND_SERVICE` + `_MEDIA_PROJECTION`, `_MICROPHONE`, `_MEDIA_PLAYBACK`, `_CAMERA`.
- **Serviços & Receivers:** `CoditFirebaseMessagingService` (substitui o serviço padrão do Capacitor), `ScreenCaptureService`, `CallForegroundService` (`NOTIFICATION_ID = 4101`), `NotificationActionReceiver` (`ACTION_DIRECT_REPLY`, `ACTION_CALL_TOGGLE_MUTE`, `ACTION_CALL_HANGUP`).
- **Hardening:** `allowBackup="false"`, `usesCleartextTraffic="false"`, `network_security_config.xml`, header CSP injetado no `BridgeWebViewClient`, tokens cifrados via `AndroidKeyStore` AES-GCM (`NativeSessionStore`), `Intent`s internos assinados em `MainActivity`, `VISIBILITY_PRIVATE` em notificações, allowlist de hosts em `NotificationAvatarLoader`, Deep Link `com.codit.app://auth/callback` e App Links `https://codit-omega.vercel.app/auth/native-callback` (`autoVerify="true"`).

---

## 3. Comandos & Diferenças Web vs. WebView

- **Build & Sync:** `npm run android:sync` (`npm run build` + `cap sync android`); build APK em `android/` via `.\gradlew.bat assembleDebug` / `assembleRelease`.
- **Diferenças Críticas:**
  - `CapacitorHttp.get` usado em `app-updater.ts` para evitar CORS ao baixar `latest.json`.
  - `ScreenCaptureService` supre a ausência de `getDisplayMedia` na WebView Android.
  - Pyodide WASM roda em Web Worker (`https://cdn.jsdelivr.net/pyodide/v0.27.4/full/`) sobre esquema `https://localhost` do Capacitor.
  - Câmera e microfone estão alinhados e habilitados nas 3 plataformas (Web, Android `CoditWebChromeClient` e Tauri `src-tauri/src/lib.rs`).

## 4. Navegação
[[INDEX]] · [[Auth-Seguranca]] · [[Backend]] · [[Frontend]] · [[Fluxos-Criticos]] · [[STATE]]
