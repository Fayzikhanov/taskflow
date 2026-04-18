import { useState, useEffect } from "react";
import { useNavigate } from "react-router";
import { ChevronLeft, Loader2 } from "lucide-react";
import { fetchAuditLogs, type AuditLogEntry } from "../../api";
import { useProject } from "../../useProject";
import { useI18n } from "../../i18n/useI18n";
import { t } from "../../i18n";
import { t as _t } from "../../i18n";

function getInitials(name: string): string {
  return name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
}

const PERIOD_OPTIONS = [
  { id: "week", label: "week" },
  { id: "month", label: "month" },
  { id: "last_month", label: "prev_month" },
  { id: "quarter", label: "quarter" },
];

function getPeriodDates(id: string): { start: string; end: string } {
  const now = new Date();
  const fmt = (d: Date) => d.toISOString().split("T")[0];
  switch (id) {
    case "week": {
      const s = new Date(now); s.setDate(s.getDate() - 7);
      return { start: fmt(s), end: fmt(now) };
    }
    case "month": {
      const s = new Date(now); s.setMonth(s.getMonth() - 1);
      return { start: fmt(s), end: fmt(now) };
    }
    case "last_month": {
      const s = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const e = new Date(now.getFullYear(), now.getMonth(), 0);
      return { start: fmt(s), end: fmt(e) };
    }
    case "quarter": {
      const s = new Date(now); s.setMonth(s.getMonth() - 3);
      return { start: fmt(s), end: fmt(now) };
    }
    default: return { start: "", end: "" };
  }
}

const ACTION_FILTERS = [
  { id: null, label: "filter_all" },
  { id: "task_create", label: "filter_create" },
  { id: "task_update", label: "filter_update" },
  { id: "task_delete", label: "filter_delete" },
  { id: "task_archive", label: "filter_archive" },
  { id: "role_change", label: "filter_roles" },
  { id: "member_add", label: "filter_join" },
  { id: "member_remove", label: "filter_leave" },
  { id: "project_create", label: "filter_projects" },
  { id: "schedule_change", label: "filter_schedule" },
];

const ACTION_COLORS: Record<string, string> = {
  role_change: "#a7a5ff",
  member_remove: "#EF4444",
  member_add: "#10B981",
  schedule_change: "#F59E0B",
  task_create: "#60A5FA",
  task_update: "#F59E0B",
  task_delete: "#EF4444",
  task_archive: "#9CA3AF",
  task_restore: "#10B981",
  project_create: "#10B981",
  project_delete: "#EF4444",
  project_archive: "#9CA3AF",
  calendar_project_create: "#818CF8",
  calendar_project_delete: "#EF4444",
  workspace_rename: "#a7a5ff",
  director_transfer: "#F59E0B",
};

