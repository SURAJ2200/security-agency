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

const cursorObserver = new MutationObserver((mutations) => {
  for (const mutation of mutations) {
    for (const node of mutation.addedNodes) {
      if (node instanceof HTMLElement) applyReactClickCursor(node);
    }
  }
  applyReactClickCursor(document);
});

cursorObserver.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled", "aria-disabled"] });

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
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
