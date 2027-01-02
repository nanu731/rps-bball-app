import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./recording-controls.css";
import "./team-hub.css";
import "./report-controls.css";
// Bring newly reported errors into view even when the action is far down the page.
new MutationObserver(records => {
  for (const record of records) {
    for (const node of [record.target, ...record.addedNodes]) {
      const element = node instanceof Element ? node : node.parentElement;
      const alert = element?.closest('[role="alert"]') ??
        (node !== record.target && element ? element.querySelector('[role="alert"]') : null);
      if (!alert?.textContent?.trim() || !alert.getClientRects().length) continue;
      if (document.querySelector('dialog[open]') && !alert.closest('dialog[open]')) continue;
      // At large text sizes a chart error can fill the viewport. Keep its recovery action reachable.
      const target = alert.closest("#chart-save-status")?.querySelector(".capture-recovery button") ?? alert;
      const bounds = target.getBoundingClientRect();
      if (bounds.top < 0 || bounds.bottom > window.innerHeight) target.scrollIntoView({block: "nearest"});
      return;
    }
  }
}).observe(document.body, {childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["role"]});
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
