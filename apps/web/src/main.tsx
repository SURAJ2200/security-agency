import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import App from "./App";
import { AuthProvider } from "./lib/auth";
import { AppModeProvider } from "./lib/app-mode";
import { ToastProvider } from "@/components/ui/toast";
import { ConfirmModalProvider } from "@/components/ui/confirm-modal";
import "./index.css";

// Remove the retired API cache without touching offline app assets.
if ("caches" in window) {
  void window.caches.delete("cms-cache").catch(() => {});
}


// Defer offline asset installation until initial page load.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let refreshing = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || refreshing) return;
    refreshing = true;
    window.location.reload();
  });

  const registerOfflineApp = () => {
    window.setTimeout(() => {
      void navigator.serviceWorker
        .register(`${import.meta.env.BASE_URL}sw.js`)
        .then((registration) => {
          if (registration.waiting) {
            window.dispatchEvent(
              new CustomEvent("sentricore:sw-update", { detail: registration.waiting }),
            );
          }
          registration.addEventListener("updatefound", () => {
            const newWorker = registration.installing;
            if (!newWorker) return;
            newWorker.addEventListener("statechange", () => {
              if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
                window.dispatchEvent(
                  new CustomEvent("sentricore:sw-update", { detail: newWorker }),
                );
              }
            });
          });
        })
        .catch((error) => {
          console.warn("[PWA] Registration failed", error);
        });
    }, 1500);
  };

  if (document.readyState === "complete") {
    registerOfflineApp();
  } else {
    window.addEventListener("load", registerOfflineApp, {
      once: true
    });
  }
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      refetchIntervalInBackground: false,
      retry: (failureCount, error) => {
        const status = (error as { status?: number })?.status;
        if (status && status >= 400 && status < 500) return false;
        return failureCount < 1;
      },
      refetchOnWindowFocus: false,
    },
  },
});

const container = document.getElementById("root");
createRoot(container!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <AppModeProvider>
            <ToastProvider>
              <ConfirmModalProvider>
                <App />
              </ConfirmModalProvider>
            </ToastProvider>
          </AppModeProvider>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
