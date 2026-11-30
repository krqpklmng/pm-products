import { createRoot } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router";
import "@/styles/index.css";
import { BookPage } from "@/features/public/BookPage";
import { DisplayPage } from "@/features/display/DisplayPage";
import { config } from "./init";

/** Default template: the same pages the hosted app shows, mounted in a client's own HTML file. */
const el = document.getElementById("pm-root");
if (!el) throw new Error('The page needs <div id="pm-root" data-page="booking"> or data-page="display".');
const path = el.dataset.page === "display" ? "display" : "book";
const router = createMemoryRouter([{ path: "/:tenant/book", element: <BookPage /> }, { path: "/:tenant/display", element: <DisplayPage /> }], { initialEntries: [`/${encodeURIComponent(config.tenant)}/${path}`] });
const start = () => createRoot(el).render(<RouterProvider router={router} />);
if (import.meta.env.MODE === "demo") void import("@/demo").then((d) => { d.startDemo(); start(); });
else start();
