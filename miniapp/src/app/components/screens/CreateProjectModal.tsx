import { useI18n } from "../../i18n/useI18n";
import { useState } from "react";
import { X, Users } from "lucide-react";
import { createCalendarProject, type MemberData } from "../../api";
import { t } from "../../i18n";

function pad(n: number): string { return n < 10 ? `0${n}` : `${n}`; }
function getInitials(name: string): string {
  return name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
}

const TYPE_COLORS = {
  project: "rgba(245,158,11,0.7)",
};

export function CreateProjectModal({ projectId, members, onClose, onCreated }: {
  useI18n();
  projectId: number; members: MemberData[]; onClose: () => void; onCreated: () => void;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [startDate, setStartDate] = useState(() => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; });
  const [endDate, setEndDate] = useState(() => { const d = new Date(); d.setDate(d.getDate()+7); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; });
  const [assigneeId, setAssigneeId] = useState<number | null>(null);
  const [selectedParticipants, setSelectedParticipants] = useState<Set<number>>(new Set());
  const [subtasks, setSubtasks] = useState<string[]>(["", ""]);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  const addSubtask = () => setSubtasks(prev => [...prev, ""]);
  const updateSubtask = (i: number, val: string) => setSubtasks(prev => prev.map((s, j) => j === i ? val : s));
  const removeSubtask = (i: number) => { if (subtasks.length > 2) setSubtasks(prev => prev.filter((_, j) => j !== i)); };

  const handleCreate = async () => {
    if (!title.trim()) { setError(t("project.enter_name")); return; }
    const validSubs = subtasks.filter(s => s.trim());
    if (validSubs.length < 2) { setError(t("project.min_subtasks")); return; }
    setCreating(true); setError("");
    try {
      await createCalendarProject({
        title: title.trim(),
        description: description.trim() || undefined,
        start_date: startDate,
        end_date: endDate,
        project_id: projectId,
        assignee_id: assigneeId || undefined,
        participant_ids: Array.from(selectedParticipants),
        subtasks: validSubs.map((s, i) => ({ title: s.trim(), position: i })),
      });
      onCreated(); onClose();
    } catch (e: any) { setError(e.message || t("common.error")); }
    setCreating(false);
  };

  const allSelected = members.length > 0 && members.every(m => selectedParticipants.has(m.id));

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(4px)" }} onClick={onClose}>
      <div className="w-full max-w-2xl flex flex-col overflow-hidden"
        style={{ background: "rgba(25, 37, 64, 0.6)", backdropFilter: "blur(20px)", border: "1px solid rgba(222, 229, 255, 0.1)", borderRadius: "2rem", boxShadow: "0 0 50px rgba(245,158,11,0.1)", maxHeight: "90vh" }}
        onClick={(e) => e.stopPropagation()}>

        {/* Header */}
        <div className="px-6 lg:px-8 pt-6 lg:pt-8 pb-4 flex justify-between items-center">
          <h1 className="text-xl lg:text-2xl font-extrabold tracking-tight"
            style={{ fontFamily: "'Manrope', sans-serif", backgroundImage: "linear-gradient(to right, #F59E0B, #F97316)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>
            {t("project.new_project")}
          </h1>
          <button onClick={onClose} className="w-10 h-10 flex items-center justify-center rounded-full" style={{ background: "transparent" }}>
            <X className="w-5 h-5 text-muted-foreground hover:text-foreground" />
          </button>
        </div>

        <div className="px-6 lg:px-8 pb-6 lg:pb-8 space-y-5 overflow-y-auto flex-1" style={{ WebkitOverflowScrolling: "touch" }}>
          {/* Title */}
          <div className="relative group">
            <label className="block text-[10px] font-bold uppercase tracking-widest mb-2 ml-1" style={{ color: TYPE_COLORS.project }}>{t("project.name")}</label>
            <input value={title} onChange={(e) => { setTitle(e.target.value); setError(""); }}
              placeholder={t("create_task.project_name_placeholder")}
              className="w-full text-lg font-bold py-3 px-4 rounded-xl outline-none"
              style={{ fontFamily: "'Manrope', sans-serif", background: "rgba(0,0,0,0.3)", color: "#dee5ff", border: "none" }} autoFocus />
            <div className="absolute bottom-0 left-0 h-[2px] w-0 group-focus-within:w-full transition-all duration-300" style={{ background: "linear-gradient(to right, #F59E0B, #F97316)" }} />
          </div>

          {/* Description */}
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-widest mb-2 ml-1" style={{ color: "rgba(163,170,196,0.8)" }}>{t("project.description")}</label>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)}
              placeholder={t("project.description_placeholder")} rows={2}
              className="w-full py-3 px-4 rounded-xl resize-none outline-none text-sm"
              style={{ background: "rgba(0,0,0,0.3)", color: "#dee5ff", border: "1px solid rgba(255,255,255,0.06)" }} />
          </div>

          {/* Bento Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Dates */}
            <div className="p-4 rounded-2xl flex flex-col gap-2.5" style={{ background: "rgba(20,31,56,0.7)", border: "1px solid rgba(255,255,255,0.04)" }}>
              <label className="text-[10px] font-bold uppercase tracking-widest" style={{ color: "rgba(163,170,196,0.6)" }}>{t("project.period")}</label>
              <div className="flex gap-2 items-center">
                <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-lg text-sm outline-none min-w-0"
                  style={{ background: "rgba(0,0,0,0.3)", color: "#dee5ff", border: "none", colorScheme: "dark" }} />
                <span style={{ color: "rgba(163,170,196,0.4)" }}>—</span>
                <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-lg text-sm outline-none min-w-0"
                  style={{ background: "rgba(0,0,0,0.3)", color: "#dee5ff", border: "none", colorScheme: "dark" }} />
              </div>
            </div>

            {/* Assignee */}
            {members.length > 0 && (
              <div className="p-4 rounded-2xl flex flex-col gap-2.5" style={{ background: "rgba(20,31,56,0.7)", border: "1px solid rgba(255,255,255,0.04)" }}>
                <label className="text-[10px] font-bold uppercase tracking-widest" style={{ color: "rgba(163,170,196,0.6)" }}>{t("project.assignee")}</label>
                <div className="flex items-center gap-2 flex-wrap">
                  <button onClick={() => setAssigneeId(null)}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-xs active:scale-95"
                    style={{ background: assigneeId === null ? "rgba(245,158,11,0.2)" : "rgba(255,255,255,0.04)", border: assigneeId === null ? "2px solid " + TYPE_COLORS.project : "2px dashed rgba(255,255,255,0.1)", color: assigneeId === null ? TYPE_COLORS.project : "rgba(163,170,196,0.4)" }}>—</button>
                  {members.map((m) => (
                    <button key={m.id} onClick={() => setAssigneeId(m.id)}
                      className="w-8 h-8 rounded-full flex items-center justify-center text-[10px] font-bold active:scale-95"
                      style={{ background: assigneeId === m.id ? TYPE_COLORS.project : "rgba(255,255,255,0.05)", border: assigneeId === m.id ? "2px solid " + TYPE_COLORS.project : "2px solid rgba(20,31,56,0.7)", color: "#fff" }}
                      title={m.name}>{getInitials(m.name)}</button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Subtasks */}
          <div className="p-4 rounded-2xl" style={{ background: "rgba(20,31,56,0.7)", border: "1px solid rgba(255,255,255,0.04)" }}>
            <label className="text-[10px] font-bold uppercase tracking-widest" style={{ color: "rgba(163,170,196,0.6)" }}>{t("project.subtasks_label")}</label>
            <div className="space-y-1.5 mt-2.5">
              {subtasks.map((s, i) => (
                <div key={i} className="flex items-center gap-1.5">
                  <div className="w-5 h-5 rounded-md flex-shrink-0" style={{ border: "2px solid rgba(163,170,196,0.2)" }} />
                  <input value={s} onChange={(e) => updateSubtask(i, e.target.value)}
                    placeholder={`${t("project.subtask_placeholder")} ${i + 1}...`}
                    className="flex-1 rounded-lg px-2.5 py-1.5 text-[13px] outline-none"
                    style={{ background: "rgba(0,0,0,0.3)", color: "#dee5ff", border: "none" }} />
                  {subtasks.length > 2 && (
                    <button onClick={() => removeSubtask(i)} className="text-[10px] px-1.5 py-1 rounded active:scale-95" style={{ color: "rgba(255,110,132,0.6)" }}>✕</button>
                  )}
                </div>
              ))}
            </div>
            <button onClick={addSubtask} className="mt-2 text-[11px] px-2 py-1 rounded-lg active:scale-95" style={{ color: TYPE_COLORS.project }}>{`+ ${t("project.add_subtask")}`}</button>
          </div>

          {/* Participants */}
          {members.length > 0 && (
            <div className="p-4 rounded-2xl" style={{ background: "rgba(20,31,56,0.7)", border: "1px solid rgba(255,255,255,0.04)" }}>
              <div className="flex items-center justify-between mb-2.5">
                <label className="text-[10px] font-bold uppercase tracking-widest flex items-center gap-1" style={{ color: "rgba(163,170,196,0.6)" }}><Users className="w-3 h-3" /> {t("project.participants_label")}</label>
                <button onClick={() => { if (allSelected) setSelectedParticipants(new Set()); else setSelectedParticipants(new Set(members.map(m => m.id))); }}
                  className="text-[10px] px-2 py-0.5 rounded-lg active:scale-95"
                  style={allSelected ? { background: TYPE_COLORS.project, color: "#fff" } : { background: "rgba(25,37,64,0.4)", color: "rgba(163,170,196,0.6)", border: "1px solid rgba(109,117,140,0.2)" }}>
                  {allSelected ? t("project.remove_all") : t("project.select_all")}
                </button>
              </div>
              <div className="flex gap-2 flex-wrap">
                {members.map((m) => (
                  <button key={m.id}
                    onClick={() => setSelectedParticipants(prev => { const n = new Set(prev); if (n.has(m.id)) n.delete(m.id); else n.add(m.id); return n; })}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] active:scale-95"
                    style={selectedParticipants.has(m.id) ? { background: TYPE_COLORS.project, color: "#fff" } : { background: "rgba(25,37,64,0.4)", color: "rgba(163,170,196,0.6)", border: "1px solid rgba(109,117,140,0.2)" }}>
                    <div className="w-4 h-4 rounded-full flex items-center justify-center text-[7px] text-white" style={{ background: "linear-gradient(135deg, #F59E0B, #F97316)" }}>{getInitials(m.name)}</div>
                    {m.name.split(" ")[0]}
                  </button>
                ))}
              </div>
            </div>
          )}

          {error && <div className="flex items-center gap-2 text-sm px-1" style={{ color: "#ff6e84" }}><span>⚠</span> {error}</div>}

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-4">
            <button onClick={onClose} className="px-6 py-3 text-sm font-bold uppercase tracking-wider" style={{ color: "rgba(163,170,196,0.6)" }}>{t("common.cancel").toUpperCase()}</button>
            <button onClick={handleCreate} disabled={creating || !title.trim()}
              className="px-8 py-3 rounded-xl text-sm font-bold uppercase tracking-wider active:scale-95 disabled:opacity-40"
              style={{ background: TYPE_COLORS.project, color: "#fff", boxShadow: "0 4px 15px rgba(245,158,11,0.3)" }}>
              {creating ? t("common.creating") : t("project.create_project")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
