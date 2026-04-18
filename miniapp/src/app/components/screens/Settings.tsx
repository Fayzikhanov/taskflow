import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router";
import { Globe, Bell, Users, Calendar, CreditCard, Loader2, Check, ChevronDown, ChevronRight, BadgeCheck, Shield, Link, Copy, MoreVertical, UserMinus, UserCog, HelpCircle, ArrowRightLeft, Building2 } from "lucide-react";
import { fetchMe, updateLanguage, fetchUserRole, fetchHighestRole, fetchTeamMembers, fetchSchedule, updateSchedule, fetchWorkspaceSchedule, updateWorkspaceSchedule, changeWorkspaceRole, transferDirector, fetchProjectTree, changeProjectMemberRole, removeProjectMember, changeProjectParent, fetchWorkspaces, transferProjectWorkspace, type UserData, type MemberData, type ScheduleData, type ProjectTreeNode, type WorkspaceData } from "../../api";
import { useProject } from "../../useProject";
import { useI18n } from "../../i18n/useI18n";
import { t } from "../../i18n";

function getInitials(name: string): string {
  return name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
}

type SectionId = "language" | "notifications" | "team" | "schedule" | "plan" | "logs" | "faq";

// ─── Toggle Switch ────────────────────────────────────────
function Toggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!value)}
      className="w-10 h-5 rounded-full transition-all flex-shrink-0 relative"
      style={{ background: value ? "#a7a5ff" : "rgba(64,72,93,0.5)" }}
    >
      <div
        className="w-3.5 h-3.5 rounded-full bg-white absolute top-[3px] transition-all"
        style={{ left: value ? "22px" : "3px" }}
      />
    </button>
  );
}

// ─── Role helpers (4-role system) ──────────────────────────
// effective_role from API: director, admin, leader, member
// raw team_members role: owner (=leader), member
const roleLabels: Record<string, string> = { director: t("settings_roles.director"), admin: t("settings_roles.admin"), leader: t("settings_roles.leader"), owner: t("settings_roles.owner"), manager: t("settings_roles.leader"), member: t("settings_roles.member") };
const roleColors: Record<string, string> = { director: "#3B82F6", admin: "#a7a5ff", leader: "#60A5FA", owner: "#60A5FA", manager: "#60A5FA", member: "rgba(163,170,196,0.5)" };
const roleBg: Record<string, string> = {
  director: "rgba(59,130,246,0.15)",
  admin: "rgba(167,165,255,0.15)",
  leader: "rgba(96,165,250,0.15)",
  owner: "rgba(96,165,250,0.15)",
  manager: "rgba(96,165,250,0.15)",
  member: "rgba(163,170,196,0.1)",
};

function getEffectiveRole(m: MemberData): string {
  return m.effective_role || (m.is_workspace_owner ? "director" : m.role === "owner" ? "leader" : m.role);
}

// ─── Profile Card ─────────────────────────────────────────
function ProfileCard({ user, role, workspaceName, workspaceId, isAdmin, onRenamed }: { user: UserData; role: string; workspaceName?: string; workspaceId?: number; isAdmin?: boolean; onRenamed?: () => void }) {
  const [editing, setEditing] = useState(false);
  const [newName, setNewName] = useState(workspaceName || "");
  const [saving, setSaving] = useState(false);
  return (
    <div
      className="p-4 rounded-2xl"
      style={{
        background: "rgba(20,31,56,0.5)",
        border: "1px solid rgba(167,165,255,0.08)",
      }}
    >
      <div className="flex items-center gap-4">
        <div
          className="w-16 h-16 rounded-2xl overflow-hidden flex items-center justify-center text-lg text-white font-bold flex-shrink-0"
          style={{ background: "linear-gradient(135deg, #a7a5ff, #645efb)" }}
        >
          {user.avatar_url ? (
            <img src={user.avatar_url} className="w-full h-full object-cover" alt="" />
          ) : (
            getInitials(user.full_name)
          )}
        </div>
        <div className="min-w-0 flex-1">
          <h2
            className="text-lg font-bold truncate"
            style={{ color: "#dee5ff", fontFamily: "'Manrope', sans-serif" }}
          >
            {user.full_name}
          </h2>
          <p className="text-sm" style={{ color: "rgba(163,170,196,0.5)" }}>
            @{user.username || "user"}
          </p>
          <div className="flex items-center gap-2 mt-1.5 flex-wrap">
            {/* Role badge */}
            <span
              className="text-[10px] px-2 py-0.5 rounded-full inline-flex items-center gap-1 font-bold"
              style={{ background: roleBg[role] || roleBg.member, color: roleColors[role] || roleColors.member, border: `1px solid ${(roleColors[role] || roleColors.member)}33` }}
            >
              {role === "director" && <BadgeCheck className="w-3 h-3" />}
              {(role === "admin" || role === "leader") && <Shield className="w-3 h-3" />}
              {roleLabels[role] || role}
            </span>
            {/* Workspace */}
            {workspaceName && !editing && (
              <button
                onClick={() => { if (isAdmin) { setEditing(true); setNewName(workspaceName); } }}
                className="text-[10px] transition-all"
                style={{ color: "rgba(163,170,196,0.5)" }}
                title={isAdmin ? t("workspace.company_name") : ""}
              >
                · {workspaceName} {isAdmin && <span style={{ color: "rgba(167,165,255,0.4)" }}>✎</span>}
              </button>
            )}
            {editing && (
              <div className="flex items-center gap-1 mt-1">
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="text-[11px] px-2 py-1 rounded-lg outline-none"
                  style={{ background: "rgba(0,0,0,0.3)", color: "#dee5ff", border: "1px solid rgba(167,165,255,0.3)", width: 140 }}
                  autoFocus
                  onKeyDown={async (e) => {
                    if (e.key === "Enter" && newName.trim() && workspaceId) {
                      setSaving(true);
                      try {
                        const { renameWorkspace } = await import("../../api");
                        await renameWorkspace(workspaceId, newName.trim());
                        setEditing(false);
                        onRenamed?.();
                      } catch {}
                      setSaving(false);
                    }
                    if (e.key === "Escape") setEditing(false);
                  }}
                />
                <button
                  onClick={async () => {
                    if (!newName.trim() || !workspaceId) return;
                    setSaving(true);
                    try {
                      const { renameWorkspace } = await import("../../api");
                      await renameWorkspace(workspaceId, newName.trim());
                      setEditing(false);
                      onRenamed?.();
                    } catch {}
                    setSaving(false);
                  }}
                  disabled={saving || !newName.trim()}
                  className="text-[10px] px-2 py-1 rounded-lg disabled:opacity-30"
                  style={{ background: "rgba(167,165,255,0.2)", color: "#a7a5ff" }}
                >
                  {saving ? "..." : "✓"}
                </button>
                <button onClick={() => setEditing(false)} className="text-[10px] px-1 py-1" style={{ color: "rgba(163,170,196,0.4)" }}>✕</button>
              </div>
            )}
          </div>
          {/* Plan badge */}
          <span
            className="text-[10px] px-2 py-0.5 rounded-full inline-block mt-1.5 font-bold uppercase tracking-widest"
            style={{ background: "rgba(167,165,255,0.15)", color: "#a7a5ff", border: "1px solid rgba(167,165,255,0.2)" }}
          >
            {user.plan || "FREE"}
          </span>
        </div>
      </div>
    </div>
  );
}

