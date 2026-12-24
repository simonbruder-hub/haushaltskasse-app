import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./gemeinsam/thema.js";
import "./gemeinsam/bewegung.js";
import "./styles/app.css";
import { App } from "./App";

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
// Menü «Alle Apps»: baut sich neben #root selbst auf, erst nach dem ersten Bild
void import("./gemeinsam/menue.js");

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => undefined));
}
// Daten dauerhaft speichern: der Browser soll sie nicht bei Platzmangel löschen
navigator.storage?.persist?.().catch(() => undefined);
