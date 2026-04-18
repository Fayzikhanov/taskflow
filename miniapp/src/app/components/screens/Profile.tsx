import { useState, useEffect } from "react";
import { useNavigate } from "react-router";
import { Check, Copy, Link, Loader2, Crown, Shield, User, Building2, ChevronRight } from "lucide-react";
import { fetchMe, renameWorkspace, fetchWorkspaceMembers, changeWorkspaceMemberRole, removeWorkspaceMember, type UserData, type MemberData } from "../../api";
import { useProject } from "../../useProject";
import { useI18n } from "../../i18n/useI18n";
import { t } from "../../i18n";

function getInitials(name: string): string {
  return name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
}

export function Profile() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const { projects, workspaces, currentWorkspace, setCurrentWorkspaceId, setCurrentProjectId } = useProject();
  const [user, setUser] = useState<UserData | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [wsMembers, setWsMembers] = useState<MemberData[]>([]);
  const [editingWsName, setEditingWsName] = useState(false);
  const [wsNameDraft, setWsNameDraft] = useState("");

  useEffect(() => {
    fetchMe().then(setUser).catch(() => {}).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (currentWorkspace?.id) fetchWorkspaceMembers(currentWorkspace.id).then(setWsMembers).catch(() => {});
  }, [currentWorkspace?.id]);

  const handleRenameWorkspace = async () => {
    if (!currentWorkspace?.id || !wsNameDraft.trim()) return;
    await renameWorkspace(currentWorkspace.id, wsNameDraft.trim());
    setEditingWsName(false);
  };

  const handleRoleChange = async (userId: number, newRole: string) => {
    if (!currentWorkspace?.id) return;
    await changeWorkspaceMemberRole(currentWorkspace.id, userId, newRole);
    setWsMembers(prev => prev.map(m => m.id === userId ? { ...m, role: newRole } : m));
  };

  const handleRemoveMember = async (userId: number) => {
    if (!currentWorkspace?.id) return;
    await removeWorkspaceMember(currentWorkspace.id, userId);
    setWsMembers(prev => prev.filter(m => m.id !== userId));
  };

  const copyInviteLink = () => {
    if (!currentWorkspace?.invite_code) return;
    navigator.clipboard.writeText(`https://t.me/taskflow_management_bot?start=join_${currentWorkspace.invite_code}`).then(() => {
      setCopied(true);
      window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred("success");
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const myWsRole = currentWorkspace?.role || wsMembers.find(m => m.telegram_id === user?.telegram_id)?.role;
  const roleLabels: Record<string, string> = { owner: t("profile.director"), admin: t("profile.admin"), member: t("profile.member") };
  const roleColors: Record<string, string> = { owner: "#F59E0B", admin: "#a7a5ff", member: "rgba(163,170,196,0.5)" };

  if (loading) {
    return <div className="h-full flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin" style={{ color: "#a7a5ff" }} /></div>;
  }

  return (
    <div className="h-full overflow-y-auto" style={{ WebkitOverflowScrolling: "touch" }}>
      <div className="px-4 lg:px-8 pt-5 pb-8 max-w-3xl mx-auto space-y-6">

        {/* Profile header */}
        <div className="flex items-center gap-5 p-6 rounded-2xl" style={{ background: "rgba(25,37,64,0.4)", backdropFilter: "blur(12px)", border: "1px solid rgba(64,72,93,0.15)" }}>
          <div className="w-20 h-20 rounded-full flex items-center justify-center text-2xl text-white font-bold flex-shrink-0" style={{ background: "linear-gradient(135deg, #a7a5ff, #645efb)" }}>
            {user ? getInitials(user.full_name) : "?"}
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl font-extrabold truncate" style={{ fontFamily: "'Manrope', sans-serif", color: "#dee5ff" }}>{user?.full_name || t("common.user")}</h1>
            {user?.username && <p className="text-sm mt-0.5" style={{ color: "rgba(163,170,196,0.5)" }}>@{user.username}</p>}
            {user?.created_at && (
              <p className="text-[10px] mt-1" style={{ color: "rgba(163,170,196,0.3)" }}>
                {t("profile.since")} {new Date(user.created_at).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" })}
              </p>
            )}
          </div>
        </div>

        {/* Workspaces */}
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest block mb-3 px-1" style={{ color: "rgba(163,170,196,0.4)" }}>
            {t("profile.my_workspaces")}
          </span>
          <div className="space-y-2">
            {workspaces.map((ws) => {
              const isActive = currentWorkspace?.id === ws.id;
              return (
                <button
                  key={ws.id}
                  onClick={() => setCurrentWorkspaceId(ws.id)}
                  className="w-full flex items-center gap-4 p-4 rounded-2xl transition-all active:scale-[0.98]"
                  style={{
                    background: isActive ? "rgba(167,165,255,0.1)" : "rgba(25,37,64,0.4)",
                    border: isActive ? "1px solid rgba(167,165,255,0.3)" : "1px solid rgba(64,72,93,0.15)",
                  }}
                >
                  <div className="w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: isActive ? "linear-gradient(135deg, #a7a5ff, #645efb)" : "rgba(20,31,56,0.7)" }}>
                    <Building2 className="w-5 h-5" style={{ color: isActive ? "#fff" : "rgba(163,170,196,0.5)" }} />
                  </div>
                  <div className="flex-1 min-w-0 text-left">
                    <span className="text-sm font-bold block truncate" style={{ color: "#dee5ff" }}>{ws.name}</span>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ background: `${roleColors[ws.role] || roleColors.member}15`, color: roleColors[ws.role] || roleColors.member }}>
                        {roleLabels[ws.role] || ws.role}
                      </span>
                      <span className="text-[10px]" style={{ color: "rgba(163,170,196,0.4)" }}>{ws.project_count} {t("profile.projects_count")}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span className="text-[10px] font-bold uppercase px-2 py-1 rounded-full" style={{ background: "rgba(167,165,255,0.1)", color: "#a7a5ff" }}>
                      {ws.plan || "free"}
                    </span>
                    {isActive && <Check className="w-4 h-4" style={{ color: "#a7a5ff" }} />}
                  </div>
                </button>
              );
            })}
            {workspaces.length === 0 && (
              <div className="p-6 rounded-2xl text-center" style={{ background: "rgba(25,37,64,0.4)", border: "1px solid rgba(64,72,93,0.15)" }}>
                <p className="text-sm" style={{ color: "rgba(163,170,196,0.4)" }}>{t("profile.no_workspaces")}</p>
              </div>
            )}
          </div>
        </div>

        {/* Active workspace settings */}
        {currentWorkspace && (
          <div className="rounded-2xl overflow-hidden" style={{ background: "rgba(25,37,64,0.4)", backdropFilter: "blur(12px)", border: "1px solid rgba(64,72,93,0.15)" }}>
            <div className="px-5 py-4 flex items-center justify-between" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
              <h3 className="text-sm font-bold" style={{ fontFamily: "'Manrope', sans-serif", color: "#dee5ff" }}>{currentWorkspace.name}</h3>
              {myWsRole === "owner" && !editingWsName && (
                <button onClick={() => { setWsNameDraft(currentWorkspace.name); setEditingWsName(true); }} className="text-xs active:scale-95" style={{ color: "#a7a5ff" }}>{t("common.edit")}</button>
              )}
            </div>
            <div className="p-5 space-y-4">
              {editingWsName && (
                <div className="flex items-center gap-2">
                  <input value={wsNameDraft} onChange={(e) => setWsNameDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") handleRenameWorkspace(); }}
                    className="flex-1 px-3 py-2 rounded-lg text-sm outline-none" style={{ background: "rgba(0,0,0,0.3)", color: "#dee5ff" }} autoFocus />
                  <button onClick={handleRenameWorkspace} className="px-3 py-2 rounded-lg text-sm active:scale-95" style={{ background: "linear-gradient(135deg, #a7a5ff, #645efb)", color: "#fff" }}>{t("common.save")}</button>
                </div>
              )}

              {/* Invite */}
              {currentWorkspace.invite_code && (
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-widest block mb-2" style={{ color: "rgba(163,170,196,0.4)" }}>{t("settings.invite")}</span>
                  <button onClick={copyInviteLink} className="w-full flex items-center gap-2 px-4 py-3 rounded-xl active:scale-[0.98] transition-all" style={{ background: "rgba(9,19,40,0.5)", border: "1px solid rgba(64,72,93,0.1)" }}>
                    <Link className="w-4 h-4 flex-shrink-0" style={{ color: "#a7a5ff" }} />
                    <span className="text-xs truncate flex-1 text-left" style={{ color: "rgba(163,170,196,0.5)" }}>...join_{currentWorkspace.invite_code}</span>
                    {copied ? <Check className="w-4 h-4 flex-shrink-0" style={{ color: "#10B981" }} /> : <Copy className="w-4 h-4 flex-shrink-0" style={{ color: "rgba(163,170,196,0.4)" }} />}
                  </button>
                </div>
              )}

              {/* WS Members */}
              {wsMembers.length > 0 && (
                <div className="pt-3" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                  <span className="text-[10px] font-bold uppercase tracking-widest block mb-3" style={{ color: "rgba(163,170,196,0.4)" }}>{t("team.members_label")} ({wsMembers.length})</span>
                  <div className="space-y-1.5">
                    {wsMembers.map((m) => {
                      const isMe = m.telegram_id === user?.telegram_id;
                      return (
                        <div key={m.id} className="flex items-center gap-3 py-2 px-3 rounded-xl" style={{ background: "rgba(9,19,40,0.3)" }}>
                          <div className="w-8 h-8 rounded-full flex items-center justify-center text-[9px] text-white font-bold flex-shrink-0" style={{ background: "linear-gradient(135deg, #a7a5ff, #645efb)" }}>
                            {getInitials(m.name)}
                          </div>
                          <div className="flex-1 min-w-0">
                            <span className="text-sm block truncate" style={{ color: "#dee5ff" }}>{m.name}{isMe ? ` (${t("profile.member_you")})` : ""}</span>
                          </div>
                          {myWsRole === "owner" && !isMe ? (
                            <select value={m.role} onChange={(e) => handleRoleChange(m.id, e.target.value)}
                              className="px-2 py-1 rounded-lg text-[10px] outline-none" style={{ background: "rgba(0,0,0,0.3)", color: "#dee5ff", colorScheme: "dark" }}>
                              <option value="member">{t("profile.member")}</option>
                              <option value="admin">{t("profile.admin")}</option>
                              <option value="owner">{t("profile.director")}</option>
                            </select>
                          ) : (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ background: `${roleColors[m.role]}15`, color: roleColors[m.role] }}>
                              {roleLabels[m.role] || m.role}
                            </span>
                          )}
                          {myWsRole === "owner" && !isMe && m.role !== "owner" && (
                            <button onClick={() => handleRemoveMember(m.id)} className="text-[10px] px-1 active:scale-95" style={{ color: "rgba(255,110,132,0.5)" }}>✕</button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* My projects — tree view */}
        <div>
          <div className="flex items-center justify-between mb-3 px-1">
            <span className="text-[10px] font-bold uppercase tracking-widest" style={{ color: "rgba(163,170,196,0.4)" }}>{t("profile.project_structure")}</span>
            <button
              onClick={() => navigate("/create-project")}
              className="flex items-center gap-1 text-[11px] font-bold active:scale-95"
              style={{ color: "#a7a5ff" }}
            >
              {`+ ${t("profile.new")}`}
            </button>
          </div>
          <div className="p-4 rounded-2xl" style={{ background: "rgba(25,37,64,0.4)", border: "1px solid rgba(64,72,93,0.15)", fontFamily: "monospace" }}>
            {/* Workspace root */}
            {currentWorkspace && (
              <div className="flex items-center gap-2 pb-2 mb-1" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                <div className="w-4 h-4 rounded flex items-center justify-center" style={{ background: "linear-gradient(135deg, #a7a5ff, #645efb)" }}>
                  <svg className="w-2.5 h-2.5" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2"><path d="M3 21h18M3 10h18M5 6l7-3 7 3M4 10v11M20 10v11M8 14v.01M12 14v.01M16 14v.01M8 18v.01M12 18v.01M16 18v.01"/></svg>
                </div>
                <span className="text-sm font-bold" style={{ color: "#dee5ff" }}>{currentWorkspace.name}</span>
                <span className="text-[9px] ml-1" style={{ color: "rgba(163,170,196,0.3)" }}>({myWsRole === "owner" ? t("profile.director") : myWsRole === "admin" ? t("profile.admin") : t("profile.member")})</span>
                <span className="text-[10px] ml-auto" style={{ color: "rgba(163,170,196,0.3)" }}>{projects.length} {t("profile.projects_count")}</span>
              </div>
            )}
            {(() => {
              // Build tree nodes via DFS
              type TreeNode = typeof projects[0] & { depth: number; isLast: boolean; parentLines: boolean[] };
              const byId = new Map<number, typeof projects[0]>();
              projects.forEach((p) => byId.set(p.id, p));
              const childrenOf = (pid: number | null) => projects.filter(p => p.parent_id === pid).sort((a, b) => a.id - b.id);

              const result: TreeNode[] = [];
              const visit = (pid: number | null, depth: number, parentLines: boolean[]) => {
                const children = childrenOf(pid);
                children.forEach((child, idx) => {
                  const isLast = idx === children.length - 1;
                  result.push({ ...child, depth, isLast, parentLines: [...parentLines] });
                  visit(child.id, depth + 1, [...parentLines, !isLast]);
                });
              };
              // Start at depth 1 (workspace is depth 0)
              visit(null, 1, [true]);
              // Orphans (parent_id set but parent not visible)
              const inResult = new Set(result.map(r => r.id));
              projects.filter(p => p.parent_id && !byId.has(p.parent_id) && !inResult.has(p.id))
                .forEach(p => result.push({ ...p, depth: 0, isLast: true, parentLines: [] }));

              return result;
            })().map((p) => (
              <div
                key={p.id}
                className="flex items-center gap-0 cursor-pointer active:scale-[0.98] transition-all py-1"
                onClick={() => { setCurrentProjectId(p.id); navigate("/"); }}
              >
                {/* Tree lines */}
                {p.depth > 0 && (
                  <span className="select-none flex-shrink-0" style={{ color: "rgba(163,170,196,0.2)", width: `${p.depth * 24}px`, display: "inline-flex" }}>
                    {p.parentLines.map((showLine, i) => (
                      <span key={i} className="inline-block text-center" style={{ width: "24px" }}>
                        {showLine ? "│" : " "}
                      </span>
                    ))}
                    <span className="inline-block text-center" style={{ width: "24px" }}>
                      {p.isLast ? "└" : "├"}
                    </span>
                  </span>
                )}
                <span className="mr-1.5 select-none" style={{ color: "rgba(163,170,196,0.2)" }}>{p.depth > 0 ? "── " : ""}</span>
                <div className="w-2.5 h-2.5 rounded-full flex-shrink-0 mr-2" style={{ background: p.color || "#a7a5ff" }} />
                <span className="text-sm font-medium truncate" style={{ color: p.depth <= 1 ? "#dee5ff" : "rgba(222,229,255,0.7)" }}>{p.name}</span>
                {p.owner_name && !p.parent_id && (
                  <span className="text-[10px] ml-1 flex-shrink-0" style={{ color: "rgba(163,170,196,0.3)" }}>— {p.owner_name}</span>
                )}
                <span className="text-[10px] ml-auto flex-shrink-0 pl-2" style={{ color: "rgba(163,170,196,0.3)" }}>{p.task_count}</span>
              </div>
            ))}
          </div>
        </div>


        {/* Upgrade */}
        {currentWorkspace?.plan === "free" && (
          <div className="p-5 rounded-2xl text-white" style={{ background: "linear-gradient(135deg, #a7a5ff, #645efb)" }}>
            <h3 className="font-bold text-lg mb-1" style={{ fontFamily: "'Manrope', sans-serif" }}>{t("profile.upgrade_title")}</h3>
            <p className="text-xs text-white/70 mb-3">{t("profile.upgrade_desc")}</p>
            <button className="bg-white/20 rounded-xl px-5 py-2.5 text-sm font-bold active:scale-95">{t("profile.learn_more")}</button>
          </div>
        )}

        <div className="text-center pt-2 pb-4">
          <p className="text-xs" style={{ color: "rgba(163,170,196,0.2)" }}>TaskFlow v0.1</p>
        </div>
      </div>
    </div>
  );
}
