import { useEffect, useState } from "react";
import { RouterProvider } from "react-router";
import { router } from "./routes";
import { ProjectProvider } from "./useProject";
import { setLang, type Lang } from "./i18n";

export default function App() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    import("./api").then(({ fetchMe }) => {
      fetchMe()
        .then((user) => {
          if (user.language && ["ru", "uz", "en"].includes(user.language)) {
            setLang(user.language as Lang);
          }
          // Store onboarding status for Layout to read
          (window as any).__tf_onboarding_pending = !user.onboarding_completed;
          setReady(true);
        })
        .catch(() => {
          (window as any).__tf_onboarding_pending = false;
          setReady(true);
        });
    });
  }, []);

  if (!ready) {
    return (
      <div
        className="size-full dark"
        style={{
          background: "#0a0f1e",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div
          style={{
            width: 32,
            height: 32,
            border: "3px solid rgba(100,94,251,0.2)",
            borderTopColor: "#a7a5ff",
            borderRadius: "50%",
            animation: "spin 0.8s linear infinite",
          }}
        />
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  return (
    <div className="size-full dark">
      <ProjectProvider>
        <RouterProvider router={router} />
      </ProjectProvider>
    </div>
  );
}
