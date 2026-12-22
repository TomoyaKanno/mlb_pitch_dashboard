import "@fontsource-variable/inter/index.css";
import "@fontsource-variable/source-serif-4/index.css";
import "./styles.css";
import {StrictMode} from "react";
import {createRoot} from "react-dom/client";
import {App} from "./App";

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
