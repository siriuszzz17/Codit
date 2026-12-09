"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { MfaGate } from "@/components/auth/mfa-gate";
import { DownloadTray } from "@/components/downloads/download-tray";
import { UiFeedbackBridge } from "@/components/feedback/ui-feedback-bridge";
import { AnnouncementBanner } from "@/components/layout/announcement-banner";
import { AppShell } from "@/components/layout/top-navbar";
import { WhatsNewDialog } from "@/components/layout/whats-new-dialog";
import { GlobalCallOverlay } from "@/components/messaging/global-call-overlay";
import { AppUpdateModal } from "@/components/native/app-update-modal";
import { NativeInsetsSync } from "@/components/native/native-insets-sync";
import { NotificationToastViewport } from "@/components/notifications/notification-toast-viewport";
import { ObservabilityErrorObserver } from "@/components/observability/observability-error-observer";
import { PrivacyConsentGate } from "@/components/privacy/privacy-consent-gate";
import { PresenceHeartbeat } from "@/components/profile/presence-heartbeat";
import { OfflineBanner } from "@/components/pwa/offline-banner";
import { ServiceWorkerRegister } from "@/components/pwa/service-worker-register";
import { TelemetryErrorObserver } from "@/components/telemetry/telemetry-error-observer";
import { isIsolatedToolWindowPath } from "@/lib/navigation";
import { VoiceCallProvider } from "@/modules/messaging/voice-call-provider";
import { NotificationsProvider } from "@/modules/notifications/notifications-provider";

/**
 * Camadas globais do app. A janela de ferramentas locais do desktop (SEC-01)
 * recebe só a página: sem notificações, chamadas, chat ou presença, para nunca
 * exibir conteúdo de outras pessoas onde há acesso a terminal e agentes.
 */
export function AppChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  if (isIsolatedToolWindowPath(pathname)) {
    return (
      <div className="codit-app-content flex min-h-dvh flex-col">
        <TelemetryErrorObserver />
        <ObservabilityErrorObserver />
        {children}
      </div>
    );
  }

  return (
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
  );
}
