import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import App from "./App";
import { AuthProvider } from "./lib/auth";
import { ToastProvider } from "@/components/ui/toast";
import "./index.css";

function applyReactClickCursor(root: ParentNode = document) {
  const elements = root instanceof HTMLElement
    ? [root, ...Array.from(root.querySelectorAll<HTMLElement>("*"))]
    : Array.from(root.querySelectorAll<HTMLElement>("*"));

  for (const element of elements) {
    if (element.matches("button:disabled, input:disabled, select:disabled, textarea:disabled, [aria-disabled='true'], [disabled]")) {
      element.style.cursor = "not-allowed";
      continue;
    }

    const reactPropsKey = Object.keys(element).find((key) => key.startsWith("__reactProps"));
    const reactProps = reactPropsKey
      ? (element as unknown as Record<string, unknown>)[reactPropsKey] as { onClick?: unknown } | undefined
      : undefined;

    if (typeof reactProps?.onClick === "function") {
      element.style.cursor = "pointer";
    } else if (element.style.cursor === "pointer") {
      element.style.cursor = "";
    }
  }
}

applyReactClickCursor(document);

// Remove the retired API cache without touching offline app assets.
if ("caches" in window) {
  void window.caches.delete("cms-cache").catch(() => {});
}


// Defer offline asset installation until initial page load.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  const registerOfflineApp = () => {
    window.setTimeout(() => {
      void navigator.serviceWorker.register(
        `${import.meta.env.BASE_URL}sw.js`
      ).catch((error) => {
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
          <ToastProvider>
            <App />
          </ToastProvider>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
