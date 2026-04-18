import { createBrowserRouter } from "react-router";
import { lazy, Suspense, createElement } from "react";
import { Layout } from "./components/Layout";
import { Board } from "./components/screens/Board";

// Lazy load heavy screens
const ListView = lazy(() => import("./components/screens/ListView").then(m => ({ default: m.ListView })));
const Calendar = lazy(() => import("./components/screens/Calendar").then(m => ({ default: m.Calendar })));
const Analytics = lazy(() => import("./components/screens/Analytics").then(m => ({ default: m.Analytics })));
const TaskDetail = lazy(() => import("./components/screens/TaskDetail").then(m => ({ default: m.TaskDetail })));
const Team = lazy(() => import("./components/screens/Team").then(m => ({ default: m.Team })));
const SettingsPage = lazy(() => import("./components/screens/Settings").then(m => ({ default: m.SettingsPage })));
const Notifications = lazy(() => import("./components/screens/Notifications").then(m => ({ default: m.Notifications })));
const CreateTaskScreen = lazy(() => import("./components/screens/CreateTask").then(m => ({ default: m.CreateTaskScreen })));
const CreateProjectScreen = lazy(() => import("./components/screens/CreateProject").then(m => ({ default: m.CreateProjectScreen })));
const TrashScreen = lazy(() => import("./components/screens/Trash").then(m => ({ default: m.TrashScreen })));
const LogsPage = lazy(() => import("./components/screens/LogsPage").then(m => ({ default: m.LogsPage })));

function LazyWrap(Component: React.LazyExoticComponent<any>) {
  return () => createElement(Suspense, { fallback: createElement("div", { className: "h-full flex items-center justify-center", children: createElement("div", { className: "w-6 h-6 border-2 border-purple-500 border-t-transparent rounded-full animate-spin" }) }) }, createElement(Component));
}

export const router = createBrowserRouter([
  {
    path: "/",
    Component: Layout,
    children: [
      { index: true, Component: Board },
      { path: "list", Component: LazyWrap(ListView) },
      { path: "calendar", Component: LazyWrap(Calendar) },
      { path: "analytics", Component: LazyWrap(Analytics) },
      { path: "task/:id", Component: LazyWrap(TaskDetail) },
      { path: "team", Component: LazyWrap(Team) },
      { path: "settings", Component: LazyWrap(SettingsPage) },
      { path: "notifications", Component: LazyWrap(Notifications) },
      { path: "create", Component: LazyWrap(CreateTaskScreen) },
      { path: "create-project", Component: LazyWrap(CreateProjectScreen) },
      { path: "trash", Component: LazyWrap(TrashScreen) },
      { path: "logs", Component: LazyWrap(LogsPage) },
    ],
  },
], {
  basename: "/taskflow",
});