// ─── Accordion Section Wrapper ────────────────────────────
function AccordionSection({
  id,
  icon,
  label,
  suffix,
  expanded,
  onToggle,
  children,
}: {
  id: SectionId;
  icon: React.ReactNode;
  label: string;
  suffix?: string;
  expanded: boolean;
  onToggle: (id: SectionId) => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="rounded-2xl overflow-hidden"
      style={{
        background: "rgba(20,31,56,0.5)",
        border: "1px solid rgba(255,255,255,0.04)",
      }}
    >
      {/* Header */}
      <button
        onClick={() => onToggle(id)}
        className="w-full flex items-center gap-3 p-4 active:scale-[0.99] transition-transform"
      >
        <span className="text-base flex-shrink-0">{icon}</span>
        <span className="text-sm font-medium flex-1 text-left" style={{ color: "#dee5ff" }}>
          {label}
        </span>
        {suffix && (
          <span className="text-[11px] mr-1" style={{ color: "rgba(163,170,196,0.4)" }}>
            {suffix}
          </span>
        )}
        <ChevronDown
          className="w-4 h-4 flex-shrink-0 transition-transform duration-200"
          style={{
            color: "rgba(163,170,196,0.4)",
            transform: expanded ? "rotate(180deg)" : "rotate(0deg)",
          }}
        />
      </button>

      {/* Content */}
      <div
        className="transition-all duration-200 ease-in-out"
        style={{
          maxHeight: expanded ? "2000px" : "0px",
          opacity: expanded ? 1 : 0,
        }}
      >
        <div className="px-4 pb-4 pt-0">
          <div className="mb-3" style={{ borderTop: "1px solid rgba(255,255,255,0.05)" }} />
          {children}
        </div>
      </div>
    </div>
  );
}