function relativeTime(dateStr: string): string {
  const d = new Date(dateStr.endsWith("Z") ? dateStr : dateStr + "Z");
  const now = new Date();
  const diff = Math.floor((now.getTime() - d.getTime()) / 1000);
  if (diff < 60) return _t("common.just_now");
  if (diff < 3600) return Math.floor(diff / 60) + " " + _t("common.min_ago");
  if (diff < 86400) return Math.floor(diff / 3600) + " " + _t("common.hours_ago");
  if (diff < 172800) return _t("common.yesterday");
  return d.toLocaleDateString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function LogsPage() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const { currentWorkspace } = useProject();
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [actionFilter, setActionFilter] = useState<string | null>(null);
  const [activePeriod, setActivePeriod] = useState<string | null>(null);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [offset, setOffset] = useState(0);

  const loadLogs = async (reset = false) => {
    setLoading(true);
    try {
      const newOffset = reset ? 0 : offset;
      const data = await fetchAuditLogs({
        action: actionFilter || undefined,
        start: startDate || undefined,
        end: endDate || undefined,
        limit: 20,
        offset: newOffset,
        workspace_id: currentWorkspace?.id,
      });
      if (reset) {
        setLogs(data.logs);
      } else {
        setLogs(prev => [...prev, ...data.logs]);
      }
      setTotal(data.total);
      setOffset(newOffset + data.logs.length);
    } catch {}
    setLoading(false);
  };

  useEffect(() => { setOffset(0); loadLogs(true); }, [actionFilter, startDate, endDate, currentWorkspace?.id]);

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="flex-shrink-0 px-4 lg:px-8 pt-5 pb-4">
        <div className="flex items-center gap-3 mb-4">
          <button onClick={() => navigate("/settings")} className="p-2 rounded-xl active:scale-95"
            style={{ background: "rgba(25,37,64,0.4)", color: "rgba(163,170,196,0.6)" }}>
            <ChevronLeft className="w-5 h-5" />
          </button>
          <h1 className="text-xl font-extrabold" style={{ fontFamily: "'Manrope', sans-serif", color: "#dee5ff" }}>
            {t("logs.journal")}
          </h1>
          <span className="text-xs ml-auto" style={{ color: "rgba(163,170,196,0.4)" }}>{total} {t("logs.entries")}</span>
        </div>

        {/* Period switcher */}
        <div className="flex" style={{ background: "rgba(20,31,56,0.5)", borderRadius: "8px", padding: "2px", display: "inline-flex" }}>
          {PERIOD_OPTIONS.map(p => (
            <button key={p.id} onClick={() => { setActivePeriod(p.id); const d = getPeriodDates(p.id); setStartDate(d.start); setEndDate(d.end); }}
              className="px-3 py-1.5 rounded-md text-[11px] font-medium transition-all active:scale-95"
              style={activePeriod === p.id
                ? { background: "linear-gradient(135deg, #a7a5ff, #645efb)", color: "#fff" }
                : { color: "rgba(163,170,196,0.5)" }}>
              {t("logs." + p.label)}
            </button>
          ))}
        </div>

        {/* Date range + Action filter */}
        <div className="flex flex-wrap gap-2.5 items-center mt-3">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg" style={{ background: "rgba(20,31,56,0.5)", border: "1px solid rgba(255,255,255,0.04)" }}>
            {startDate && endDate ? (<>
              <span className="text-xs" style={{ color: "#dee5ff" }}>{new Date(startDate).toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric" })}</span>
              <span className="text-[10px]" style={{ color: "rgba(163,170,196,0.3)" }}>{String.fromCharCode(8212)}</span>
              <span className="text-xs" style={{ color: "#dee5ff" }}>{new Date(endDate).toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric" })}</span>
            </>) : (
              <span className="text-xs" style={{ color: "rgba(163,170,196,0.5)" }}>{t("logs.all_time")}</span>
            )}
          </div>
          <div className="flex gap-1.5 overflow-x-auto" style={{ scrollbarWidth: "none" }}>
            {ACTION_FILTERS.map(f => (
              <button key={f.id || "all"} onClick={() => setActionFilter(f.id)}
                className="px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap transition-all active:scale-95"
                style={actionFilter === f.id
                  ? { background: "rgba(167,165,255,0.15)", color: "#a7a5ff", border: "1px solid rgba(167,165,255,0.3)" }
                  : { background: "rgba(25,37,64,0.4)", color: "rgba(163,170,196,0.5)", border: "1px solid rgba(64,72,93,0.15)" }}>
                {t("logs." + f.label)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Log entries */}
      <div className="flex-1 overflow-y-auto px-4 lg:px-8 pb-6" style={{ WebkitOverflowScrolling: "touch" }}>
        {logs.length === 0 && !loading && (
          <div className="text-center py-16">
            <p className="text-sm" style={{ color: "rgba(163,170,196,0.4)" }}>{t("logs.no_entries")}</p>
          </div>
        )}

        <div className="space-y-2">
          {logs.map(log => (
            <div key={log.id} className="flex items-start gap-3 p-3.5 rounded-xl"
              style={{ background: "rgba(15,22,40,0.5)", border: "1px solid rgba(255,255,255,0.04)" }}>
              {/* Avatar */}
              <div className="w-9 h-9 rounded-full overflow-hidden flex items-center justify-center text-[9px] font-bold flex-shrink-0"
                style={{ background: "linear-gradient(135deg, #a7a5ff, #645efb)", color: "#fff" }}>
                {log.user_avatar
                  ? <img src={log.user_avatar} className="w-full h-full object-cover" />
                  : getInitials(log.user_name)}
              </div>

              {/* Content */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-0.5">
                  <span className="text-xs font-semibold" style={{ color: "#dee5ff" }}>{log.user_name}</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded"
                    style={{ background: `${ACTION_COLORS[log.action] || "#6B7280"}15`, color: ACTION_COLORS[log.action] || "#6B7280" }}>
                    {log.action_label}
                  </span>
                </div>
                {log.target_user_name && (
                  <p className="text-[11px]" style={{ color: "rgba(163,170,196,0.6)" }}>
                    {t("logs.user_label")}: <span style={{ color: "#dee5ff" }}>{log.target_user_name}</span>
                  </p>
                )}
                {log.project_name && (
                  <p className="text-[11px]" style={{ color: "rgba(163,170,196,0.6)" }}>
                    {t("logs.project_label")}: <span style={{ color: "#dee5ff" }}>{log.project_name}</span>
                  </p>
                )}
                {log.details && (
                  <p className="text-[11px]" style={{ color: "rgba(163,170,196,0.5)" }}>{log.details}</p>
                )}
              </div>

              {/* Time */}
              <span className="text-[10px] flex-shrink-0" style={{ color: "rgba(163,170,196,0.3)" }}>
                {relativeTime(log.created_at)}
              </span>
            </div>
          ))}
        </div>

        {logs.length < total && (
          <button onClick={() => loadLogs(false)} disabled={loading}
            className="w-full py-3 mt-3 rounded-xl text-xs font-medium active:scale-[0.98]"
            style={{ background: "rgba(25,37,64,0.4)", color: "#a7a5ff" }}>
            {loading ? t("common.loading") : `${t("logs.load_more")} (${total - logs.length})`}
          </button>
        )}

        {loading && logs.length === 0 && (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="w-8 h-8 animate-spin" style={{ color: "#a7a5ff" }} />
          </div>
        )}
      </div>
    </div>
  );
}
