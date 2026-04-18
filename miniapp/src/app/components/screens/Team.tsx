import { useState, useEffect } from "react";
import { useNavigate } from "react-router";
import { Loader2, Crown, Shield, User, Copy, Check, Link, Plus, MessageCircle, AlertTriangle } from "lucide-react";
import { fetchTeamMembers, changeProjectMemberRole, fetchSchedule, updateSchedule, type MemberData, type ScheduleData } from "../../api";
import { useProject } from "../../useProject";
import { useI18n } from "../../i18n/useI18n";
import { t } from "../../i18n";

function getInitials(name: string): string {
  return name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
}

function MemberCard({ member, projectId, onRoleChanged }: { member: MemberData; projectId: number; onRoleChanged: (id: number, role: string) => void }) {
  const navigate = useNavigate();
  const [showRoleMenu, setShowRoleMenu] = useState(false);

  const total = member.tasks_assigned;
  const rate = total > 0 ? Math.round((member.tasks_completed / total) * 100) : 0;
  const active = member.tasks_in_progress + member.tasks_review;

  const badge = member.tasks_overdue > 0
    ? { label: t("team.badge_overdue"), bg: "rgba(239,68,68,0.12)", color: "#ff6e84" }
    : active >= 3
    ? { label: t("team.badge_busy"), bg: "rgba(245,158,11,0.12)", color: "#F59E0B" }
    : active > 0
    ? { label: t("team.badge_working"), bg: "rgba(167,165,255,0.12)", color: "#a7a5ff" }
    : total > 0
    ? { label: t("team.badge_free"), bg: "rgba(16,185,129,0.12)", color: "#10B981" }
    : { label: t("team.badge_no_tasks"), bg: "rgba(109,117,140,0.12)", color: "rgba(163,170,196,0.5)" };

  const roleLabels: Record<string, string> = { owner: t("team.role_owner"), admin: t("team.role_admin"), manager: t("team.role_manager"), member: t("team.role_member") };
  const roleColors: Record<string, string> = { owner: "#F59E0B", admin: "#a7a5ff", manager: "#8B5CF6", member: "rgba(163,170,196,0.5)" };
  const roleIcons: Record<string, typeof Crown> = { owner: Crown, admin: Shield, manager: Shield, member: User };
  const RoleIcon = roleIcons[member.role] || User;

  return (
    <div className="p-5 rounded-2xl" style={{ background: "rgba(25,37,64,0.4)", backdropFilter: "blur(12px)", border: "1px solid rgba(64,72,93,0.15)" }}>
      {/* Top row: avatar + name + badge */}
      <div className="flex items-start gap-4 mb-4">
        <div className="w-12 h-12 rounded-full flex items-center justify-center text-sm text-white font-bold flex-shrink-0" style={{ background: "linear-gradient(135deg, #a7a5ff, #645efb)" }}>
          {member.avatar_url ? <img src={member.avatar_url} className="w-full h-full object-cover rounded-full" /> : getInitials(member.name)}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold truncate" style={{ color: "#dee5ff" }}>{member.name}</span>
            <span className="text-[9px] font-bold px-2 py-0.5 rounded-full flex-shrink-0" style={{ background: badge.bg, color: badge.color }}>{badge.label}</span>
          </div>
          {member.username && <p className="text-[11px] mt-0.5" style={{ color: "rgba(163,170,196,0.4)" }}>@{member.username}</p>}
          <div className="flex items-center gap-1.5 mt-1">
            <RoleIcon className="w-3 h-3" style={{ color: roleColors[member.role] }} />
            <button onClick={() => setShowRoleMenu(!showRoleMenu)} className="text-[10px] font-medium active:scale-95" style={{ color: roleColors[member.role] }}>
              {roleLabels[member.role] || member.role}
            </button>
          </div>
        </div>
      </div>

      {/* Role menu */}
      {showRoleMenu && (
        <div className="mb-4 p-3 rounded-xl space-y-1" style={{ background: "rgba(9,19,40,0.6)", border: "1px solid rgba(255,255,255,0.06)" }}>
          {[
            { id: "member", label: t("team.role_member"), desc: t("team.role_member_desc") },
            { id: "manager", label: t("team.role_manager"), desc: t("team.role_manager_desc") },
            { id: "admin", label: t("team.role_admin"), desc: t("team.role_admin_desc") },
          ].map((r) => (
            <button key={r.id} onClick={async () => {
              await changeProjectMemberRole(projectId, member.id, r.id);
              onRoleChanged(member.id, r.id);
              setShowRoleMenu(false);
            }}
              className="w-full flex items-center justify-between p-2.5 rounded-lg active:scale-[0.98] transition-all"
              style={{ background: member.role === r.id ? "rgba(167,165,255,0.1)" : "transparent" }}>
              <div>
                <span className="text-sm block" style={{ color: "#dee5ff" }}>{r.label}</span>
                <span className="text-[10px]" style={{ color: "rgba(163,170,196,0.4)" }}>{r.desc}</span>
              </div>
              {member.role === r.id && <Check className="w-4 h-4" style={{ color: "#a7a5ff" }} />}
            </button>
          ))}
        </div>
      )}

      {/* Stats grid */}
      <div className="grid grid-cols-4 gap-2 mb-4">
        {[
          { label: t("team.stat_total"), value: total, color: "#dee5ff" },
          { label: t("team.badge_working"), value: active, color: "#a7a5ff" },
          { label: t("team.stat_done"), value: member.tasks_completed, color: "#10B981" },
          { label: t("team.stat_overdue"), value: member.tasks_overdue, color: member.tasks_overdue > 0 ? "#ff6e84" : "rgba(163,170,196,0.3)" },
        ].map((s, i) => (
          <div key={i} className="text-center p-2 rounded-lg" style={{ background: "rgba(9,19,40,0.4)" }}>
            <div className="text-lg font-bold" style={{ fontFamily: "'Manrope', sans-serif", color: s.color }}>{s.value}</div>
            <div className="text-[8px] uppercase tracking-wider" style={{ color: "rgba(163,170,196,0.4)" }}>{s.label}</div>
          </div>
        ))}
      </div>

      {/* Progress bar */}
      {total > 0 && (
        <div className="flex items-center gap-2 mb-4">
          <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ background: "rgba(25,37,64,0.8)" }}>
            <div className="h-full rounded-full transition-all" style={{
              width: `${rate}%`,
              background: rate > 70 ? "linear-gradient(to right, #10B981, #34D399)" : rate >= 40 ? "#F59E0B" : rate > 0 ? "#a7a5ff" : "transparent",
            }} />
          </div>
          <span className="text-[10px] font-bold" style={{ color: "rgba(163,170,196,0.5)" }}>{rate}%</span>
        </div>
      )}

      {/* Quick actions */}
      <div className="flex gap-2">
        <button
          onClick={() => navigate(`/create?assignee=${member.id}`)}
          className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-[11px] font-medium transition-all active:scale-95"
          style={{ background: "rgba(167,165,255,0.1)", color: "#a7a5ff", border: "1px solid rgba(167,165,255,0.2)" }}
        >
          <Plus className="w-3.5 h-3.5" /> {t("team.assign")}
        </button>
        {member.username && (
          <a
            href={`https://t.me/${member.username}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-[11px] font-medium transition-all active:scale-95"
            style={{ background: "rgba(9,19,40,0.5)", color: "rgba(163,170,196,0.6)", border: "1px solid rgba(64,72,93,0.15)" }}
          >
            <MessageCircle className="w-3.5 h-3.5" /> {t("team.chat")}
          </a>
        )}
      </div>
    </div>
  );
}

export function Team() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const { currentProject } = useProject();
  const [members, setMembers] = useState<MemberData[]>([]);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [schedule, setSchedule] = useState<ScheduleData | null>(null);

  useEffect(() => {
    const pid = currentProject?.id;
    if (!pid) {
      // No project selected — load members from ALL projects, deduplicate
      import("../../api").then(({ fetchProjects }) => {
        fetchProjects().then(async (projects) => {
          if (projects.length > 0) {
            const allMembers = await Promise.all(projects.map(p => fetchTeamMembers(p.id).catch(() => [])));
            const map = new Map<number, MemberData>();
            allMembers.flat().forEach(m => {
              if (map.has(m.id)) {
                // Merge stats
                const existing = map.get(m.id)!;
                existing.tasks_assigned += m.tasks_assigned;
                existing.tasks_completed += m.tasks_completed;
                existing.tasks_in_progress += m.tasks_in_progress;
                existing.tasks_review += m.tasks_review;
                existing.tasks_overdue += m.tasks_overdue;
              } else {
                map.set(m.id, { ...m });
              }
            });
            setMembers(Array.from(map.values()));
            const s = await fetchSchedule(projects[0].id).catch(() => null);
            if (s) setSchedule(s);
          }
          setLoading(false);
        });
      });
      return;
    }
    setLoading(true);
    Promise.all([
      fetchTeamMembers(pid),
      fetchSchedule(pid).catch(() => null),
    ]).then(([m, s]) => {
      setMembers(m);
      if (s) setSchedule(s);
    }).finally(() => setLoading(false));
  }, [currentProject?.id]);

  const copyBotLink = () => {
    navigator.clipboard.writeText("https://t.me/taskflow_management_bot").then(() => {
      setCopied(true);
      window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred("success");
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const handleScheduleChange = async (updates: Partial<ScheduleData>) => {
    if (!currentProject?.id || !schedule) return;
    setSchedule({ ...schedule, ...updates });
    try { await updateSchedule(currentProject.id, updates); } catch {}
  };

  const DAYS = [
    { id: 1, label: t("calendar.mon") }, { id: 2, label: t("calendar.tue") }, { id: 3, label: t("calendar.wed") },
    { id: 4, label: t("calendar.thu") }, { id: 5, label: t("calendar.fri") }, { id: 6, label: t("calendar.sat") }, { id: 7, label: t("calendar.sun") },
  ];

  const todayDay = new Date().getDay() === 0 ? 7 : new Date().getDay();

  if (loading) {
    return <div className="h-full flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin" style={{ color: "#a7a5ff" }} /></div>;
  }

  // Summary stats
  const totalAssigned = members.reduce((s, m) => s + m.tasks_assigned, 0);
  const totalCompleted = members.reduce((s, m) => s + m.tasks_completed, 0);
  const totalOverdue = members.reduce((s, m) => s + m.tasks_overdue, 0);
  const teamRate = totalAssigned > 0 ? Math.round((totalCompleted / totalAssigned) * 100) : 0;

  return (
    <div className="h-full overflow-y-auto" style={{ WebkitOverflowScrolling: "touch" }}>
      <div className="px-4 lg:px-8 pt-5 pb-8 max-w-4xl mx-auto space-y-6">

        {/* Header */}
        <div>
          <h1 className="text-2xl font-extrabold" style={{ fontFamily: "'Manrope', sans-serif", color: "#dee5ff" }}>
            {t("team.title")}
          </h1>
          {currentProject && <p className="text-xs mt-0.5" style={{ color: "rgba(163,170,196,0.5)" }}>{currentProject.name}</p>}
        </div>

        {/* Team summary KPIs */}
        <div className="grid grid-cols-4 gap-3">
          {[
            { label: t("team.total_members"), value: members.length, color: "#a7a5ff" },
            { label: t("team.total_tasks"), value: totalAssigned, color: "#dee5ff" },
            { label: t("team.completed_pct"), value: `${teamRate}%`, color: "#10B981" },
            { label: t("team.overdue_count"), value: totalOverdue, color: totalOverdue > 0 ? "#ff6e84" : "rgba(163,170,196,0.3)" },
          ].map((kpi, i) => (
            <div key={i} className="p-3 rounded-xl text-center" style={{ background: "rgba(25,37,64,0.4)", border: "1px solid rgba(64,72,93,0.15)" }}>
              <div className="text-xl font-extrabold" style={{ fontFamily: "'Manrope', sans-serif", color: kpi.color }}>{kpi.value}</div>
              <div className="text-[8px] font-bold uppercase tracking-widest mt-1" style={{ color: "rgba(163,170,196,0.4)" }}>{kpi.label}</div>
            </div>
          ))}
        </div>

        {/* Member cards */}
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest block mb-3 px-1" style={{ color: "rgba(163,170,196,0.4)" }}>
            {t("team.members_label")}
          </span>
          <div className="space-y-3">
            {members.map((member) => (
              <MemberCard
                key={member.id}
                member={member}
                projectId={currentProject?.id || 0}
                onRoleChanged={(id, role) => setMembers(prev => prev.map(m => m.id === id ? { ...m, role } : m))}
              />
            ))}
          </div>
          {members.length === 0 && (
            <div className="p-8 rounded-2xl text-center" style={{ background: "rgba(25,37,64,0.4)", border: "1px solid rgba(64,72,93,0.15)" }}>
              <p className="text-sm" style={{ color: "rgba(163,170,196,0.4)" }}>{t("team.no_members")}</p>
            </div>
          )}
        </div>

        {/* Invite */}
        <div className="p-5 rounded-2xl" style={{ background: "rgba(25,37,64,0.4)", backdropFilter: "blur(12px)", border: "1px solid rgba(64,72,93,0.15)" }}>
          <h3 className="text-sm font-bold mb-1" style={{ fontFamily: "'Manrope', sans-serif", color: "#dee5ff" }}>{t("team.invite_title")}</h3>
          <p className="text-[11px] mb-3" style={{ color: "rgba(163,170,196,0.4)" }}>
            {t("team.invite_desc")}
          </p>
          <button onClick={copyBotLink} className="w-full flex items-center gap-2 px-4 py-3 rounded-xl active:scale-[0.98] transition-all" style={{ background: "rgba(9,19,40,0.5)", border: "1px solid rgba(64,72,93,0.1)" }}>
            <Link className="w-4 h-4 flex-shrink-0" style={{ color: "#a7a5ff" }} />
            <span className="text-xs flex-1 text-left" style={{ color: "rgba(163,170,196,0.5)" }}>{t("team.copy_bot_link")}</span>
            {copied ? <Check className="w-4 h-4 flex-shrink-0" style={{ color: "#10B981" }} /> : <Copy className="w-4 h-4 flex-shrink-0" style={{ color: "rgba(163,170,196,0.4)" }} />}
          </button>
        </div>

        {/* Work schedule */}
        {schedule && (
          <div className="rounded-2xl overflow-hidden" style={{ background: "rgba(25,37,64,0.4)", backdropFilter: "blur(12px)", border: "1px solid rgba(64,72,93,0.15)" }}>
            <div className="px-5 py-4" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
              <h3 className="text-sm font-bold" style={{ fontFamily: "'Manrope', sans-serif", color: "#dee5ff" }}>{t("team.work_schedule")}</h3>
            </div>
            <div className="p-5 space-y-5">
              {/* Days — visual grid showing today */}
              <div>
                <span className="text-[10px] font-bold uppercase tracking-widest block mb-2" style={{ color: "rgba(163,170,196,0.4)" }}>{t("team.work_days")}</span>
                <div className="flex gap-1.5">
                  {DAYS.map((d) => {
                    const isWorkDay = schedule.work_days.includes(d.id);
                    const isToday = d.id === todayDay;
                    return (
                      <button key={d.id}
                        onClick={() => {
                          const days = isWorkDay ? schedule.work_days.filter(x => x !== d.id) : [...schedule.work_days, d.id].sort();
                          handleScheduleChange({ work_days: days });
                        }}
                        className="flex-1 py-2.5 rounded-lg text-xs font-medium transition-all active:scale-95 relative"
                        style={isWorkDay
                          ? { background: "linear-gradient(135deg, #a7a5ff, #645efb)", color: "#fff" }
                          : { background: "rgba(9,19,40,0.5)", color: "rgba(163,170,196,0.5)", border: "1px solid rgba(64,72,93,0.1)" }
                        }
                      >
                        {d.label}
                        {isToday && <div className="absolute -top-1 -right-1 w-2 h-2 rounded-full" style={{ background: "#10B981", border: "2px solid rgba(25,37,64,0.8)" }} />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Hours */}
              <div className="flex items-center gap-3">
                <div className="flex-1">
                  <span className="text-[10px] font-bold uppercase tracking-widest block mb-1.5" style={{ color: "rgba(163,170,196,0.4)" }}>{t("team.work_start")}</span>
                  <input type="time" value={schedule.work_start} onChange={(e) => handleScheduleChange({ work_start: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg text-sm outline-none" style={{ background: "rgba(0,0,0,0.3)", color: "#dee5ff", colorScheme: "dark" }} />
                </div>
                <span className="mt-5" style={{ color: "rgba(163,170,196,0.3)" }}>–</span>
                <div className="flex-1">
                  <span className="text-[10px] font-bold uppercase tracking-widest block mb-1.5" style={{ color: "rgba(163,170,196,0.4)" }}>{t("team.work_end")}</span>
                  <input type="time" value={schedule.work_end} onChange={(e) => handleScheduleChange({ work_end: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg text-sm outline-none" style={{ background: "rgba(0,0,0,0.3)", color: "#dee5ff", colorScheme: "dark" }} />
                </div>
              </div>

              {/* Notifications */}
              <div className="pt-3" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                <span className="text-[10px] font-bold uppercase tracking-widest block mb-3" style={{ color: "rgba(163,170,196,0.4)" }}>{t("team.notifications_label")}</span>
                {[
                  { key: "morning_notify" as const, label: t("team.morning_plan"), desc: t("team.morning_plan_desc") },
                  { key: "evening_notify" as const, label: t("team.evening_summary"), desc: t("team.evening_summary_desc") },
                  { key: "deadline_notify" as const, label: t("team.deadline_notify"), desc: t("team.deadline_notify_desc") },
                  { key: "event_remind" as const, label: t("team.event_remind"), desc: t("team.event_remind_desc") },
                ].map((item) => (
                  <div key={item.key} className="flex items-center justify-between py-2.5">
                    <div>
                      <span className="text-sm" style={{ color: "#dee5ff" }}>{item.label}</span>
                      <p className="text-[10px]" style={{ color: "rgba(163,170,196,0.4)" }}>{item.desc}</p>
                    </div>
                    <button
                      onClick={() => handleScheduleChange({ [item.key]: !schedule[item.key] })}
                      className="w-11 h-6 rounded-full transition-all flex-shrink-0"
                      style={{ background: schedule[item.key] ? "#a7a5ff" : "rgba(109,117,140,0.3)" }}
                    >
                      <div className="w-5 h-5 rounded-full bg-white transition-all" style={{ marginLeft: schedule[item.key] ? "22px" : "2px" }} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