// ─── Language & Theme Content ─────────────────────────────
function LanguageContent({ isAdmin }: { isAdmin: boolean }) {
  const { t: _t, lang: currentLang, changeLang } = useI18n();
  const [lang, setLangState] = useState(currentLang);

  const languages = [
    { code: "ru", label: "Русский", flag: "🇷🇺" },
    { code: "uz", label: "O'zbekcha", flag: "🇺🇿" },
    { code: "en", label: "English", flag: "🇬🇧" },
  ];

  const handleLang = async (code: string) => {
    setLangState(code);
    try {
      await updateLanguage(code);
      changeLang(code as "ru" | "uz" | "en");
    } catch {}
  };

  return (
    <div className="space-y-4">
      {/* Language picker */}
      <div>
        <p className="text-xs font-medium mb-2" style={{ color: "rgba(163,170,196,0.5)" }}>
          {_t("settings.language_title")}
        </p>
        <div className="flex gap-2">
          {languages.map((l) => (
            <button
              key={l.code}
              onClick={() => handleLang(l.code)}
              className="flex-1 py-2.5 rounded-xl text-xs font-medium transition-all"
              style={{
                background: lang === l.code ? "rgba(167,165,255,0.15)" : "rgba(20,31,56,0.5)",
                color: lang === l.code ? "#a7a5ff" : "rgba(163,170,196,0.5)",
                border: `1px solid ${lang === l.code ? "rgba(167,165,255,0.3)" : "rgba(255,255,255,0.04)"}`,
              }}
            >
              <span className="mr-1">{l.flag}</span> {l.label}
            </button>
          ))}
        </div>
      </div>

      {/* Theme */}
      <div>
        <p className="text-xs font-medium mb-2" style={{ color: "rgba(163,170,196,0.5)" }}>
          {_t("settings.theme")}
        </p>
        <div className="flex gap-2">
          <button
            className="flex-1 py-2.5 rounded-xl text-xs font-medium"
            style={{
              background: "rgba(167,165,255,0.15)",
              color: "#a7a5ff",
              border: "1px solid rgba(167,165,255,0.3)",
            }}
          >
            🌙 Dark
          </button>
          <button
            className="flex-1 py-2.5 rounded-xl text-xs font-medium relative"
            style={{
              background: "rgba(20,31,56,0.5)",
              color: "rgba(163,170,196,0.3)",
              border: "1px solid rgba(255,255,255,0.04)",
            }}
          >
            ☀️ Light
            <span
              className="absolute -top-1.5 -right-1.5 text-[8px] px-1.5 py-0.5 rounded-full font-bold"
              style={{ background: "rgba(167,165,255,0.2)", color: "#a7a5ff" }}
            >
              {_t("settings.coming_soon")}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Notifications Content ───────────────────────────────
function NotificationsContent({ schedule, onUpdate }: { schedule: ScheduleData | null; onUpdate: (updates: Partial<ScheduleData>) => void }) {
  const { t: _t } = useI18n();

  if (!schedule) return <p className="text-xs" style={{ color: "rgba(163,170,196,0.4)" }}>{_t("common.loading")}...</p>;

  const items = [
    { key: "morning_notify", label: _t("settings.morning_report"), desc: _t("settings.morning_report_desc") },
    { key: "evening_notify", label: _t("settings.evening_report"), desc: _t("settings.evening_report_desc") },
    { key: "deadline_notify", label: _t("settings.deadline_alert"), desc: _t("settings.deadline_alert_desc") },
    { key: "event_remind", label: _t("settings.event_reminders"), desc: _t("settings.event_reminders_desc") },
  ];

  return (
    <div className="space-y-3">
      {items.map((item) => (
        <div key={item.key} className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium" style={{ color: "#dee5ff" }}>{item.label}</p>
            <p className="text-[11px]" style={{ color: "rgba(163,170,196,0.4)" }}>{item.desc}</p>
          </div>
          <Toggle
            value={!!(schedule as any)[item.key]}
            onChange={(v) => onUpdate({ [item.key]: v })}
          />
        </div>
      ))}
    </div>
  );
}

// ─── Team Content ─────────────────────────────────────────
function TeamContent({
  inviteCode,
  myRole,
  myUserId,
}: {
  inviteCode?: string;
  myRole: string;
  myUserId: number;
}) {
  const { t: _t } = useI18n();
  const { currentProject, projects: wsProjects } = useProject();
  const [tree, setTree] = useState<ProjectTreeNode[]>([]);
  const [members, setMembers] = useState<Record<number, MemberData[]>>({});
  const [expandedProjects, setExpandedProjects] = useState<Set<number>>(new Set());
  const [menuOpen, setMenuOpen] = useState<number | null>(null);
  const [confirmAction, setConfirmAction] = useState<{ userId: number; projectId: number; action: string; name: string } | null>(null);
  const [timer, setTimer] = useState(5);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(true);
  const [copiedTeam, setCopiedTeam] = useState<number | null>(null);
  const [projectMenu, setProjectMenu] = useState<number | null>(null);
  const [parentPicker, setParentPicker] = useState<number | null>(null);
  const [workspacePicker, setWorkspacePicker] = useState<number | null>(null);
  const [allWorkspaces, setAllWorkspaces] = useState<WorkspaceData[]>([]);

  useEffect(() => {
    loadTree();
    fetchWorkspaces().then(setAllWorkspaces).catch(() => {});
  }, [wsProjects, currentProject?.id]);

  const loadTree = async () => {
    try {
      const data = await fetchProjectTree();
      // Filter tree by workspace projects
      const wsProjectIds = new Set(wsProjects.map(p => p.id));
      if (wsProjectIds.size > 0) {
        const filterTree = (nodes: ProjectTreeNode[]): ProjectTreeNode[] =>
          nodes.filter(n => wsProjectIds.has(n.id)).map(n => ({
            ...n,
            children: n.children ? filterTree(n.children) : [],
          }));
        setTree(filterTree(data));
      } else {
        setTree([]);
      }
    } catch {}
    setLoading(false);
  };

  const loadMembers = async (projectId: number) => {
    if (members[projectId]) return;
    try {
      const data = await fetchTeamMembers(projectId);
      setMembers((prev) => ({ ...prev, [projectId]: data }));
    } catch {}
  };

  const toggleProject = (projectId: number) => {
    const next = new Set(expandedProjects);
    if (next.has(projectId)) {
      next.delete(projectId);
    } else {
      next.add(projectId);
      loadMembers(projectId);
    }
    setExpandedProjects(next);
  };

  // Copy invite link
  const copyInvite = () => {
    if (!inviteCode) return;
    const link = `https://t.me/taskflow_management_bot?start=join_${inviteCode}`;
    navigator.clipboard.writeText(link).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  // Confirm timer
  useEffect(() => {
    if (!confirmAction) return;
    setTimer(5);
    const interval = setInterval(() => {
      setTimer((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [confirmAction]);

  const handleRoleAction = (userId: number, projectId: number, action: string, name: string) => {
    setMenuOpen(null);
    // Actions that need confirmation
    const dangerousActions = ["admin", "remove_admin", "director_transfer", "remove_member", "leader"];
    if (dangerousActions.includes(action)) {
      setConfirmAction({ userId, projectId, action, name });
      return;
    }
    executeAction(userId, projectId, action);
  };

  const executeAction = async (userId: number, projectId: number, action: string) => {
    try {
      if (action === "director_transfer") {
        await transferDirector(userId);
      } else if (action === "remove_member") {
        await removeProjectMember(projectId, userId);
      } else if (action === "admin") {
        await changeWorkspaceRole(userId, "admin");
      } else if (action === "remove_admin") {
        await changeWorkspaceRole(userId, "member");
      } else if (action === "leader") {
        await changeProjectMemberRole(projectId, userId, "owner");
      } else if (action === "member") {
        await changeProjectMemberRole(projectId, userId, "member");
      }
      // Reload members for this project
      const data = await fetchTeamMembers(projectId);
      setMembers((prev) => ({ ...prev, [projectId]: data }));
    } catch {}
    setConfirmAction(null);
  };

  const confirmExec = () => {
    if (!confirmAction || timer > 0) return;
    executeAction(confirmAction.userId, confirmAction.projectId, confirmAction.action);
  };

  // Build role menu items based on my role and target's role
  const getRoleMenuItems = (member: MemberData, projectId: number) => {
    const eff = getEffectiveRole(member);
    const items: { label: string; action: string; danger?: boolean }[] = [];

    if (myRole === "director") {
      if (eff !== "admin" && eff !== "director") {
        items.push({ label: _t("settings_role_actions.make_admin"), action: "admin" });
      }
      if (eff === "admin") {
        items.push({ label: _t("settings_role_actions.remove_admin"), action: "remove_admin" });
      }
      if (eff !== "director") {
        items.push({ label: _t("settings_role_actions.transfer_director"), action: "director_transfer", danger: true });
      }
    }

    if (myRole === "director" || myRole === "admin") {
      if (eff !== "leader" && eff !== "director" && eff !== "admin") {
        items.push({ label: _t("settings_role_actions.make_leader"), action: "leader" });
      }
      if (eff === "leader") {
        items.push({ label: _t("settings_role_actions.make_member"), action: "member" });
      }
    }

    if ((myRole === "director" || myRole === "admin") && eff !== "director") {
      items.push({ label: _t("settings_role_actions.remove_from_team"), action: "remove_member", danger: true });
    }

    return items;
  };

  const getConfirmMessage = (action: string) => {
    switch (action) {
      case "admin": return _t("settings_confirm.confirm_admin");
      case "leader": return _t("settings_confirm.confirm_leader");
      case "remove_admin": return _t("settings_confirm.confirm_remove_admin");
      case "remove_member": return _t("settings_confirm.confirm_remove_member");
      case "director_transfer": return _t("settings_confirm.confirm_transfer_director");
      default: return "";
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-4">
        <Loader2 className="w-5 h-5 animate-spin" style={{ color: "#a7a5ff" }} />
      </div>
    );
  }

  // Collect all descendant IDs to exclude from parent picker
  const getDescendantIds = (node: ProjectTreeNode): Set<number> => {
    const ids = new Set<number>();
    for (const child of (node.children || [])) {
      ids.add(child.id);
      for (const id of getDescendantIds(child)) ids.add(id);
    }
    return ids;
  };

  const findNodeInTree = (nodes: ProjectTreeNode[], id: number): ProjectTreeNode | null => {
    for (const n of nodes) {
      if (n.id === id) return n;
      const found = findNodeInTree(n.children || [], id);
      if (found) return found;
    }
    return null;
  };

  const flattenTree = (nodes: ProjectTreeNode[]): ProjectTreeNode[] => {
    const result: ProjectTreeNode[] = [];
    for (const n of nodes) {
      result.push(n);
      if (n.children) result.push(...flattenTree(n.children));
    }
    return result;
  };

  const handleMoveProject = async (projectId: number, newParentId: number | null) => {
    try {
      await changeProjectParent(projectId, newParentId);
      setParentPicker(null);
      setProjectMenu(null);
      await loadTree();
    } catch {}
  };

  const handleTransferWorkspace = async (projectId: number, workspaceId: number) => {
    try {
      await transferProjectWorkspace(projectId, workspaceId);
      setWorkspacePicker(null);
      setProjectMenu(null);
      await loadTree();
    } catch {}
  };

  const renderProjectNode = (node: ProjectTreeNode, depth = 0) => {
    const isExpanded = expandedProjects.has(node.id);
    const projectMembers = members[node.id] || [];

    return (
      <div key={node.id}>
        {/* Project row */}
        <div className="flex items-center" style={{ paddingLeft: `${depth * 16 + 4}px` }}>
          <button
            onClick={() => toggleProject(node.id)}
            className="flex-1 flex items-center gap-2 py-2 px-1 rounded-lg active:scale-[0.99] transition-transform min-w-0"
          >
            {isExpanded ? (
              <ChevronDown className="w-3.5 h-3.5 flex-shrink-0" style={{ color: "rgba(163,170,196,0.4)" }} />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 flex-shrink-0" style={{ color: "rgba(163,170,196,0.4)" }} />
            )}
            <div className="w-2.5 h-2.5 rounded-sm flex-shrink-0" style={{ background: node.color || "#a7a5ff" }} />
            <span className="text-sm font-medium truncate" style={{ color: "#dee5ff" }}>{node.name}</span>
            <span className="text-[10px] ml-auto flex-shrink-0" style={{ color: "rgba(163,170,196,0.4)" }}>
              {node.member_count} {_t("settings.members_count")}
            </span>
          </button>

          {/* Project move menu (director/admin only) */}
          {(myRole === "director" || myRole === "admin") && (
            <div className="relative flex-shrink-0">
              <button
                onClick={(e) => { e.stopPropagation(); setProjectMenu(projectMenu === node.id ? null : node.id); setMenuOpen(null); }}
                className="p-1.5 rounded-lg"
                style={{ color: "rgba(163,170,196,0.3)" }}
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
              </button>

              {projectMenu === node.id && (
                <div
                  className="absolute right-0 top-8 z-50 rounded-xl py-1 min-w-[220px] shadow-xl"
                  style={{
                    background: "rgba(20,31,56,0.98)",
                    border: "1px solid rgba(167,165,255,0.15)",
                    backdropFilter: "blur(20px)",
                  }}
                >
                  <button
                    onClick={() => { setProjectMenu(null); setParentPicker(node.id); }}
                    className="w-full text-left px-3 py-2 text-xs hover:bg-white/5 transition-colors"
                    style={{ color: "#dee5ff" }}
                  >
                    {_t("settings.make_subteam")}
                  </button>
                  {node.parent_id && (
                    <button
                      onClick={() => handleMoveProject(node.id, null)}
                      className="w-full text-left px-3 py-2 text-xs hover:bg-white/5 transition-colors"
                      style={{ color: "#dee5ff" }}
                    >
                      {_t("settings.detach_team")}
                    </button>
                  )}
                  {allWorkspaces.length > 1 && (
                    <button
                      onClick={() => { setProjectMenu(null); setWorkspacePicker(node.id); }}
                      className="w-full text-left px-3 py-2 text-xs hover:bg-white/5 transition-colors flex items-center gap-1.5"
                      style={{ color: "#dee5ff" }}
                    >
                      <Building2 className="w-3 h-3" />
                      {_t("settings.transfer_workspace")}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Members list */}
        {isExpanded && (
          <div className="ml-4 space-y-1" style={{ paddingLeft: `${depth * 16 + 12}px` }}>
            {projectMembers.map((member) => {
              const eff = getEffectiveRole(member);
              const isSelf = member.telegram_id === myUserId;
              const menuItems = isSelf ? [] : getRoleMenuItems(member, node.id);

              return (
                <div key={member.id} className="flex items-center gap-2 py-1.5 px-2 rounded-lg relative">
                  {/* Avatar */}
                  <div
                    className="w-8 h-8 rounded-full overflow-hidden flex items-center justify-center text-[10px] text-white font-bold flex-shrink-0"
                    style={{ background: "linear-gradient(135deg, #a7a5ff, #645efb)" }}
                  >
                    {member.avatar_url ? (
                      <img src={member.avatar_url} className="w-full h-full object-cover" alt="" />
                    ) : (
                      getInitials(member.name)
                    )}
                  </div>

                  {/* Name + role */}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium truncate" style={{ color: "#dee5ff" }}>
                      {member.name}
                      {isSelf && <span style={{ color: "rgba(163,170,196,0.4)" }}> (you)</span>}
                    </p>
                    <span
                      className="text-[9px] px-1.5 py-0.5 rounded-full font-bold inline-flex items-center gap-0.5"
                      style={{
                        background: roleBg[eff] || roleBg.member,
                        color: roleColors[eff] || roleColors.member,
                      }}
                    >
                      {eff === "director" && <BadgeCheck className="w-2.5 h-2.5" />}
                      {(eff === "admin" || eff === "leader") && <Shield className="w-2.5 h-2.5" />}
                      {roleLabels[eff] || eff}
                    </span>
                  </div>

                  {/* Actions menu */}
                  {menuItems.length > 0 && (
                    <div className="relative">
                      <button
                        data-menu-id={member.id}
                        onClick={(e) => { e.stopPropagation(); setMenuOpen(menuOpen === member.id ? null : member.id); }}
                        className="p-1 rounded-lg"
                        style={{ color: "rgba(163,170,196,0.4)" }}
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>

                      {menuOpen === member.id && createPortal(
                        <>
                        <div className="fixed inset-0" style={{zIndex:9990}} onClick={() => setMenuOpen(null)} />
                        <div
                          className="fixed rounded-xl py-1 min-w-[200px] shadow-2xl"
                          style={{
                            zIndex: 9991,
                            top: (() => { const btn = document.querySelector(`[data-menu-id="${member.id}"]`); return btn ? btn.getBoundingClientRect().bottom + 4 : 100; })(),
                            right: 32,
                            background: "rgba(20,31,56,0.98)",
                            border: "1px solid rgba(167,165,255,0.15)",
                            backdropFilter: "blur(20px)",
                          }}
                        >
                          {menuItems.map((item) => (
                            <button
                              key={item.action}
                              onClick={() => { setMenuOpen(null); handleRoleAction(member.id, node.id, item.action, member.name); }}
                              className="w-full text-left px-3 py-2 text-xs hover:bg-white/5 transition-colors"
                              style={{ color: item.danger ? "#ef4444" : "#dee5ff" }}
                            >
                              {item.label}
                            </button>
                          ))}
                        </div>
                        </>,
                        document.body
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {!members[node.id] && (
              <div className="flex justify-center py-2">
                <Loader2 className="w-4 h-4 animate-spin" style={{ color: "#a7a5ff" }} />
              </div>
            )}

            {/* Per-team invite button */}
            {inviteCode && (
              <button
                onClick={() => {
                  const link = `https://t.me/taskflow_management_bot?start=join_${inviteCode}`;
                  const text = `${link}\n\n${_t("settings.invite_to")} "${node.name}"`;
                  navigator.clipboard.writeText(text).then(() => {
                    setCopiedTeam(node.id);
                    setTimeout(() => setCopiedTeam(null), 2000);
                  });
                }}
                className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg text-[11px] font-medium transition-all active:scale-[0.98] mt-1"
                style={{
                  background: "rgba(167,165,255,0.06)",
                  color: "rgba(167,165,255,0.7)",
                  border: "1px dashed rgba(167,165,255,0.15)",
                }}
              >
                {copiedTeam === node.id ? (
                  <><Check className="w-3 h-3" /> {_t("common.copied") || "✓"}</>
                ) : (
                  <><Link className="w-3 h-3" /> {_t("settings.invite_to")} {node.name}</>
                )}
              </button>
            )}
          </div>
        )}

        {/* Children */}
        {isExpanded && node.children?.map((child) => renderProjectNode(child, depth + 1))}
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {/* Invite link */}
      {inviteCode && (myRole === "director" || myRole === "admin") && (
        <button
          onClick={copyInvite}
          className="w-full flex items-center gap-2 p-3 rounded-xl text-xs transition-all active:scale-[0.98]"
          style={{
            background: "rgba(167,165,255,0.1)",
            border: "1px solid rgba(167,165,255,0.15)",
            color: "#a7a5ff",
          }}
        >
          {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          {copied ? "✓" : _t("settings.copy_invite")}
        </button>
      )}

      {/* Project tree */}
      <div className="space-y-0.5">
        {tree.map((node) => renderProjectNode(node))}
      </div>

      {/* Parent picker modal */}
      {parentPicker && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center" style={{ background: "rgba(0,0,0,0.6)" }} onClick={() => setParentPicker(null)}>
          <div
            className="mx-6 p-5 rounded-2xl max-w-sm w-full"
            style={{
              background: "rgba(20,31,56,0.98)",
              border: "1px solid rgba(167,165,255,0.15)",
              backdropFilter: "blur(20px)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-bold mb-1" style={{ color: "#dee5ff" }}>
              {_t("settings.select_parent")}
            </h3>
            <p className="text-[11px] mb-3" style={{ color: "rgba(163,170,196,0.5)" }}>
              {_t("settings.move_under")}
            </p>
            <div className="space-y-1 max-h-[300px] overflow-y-auto">
              {(() => {
                const currentNode = findNodeInTree(tree, parentPicker);
                const excludeIds = new Set<number>([parentPicker]);
                if (currentNode) {
                  for (const id of getDescendantIds(currentNode)) excludeIds.add(id);
                }
                const allProjects = flattenTree(tree).filter(p => !excludeIds.has(p.id));
                if (allProjects.length === 0) {
                  return <p className="text-xs py-2" style={{ color: "rgba(163,170,196,0.4)" }}>No available teams</p>;
                }
                return allProjects.map(p => (
                  <button
                    key={p.id}
                    onClick={() => handleMoveProject(parentPicker, p.id)}
                    className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-left hover:bg-white/5 transition-colors"
                    style={{ border: "1px solid rgba(255,255,255,0.04)" }}
                  >
                    <div className="w-2.5 h-2.5 rounded-sm flex-shrink-0" style={{ background: p.color || "#a7a5ff" }} />
                    <span className="text-xs font-medium" style={{ color: "#dee5ff" }}>{p.name}</span>
                  </button>
                ));
              })()}
            </div>
            <button
              onClick={() => setParentPicker(null)}
              className="w-full mt-3 py-2.5 rounded-xl text-xs font-medium"
              style={{
                background: "rgba(255,255,255,0.05)",
                color: "rgba(163,170,196,0.6)",
                border: "1px solid rgba(255,255,255,0.05)",
              }}
            >
              {_t("common.cancel")}
            </button>
          </div>
        </div>
      )}

      {/* Workspace transfer picker modal */}
      {workspacePicker && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center" style={{ background: "rgba(0,0,0,0.6)" }} onClick={() => setWorkspacePicker(null)}>
          <div
            className="mx-6 p-5 rounded-2xl max-w-sm w-full"
            style={{
              background: "rgba(20,31,56,0.98)",
              border: "1px solid rgba(167,165,255,0.15)",
              backdropFilter: "blur(20px)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-bold mb-1" style={{ color: "#dee5ff" }}>
              {_t("settings.select_workspace")}
            </h3>
            <p className="text-[11px] mb-3" style={{ color: "rgba(163,170,196,0.5)" }}>
              {_t("settings.transfer_workspace")}
            </p>
            <div className="space-y-1 max-h-[300px] overflow-y-auto">
              {(() => {
                const currentNode = findNodeInTree(tree, workspacePicker);
                const currentWsId = currentNode?.workspace_id;
                const otherWs = allWorkspaces.filter(w => w.id !== currentWsId);
                if (otherWs.length === 0) {
                  return <p className="text-xs py-2" style={{ color: "rgba(163,170,196,0.4)" }}>No available companies</p>;
                }
                return otherWs.map(w => (
                  <button
                    key={w.id}
                    onClick={() => handleTransferWorkspace(workspacePicker, w.id)}
                    className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-left hover:bg-white/5 transition-colors"
                    style={{ border: "1px solid rgba(255,255,255,0.04)" }}
                  >
                    <Building2 className="w-4 h-4 flex-shrink-0" style={{ color: "#a7a5ff" }} />
                    <span className="text-xs font-medium" style={{ color: "#dee5ff" }}>{w.name}</span>
                  </button>
                ));
              })()}
            </div>
            <button
              onClick={() => setWorkspacePicker(null)}
              className="w-full mt-3 py-2.5 rounded-xl text-xs font-medium"
              style={{
                background: "rgba(255,255,255,0.05)",
                color: "rgba(163,170,196,0.6)",
                border: "1px solid rgba(255,255,255,0.05)",
              }}
            >
              {_t("common.cancel")}
            </button>
          </div>
        </div>
      )}

      {/* Confirm dialog */}
      {confirmAction && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center" style={{ background: "rgba(0,0,0,0.6)" }}>
          <div
            className="mx-6 p-5 rounded-2xl max-w-sm w-full"
            style={{
              background: "rgba(20,31,56,0.98)",
              border: "1px solid rgba(167,165,255,0.15)",
              backdropFilter: "blur(20px)",
            }}
          >
            <h3 className="text-sm font-bold mb-2" style={{ color: "#dee5ff" }}>
              {confirmAction.name}
            </h3>
            <p className="text-xs mb-4" style={{ color: "rgba(163,170,196,0.6)" }}>
              {getConfirmMessage(confirmAction.action)}
            </p>
            {(confirmAction.action === "director_transfer" || confirmAction.action === "remove_member") && (
              <p className="text-[10px] mb-3 font-medium" style={{ color: "#ef4444" }}>
                {_t("settings_confirm.irreversible")}
              </p>
            )}
            <div className="flex gap-2">
              <button
                onClick={() => setConfirmAction(null)}
                className="flex-1 py-2.5 rounded-xl text-xs font-medium"
                style={{
                  background: "rgba(255,255,255,0.05)",
                  color: "rgba(163,170,196,0.6)",
                  border: "1px solid rgba(255,255,255,0.05)",
                }}
              >
                {_t("common.cancel")}
              </button>
              <button
                onClick={confirmExec}
                disabled={timer > 0}
                className="flex-1 py-2.5 rounded-xl text-xs font-medium transition-all"
                style={{
                  background: timer > 0 ? "rgba(239,68,68,0.2)" : "rgba(239,68,68,0.8)",
                  color: timer > 0 ? "rgba(239,68,68,0.5)" : "white",
                  border: "1px solid rgba(239,68,68,0.3)",
                }}
              >
                {timer > 0
                  ? _t("settings_confirm.wait_seconds").replace("{seconds}", String(timer))
                  : _t("common.confirm")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Schedule Content ─────────────────────────────────────
function ScheduleContent({
  schedule,
  onUpdate,
}: {
  schedule: ScheduleData | null;
  onUpdate: (updates: Partial<ScheduleData>) => void;
}) {
  const { t: _t } = useI18n();

  if (!schedule) return <p className="text-xs" style={{ color: "rgba(163,170,196,0.4)" }}>{_t("common.loading")}...</p>;

  const dayNames = [t("calendar.mon"), t("calendar.tue"), t("calendar.wed"), t("calendar.thu"), t("calendar.fri"), t("calendar.sat"), t("calendar.sun")];
  const dayNumbers = [1, 2, 3, 4, 5, 6, 0]; // Mon=1 ... Sun=0

  const toggleDay = (dayNum: number) => {
    const current = schedule.work_days || [];
    const next = current.includes(dayNum)
      ? current.filter((d) => d !== dayNum)
      : [...current, dayNum].sort();
    onUpdate({ work_days: next });
  };

  return (
    <div className="space-y-4">
      {/* Work days */}
      <div>
        <p className="text-xs font-medium mb-2" style={{ color: "rgba(163,170,196,0.5)" }}>
          {_t("settings.work_days")}
        </p>
        <div className="flex gap-1.5">
          {dayNumbers.map((num, i) => {
            const active = (schedule.work_days || []).includes(num);
            return (
              <button
                key={num}
                onClick={() => toggleDay(num)}
                className="flex-1 py-2 rounded-lg text-[10px] font-bold transition-all"
                style={{
                  background: active ? "rgba(167,165,255,0.2)" : "rgba(20,31,56,0.5)",
                  color: active ? "#a7a5ff" : "rgba(163,170,196,0.4)",
                  border: `1px solid ${active ? "rgba(167,165,255,0.3)" : "rgba(255,255,255,0.04)"}`,
                }}
              >
                {dayNames[i]}
              </button>
            );
          })}
        </div>
      </div>

      {/* Work hours */}
      <div>
        <p className="text-xs font-medium mb-2" style={{ color: "rgba(163,170,196,0.5)" }}>
          {_t("settings.work_hours")}
        </p>
        <div className="flex items-center gap-2">
          <span className="text-[10px]" style={{ color: "rgba(163,170,196,0.4)" }}>{_t("settings.from")}</span>
          <input
            type="time"
            value={schedule.work_start || "09:00"}
            onChange={(e) => onUpdate({ work_start: e.target.value })}
            className="flex-1 py-2 px-3 rounded-lg text-xs bg-transparent"
            style={{
              color: "#dee5ff",
              border: "1px solid rgba(255,255,255,0.08)",
            }}
          />
          <span className="text-[10px]" style={{ color: "rgba(163,170,196,0.4)" }}>{_t("settings.to")}</span>
          <input
            type="time"
            value={schedule.work_end || "18:00"}
            onChange={(e) => onUpdate({ work_end: e.target.value })}
            className="flex-1 py-2 px-3 rounded-lg text-xs bg-transparent"
            style={{
              color: "#dee5ff",
              border: "1px solid rgba(255,255,255,0.08)",
            }}
          />
        </div>
      </div>
    </div>
  );
}

// ─── Plan Content ─────────────────────────────────────────
function PlanContent({ plan }: { plan: string }) {
  const { t: _t } = useI18n();

  return (
    <div className="space-y-3">
      <div
        className="p-3 rounded-xl"
        style={{
          background: "rgba(167,165,255,0.08)",
          border: "1px solid rgba(167,165,255,0.12)",
        }}
      >
        <div className="flex items-center justify-between mb-1">
          <span className="text-xs font-bold" style={{ color: "#a7a5ff" }}>
            {_t("settings.current_plan")}
          </span>
          <span
            className="text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-widest"
            style={{ background: "rgba(167,165,255,0.15)", color: "#a7a5ff" }}
          >
            {plan || "FREE"}
          </span>
        </div>
        <p className="text-[11px]" style={{ color: "rgba(163,170,196,0.5)" }}>
          {plan === "pro" ? _t("settings.pro_desc") : _t("settings.free_desc")}
        </p>
      </div>

      {plan !== "pro" && (
        <button
          className="w-full py-2.5 rounded-xl text-xs font-medium relative"
          style={{
            background: "rgba(167,165,255,0.15)",
            color: "rgba(167,165,255,0.4)",
            border: "1px solid rgba(167,165,255,0.1)",
          }}
          disabled
        >
          {_t("settings.upgrade")}
          <span
            className="absolute -top-1.5 -right-1.5 text-[8px] px-1.5 py-0.5 rounded-full font-bold"
            style={{ background: "rgba(167,165,255,0.2)", color: "#a7a5ff" }}
          >
            {_t("settings.coming_soon")}
          </span>
        </button>
      )}
    </div>
  );
}

// ─── FAQ Content ─────────────────────────────────────────
function FaqContent() {
  const { t: _t } = useI18n();
  const [openQ, setOpenQ] = useState<number | null>(null);

  const questions = [
    { q: _t("faq.q1"), a: _t("faq.a1") },
    { q: _t("faq.q2"), a: _t("faq.a2") },
    { q: _t("faq.q3"), a: _t("faq.a3") },
    { q: _t("faq.q4"), a: _t("faq.a4") },
    { q: _t("faq.q5"), a: _t("faq.a5") },
    { q: _t("faq.q6"), a: _t("faq.a6") },
    { q: _t("faq.q7"), a: _t("faq.a7") },
    { q: _t("faq.q8"), a: _t("faq.a8") },
    { q: _t("faq.q9"), a: _t("faq.a9") },
  ];

  return (
    <div className="space-y-2">
      {questions.map((item, i) => (
        <div key={i} className="rounded-xl overflow-hidden" style={{ background: "rgba(25,37,64,0.4)", border: "1px solid rgba(64,72,93,0.15)" }}>
          <button
            onClick={() => setOpenQ(openQ === i ? null : i)}
            className="w-full flex items-center justify-between px-4 py-3 text-left transition-all"
          >
            <span className="text-sm font-medium pr-4" style={{ color: "#dee5ff" }}>{item.q}</span>
            <span className="text-lg flex-shrink-0 transition-transform" style={{ color: "rgba(163,170,196,0.5)", transform: openQ === i ? "rotate(45deg)" : "none" }}>+</span>
          </button>
          {openQ === i && (
            <div className="px-4 pb-3">
              <p className="text-xs leading-relaxed" style={{ color: "rgba(163,170,196,0.7)" }}>{item.a}</p>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

// ─── Main Settings Page ───────────────────────────────────
export function SettingsPage() {
  const navigate = useNavigate();
  const { t: _t } = useI18n();
  const { currentProject, currentWorkspace, projects: wsProjects, reload } = useProject();
  const [user, setUser] = useState<UserData | null>(null);
  const [role, setRole] = useState("member");
  const [schedule, setSchedule] = useState<ScheduleData | null>(null);
  const [expanded, setExpanded] = useState<SectionId | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadData();
  }, [currentProject?.id, currentWorkspace?.id]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [userData, highestRole] = await Promise.all([
        fetchMe(),
        fetchHighestRole(currentWorkspace?.id).catch(() => "member"),
      ]);
      setUser(userData);
      setRole(highestRole);

      // Load schedule: project-level if project selected, otherwise workspace-level
      if (currentProject?.id) {
        const scheduleData = await fetchSchedule(currentProject.id).catch(() => null);
        setSchedule(scheduleData);
      } else if (currentWorkspace?.id) {
        const scheduleData = await fetchWorkspaceSchedule(currentWorkspace.id).catch(() => null);
        setSchedule(scheduleData);
      }
    } catch {}
    setLoading(false);
  };

  const handleScheduleUpdate = async (updates: Partial<ScheduleData>) => {
    if (!schedule) return;
    const newSchedule = { ...schedule, ...updates };
    setSchedule(newSchedule);
    try {
      if (currentProject?.id) {
        await updateSchedule(currentProject.id, updates);
      } else if (currentWorkspace?.id) {
        await updateWorkspaceSchedule(currentWorkspace.id, updates);
      }
    } catch {
      setSchedule(schedule); // rollback
    }
  };

  const toggleSection = (id: SectionId) => {
    if (id === "logs") {
      navigate("/logs");
      return;
    }
    setExpanded(expanded === id ? null : id);
  };

  const isAdmin = role === "director" || role === "admin";

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-6 h-6 animate-spin" style={{ color: "#a7a5ff" }} />
      </div>
    );
  }

  if (!user) return null;

  return (
    <div data-tour="page-content" className="p-4 space-y-3 pb-24">
      {/* Header */}
      <h1 className="text-lg font-bold" style={{ color: "#dee5ff", fontFamily: "'Manrope', sans-serif" }}>
        {_t("settings.title")}
      </h1>

      {/* Profile card */}
      <ProfileCard user={user} role={role} workspaceName={currentWorkspace?.name} workspaceId={currentWorkspace?.id} isAdmin={role === "director" || role === "admin"} onRenamed={() => reload()} />

      {/* Accordion sections */}
      <div className="space-y-2">
        <AccordionSection
          id="language"
          icon={<Globe className="w-4 h-4" style={{ color: "#a7a5ff" }} />}
          label={_t("settings.language")}
          expanded={expanded === "language"}
          onToggle={toggleSection}
        >
          <LanguageContent isAdmin={isAdmin} />
        </AccordionSection>

        <AccordionSection
          id="notifications"
          icon={<Bell className="w-4 h-4" style={{ color: "#a7a5ff" }} />}
          label={_t("settings.notifications_title")}
          expanded={expanded === "notifications"}
          onToggle={toggleSection}
        >
          <NotificationsContent schedule={schedule} onUpdate={handleScheduleUpdate} />
        </AccordionSection>

        <div data-tour="settings-team"><AccordionSection
          id="team"
          icon={<Users className="w-4 h-4" style={{ color: "#a7a5ff" }} />}
          label={_t("settings.team_title")}
          expanded={expanded === "team"}
          onToggle={toggleSection}
        >
          <TeamContent
            inviteCode={currentWorkspace?.invite_code}
            myRole={role}
            myUserId={user.telegram_id}
          />
        </AccordionSection></div>

        <AccordionSection
          id="schedule"
          icon={<Calendar className="w-4 h-4" style={{ color: "#a7a5ff" }} />}
          label={_t("settings.schedule_title")}
          expanded={expanded === "schedule"}
          onToggle={toggleSection}
        >
          <ScheduleContent schedule={schedule} onUpdate={handleScheduleUpdate} />
        </AccordionSection>

        <AccordionSection
          id="plan"
          icon={<CreditCard className="w-4 h-4" style={{ color: "#a7a5ff" }} />}
          label={_t("settings.plan_title")}
          suffix={user.plan?.toUpperCase() || "FREE"}
          expanded={expanded === "plan"}
          onToggle={toggleSection}
        >
          <PlanContent plan={user.plan || "free"} />
        </AccordionSection>

                <AccordionSection
          id="faq"
          icon={<HelpCircle className="w-4 h-4" style={{ color: "#a7a5ff" }} />}
          label={_t("faq.title")}
          expanded={expanded === "faq"}
          onToggle={toggleSection}
        >
          <FaqContent />
        </AccordionSection>

        {/* Logs - navigates to separate page */}
        <AccordionSection
          id="logs"
          icon={<ChevronRight className="w-4 h-4" style={{ color: "#a7a5ff" }} />}
          label={_t("settings.logs")}
          expanded={false}
          onToggle={toggleSection}
        >
          <div />
        </AccordionSection>
      </div>
    </div>
  );
}
