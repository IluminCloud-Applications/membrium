import { useEffect, useState, useCallback, lazy, Suspense } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import { LoginPage } from "@/pages/login";
import { QuickAccessPage } from "@/pages/quick-access";
import { ChangePasswordPage } from "@/pages/change-password";
import { EventInvitePage } from "@/pages/event/EventInvitePage";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AuthRedirect } from "@/components/auth/AuthRedirect";
import { YouTubeCallbackPage } from "@/pages/settings/YouTubeCallbackPage";
import { authService } from "@/services/authService";
import { customizationService } from "@/services/customization";

const SetupPage = lazy(() => import("@/pages/setup").then((m) => ({ default: m.SetupPage })));
const MaintenancePage = lazy(() => import("@/pages/maintenance").then((m) => ({ default: m.MaintenancePage })));
const AdminRoutes = lazy(() => import("./routes/AdminRoutes").then((m) => ({ default: m.AdminRoutes })));
const MemberRoutes = lazy(() => import("./routes/MemberRoutes").then((m) => ({ default: m.MemberRoutes })));

type AppState = "loading" | "setup" | "maintenance" | "ready";

export default function App() {
  const [appState, setAppState] = useState<AppState>("loading");
  const [platformName, setPlatformName] = useState("Área de Membros");

  useEffect(() => {
    async function loadMeta() {
      try {
        const config = await customizationService.getLoginConfig();
        if (config.favicon) {
          const faviconUrl = `/static/uploads/${config.favicon}`;
          
          // Update favicon
          let link: HTMLLinkElement | null = document.querySelector("link[rel*='icon']");
          if (!link) {
            link = document.createElement('link');
            link.rel = 'icon';
            document.head.appendChild(link);
          }
          link.href = faviconUrl;

          // Update og:image
          let ogImage: HTMLMetaElement | null = document.querySelector("meta[property='og:image']");
          if (!ogImage) {
            ogImage = document.createElement('meta');
            ogImage.setAttribute('property', 'og:image');
            document.head.appendChild(ogImage);
          }
          // The base URL for the OG image
          const origin = window.location.origin;
          ogImage.setAttribute('content', `${origin}${faviconUrl}`);
        }
      } catch (err) {
        // Silent error
      }
    }
    loadMeta();
  }, []);

  const checkInstallation = useCallback(async () => {
    try {
      const response = await authService.checkInstall();
      if (response.installed) {
        setPlatformName(response.platform_name || "Área de Membros");
        setAppState("ready");
      } else {
        // Server explicitly responded with installed=false — safe to show setup
        setAppState("setup");
      }
    } catch {
      // Any error (network error, proxy 502, server 500, etc.)
      // means we can't confirm install status → show maintenance.
      // Setup is ONLY shown when the server explicitly says installed=false.
      setAppState("maintenance");
    }
  }, []);

  useEffect(() => {
    checkInstallation();
  }, [checkInstallation]);

  useEffect(() => {
    document.title = platformName;
  }, [platformName]);

  /** Called by MaintenancePage — returns true if backend is back online */
  const checkConnection = useCallback(async (): Promise<boolean> => {
    try {
      const response = await authService.checkInstall();
      if (response.installed) {
        setPlatformName(response.platform_name || "Área de Membros");
        return true;
      }
      // Server is up and says not installed — go to setup
      setAppState("setup");
      return true;
    } catch {
      // Still offline
      return false;
    }
  }, []);

  function handleSetupComplete() {
    setAppState("loading");
    checkInstallation();
  }

  function handleReconnected() {
    setAppState("loading");
    checkInstallation();
  }

  if (appState === "loading") {
    return <LoadingScreen />;
  }

  if (appState === "maintenance") {
    return (
      <Suspense fallback={<LoadingScreen />}>
        <MaintenancePage
          onReconnected={handleReconnected}
          checkConnection={checkConnection}
        />
      </Suspense>
    );
  }

  return (
    <BrowserRouter>
      <Suspense fallback={<LoadingScreen />}>
        <Routes>
        {appState === "setup" ? (
          <>
            <Route
              path="/install"
              element={<SetupPage onSetupComplete={handleSetupComplete} />}
            />
            <Route path="*" element={<Navigate to="/install" replace />} />
          </>
        ) : (
          <>
            <Route
              path="/login"
              element={<LoginPage platformName={platformName} />}
            />

            {/* Quick access — auto-auth by UUID */}
            <Route
              path="/quick-access/:uuid"
              element={<QuickAccessPage />}
            />

            {/* YouTube OAuth callback (popup, no auth needed) */}
            <Route
              path="/auth/youtube/callback"
              element={<YouTubeCallbackPage />}
            />

            {/* Change password via recovery link (no auth needed) */}
            <Route
              path="/change-password"
              element={<ChangePasswordPage />}
            />

            {/* Public event invite page */}
            <Route
              path="/e/:eventId"
              element={<EventInvitePage />}
            />

            {/* Admin routes — protected, admin only */}
            <Route
              path="/admin/*"
              element={
                <ProtectedRoute allowedType="admin">
                  <AdminRoutes platformName={platformName} />
                </ProtectedRoute>
              }
            />

            {/* Student member area — protected, student only */}
            <Route
              path="/member/*"
              element={
                <ProtectedRoute allowedType="student">
                  <MemberRoutes />
                </ProtectedRoute>
              }
            />

            <Route path="/install" element={<Navigate to="/login" replace />} />
            {/* Root redirect — checks auth and sends to correct area */}
            <Route path="/" element={<AuthRedirect />} />
            <Route path="*" element={<Navigate to="/login" replace />} />
          </>
        )}
      </Routes>
      </Suspense>
      <Toaster position="top-right" richColors />
    </BrowserRouter>
  );
}

function LoadingScreen() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="flex flex-col items-center gap-4 animate-fade-in">
        <img src="/favicon.webp" alt="" className="w-12 h-12 animate-pulse" />
        <p className="text-sm text-muted-foreground">Carregando...</p>
      </div>
    </div>
  );
}
