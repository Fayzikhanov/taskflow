import { useI18n } from "../i18n/useI18n";
import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { Outlet, useLocation, useNavigate } from "react-router";
import { motion } from "motion/react";
import { LayoutGrid, List, Calendar as CalendarIcon, BarChart3, Settings as SettingsIcon, ChevronDown, ChevronRight, ChevronLeft, Building2, Archive, Layers, Plus, LogIn, X } from "lucide-react";
import { useProject } from "../useProject";
import { createWorkspace, joinWorkspaceByCode } from "../api";
import { completeOnboarding } from "../api";
import Onboarding from "./screens/Onboarding";
import { getFakeWorkspaces, getFakeProjects } from "../onboardingData";

export function Layout() {
  const { t } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();
  const { projects, allProjects, currentProject, setCurrentProjectId, workspaces, currentWorkspace, setCurrentWorkspaceId, reload } = useProject();
  const [showPicker, setShowPicker] = useState(false);
  const [miniMonth, setMiniMonth] = useState(new Date().getMonth() + 1);
  const [miniYear, setMiniYear] = useState(new Date().getFullYear());
  const [collapsedWs, setCollapsedWs] = useState<Record<number, boolean>>({});
  const [showCreateWs, setShowCreateWs] = useState(false);
  const [showJoinWs, setShowJoinWs] = useState(false);
  const [wsName, setWsName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [wsLoading, setWsLoading] = useState(false);
  const [wsError, setWsError] = useState("");
  const [showWsPicker, setShowWsPicker] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);

  // Check onboarding status directly  
  useEffect(() => {
    import("../api").then(({ fetchMe }) => {
      fetchMe().then(user => {
        if (user && !user.onboarding_completed) {
          setShowOnboarding(true);
        }
      }).catch((err) => {
        // If fetchMe fails, try with a delay (Telegram WebApp may not be ready)
        setTimeout(() => {
          import("../api").then(({ fetchMe: fm2 }) => {
            fm2().then(u => {
              if (u && !u.onboarding_completed) {
                setShowOnboarding(true);
              }
            }).catch(() => {});
          });
        }, 1000);
      });
    });
  }, []);

  // Set global onboarding flag for child pages
  useEffect(() => {
    (window as any).__tf_onboarding_active = showOnboarding;
    return () => { (window as any).__tf_onboarding_active = false; };
  }, [showOnboarding]);

  const tabs = [
    { id: "board", path: "/", icon: LayoutGrid, label: t("nav.board") },
    { id: "list", path: "/list", icon: Layers, label: t("nav.projects") },
    { id: "calendar", path: "/calendar", icon: CalendarIcon, label: t("nav.calendar") },
    { id: "analytics", path: "/analytics", icon: BarChart3, label: t("nav.analytics") },
    { id: "settings", path: "/settings", icon: SettingsIcon, label: t("nav.settings") },
  ];

  const getMiniMonthDays = (year: number, month: number): (Date | null)[][] => {
    const firstDay = new Date(year, month - 1, 1).getDay();
    const startIdx = firstDay === 0 ? 6 : firstDay - 1;
    const daysInMonth = new Date(year, month, 0).getDate();
    const weeks: (Date | null)[][] = [];
    let week: (Date | null)[] = Array(startIdx).fill(null);
    for (let d = 1; d <= daysInMonth; d++) {
      week.push(new Date(year, month - 1, d));
      if (week.length === 7) { weeks.push(week); week = []; }
    }
    if (week.length > 0) { while (week.length < 7) week.push(null); weeks.push(week); }
    return weeks;
  };
  const miniMonthNames = ["",t("calendar.month_short_1"),t("calendar.month_short_2"),t("calendar.month_short_3"),t("calendar.month_short_4"),t("calendar.month_short_5"),t("calendar.month_short_6"),t("calendar.month_short_7"),t("calendar.month_short_8"),t("calendar.month_short_9"),t("calendar.month_short_10"),t("calendar.month_short_11"),t("calendar.month_short_12")];
  const isActive = (path: string) => {
    if (path === "/") return location.pathname === "/";
    return location.pathname.startsWith(path);
  };

  // Handle create workspace
  const handleCreateWorkspace = async () => {
    if (!wsName.trim()) return;
    setWsLoading(true);
    setWsError("");
    try {
      const ws = await createWorkspace(wsName.trim());
      await reload();
      setCurrentWorkspaceId(ws.id);
      setShowCreateWs(false);
      setWsName("");
    } catch (e: any) {
      setWsError(e.message || t("common.error"));
    } finally {
      setWsLoading(false);
    }
  };

  // Handle join workspace
  const handleJoinWorkspace = async () => {
    if (!inviteCode.trim()) return;
    setWsLoading(true);
    setWsError("");
    try {
      const result = await joinWorkspaceByCode(inviteCode.trim());
      if (result.joined) {
        await reload();
        setCurrentWorkspaceId(result.workspace.id);
        setShowJoinWs(false);
        setInviteCode("");
      }
    } catch (e: any) {
      setWsError(e.message || t("common.error"));
    } finally {
      setWsLoading(false);
    }
  };

  // Get projects for a specific workspace
  const getWorkspaceProjects = (wsId: number) => {
    return allProjects.filter(p => p.workspace_id === wsId);
  };

  // During onboarding, show fake data in sidebar
  const sidebarWorkspaces = showOnboarding ? getFakeWorkspaces() as any[] : workspaces;
  const getSidebarProjects = (wsId: number) => {
    if (showOnboarding) return getFakeProjects().filter((p: any) => p.workspace_id === wsId) as any[];
    return getWorkspaceProjects(wsId);
  };

  // Project picker dropdown (reused in sidebar and mobile header)
  const ProjectPicker = () => (
    <>
      {showPicker && (
        <div className="fixed inset-0 z-[9998]" onClick={() => setShowPicker(false)} />
      )}
      <div className="relative">
        <button
          onClick={() => setShowPicker(!showPicker)}
          className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl transition-all active:scale-97 glass-card"
        >
          <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ background: currentProject?.color || "#6366F1" }} />
          <div className="flex-1 text-left min-w-0">
            <span className="text-sm font-medium text-foreground truncate block">{currentProject?.name || currentWorkspace?.name || t("common.project")}</span>
          </div>
          <div className="flex items-center gap-1 flex-shrink-0 text-muted-foreground">
            <span className="text-[10px]">{t("nav.team")}</span>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showPicker ? "rotate-180" : ""}`} />
          </div>
        </button>

        {showPicker && (
          <div
            className="absolute left-0 right-0 top-full mt-1 z-[9999] rounded-xl py-1.5 shadow-2xl max-h-[60vh] overflow-y-auto"
            style={{
              background: "#1a1a2e",
              border: "1px solid rgba(255,255,255,0.15)",
              boxShadow: "0 10px 40px rgba(0,0,0,0.9)",
            }}
          >
            {/* Workspace selector for mobile */}
            {workspaces.length > 1 && (
              <>
                <div className="px-3 pt-1 pb-1">
                  <span className="text-[9px] font-bold tracking-wider" style={{ color: "rgba(163,170,196,0.4)" }}>{t("workspace.switch")}</span>
                </div>
                {workspaces.map(ws => (
                  <button
                    key={ws.id}
                    onClick={() => { setCurrentWorkspaceId(ws.id); setCurrentProjectId(null); setShowPicker(false); navigate("/"); }}
                    className={`w-full text-left px-3 py-1.5 text-xs flex items-center gap-2 transition-colors ${
                      currentWorkspace?.id === ws.id ? "bg-primary/10" : "hover:bg-white/5"
                    }`}
                  >
                    <Building2 className="w-3 h-3" style={{ color: currentWorkspace?.id === ws.id ? "#a7a5ff" : "rgba(163,170,196,0.5)" }} />
                    <span style={{ color: currentWorkspace?.id === ws.id ? "#a7a5ff" : "#dee5ff" }}>{ws.name}</span>
                  </button>
                ))}
                <div className="mx-3 my-1" style={{ borderTop: "1px solid rgba(255,255,255,0.08)" }} />
              </>
            )}

            {/* All workspace (company) option */}
            <button
              onClick={() => { setCurrentProjectId(null); setShowPicker(false); }}
              className={`w-full text-left px-3 py-2 text-xs flex items-center gap-2 transition-colors ${
                !currentProject ? "bg-primary/10" : "hover:bg-white/5"
              }`}
            >
              <Building2 className="w-3.5 h-3.5" style={{ color: !currentProject ? "#a7a5ff" : "rgba(163,170,196,0.5)" }} />
              <span className="font-medium" style={{ color: !currentProject ? "#a7a5ff" : "#dee5ff" }}>{currentWorkspace?.name || t("analytics.all_workspace")}</span>
              <span className="text-[9px] ml-auto" style={{ color: "rgba(163,170,196,0.3)" }}>{t("common.all")}</span>
            </button>
            <div className="mx-3 my-0.5" style={{ borderTop: "1px solid rgba(255,255,255,0.05)" }} />

            {/* Projects list */}
            {(() => {
              const wsProjects = projects;
              const childrenOf = (pid: number | null) => wsProjects.filter(p => p.parent_id === pid).sort((a, b) => a.id - b.id);
              type FlatNode = typeof wsProjects[0] & { depth: number };
              const flat: FlatNode[] = [];
              const visit = (pid: number | null, depth: number) => {
                childrenOf(pid).forEach(child => {
                  flat.push({ ...child, depth });
                  visit(child.id, depth + 1);
                });
              };
              visit(null, 0);
              const inFlat = new Set(flat.map(f => f.id));
              wsProjects.filter(p => p.parent_id && !wsProjects.some(pp => pp.id === p.parent_id) && !inFlat.has(p.id))
                .forEach(p => flat.push({ ...p, depth: 0 }));
              return flat;
            })().map((p) => (
              <button
                key={p.id}
                onClick={() => { setCurrentProjectId(p.id); setShowPicker(false); }}
                className={`w-full text-left py-2 text-sm flex items-center gap-2 transition-colors ${
                  currentProject?.id === p.id ? "bg-primary/10" : "hover:bg-white/5"
                }`}
                style={{ paddingLeft: `${12 + p.depth * 16}px` }}
              >
                {p.depth > 0 && <span className="text-[10px] flex-shrink-0" style={{ color: "rgba(255,255,255,0.15)" }}>{"└"}</span>}
                <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: p.color || "#6366F1" }} />
                <span className="truncate" style={{ color: currentProject?.id === p.id ? "#a7a5ff" : "#dee5ff", fontSize: p.depth > 0 ? "12px" : "13px" }}>{p.name}</span>
                <span className="text-[10px] ml-auto flex-shrink-0 tabular-nums flex items-center gap-0.5" style={{ color: "rgba(163,170,196,0.3)" }}><span style={{ fontSize: "7px" }}>■</span>{p.task_count}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  );

  // Create Workspace Modal
  const CreateWorkspaceModal = () => {
    if (!showCreateWs) return null;
    return (
      <div className="fixed inset-0 z-[10000] flex items-center justify-center" style={{ background: "rgba(0,0,0,0.6)" }}>
        <div className="w-[320px] rounded-2xl p-5" style={{ background: "#1a1a2e", border: "1px solid rgba(255,255,255,0.1)" }}>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-foreground">{t("workspace.create_title")}</h3>
            <button onClick={() => { setShowCreateWs(false); setWsError(""); setWsName(""); }} className="p-1 rounded-lg hover:bg-white/5">
              <X className="w-4 h-4 text-muted-foreground" />
            </button>
          </div>
          <input
            type="text"
            value={wsName}
            onChange={e => setWsName(e.target.value)}
            placeholder={t("workspace.name_placeholder")}
            className="w-full px-3 py-2.5 rounded-xl text-sm bg-white/5 text-foreground placeholder:text-muted-foreground outline-none focus:ring-1 focus:ring-primary/50 mb-3"
            style={{ border: "1px solid rgba(255,255,255,0.08)" }}
            autoFocus
            onKeyDown={e => { if (e.key === "Enter") handleCreateWorkspace(); }}
          />
          {wsError && <p className="text-xs text-red-400 mb-2">{wsError}</p>}
          <button
            onClick={handleCreateWorkspace}
            disabled={wsLoading || !wsName.trim()}
            className="w-full py-2.5 rounded-xl text-sm font-medium transition-all active:scale-97"
            style={{
              background: wsName.trim() ? "linear-gradient(135deg, #645efb, #a7a5ff)" : "rgba(255,255,255,0.05)",
              color: wsName.trim() ? "#fff" : "rgba(163,170,196,0.4)",
            }}
          >
            {wsLoading ? t("common.creating") : t("workspace.create")}
          </button>
        </div>
      </div>
    );
  };

  // Join Workspace Modal
  const JoinWorkspaceModal = () => {
    if (!showJoinWs) return null;
    return (
      <div className="fixed inset-0 z-[10000] flex items-center justify-center" style={{ background: "rgba(0,0,0,0.6)" }}>
        <div className="w-[320px] rounded-2xl p-5" style={{ background: "#1a1a2e", border: "1px solid rgba(255,255,255,0.1)" }}>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-foreground">{t("workspace.join_title")}</h3>
            <button onClick={() => { setShowJoinWs(false); setWsError(""); setInviteCode(""); }} className="p-1 rounded-lg hover:bg-white/5">
              <X className="w-4 h-4 text-muted-foreground" />
            </button>
          </div>
          <input
            type="text"
            value={inviteCode}
            onChange={e => setInviteCode(e.target.value)}
            placeholder={t("workspace.invite_code")}
            className="w-full px-3 py-2.5 rounded-xl text-sm bg-white/5 text-foreground placeholder:text-muted-foreground outline-none focus:ring-1 focus:ring-primary/50 mb-3"
            style={{ border: "1px solid rgba(255,255,255,0.08)" }}
            autoFocus
            onKeyDown={e => { if (e.key === "Enter") handleJoinWorkspace(); }}
          />
          {wsError && <p className="text-xs text-red-400 mb-2">{wsError}</p>}
          <button
            onClick={handleJoinWorkspace}
            disabled={wsLoading || !inviteCode.trim()}
            className="w-full py-2.5 rounded-xl text-sm font-medium transition-all active:scale-97"
            style={{
              background: inviteCode.trim() ? "linear-gradient(135deg, #645efb, #a7a5ff)" : "rgba(255,255,255,0.05)",
              color: inviteCode.trim() ? "#fff" : "rgba(163,170,196,0.4)",
            }}
          >
            {wsLoading ? t("common.loading") : t("workspace.join")}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="h-screen w-full bg-background flex flex-col lg:flex-row overflow-hidden">

      {/* Desktop sidebar */}
      <aside className="hidden lg:flex flex-col w-[240px] flex-shrink-0 bg-background" style={{ borderRight: "1px solid rgba(255,255,255,0.05)" }}>
        {/* Logo */}
        <div className="px-5 pt-5 pb-3">
          <h1 className="text-xl font-extrabold" style={{ fontFamily: "'Manrope', sans-serif", backgroundImage: "linear-gradient(to right, #a7a5ff, #645efb)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>TaskFlow</h1>
        </div>

        {/* Navigation */}
        <nav className="px-3 space-y-0.5 pb-3">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = isActive(tab.path);
            return (
              <button
                key={tab.id}
                onClick={() => navigate(tab.path)}
                className="w-full flex items-center gap-3 px-3 py-1.5 rounded-lg text-sm transition-all active:scale-97"
                style={active
                  ? { background: "rgba(167,165,255,0.1)", color: "#a7a5ff" }
                  : { color: "rgba(163,170,196,0.6)" }
                }
                onMouseEnter={(e) => { if (!active) e.currentTarget.style.color = "#dee5ff"; e.currentTarget.style.background = "rgba(255,255,255,0.03)"; }}
                onMouseLeave={(e) => { if (!active) { e.currentTarget.style.color = "rgba(163,170,196,0.6)"; e.currentTarget.style.background = "transparent"; } }}
              >
                <Icon className="w-4.5 h-4.5" />
                <span className={active ? "font-medium" : ""}>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Trash link */}
        <div className="px-3 mb-1">
          <button
            onClick={() => navigate("/trash")}
            className="w-full flex items-center gap-3 px-3 py-1.5 rounded-lg text-sm transition-all active:scale-97"
            style={location.pathname === "/trash"
              ? { background: "rgba(255,110,132,0.1)", color: "#ff6e84" }
              : { color: "rgba(163,170,196,0.4)" }}
          >
            <Archive className="w-4.5 h-4.5" />
            <span>{t("nav.archive")}</span>
          </button>
        </div>

        {/* Divider */}
        <div className="mx-4 mb-2" style={{ borderTop: "1px solid rgba(255,255,255,0.05)" }} />

        {/* Mini calendar */}
        <div className="px-4 pb-3">
          <div className="flex items-center justify-between mb-1.5">
            <button onClick={() => { if (miniMonth === 1) { setMiniMonth(12); setMiniYear(miniYear - 1); } else setMiniMonth(miniMonth - 1); }}
              className="p-0.5 rounded hover:bg-white/5" style={{ color: "rgba(163,170,196,0.4)" }}><ChevronLeft className="w-3 h-3" /></button>
            <span className="text-[10px] font-medium" style={{ color: "rgba(163,170,196,0.5)" }}>{miniMonthNames[miniMonth]} {miniYear}</span>
            <button onClick={() => { if (miniMonth === 12) { setMiniMonth(1); setMiniYear(miniYear + 1); } else setMiniMonth(miniMonth + 1); }}
              className="p-0.5 rounded hover:bg-white/5" style={{ color: "rgba(163,170,196,0.4)" }}><ChevronRight className="w-3 h-3" /></button>
          </div>
          <div className="grid grid-cols-7 gap-0">
            {[t("calendar.mon"),t("calendar.tue"),t("calendar.wed"),t("calendar.thu"),t("calendar.fri"),t("calendar.sat"),t("calendar.sun")].map((d, i) => (
              <div key={i} className="text-center text-[8px] py-0.5" style={{ color: "rgba(163,170,196,0.25)" }}>{d}</div>
            ))}
            {getMiniMonthDays(miniYear, miniMonth).flat().map((day, i) => {
              if (!day) return <div key={i} />;
              const isToday = day.toDateString() === new Date().toDateString();
              return (
                <button key={i} onClick={() => navigate("/calendar", { state: { date: `${day.getFullYear()}-${String(day.getMonth()+1).padStart(2,'0')}-${String(day.getDate()).padStart(2,'0')}` } })}
                  className="text-center text-[9px] py-0.5 rounded transition-all hover:bg-white/5"
                  style={{ color: isToday ? "#fff" : "rgba(222,229,255,0.6)", background: isToday ? "#645efb" : "transparent", fontWeight: isToday ? 700 : 400 }}>
                  {day.getDate()}
                </button>
              );
            })}
          </div>
        </div>

        {/* Workspace + Project tree */}
        <div data-tour="workspace-tree" className="flex-1 overflow-y-auto px-3 pb-2" style={{ scrollbarWidth: "thin", scrollbarColor: "rgba(64,72,93,0.3) transparent" }}>
          {sidebarWorkspaces.map((ws: any) => {
            const isExpanded = collapsedWs[ws.id] !== false;
            const wsProjects = getSidebarProjects(ws.id);

            // Build tree for this workspace
            const childrenOf = (pid: number | null) => wsProjects.filter(p => p.parent_id === pid).sort((a, b) => a.id - b.id);
            type FlatNode = typeof wsProjects[0] & { depth: number };
            const flat: FlatNode[] = [];
            const visitTree = (pid: number | null, depth: number) => {
              childrenOf(pid).forEach(child => {
                flat.push({ ...child, depth });
                visitTree(child.id, depth + 1);
              });
            };
            visitTree(null, 0);
            const inFlat = new Set(flat.map(f => f.id));
            wsProjects.filter(p => p.parent_id && !wsProjects.some(pp => pp.id === p.parent_id) && !inFlat.has(p.id))
              .forEach(p => flat.push({ ...p, depth: 0 }));

            const isActiveWs = currentWorkspace?.id === ws.id;

            return (
              <div key={ws.id} className="mb-2">
                {/* Workspace header */}
                <div className="flex items-center gap-1 px-2 py-2 rounded-lg">
                  <button
                    onClick={() => setCollapsedWs(prev => ({ ...prev, [ws.id]: prev[ws.id] === false ? true : false }))}
                    className="flex-shrink-0 p-0.5"
                    style={{ color: "rgba(163,170,196,0.4)" }}
                  >
                    {isExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                  </button>
                  <button
                    onClick={() => { setCurrentWorkspaceId(ws.id); setCurrentProjectId(null); navigate("/"); }}
                    className="flex items-center gap-2 flex-1 min-w-0 active:scale-[0.98]"
                  >
                    <Building2 className="w-3.5 h-3.5 flex-shrink-0" style={{ color: isActiveWs ? "#a7a5ff" : "rgba(163,170,196,0.5)" }} />
                    <span className="text-[11px] font-bold truncate flex-1 text-left uppercase" style={{ color: isActiveWs && !currentProject ? "#a7a5ff" : "#dee5ff" }}>{ws.name}</span>
                  </button>
                </div>

                {/* Projects tree */}
                {isExpanded && (
                  <div className="ml-1">
                    {flat.map((p) => {
                      const active = currentProject?.id === p.id;
                      return (
                        <button
                          key={p.id}
                          onClick={() => { setCurrentWorkspaceId(ws.id); setCurrentProjectId(p.id); }}
                          className="w-full flex items-center gap-1.5 py-1.5 rounded-md text-[12px] transition-all active:scale-[0.98]"
                          style={{
                            paddingLeft: `${8 + p.depth * 14}px`,
                            background: active ? "rgba(167,165,255,0.1)" : "transparent",
                            color: active ? "#a7a5ff" : p.depth === 0 ? "rgba(222,229,255,0.8)" : "rgba(163,170,196,0.6)",
                          }}
                        >
                          {p.depth > 0 && <span style={{ color: "rgba(255,255,255,0.1)", fontSize: "10px" }}>{"└"}</span>}
                          <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: p.color || "#a7a5ff" }} />
                          <span className="truncate flex-1 text-left">{p.name}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          {/* No workspaces fallback */}
          {workspaces.length === 0 && projects.length > 0 && (
            <div className="mb-2">
              <div className="flex items-center gap-2 px-2 py-2">
                <Building2 className="w-3.5 h-3.5" style={{ color: "#a7a5ff" }} />
                <span className="text-[11px] font-bold" style={{ color: "#dee5ff" }}>{t("common.projects")}</span>
              </div>
              {projects.map(p => (
                <button
                  key={p.id}
                  onClick={() => setCurrentProjectId(p.id)}
                  className="w-full flex items-center gap-1.5 py-1.5 px-3 rounded-md text-[12px] transition-all active:scale-[0.98]"
                  style={{
                    background: currentProject?.id === p.id ? "rgba(167,165,255,0.1)" : "transparent",
                    color: currentProject?.id === p.id ? "#a7a5ff" : "rgba(222,229,255,0.8)",
                  }}
                >
                  <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: p.color || "#a7a5ff" }} />
                  <span className="truncate flex-1 text-left">{p.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Bottom actions: Create / Join workspace */}
        <div className="px-3 pb-3 space-y-1" style={{ borderTop: "1px solid rgba(255,255,255,0.05)" }}>
          <div className="pt-2" />
          <button
            onClick={() => { setShowCreateWs(true); setWsError(""); }}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-[12px] transition-all hover:bg-white/5 active:scale-97"
            style={{ color: "rgba(163,170,196,0.6)" }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t("workspace.create")}</span>
          </button>
          <button
            onClick={() => { setShowJoinWs(true); setWsError(""); }}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-[12px] transition-all hover:bg-white/5 active:scale-97"
            style={{ color: "rgba(163,170,196,0.6)" }}
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>{t("workspace.join")}</span>
          </button>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Mobile: safe area + workspace/project picker header */}
        <div className="lg:hidden flex-shrink-0">
          <div style={{ height: "calc(env(safe-area-inset-top, 44px) + 40px)" }} />

          {/* Mobile workspace switcher (when multiple workspaces) */}
          {workspaces.length > 1 && (
            <div className="px-4 pb-1">
              <div className="relative">
                <button
                  onClick={() => setShowWsPicker(!showWsPicker)}
                  className="flex items-center gap-1.5 px-2 py-1 rounded-lg transition-all active:scale-97"
                  style={{ background: "rgba(167,165,255,0.08)" }}
                >
                  <Building2 className="w-3 h-3" style={{ color: "#a7a5ff" }} />
                  <span className="text-[11px] font-bold" style={{ color: "#a7a5ff" }}>{currentWorkspace?.name}</span>
                  <ChevronDown className={`w-3 h-3 transition-transform ${showWsPicker ? "rotate-180" : ""}`} style={{ color: "#a7a5ff" }} />
                </button>
                {showWsPicker && (
                  <>
                    <div className="fixed inset-0 z-[9998]" onClick={() => setShowWsPicker(false)} />
                    <div
                      className="absolute left-0 top-full mt-1 z-[9999] rounded-xl py-1 min-w-[180px] shadow-2xl"
                      style={{ background: "#1a1a2e", border: "1px solid rgba(255,255,255,0.15)" }}
                    >
                      {workspaces.map(ws => (
                        <button
                          key={ws.id}
                          onClick={() => { setCurrentWorkspaceId(ws.id); setCurrentProjectId(null); setShowWsPicker(false); navigate("/"); }}
                          className={`w-full text-left px-3 py-2 text-xs flex items-center gap-2 transition-colors ${
                            currentWorkspace?.id === ws.id ? "bg-primary/10" : "hover:bg-white/5"
                          }`}
                        >
                          <Building2 className="w-3 h-3" style={{ color: currentWorkspace?.id === ws.id ? "#a7a5ff" : "rgba(163,170,196,0.5)" }} />
                          <span style={{ color: currentWorkspace?.id === ws.id ? "#a7a5ff" : "#dee5ff" }}>{ws.name}</span>
                        </button>
                      ))}
                      <div className="mx-2 my-1" style={{ borderTop: "1px solid rgba(255,255,255,0.08)" }} />
                      <button
                        onClick={() => { setShowWsPicker(false); setShowCreateWs(true); setWsError(""); }}
                        className="w-full text-left px-3 py-1.5 text-xs flex items-center gap-2 hover:bg-white/5"
                        style={{ color: "rgba(163,170,196,0.5)" }}
                      >
                        <Plus className="w-3 h-3" />
                        <span>{t("workspace.create")}</span>
                      </button>
                      <button
                        onClick={() => { setShowWsPicker(false); setShowJoinWs(true); setWsError(""); }}
                        className="w-full text-left px-3 py-1.5 text-xs flex items-center gap-2 hover:bg-white/5"
                        style={{ color: "rgba(163,170,196,0.5)" }}
                      >
                        <LogIn className="w-3 h-3" />
                        <span>{t("workspace.join")}</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Mobile project picker */}
          {projects.length > 1 && (
            <div className="px-4 pb-2">
              <ProjectPicker />
            </div>
          )}
        </div>

        <main className="flex-1 overflow-auto" style={{ WebkitOverflowScrolling: "touch" }}>
          <Outlet />
        </main>

        {/* Mobile bottom nav */}
        <nav className="lg:hidden glass-nav flex items-center justify-around px-2" style={{ paddingBottom: "env(safe-area-inset-bottom, 8px)", height: "calc(64px + env(safe-area-inset-bottom, 8px))" }}>
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = isActive(tab.path);

            return (
              <button
                key={tab.id}
                onClick={() => navigate(tab.path)}
                className="flex flex-col items-center justify-center gap-1 px-3 py-2 rounded-lg transition-all active:scale-97 active:brightness-110 relative"
              >
                <motion.div
                  animate={{ scale: active ? 1.1 : 1 }}
                  transition={{ type: "spring", stiffness: 400, damping: 17 }}
                >
                  <Icon
                    className={`w-5 h-5 transition-colors ${
                      active ? "text-primary" : "text-muted-foreground"
                    }`}
                  />
                </motion.div>
                <span
                  className={`text-[10px] transition-colors ${
                    active ? "text-foreground" : "text-muted-foreground"
                  }`}
                >
                  {tab.label}
                </span>
                {active && (
                  <motion.div
                    layoutId="activeTab"
                    className="absolute inset-0 bg-secondary rounded-lg -z-10"
                    transition={{ type: "spring", stiffness: 400, damping: 30 }}
                  />
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Modals */}
      {showOnboarding && createPortal(<Onboarding onComplete={() => { setShowOnboarding(false); (window as any).__tf_onboarding_active = false; (window as any).__tf_onboarding_pending = false; completeOnboarding().catch(() => {}); reload(); }} />, document.body)}
      <CreateWorkspaceModal />
      <JoinWorkspaceModal />
    </div>
  );
}
