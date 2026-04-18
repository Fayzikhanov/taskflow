import { useI18n } from "../../i18n/useI18n";
import { useState, useEffect } from "react";
import { useNavigate } from "react-router";
import { Archive, Trash2, RotateCcw, X, Loader2, AlertTriangle } from "lucide-react";
import { fetchBinTasks, restoreTask, permanentDeleteTask, type TaskData } from "../../api";
import { useProject } from "../../useProject";
import { t as tr } from "../../i18n";

const PRIORITY_COLORS: Record<string, string> = {
  urgent: "#EF4444", high: "#F59E0B", medium: "#3B82F6", low: "#71717A",
};
// Priority labels via tr()

type FilterTab = "all" | "archived" | "deleted";

const STATUS_BADGE: Record<string, { label: string; bg: string; color: string }> = {
  archived_done: { label: "status_archived_done", bg: "rgba(16,185,129,0.15)", color: "#34D399" },
  archived: { label: "status_archived", bg: "rgba(245,158,11,0.15)", color: "#FBBF24" },
  deleted: { label: "status_deleted", bg: "rgba(255,110,132,0.15)", color: "#ff6e84" },
};

export function TrashScreen() {
  useI18n();
  const navigate = useNavigate();
  const { currentProject, projects: wsProjects } = useProject();
  const [tasks, setTasks] = useState<TaskData[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterTab>("all");
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);

  const loadTasks = async () => {
    setLoading(true);
    try {
      const data = await fetchBinTasks(currentProject?.id);
      // Filter by workspace projects when no specific project selected
      if (!currentProject?.id && wsProjects.length > 0) {
        const wsProjectIds = new Set(wsProjects.map(p => p.id));
        setTasks(data.filter(t => wsProjectIds.has(t.project_id)));
      } else {
        setTasks(data);
      }
    } catch {}
    setLoading(false);
  };

  useEffect(() => { loadTasks(); }, [currentProject?.id, wsProjects]);

  const filtered = tasks.filter((t) => {
    if (filter === "all") return true;
    if (filter === "archived") return t.bin_status === "archived" || t.bin_status === "archived_done";
    if (filter === "deleted") return t.bin_status === "deleted";
    return true;
  });

  const handleRestore = async (taskId: number) => {
    setTasks(prev => prev.filter(t => t.id !== taskId));
    try {
      await restoreTask(taskId);
      window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred("success");
    } catch { loadTasks(); }
  };

  const handlePermanentDelete = async (taskId: number) => {
    setTasks(prev => prev.filter(t => t.id !== taskId));
    setConfirmDelete(null);
    try {
      await permanentDeleteTask(taskId);
      window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred("warning");
    } catch { loadTasks(); }
  };

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return "—";
    return new Date(dateStr).toLocaleDateString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  };

  const tabs: { id: FilterTab; label: string }[] = [
    { id: "all", label: "all" },
    { id: "archived", label: "archived" },
    { id: "deleted", label: "deleted" },
  ];

  return (
    <div className="h-full flex flex-col">
      <div className="flex-shrink-0 px-6 lg:px-8 pt-6 pb-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: "rgba(167,165,255,0.1)" }}>
              <Archive className="w-5 h-5" style={{ color: "#a7a5ff" }} />
            </div>
            <div>
              <h1 className="text-xl font-extrabold" style={{ fontFamily: "'Manrope', sans-serif", color: "#dee5ff" }}>{tr("trash.title")}</h1>
              <p className="text-xs" style={{ color: "rgba(163,170,196,0.5)" }}>{tasks.length} {tr("common.tasks")}</p>
            </div>
          </div>
          <button onClick={() => navigate(-1)} className="p-2 rounded-full" style={{ color: "rgba(163,170,196,0.5)" }}>
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filter tabs */}
        <div className="flex gap-2 mt-4">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilter(tab.id)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium transition-all"
              style={filter === tab.id
                ? { background: "rgba(167,165,255,0.15)", color: "#a7a5ff" }
                : { background: "rgba(25,37,64,0.3)", color: "rgba(163,170,196,0.5)" }
              }
            >
              {tr("trash." + tab.id)}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 lg:px-8 pb-6" style={{ WebkitOverflowScrolling: "touch" }}>
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 animate-spin" style={{ color: "#a7a5ff" }} />
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3">
            <Archive className="w-12 h-12" style={{ color: "rgba(163,170,196,0.2)" }} />
            <p className="text-sm" style={{ color: "rgba(163,170,196,0.4)" }}>
              {filter === "all" ? tr("trash.empty") : filter === "archived" ? tr("trash.no_archived") : tr("trash.no_deleted")}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((t) => {
              const badge = STATUS_BADGE[t.bin_status || "deleted"] || STATUS_BADGE.deleted;
              const dateLabel = t.bin_status === "deleted"
                ? `${tr("trash.deleted_at")}: ${formatDate(t.deleted_at)}`
                : `${tr("trash.archived_at")}: ${formatDate(t.archived_at)}`;
              return (
                <div key={t.id} className="rounded-2xl p-4 transition-all"
                  style={{ background: "rgba(25,37,64,0.4)", border: "1px solid rgba(255,255,255,0.05)" }}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded"
                          style={{ background: PRIORITY_COLORS[t.priority] + "20", color: PRIORITY_COLORS[t.priority] }}>
                          {tr("task_priority." + t.priority)}
                        </span>
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded"
                          style={{ background: badge.bg, color: badge.color }}>
                          {tr("trash." + badge.label)}
                        </span>
                        {t.project_name && (
                          <span className="text-[10px]" style={{ color: "rgba(163,170,196,0.4)" }}>{t.project_name}</span>
                        )}
                      </div>
                      <p className="text-sm font-semibold mb-1" style={{ color: "#dee5ff" }}>{t.title}</p>
                      <p className="text-[11px]" style={{ color: "rgba(163,170,196,0.4)" }}>
                        {dateLabel}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <button onClick={() => handleRestore(t.id)}
                        className="p-2 rounded-xl transition-all active:scale-95"
                        style={{ background: "rgba(16,185,129,0.1)", color: "#10B981" }}
                        title={tr("trash.restore")}>
                        <RotateCcw className="w-4 h-4" />
                      </button>
                      <button onClick={() => setConfirmDelete(t.id)}
                        className="p-2 rounded-xl transition-all active:scale-95"
                        style={{ background: "rgba(255,110,132,0.1)", color: "#ff6e84" }}
                        title={tr("trash.delete_permanent")}>
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Confirm permanent delete modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4" style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(4px)" }} onClick={() => setConfirmDelete(null)}>
          <div className="w-full max-w-sm p-5 space-y-4 rounded-2xl" style={{ background: "rgba(9,19,40,0.95)", border: "1px solid rgba(255,110,132,0.3)" }} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5" style={{ color: "#ff6e84" }} />
              <h3 className="font-semibold text-sm" style={{ color: "#dee5ff" }}>{tr("trash.confirm_delete")}</h3>
            </div>
            <p className="text-xs" style={{ color: "rgba(163,170,196,0.7)" }}>
              {tr("trash.confirm_delete_desc")}
            </p>
            <div className="flex gap-2">
              <button onClick={() => setConfirmDelete(null)}
                className="flex-1 py-2.5 rounded-xl text-sm"
                style={{ background: "rgba(25,37,64,0.4)", color: "rgba(163,170,196,0.6)" }}>{tr("common.cancel")}</button>
              <button onClick={() => handlePermanentDelete(confirmDelete)}
                className="flex-1 py-2.5 rounded-xl text-sm font-medium"
                style={{ background: "rgba(255,110,132,0.2)", color: "#ff6e84", border: "1px solid rgba(255,110,132,0.3)" }}>
                {tr("common.delete")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
