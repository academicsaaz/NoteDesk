import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./style.css";

const baseUrl = import.meta.env.BASE_URL;

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(`${baseUrl}sw.js`, { scope: baseUrl })
      .catch((error) => console.error("NoteDesk service worker registration failed:", error));
  });
}

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("NoteDesk could not find its root element.");
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
