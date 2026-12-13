import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Stats } from "@react-three/drei";
import App from "./App";
import "./styles.css";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
    <Stats />
  </StrictMode>
);
