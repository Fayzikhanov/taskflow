import { useState, useEffect, useMemo } from "react";
import { CheckCircle2, Clock, AlertCircle, TrendingUp, Loader2, AlertTriangle, Users, Calendar, ChevronDown } from "lucide-react";
import { PieChart, Pie, Cell, ResponsiveContainer } from "recharts";
import {
  fetchDetailedAnalytics,
  fetchCalendarProjects,
  fetchWorkspaceAnalytics,
  fetchTeamMembers,
  type DetailedAnalytics,
  type WorkspaceAnalytics,
  type MemberData,
  type CalendarProjectData,
} from "../../api";
import { useProject } from "../../useProject";
import { useI18n } from "../../i18n/useI18n";
import { getFakeCalendarProjects, isOnboardingActive } from "../../onboardingData";
import { t } from "../../i18n";

function getInitials(name: string): string {
  return name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
}

const CARD_STYLE = {
  background: "rgba(25,37,64,0.4)",
  backdropFilter: "blur(12px)",
  border: "1px solid rgba(64,72,93,0.15)",
};
const FONT = "'Manrope', sans-serif";
const COLOR_TEXT = "#dee5ff";
const COLOR_MUTED = "rgba(163,170,196,0.5)";
const COLOR_DIMMED = "rgba(163,170,196,0.4)";

const PRIORITY_COLORS: Record<string, string> = {
  urgent: "#EF4444",
  high: "#F59E0B",
  medium: "#3B82F6",
  low: "#10B981",
};
// Priority labels via t()

function ProgressBar({ rate, size = "md" }: { rate: number; size?: "sm" | "md" }) {
  return (
    <div className={`w-full rounded-full overflow-hidden ${size === "sm" ? "h-1.5" : "h-2.5"}`} style={{ background: "rgba(25,37,64,0.8)" }}>
      <div className="h-full rounded-full transition-all duration-500" style={{
        width: `${rate}%`,
        background: rate > 70 ? "linear-gradient(to right, #10B981, #34D399)" : rate >= 40 ? "linear-gradient(to right, #F59E0B, #FBBF24)" : rate > 0 ? "#EF4444" : "rgba(109,117,140,0.3)",
      }} />
    </div>
  );
}

// Period quick-select helpers
function getThisWeek(): [string, string] {
  const now = new Date();
  const day = now.getDay();
  const diff = now.getDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(now);
  monday.setDate(diff);
  return [monday.toISOString().split("T")[0], now.toISOString().split("T")[0]];
}

function getThisMonth(): [string, string] {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  return [first.toISOString().split("T")[0], now.toISOString().split("T")[0]];
}

function getLastMonth(): [string, string] {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const last = new Date(now.getFullYear(), now.getMonth(), 0);
  return [first.toISOString().split("T")[0], last.toISOString().split("T")[0]];
}

function getQuarter(): [string, string] {
  const now = new Date();
  const q = Math.floor(now.getMonth() / 3);
  const first = new Date(now.getFullYear(), q * 3, 1);
  return [first.toISOString().split("T")[0], now.toISOString().split("T")[0]];
}

