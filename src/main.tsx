import { createRoot } from "react-dom/client";
import { isMaterial } from "./categories";
import Dashboard from "./dashboard";
import "./herbwatch.css";

const slug = window.location.pathname.split("/")[2] ?? "";
createRoot(document.getElementById("root")!).render(
  <div className="hw-app">
    <Dashboard category={isMaterial(slug) ? slug : "herbs"} />
  </div>,
);
