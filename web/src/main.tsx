import "./styles/global.css";
import {StrictMode} from "react";
import {createRoot} from "react-dom/client";
import {App} from "./App";
import {load} from "./lib/data";
import {parseRoute, routeFile} from "./lib/route";

const file = routeFile(parseRoute(window.location.hash));
if (file) load(file);

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
