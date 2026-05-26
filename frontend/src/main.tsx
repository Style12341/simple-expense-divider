import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./app/App";
import { getOrCreateDeviceIdentity } from "./app/device";
import "./index.css";

// Initialize device identity before mounting app
async function init() {
  await getOrCreateDeviceIdentity();

  // Register service worker for PWA
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // SW registration optional — app works offline via IndexedDB
    });
  }

  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

init();
