import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { startDaylightTheme } from "./daylightTheme";
import "./styles.css";
import "./image-overrides.css";

startDaylightTheme();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
