import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource-variable/exo-2";
import "@fontsource/noto-sans-bengali/400.css";
import "@fontsource/noto-sans-bengali/600.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/ui.css";
import "./styles/layout.css";
import "./styles/dashboard.css";
import "./styles/pages.css";
import "./styles/chat.css";
import "./styles/phone.css";
import App from "./App";
import { PhoneApp } from "./phone/PhoneApp";

// http://<PC>:3000/phone is the phone page; everything else is the desktop app.
const isPhone = location.pathname.startsWith("/phone");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isPhone ? <PhoneApp /> : <App />}
  </StrictMode>,
);
