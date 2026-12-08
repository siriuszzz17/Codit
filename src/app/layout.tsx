import type { Metadata, Viewport } from "next";
import { PresenceHeartbeat } from "@/components/profile/presence-heartbeat";
import { DownloadTray } from "@/components/downloads/download-tray";
import { UiFeedbackBridge } from "@/components/feedback/ui-feedback-bridge";
import { AnnouncementBanner } from "@/components/layout/announcement-banner";
import { WhatsNewDialog } from "@/components/layout/whats-new-dialog";
import { Geist, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { AppShell } from "@/components/layout/top-navbar";
import { GlobalCallOverlay } from "@/components/messaging/global-call-overlay";
import { AppUpdateModal } from "@/components/native/app-update-modal";
import { NativeInsetsSync } from "@/components/native/native-insets-sync";
import { NotificationToastViewport } from "@/components/notifications/notification-toast-viewport";
import { ObservabilityErrorObserver } from "@/components/observability/observability-error-observer";
import { MfaGate } from "@/components/auth/mfa-gate";
import { PrivacyConsentGate } from "@/components/privacy/privacy-consent-gate";
import { OfflineBanner } from "@/components/pwa/offline-banner";
import { ServiceWorkerRegister } from "@/components/pwa/service-worker-register";
import { TelemetryErrorObserver } from "@/components/telemetry/telemetry-error-observer";
import { AuthProvider } from "@/modules/auth/auth-provider";
import { I18nProvider } from "@/modules/i18n/i18n-provider";
import { VoiceCallProvider } from "@/modules/messaging/voice-call-provider";
import { NotificationsProvider } from "@/modules/notifications/notifications-provider";
import { AccessibilityApplier } from "@/modules/settings/accessibility-applier";
import { AppearanceProvider } from "@/modules/theme/appearance-provider";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

const geist = Geist({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-geist",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Codit — Programação, IA e Carreira Tech",
    template: "%s | Codit",
  },
  description:
    "Plataforma educacional e rede de estudos Mobile-First para aprender programação, criar projetos no Sandbox e colaborar com amigos.",
  applicationName: "Codit",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Codit",
  },
  icons: {
    icon: [
      { url: "/icons/octopy-mark.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192x192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [
      {
        url: "/icons/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F8F8F6" },
    { media: "(prefers-color-scheme: dark)", color: "#0D0E11" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      suppressHydrationWarning
      className={`${plusJakarta.variable} ${geist.variable} ${jetbrainsMono.variable}`}
    >
      <body className="codit-app-shell bg-[var(--bg-canvas)] text-[var(--text-primary)] antialiased">
        <AccessibilityApplier />
        <AuthProvider>
          <I18nProvider>
            <AppearanceProvider>
              <NotificationsProvider>
                <VoiceCallProvider>
                  <div className="codit-app-content flex min-h-dvh flex-col">
                    <PresenceHeartbeat />
                    <DownloadTray />
                    <TelemetryErrorObserver />
                    <ObservabilityErrorObserver />
                    <NativeInsetsSync />
                    <ServiceWorkerRegister />
                    <OfflineBanner />
                    <AnnouncementBanner />
                    <AppUpdateModal />
                    <WhatsNewDialog />
                    <PrivacyConsentGate />
                    <MfaGate />
                    <NotificationToastViewport />
                    <UiFeedbackBridge />
                    <GlobalCallOverlay />
                    <AppShell>{children}</AppShell>
                  </div>
                </VoiceCallProvider>
              </NotificationsProvider>
            </AppearanceProvider>
          </I18nProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
