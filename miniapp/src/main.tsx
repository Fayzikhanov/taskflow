import React from "react";
import ReactDOM from "react-dom/client";
import App from "./app/App";
import "./styles/index.css";

const tg = window.Telegram?.WebApp;
if (tg) {
  tg.ready();
  tg.expand();
  tg.setHeaderColor("#09090B");
  tg.setBackgroundColor("#09090B");

  // Request fullscreen if available
  if ("requestFullscreen" in tg) {
    (tg as any).requestFullscreen();
  }

  // Disable vertical swipe to close (keeps app open)
  if ("disableVerticalSwipes" in tg) {
    (tg as any).disableVerticalSwipes();
  }
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