// Dropdown component
function Dropdown({ label, value, options, onChange }: {
  label: string;
  value: string | number | null;
  options: { value: string | number | null; label: string }[];
  onChange: (v: any) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find(o => o.value === value);

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs transition-colors"
        style={{ ...CARD_STYLE, color: COLOR_TEXT }}
      >
        <span style={{ color: COLOR_MUTED }}>{label}:</span>
        <span className="font-medium">{selected?.label || t("common.all")}</span>
        <ChevronDown className="w-3 h-3" style={{ color: COLOR_DIMMED }} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute top-full left-0 mt-1 z-50 rounded-xl py-1 min-w-[140px] max-h-60 overflow-y-auto" style={{ background: "rgba(20,30,55,0.98)", border: "1px solid rgba(64,72,93,0.3)", backdropFilter: "blur(20px)" }}>
            {options.map(o => (
              <button
                key={String(o.value)}
                onClick={() => { onChange(o.value); setOpen(false); }}
                className="w-full text-left px-3 py-2 text-xs transition-colors"
                style={{ color: o.value === value ? "#a7a5ff" : COLOR_TEXT, background: o.value === value ? "rgba(167,165,255,0.1)" : "transparent" }}
                onMouseEnter={e => { if (o.value !== value) e.currentTarget.style.background = "rgba(167,165,255,0.05)"; }}
                onMouseLeave={e => { if (o.value !== value) e.currentTarget.style.background = "transparent"; }}
              >
                {o.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// BarChart for by_day data
function DayBarChart({ data }: { data: DetailedAnalytics["by_day"] }) {
  const maxVal = Math.max(...data.map(d => Math.max(d.created, d.completed)), 1);
  const barHeight = 120;

  return (
    <div className="overflow-x-auto" style={{ WebkitOverflowScrolling: "touch" }}>
      <div className="flex items-end gap-[3px]" style={{ height: barHeight + 30, minWidth: data.length * 28 }}>
        {data.map((d) => {
          const createdH = Math.round((d.created / maxVal) * barHeight);
          const completedH = Math.round((d.completed / maxVal) * barHeight);
          const dt = new Date(d.date);
          const label = `${dt.getDate()}/${String(dt.getMonth() + 1).padStart(2, "0")}`;
          return (
            <div key={d.date} className="flex flex-col items-center" style={{ width: 24 }}>
              <div className="flex flex-col justify-end items-center" style={{ height: barHeight, width: 10 }}>
                {d.created > 0 && (
                  <div style={{ height: `${createdH}px`, background: "#a7a5ff", width: 10, minHeight: 3 }} className="rounded-t-sm" />
                )}
                {d.completed > 0 && (
                  <div style={{ height: `${completedH}px`, background: "#10B981", width: 10, minHeight: 3 }} className="rounded-t-sm mt-px" />
                )}
              </div>
              <span className="text-[7px] mt-1.5 tabular-nums whitespace-nowrap" style={{ color: (d.created > 0 || d.completed > 0) ? "rgba(163,170,196,0.6)" : "rgba(163,170,196,0.25)" }}>{label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Detailed project analytics view with filters
function DetailedView({ projectId, members }: { projectId?: number; members: MemberData[] }) {
  const { projects: wsProjects, currentWorkspace } = useProject();
  const [startDate, setStartDate] = useState(() => {
    const d = new Date(); d.setMonth(d.getMonth() - 1);
    return d.toISOString().split("T")[0];
  });
  const [endDate, setEndDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [assigneeFilter, setAssigneeFilter] = useState<number | null>(null);
  const [priorityFilter, setPriorityFilter] = useState<string | null>(null);
  const [data, setData] = useState<DetailedAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [activePeriod, setActivePeriod] = useState<string | null>("month");
  const [calProjects, setCalProjects] = useState<CalendarProjectData[]>([]);
  const [projExpanded, setProjExpanded] = useState(false);

  useEffect(() => {
    if (isOnboardingActive()) {
      setData({
        summary: { total: 12, completed: 5, in_progress: 4, review: 1, overdue: 2, completion_rate: 42 },
        by_priority: {
          urgent: { total: 3, completed: 1, overdue: 1 },
          high: { total: 4, completed: 2, overdue: 1 },
          medium: { total: 3, completed: 1, overdue: 0 },
          low: { total: 2, completed: 1, overdue: 0 },
        },
        by_member: [
          { user_id: 1, name: "Alex M.", total: 5, completed: 3, overdue: 0, avg_completion_hours: 48 },
          { user_id: 2, name: "Sarah K.", total: 4, completed: 1, overdue: 1, avg_completion_hours: 72 },
          { user_id: 3, name: "John D.", total: 3, completed: 1, overdue: 1, avg_completion_hours: 96 },
        ],
      } as any);
      setLoading(false);
      return;
    }
    setLoading(true);
    fetchDetailedAnalytics({
      project_id: projectId,
      workspace_id: !projectId ? currentWorkspace?.id : undefined,
      start: startDate,
      end: endDate,
      assignee_id: assigneeFilter || undefined,
      priority: priorityFilter || undefined,
    }).then(setData).catch(() => {}).finally(() => setLoading(false));
  }, [projectId, currentWorkspace?.id, startDate, endDate, assigneeFilter, priorityFilter]);

  useEffect(() => {
    if (isOnboardingActive()) {
      setCalProjects(getFakeCalendarProjects() as any[]);
      return;
    }
    fetchCalendarProjects(projectId || undefined).then(data => {
      if (!projectId) {
        const wsProjectIds = new Set(wsProjects.map(p => p.id));
        setCalProjects(wsProjectIds.size > 0 ? data.filter(cp => wsProjectIds.has(cp.project_id ?? cp.id)) : []);
      } else {
        setCalProjects(data);
      }
    }).catch(() => {});
  }, [projectId]);

  const setPeriod = (key: string, getter: () => [string, string]) => {
    const [s, e] = getter();
    setStartDate(s);
    setEndDate(e);
    setActivePeriod(key);
  };

  if (loading) {
    return <div className="flex justify-center py-16"><Loader2 className="w-8 h-8 animate-spin" style={{ color: "#a7a5ff" }} /></div>;
  }

  if (!data) {
    return <div className="text-center py-16"><p style={{ color: COLOR_DIMMED }}>{t("common.no_data")}</p></div>;
  }

  const s = data.summary;
  const completionRate = s.completion_rate;

  // Pie data for completion donut
  const todoCount = Math.max(0, s.total - s.completed - s.in_progress - (s.review || 0) - s.overdue);
  const pieData = [
    { value: todoCount, color: "#9CA3AF", label: t("task_status.todo") },
    { value: s.in_progress, color: "#60A5FA", label: t("task_status.in_progress") },
    { value: s.review || 0, color: "#FBBF24", label: t("analytics.on_review") },
    { value: s.completed, color: "#34D399", label: t("task_status.done") },
    { value: s.overdue, color: "#ff6e84", label: t("analytics.overdue") },
  ].filter(d => d.value > 0);

  const memberOptions = [
    { value: null, label: t("common.all") },
    ...members.map(m => ({ value: m.id, label: m.name.split(" ")[0] })),
  ];

  const priorityOptions = [
    { value: null, label: t("common.all") },
    { value: "urgent", label: t("task_priority.urgent") },
    { value: "high", label: t("task_priority.high") },
    { value: "medium", label: t("task_priority.medium") },
    { value: "low", label: t("task_priority.low") },
  ];

  const periods = [
    { key: "week", label: t("analytics.this_week"), getter: getThisWeek },
    { key: "month", label: t("analytics.this_month"), getter: getThisMonth },
    { key: "last_month", label: t("logs.prev_month"), getter: getLastMonth },
    { key: "quarter", label: t("analytics.this_quarter"), getter: getQuarter },
  ];

  return (
    <div className="space-y-5">
      {/* Period switcher */}
      <div className="flex" style={{ background: "rgba(20,31,56,0.5)", borderRadius: "8px", padding: "2px", display: "inline-flex" }}>
        {periods.map(p => (
          <button
            key={p.key}
            onClick={() => setPeriod(p.key, p.getter)}
            className="px-3 py-1.5 rounded-md text-[11px] font-medium whitespace-nowrap transition-all active:scale-95"
            style={activePeriod === p.key
              ? { background: "linear-gradient(135deg, #a7a5ff, #645efb)", color: "#fff" }
              : { color: "rgba(163,170,196,0.5)" }}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Filters row */}
      <div className="flex flex-wrap gap-2.5 items-center">
        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg" style={{ background: "rgba(20,31,56,0.5)", border: "1px solid rgba(255,255,255,0.04)" }}>
          <input
            type="date"
            value={startDate}
            onChange={e => { setStartDate(e.target.value); setActivePeriod(null); }}
            className="bg-transparent text-xs outline-none"
            style={{ color: COLOR_TEXT, colorScheme: "dark", border: "none" }}
          />
          <span className="text-[10px]" style={{ color: "rgba(163,170,196,0.3)" }}>&mdash;</span>
          <input
            type="date"
            value={endDate}
            onChange={e => { setEndDate(e.target.value); setActivePeriod(null); }}
            className="bg-transparent text-xs outline-none"
            style={{ color: COLOR_TEXT, colorScheme: "dark", border: "none" }}
          />
        </div>
        <Dropdown label={t("settings_roles.member")} value={assigneeFilter} options={memberOptions} onChange={setAssigneeFilter} />
        <Dropdown label={t("task.priority")} value={priorityFilter} options={priorityOptions} onChange={setPriorityFilter} />
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: t("analytics.total").toUpperCase(), value: s.total, Icon: TrendingUp, color: "#a7a5ff" },
          { label: t("analytics.completed").toUpperCase(), value: s.completed, Icon: CheckCircle2, color: "#10B981" },
          { label: t("analytics.in_progress").toUpperCase(), value: s.in_progress, Icon: Clock, color: "#af88ff" },
          { label: t("analytics.overdue").toUpperCase(), value: s.overdue, Icon: AlertCircle, color: "#ff6e84" },
        ].map((kpi, i) => (
          <div key={i} className="p-4 rounded-2xl" style={CARD_STYLE}>
            <div className="flex items-center gap-2 mb-3">
              <kpi.Icon className="w-4 h-4" style={{ color: kpi.color }} />
              <span className="text-[10px] font-bold uppercase tracking-widest" style={{ color: COLOR_MUTED }}>{kpi.label}</span>
            </div>
            <div className="text-3xl font-extrabold" style={{ fontFamily: FONT, color: kpi.color }}>{kpi.value}</div>
          </div>
        ))}
      </div>




      {/* Priority + Completion Donut row */}
      {s.total > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Priority breakdown */}
          <div className="p-5 rounded-2xl" style={CARD_STYLE}>
            <h3 className="text-sm font-bold mb-4" style={{ fontFamily: FONT, color: COLOR_TEXT }}>{t("analytics.by_priority")}</h3>
            <div className="space-y-3">
              {(["urgent", "high", "medium", "low"] as const).map(prio => {
                const pd = data.by_priority[prio];
                if (!pd) return null;
                return (
                  <div key={prio} className="flex items-center gap-3">
                    <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: PRIORITY_COLORS[prio] }} />
                    <span className="text-xs flex-shrink-0 w-16" style={{ color: COLOR_TEXT }}>{t("task_priority." + prio)}</span>
                    <span className="text-xs font-bold flex-shrink-0 w-6 text-right" style={{ color: COLOR_TEXT }}>{pd.total}</span>
                    <div className="flex-1">
                      <ProgressBar rate={pd.total > 0 ? Math.round(pd.completed / pd.total * 100) : 0} size="sm" />
                    </div>
                    <span className="text-[10px] flex-shrink-0" style={{ color: "#10B981" }}>{pd.completed} {t("analytics.tasks_done")}</span>
                    {pd.overdue > 0 && (
                      <span className="text-[10px] flex-shrink-0" style={{ color: "#ff6e84" }}>{pd.overdue} {t("analytics.overdue_label")}</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Completion donut */}
          <div className="p-5 rounded-2xl" style={CARD_STYLE}>
            <h3 className="text-sm font-bold mb-4" style={{ fontFamily: FONT, color: COLOR_TEXT }}>{t("analytics.completion_rate")}</h3>
            <div className="relative h-44">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData.length > 0 ? pieData : [{ value: 1, color: "rgba(109,117,140,0.2)" }]}
                    cx="50%" cy="50%" innerRadius={50} outerRadius={72}
                    paddingAngle={3} dataKey="value" strokeWidth={0}
                    startAngle={90} endAngle={-270}
                  >
                    {(pieData.length > 0 ? pieData : [{ value: 1, color: "rgba(109,117,140,0.2)" }]).map((entry, i) => (
                      <Cell key={i} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-extrabold" style={{ fontFamily: FONT, color: COLOR_TEXT }}>{completionRate}%</span>
                <span className="text-[8px] uppercase tracking-widest" style={{ color: COLOR_DIMMED }}>{t("analytics.tasks_done")}</span>
              </div>
            </div>
            <div className="flex justify-center gap-3 flex-wrap mt-2">
              {pieData.map(d => (
                <div key={d.label} className="flex items-center gap-1.5">
                  <div className="w-2 h-2 rounded-full" style={{ background: d.color }} />
                  <span className="text-[10px]" style={{ color: COLOR_MUTED }}>{d.label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Projects overview */}
      {calProjects.length > 0 && (() => {
        const MAX_SHOW = 3;
        const visibleProjects = projExpanded ? calProjects : calProjects.slice(0, MAX_SHOW);
        const hiddenCount = calProjects.length - MAX_SHOW;
        return (
        <div className="p-5 rounded-2xl" style={CARD_STYLE}>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold" style={{ fontFamily: FONT, color: COLOR_TEXT }}>{t("common.projects")}</h3>
            <span className="text-[10px]" style={{ color: COLOR_MUTED }}>{calProjects.length} {t("common.projects")}</span>
          </div>
          <div className="space-y-3">
            {visibleProjects.map(cp => {
              const pct = cp.subtask_total > 0 ? Math.round((cp.subtask_done / cp.subtask_total) * 100) : 0;
              const statusColors: Record<string, string> = { todo: "#F59E0B", in_progress: "#60A5FA", done: "#34D399" };
              const statusLabels: Record<string, string> = { todo: t("analytics.planned"), in_progress: t("analytics.in_progress"), done: t("analytics.completed") };
              const color = statusColors[cp.status] || "#F59E0B";
              return (
                <div key={cp.id} className="flex items-center gap-3 p-3 rounded-xl" style={{ background: "rgba(0,0,0,0.15)", borderLeft: `4px solid ${color}` }}>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xs font-semibold truncate" style={{ color: COLOR_TEXT }}>{cp.title}</span>
                      <span className="text-[9px] px-1.5 py-0.5 rounded" style={{ background: `${color}20`, color }}>{statusLabels[cp.status] || cp.status}</span>
                    </div>
                    <div className="flex items-center gap-2 text-[10px]" style={{ color: COLOR_MUTED }}>
                      <span>{cp.start_date} — {cp.end_date}</span>
                      <span>{cp.subtask_done}/{cp.subtask_total} {t("task.subtasks")}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <div className="w-20 h-1.5 rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.08)" }}>
                      <div className="h-full rounded-full" style={{ width: pct + "%", background: color }} />
                    </div>
                    <span className="text-xs font-bold" style={{ color }}>{pct}%</span>
                  </div>
                </div>
              );
            })}
            {hiddenCount > 0 && !projExpanded && (
              <button onClick={() => setProjExpanded(true)}
                className="w-full py-2 text-[11px] font-medium rounded-xl active:scale-[0.98] transition-all"
                style={{ color: "#F59E0B", background: "rgba(245,158,11,0.08)" }}>
                {`+ ${hiddenCount} ${t("common.projects")}`}
              </button>
            )}
            {projExpanded && hiddenCount > 0 && (
              <button onClick={() => setProjExpanded(false)}
                className="w-full py-2 text-[11px] font-medium rounded-xl active:scale-[0.98] transition-all"
                style={{ color: COLOR_MUTED }}>
                {t("common.close")}
              </button>
            )}
          </div>
        </div>
        );
      })()}

      
      {/* Members */}
      {data.by_member.length > 0 && (
      <div className="rounded-2xl overflow-hidden" style={CARD_STYLE}>
          <div className="px-5 py-4 flex items-center justify-between" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
            <h3 className="text-sm font-bold" style={{ fontFamily: FONT, color: COLOR_TEXT }}>{t("team.members")}</h3>
            <span className="text-[10px]" style={{ color: COLOR_DIMMED }}>{data.by_member.length} {t("board.people")}</span>
          </div>

          {data.by_member.map(m => {
            const badge = m.completion_rate >= 80
              ? { label: "TOP", bg: "rgba(16,185,129,0.15)", color: "#10B981" }
              : m.completion_rate >= 40
              ? { label: "OK", bg: "rgba(167,165,255,0.15)", color: "#a7a5ff" }
              : m.completion_rate > 0
              ? { label: "LOW", bg: "rgba(245,158,11,0.15)", color: "#F59E0B" }
              : { label: "-", bg: "transparent", color: COLOR_DIMMED };

            return (
              <div key={m.id} className="px-5 py-3 flex items-center gap-3" style={{ borderBottom: "1px solid rgba(255,255,255,0.03)" }}>
                {/* Avatar */}
                {m.avatar_url ? (
                  <img src={m.avatar_url} alt="" className="w-9 h-9 rounded-full object-cover flex-shrink-0" />
                ) : (
                  <div className="w-9 h-9 rounded-full flex items-center justify-center text-[10px] text-white font-bold flex-shrink-0" style={{ background: "linear-gradient(135deg, #a7a5ff, #645efb)" }}>
                    {getInitials(m.name)}
                  </div>
                )}
                {/* Info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium truncate" style={{ color: COLOR_TEXT }}>{m.name}</span>
                    <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full flex-shrink-0" style={{ background: badge.bg, color: badge.color }}>{badge.label}</span>
                  </div>
                  <div className="flex items-center gap-3 mt-1">
                    <span className="text-[10px]" style={{ color: COLOR_MUTED }}>{m.completed}/{m.total} ${t("analytics.tasks_count")}</span>
                    {m.overdue > 0 && <span className="text-[10px]" style={{ color: "#ff6e84" }}>{m.overdue} {t("analytics.overdue_label")}</span>}
                    {m.avg_completion_days > 0 && <span className="text-[10px]" style={{ color: COLOR_DIMMED }}>~{m.avg_completion_days}{t("analytics.days")}</span>}
                  </div>
                  <div className="mt-1.5">
                    <ProgressBar rate={m.completion_rate} size="sm" />
                  </div>
                </div>
                {/* Rate */}
                <span className="text-sm font-bold tabular-nums flex-shrink-0" style={{ color: m.completion_rate >= 70 ? "#10B981" : m.completion_rate >= 40 ? "#F59E0B" : COLOR_MUTED }}>
                  {m.completion_rate}%
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* Summary footer */}
      <div className="flex gap-3 text-[10px]" style={{ color: COLOR_DIMMED }}>
        <span><Calendar className="w-3 h-3 inline mr-1" />{data.events_count} {t("calendar.events")}</span>
        <span><Users className="w-3 h-3 inline mr-1" />{data.by_member.length} {t("common.participants")}</span>
        <span>{data.projects_count} {t("common.projects")}</span>
      </div>

      {s.total === 0 && (
        <div className="text-center py-12">
          <p className="text-sm" style={{ color: COLOR_DIMMED }}>{t("analytics.no_tasks_period")}</p>
        </div>
      )}
    </div>
  );
}

// Workspace overview (unchanged logic, adapted)
function WorkspaceOverview({ data, onSelectProject, allProjects }: {
  data: WorkspaceAnalytics;
  onSelectProject: (id: number) => void;
  allProjects: { id: number; parent_id: number | null }[];
}) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold" style={{ fontFamily: FONT, color: COLOR_TEXT }}>
          {data.workspace_name}
        </h1>
        <p className="text-xs mt-0.5" style={{ color: COLOR_MUTED }}>{data.project_count} {t("common.projects")} \u00b7 {data.total_tasks} ${t("analytics.tasks_count")}</p>
      </div>

      {/* Overall progress */}
      <div className="p-5 rounded-2xl" style={CARD_STYLE}>
        <div className="flex items-center justify-between mb-3">
          <span className="text-sm font-bold" style={{ fontFamily: FONT, color: COLOR_TEXT }}>{t("analytics.completion_rate")}</span>
          <span className="text-sm font-bold" style={{ color: "#a7a5ff" }}>{data.overall_rate}%</span>
        </div>
        <ProgressBar rate={data.overall_rate} />
        <div className="flex gap-4 mt-3 text-xs" style={{ color: COLOR_MUTED }}>
          <span>{t("analytics.completed")}: <b style={{ color: "#10B981" }}>{data.completed_tasks}</b></span>
          <span>{t("analytics.in_progress")}: <b style={{ color: COLOR_TEXT }}>{data.total_tasks - data.completed_tasks - data.overdue_tasks}</b></span>
          <span>{t("analytics.overdue")}: <b style={{ color: "#ff6e84" }}>{data.overdue_tasks}</b></span>
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: (t("analytics.total") + " " + t("common.tasks")).toUpperCase(), value: data.total_tasks, Icon: TrendingUp, color: "#a7a5ff" },
          { label: t("analytics.completed").toUpperCase(), value: data.completed_tasks, Icon: CheckCircle2, color: "#10B981" },
          { label: t("analytics.overdue").toUpperCase(), value: data.overdue_tasks, Icon: AlertCircle, color: "#ff6e84" },
          { label: t("analytics.in_progress").toUpperCase(), value: data.total_tasks - data.completed_tasks - data.overdue_tasks, Icon: Clock, color: "#af88ff" },
        ].map((kpi, i) => (
          <div key={i} className="p-4 rounded-2xl" style={CARD_STYLE}>
            <div className="flex items-center gap-2 mb-3">
              <kpi.Icon className="w-4 h-4" style={{ color: kpi.color }} />
              <span className="text-[10px] font-bold uppercase tracking-widest" style={{ color: COLOR_MUTED }}>{kpi.label}</span>
            </div>
            <div className="text-3xl font-extrabold" style={{ fontFamily: FONT, color: kpi.color }}>{kpi.value}</div>
          </div>
        ))}
      </div>

      {/* Teams table */}
      <div className="rounded-2xl overflow-hidden" style={CARD_STYLE}>
        <div className="px-5 py-4" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
          <span className="text-sm font-bold" style={{ fontFamily: FONT, color: COLOR_TEXT }}>{t("team.title")}</span>
        </div>
        <div className="grid grid-cols-[1fr_60px_60px_80px_50px] lg:grid-cols-[1fr_80px_80px_120px_60px] gap-2 px-5 py-2.5 text-[9px] font-bold uppercase tracking-widest" style={{ color: COLOR_DIMMED, borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
          <span>{t("team.title").toUpperCase()}</span>
          <span className="text-center">{t("common.tasks").toUpperCase()}</span>
          <span className="text-center">{t("task_status.done").toUpperCase()}</span>
          <span className="text-center">{t("analytics.completion_rate").toUpperCase()}</span>
          <span className="text-center">!</span>
        </div>
        {(() => {
          const parentMap = new Map(allProjects.map(ap => [ap.id, ap.parent_id]));
          const items = data.projects.map(p => ({ ...p, pid: parentMap.get(p.id) ?? null }));
          const childrenOf = (pid: number | null) => items.filter(p => p.pid === pid).sort((a, b) => a.id - b.id);
          type FN = typeof items[0] & { depth: number };
          const flat: FN[] = [];
          const vis = (pid: number | null, d: number) => { childrenOf(pid).forEach(c => { flat.push({ ...c, depth: d }); vis(c.id, d + 1); }); };
          vis(null, 0);
          const inF = new Set(flat.map(f => f.id));
          items.filter(p => !inF.has(p.id)).forEach(p => flat.push({ ...p, depth: 0 }));
          return flat;
        })().map((p) => (
          <div key={p.id}
            onClick={() => onSelectProject(p.id)}
            className="grid grid-cols-[1fr_60px_60px_80px_50px] lg:grid-cols-[1fr_80px_80px_120px_60px] gap-2 px-5 py-3 items-center cursor-pointer transition-colors active:scale-[0.99]"
            style={{ borderBottom: "1px solid rgba(255,255,255,0.03)" }}
            onMouseEnter={(e) => { e.currentTarget.style.background = "rgba(167,165,255,0.05)"; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
          >
            <div className="flex items-center gap-2 min-w-0" style={{ paddingLeft: `${p.depth * 16}px` }}>
              {p.depth > 0 && <span className="text-[10px] flex-shrink-0" style={{ color: "rgba(255,255,255,0.1)" }}>{"\u2514"}</span>}
              <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: p.status === "green" ? "#10B981" : p.status === "yellow" ? "#F59E0B" : p.status === "red" ? "#EF4444" : "#6B7280" }} />
              <span className="text-sm truncate" style={{ color: p.depth === 0 ? COLOR_TEXT : "rgba(222,229,255,0.7)" }}>{p.name}</span>
              <span className="text-[10px] flex-shrink-0" style={{ color: COLOR_DIMMED }}>{p.member_count}</span>
            </div>
            <span className="text-sm text-center" style={{ color: COLOR_MUTED }}>{p.total}</span>
            <span className="text-sm text-center font-semibold" style={{ color: "#10B981" }}>{p.completed}</span>
            <div className="flex items-center gap-2 px-1">
              <ProgressBar rate={p.rate} size="sm" />
              <span className="text-[10px] w-8 text-right" style={{ color: COLOR_MUTED }}>{p.rate}%</span>
            </div>
            <span className="text-sm text-center font-semibold" style={{ color: p.overdue > 0 ? "#ff6e84" : "rgba(163,170,196,0.3)" }}>{p.overdue}</span>
          </div>
        ))}
      </div>

      {/* Attention */}
      {data.attention.length > 0 && (
        <div className="p-5 rounded-2xl" style={CARD_STYLE}>
          <div className="flex items-center gap-2 mb-4">
            <AlertTriangle className="w-4 h-4" style={{ color: "#ff6e84" }} />
            <span className="text-sm font-bold" style={{ fontFamily: FONT, color: COLOR_TEXT }}>{t("analytics.needs_attention")}</span>
          </div>
          <div className="space-y-2">
            {data.attention.map((a, i) => (
              <div key={i} className="flex items-center justify-between p-3 rounded-xl" style={{ background: "rgba(239,68,68,0.06)", border: "1px solid rgba(239,68,68,0.1)" }}>
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full flex items-center justify-center text-[9px] text-white font-bold" style={{ background: "linear-gradient(135deg, #a7a5ff, #645efb)" }}>
                    {getInitials(a.name)}
                  </div>
                  <div>
                    <span className="text-sm" style={{ color: COLOR_TEXT }}>{a.name}</span>
                    {a.username && <span className="text-[10px] ml-1" style={{ color: COLOR_DIMMED }}>@{a.username}</span>}
                  </div>
                </div>
                <span className="text-xs font-bold" style={{ color: "#ff6e84" }}>{a.overdue_count} {t("analytics.overdue_label")}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// Main Analytics component
export function Analytics() {
  useI18n();
  const { projects, currentProject, setCurrentProjectId, allProjects } = useProject();
  const [members, setMembers] = useState<MemberData[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    if (currentProject?.id) {
      fetchTeamMembers(currentProject.id).then(setMembers).catch(() => {}).finally(() => setLoading(false));
    } else {
      // No project selected — load members from first project or empty
      if (projects.length > 0) {
        fetchTeamMembers(projects[0].id).then(setMembers).catch(() => {}).finally(() => setLoading(false));
      } else {
        setLoading(false);
      }
    }
  }, [currentProject?.id, projects.length]);

  if (loading) {
    return <div className="h-full flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin" style={{ color: "#a7a5ff" }} /></div>;
  }

  return (
    <div data-tour="page-content" className="h-full overflow-y-auto" style={{ WebkitOverflowScrolling: "touch" }}>
      <div className="px-4 lg:px-8 pt-5 pb-8">
        {/* Header */}
        <div className="mb-5">
          <h1 className="text-2xl font-extrabold" style={{ fontFamily: FONT, color: COLOR_TEXT }}>
            {t("nav.analytics")}
          </h1>
          <p className="text-xs mt-0.5" style={{ color: COLOR_MUTED }}>{currentProject?.name || t("analytics.all_workspace")}</p>
        </div>

        {/* Breadcrumb */}
        <div className="flex items-center gap-1.5 mb-4 text-sm">
          <button
            onClick={() => setCurrentProjectId(null)}
            className="font-medium active:scale-95 whitespace-nowrap"
            style={{ color: currentProject ? "#a7a5ff" : COLOR_TEXT }}
          >
            {t("analytics.all_workspace")}
          </button>
          {currentProject && (
            <>
              <span style={{ color: "rgba(163,170,196,0.3)" }}>/</span>
              <span style={{ color: COLOR_TEXT }}>{currentProject.name}</span>
            </>
          )}
        </div>

        {/* Always show DetailedView */}
        <DetailedView projectId={currentProject?.id} members={members} />
      </div>
    </div>
  );
}
      {/* Members */}
