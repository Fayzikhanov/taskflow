import { useI18n } from "../../i18n/useI18n";
import { useState } from "react";
import { X, Pencil, Check, Plus, Users, Calendar } from "lucide-react";
import { updateCalendarProject, deleteCalendarProject, toggleCalendarProjectSubtask, type CalendarProjectData, type MemberData } from "../../api";
import { t } from "../../i18n";

function getInitials(name: string): string {
  return name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
}

const TYPE_COLORS = {
  project: "rgba(245,158,11,0.7)",
  done: "rgba(16,185,129,0.7)",
};

export function ProjectDetailModal({ cp, members, onClose, onUpdated }: {
  useI18n();
  cp: CalendarProjectData;
  members: MemberData[];
  onClose: () => void;
  onUpdated: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(cp.title);
  const [description, setDescription] = useState(cp.description || "");
  const [startDate, setStartDate] = useState(cp.start_date);
  const [endDate, setEndDate] = useState(cp.end_date);
  const [subtasks, setSubtasks] = useState(cp.subtasks.map(s => ({ ...s })));
  const [newSubtaskTitle, setNewSubtaskTitle] = useState("");
  const [selectedParticipants, setSelectedParticipants] = useState<Set<number>>(new Set(cp.participants.map(p => p.id)));
  const [status, setStatus] = useState(cp.status);
  const [saving, setSaving] = useState(false);

  const pct = cp.subtask_total > 0 ? Math.round((cp.subtask_done / cp.subtask_total) * 100) : 0;
  const projColor = cp.status === "done" ? TYPE_COLORS.done : TYPE_COLORS.project;

  const handleToggleSubtask = async (subtaskId: number) => {
    await toggleCalendarProjectSubtask(cp.id, subtaskId);
    onUpdated();
    onClose();
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateCalendarProject(cp.id, {
        title: title.trim(),
        description: description.trim() || undefined,
        start_date: startDate,
        end_date: endDate,
        status: status,
        participant_ids: Array.from(selectedParticipants),
        subtasks: subtasks.filter(s => s.title.trim()).map((s, i) => ({
          id: s.id > 0 ? s.id : undefined,
          title: s.title.trim(),
          completed: s.completed,
          position: i,
        })),
      });
      onUpdated();
      onClose();
    } catch {}
    setSaving(false);
  };

  const handleDelete = async () => {
    await deleteCalendarProject(cp.id);
    onUpdated();
    onClose();
  };

  const addSubtask = () => {
    if (!newSubtaskTitle.trim()) return;
    setSubtasks(prev => [...prev, { id: -(prev.length + 1), title: newSubtaskTitle.trim(), completed: false, position: prev.length }]);
    setNewSubtaskTitle("");
  };

  const removeSubtask = (idx: number) => {
    if (subtasks.length <= 2) return;
    setSubtasks(prev => prev.filter((_, i) => i !== idx));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
      <div className="fixed inset-0" style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(4px)" }} onClick={onClose} />
      <div className="relative w-full max-w-[500px] shadow-2xl max-h-[85vh] overflow-y-auto"
        style={{ background: "rgba(9,19,40,0.95)", backdropFilter: "blur(24px)", border: "1px solid rgba(245,158,11,0.15)", borderRadius: "2rem", WebkitOverflowScrolling: "touch" }}>
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-5 pb-3">
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <span className="text-[8px] font-bold uppercase px-2 py-1 rounded flex-shrink-0" style={{ background: projColor, color: "#fff" }}>{t("common.project")}</span>
            {editing ? (
              <input value={title} onChange={e => setTitle(e.target.value)}
                className="flex-1 text-lg font-bold outline-none px-3 py-1.5 rounded-xl"
                style={{ color: "#dee5ff", background: "rgba(0,0,0,0.3)", fontFamily: "'Manrope', sans-serif" }} autoFocus />
            ) : (
              <h3 className="text-lg font-bold truncate" style={{ color: "#dee5ff", fontFamily: "'Manrope', sans-serif" }}>{cp.title}</h3>
            )}
          </div>
          <div className="flex items-center gap-1.5 flex-shrink-0 ml-2">
            <button onClick={() => setEditing(!editing)} className="p-2 rounded-xl transition-all active:scale-95"
              style={editing ? { background: "rgba(245,158,11,0.2)", color: "#F59E0B" } : { color: "rgba(163,170,196,0.5)" }}>
              <Pencil className="w-4 h-4" />
            </button>
            <button onClick={onClose} className="p-2 rounded-xl" style={{ color: "rgba(163,170,196,0.5)" }}>
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="px-6 pb-5 space-y-4">
          {/* Description */}
          {editing ? (
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-widest mb-1.5" style={{ color: "rgba(163,170,196,0.5)" }}>{t("project.description")}</label>
              <textarea value={description} onChange={e => setDescription(e.target.value)}
                placeholder={t("project.description_placeholder")}
                rows={2}
                className="w-full rounded-xl px-4 py-3 text-sm outline-none resize-none"
                style={{ background: "rgba(0,0,0,0.25)", color: "#dee5ff", border: "1px solid rgba(255,255,255,0.06)" }} />
            </div>
          ) : (
            cp.description && <p className="text-sm" style={{ color: "rgba(163,170,196,0.7)" }}>{cp.description}</p>
          )}

          {/* Dates */}
          <div className="p-4 rounded-2xl" style={{ background: "rgba(20,31,56,0.5)", border: "1px solid rgba(255,255,255,0.04)" }}>
            <label className="block text-[10px] font-bold uppercase tracking-widest mb-2" style={{ color: "rgba(163,170,196,0.5)" }}>
              <Calendar className="w-3 h-3 inline mr-1" />{t("project.period")}
            </label>
            {editing ? (
              <div className="flex items-center gap-2">
                <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)}
                  className="flex-1 rounded-lg px-3 py-2 text-sm outline-none"
                  style={{ background: "rgba(0,0,0,0.3)", color: "#dee5ff", border: "none", colorScheme: "dark" }} />
                <span className="text-sm" style={{ color: "rgba(163,170,196,0.3)" }}>&mdash;</span>
                <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)}
                  className="flex-1 rounded-lg px-3 py-2 text-sm outline-none"
                  style={{ background: "rgba(0,0,0,0.3)", color: "#dee5ff", border: "none", colorScheme: "dark" }} />
              </div>
            ) : (
              <div className="flex items-center justify-between">
                <span className="text-sm" style={{ color: "#dee5ff" }}>{cp.start_date} &mdash; {cp.end_date}</span>
                <span className="text-lg font-bold" style={{ color: projColor }}>{pct}%</span>
              </div>
            )}
            {/* Progress bar */}
            <div className="h-2.5 rounded-full overflow-hidden mt-3" style={{ background: "rgba(255,255,255,0.08)" }}>
              <div className="h-full rounded-full transition-all" style={{ width: pct + "%", background: projColor }} />
            </div>
          </div>


          {/* Status */}
          <div className="p-4 rounded-2xl" style={{ background: "rgba(20,31,56,0.5)", border: "1px solid rgba(255,255,255,0.04)" }}>
            <label className="block text-[10px] font-bold uppercase tracking-widest mb-2.5" style={{ color: "rgba(163,170,196,0.5)" }}>{t("project.status")}</label>
            <div className="flex gap-2">
              {[
                { id: "todo", label: t("project.status_planned"), color: "#F59E0B" },
                { id: "in_progress", label: t("project.status_in_progress"), color: "#60A5FA" },
                { id: "done", label: t("project.status_done"), color: "#34D399" },
              ].map(s => (
                <button key={s.id}
                  onClick={() => { if (editing) setStatus(s.id); }}
                  className="flex-1 py-2 rounded-xl text-[11px] font-medium transition-all active:scale-95"
                  style={(editing ? status : cp.status) === s.id
                    ? { background: `${s.color}20`, color: s.color, border: `1px solid ${s.color}40` }
                    : { background: "rgba(0,0,0,0.15)", color: "rgba(163,170,196,0.4)", border: "1px solid rgba(255,255,255,0.04)" }}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {/* Subtasks */}
          <div className="p-4 rounded-2xl" style={{ background: "rgba(20,31,56,0.5)", border: "1px solid rgba(255,255,255,0.04)" }}>
            <label className="block text-[10px] font-bold uppercase tracking-widest mb-2.5" style={{ color: "rgba(163,170,196,0.5)" }}>
              {t("task.subtasks")} ({editing ? subtasks.length : `${cp.subtask_done}/${cp.subtask_total}`})
            </label>
            <div className="space-y-1.5">
              {editing ? (
                <>
                  {subtasks.map((s, i) => (
                    <div key={s.id} className="flex items-center gap-2">
                      <div className="w-5 h-5 rounded-md flex-shrink-0" style={{ border: "2px solid rgba(163,170,196,0.2)" }} />
                      <input value={s.title} onChange={e => setSubtasks(prev => prev.map((ss, j) => j === i ? { ...ss, title: e.target.value } : ss))}
                        className="flex-1 rounded-lg px-3 py-2 text-[13px] outline-none"
                        style={{ background: "rgba(0,0,0,0.25)", color: "#dee5ff", border: "1px solid rgba(255,255,255,0.06)" }} />
                      {subtasks.length > 2 && (
                        <button onClick={() => removeSubtask(i)} className="p-1.5 rounded-lg active:scale-95" style={{ color: "rgba(255,110,132,0.5)" }}>
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                  <div className="flex items-center gap-2 mt-1">
                    <div className="w-5 h-5 flex-shrink-0" />
                    <input value={newSubtaskTitle} onChange={e => setNewSubtaskTitle(e.target.value)}
                      onKeyDown={e => { if (e.key === "Enter") addSubtask(); }}
                      placeholder={t("project.add_subtask_placeholder")}
                      className="flex-1 rounded-lg px-3 py-2 text-[13px] outline-none"
                      style={{ background: "rgba(0,0,0,0.15)", color: "#dee5ff", border: "1px dashed rgba(245,158,11,0.3)" }} />
                    <button onClick={addSubtask} className="p-1.5 rounded-lg active:scale-95" style={{ color: "#F59E0B" }}>
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </>
              ) : (
                cp.subtasks.map(s => (
                  <button key={s.id} onClick={() => handleToggleSubtask(s.id)}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left transition-all active:scale-[0.98]"
                    style={{ background: s.completed ? "rgba(16,185,129,0.08)" : "rgba(0,0,0,0.15)" }}>
                    <div className="w-5 h-5 rounded-md flex items-center justify-center flex-shrink-0"
                      style={s.completed ? { background: TYPE_COLORS.done, color: "#fff" } : { border: "2px solid rgba(163,170,196,0.25)" }}>
                      {s.completed && <Check className="w-3 h-3" />}
                    </div>
                    <span className="text-[13px]" style={{ color: s.completed ? "rgba(163,170,196,0.4)" : "#dee5ff", textDecoration: s.completed ? "line-through" : "none" }}>{s.title}</span>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Participants */}
          <div className="p-4 rounded-2xl" style={{ background: "rgba(20,31,56,0.5)", border: "1px solid rgba(255,255,255,0.04)" }}>
            <label className="block text-[10px] font-bold uppercase tracking-widest mb-2.5" style={{ color: "rgba(163,170,196,0.5)" }}>
              <Users className="w-3 h-3 inline mr-1" />{t("project.participants_label")}
            </label>
            {editing ? (
              <div className="flex gap-2 flex-wrap">
                {members.map(m => (
                  <button key={m.id}
                    onClick={() => setSelectedParticipants(prev => { const n = new Set(prev); if (n.has(m.id)) n.delete(m.id); else n.add(m.id); return n; })}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-[12px] transition-all active:scale-95"
                    style={selectedParticipants.has(m.id)
                      ? { background: "rgba(245,158,11,0.15)", color: "#F59E0B", border: "1px solid rgba(245,158,11,0.3)" }
                      : { background: "rgba(0,0,0,0.2)", color: "rgba(163,170,196,0.5)", border: "1px solid rgba(255,255,255,0.06)" }}>
                    <div className="w-5 h-5 rounded-full flex items-center justify-center text-[7px] font-bold overflow-hidden"
                      style={{ background: selectedParticipants.has(m.id) ? "rgba(245,158,11,0.7)" : "rgba(163,170,196,0.2)", color: "#fff" }}>
                      {(m as any).avatar_url ? <img src={(m as any).avatar_url} className="w-full h-full object-cover" /> : getInitials(m.name)}
                    </div>
                    {m.name.split(" ")[0]}
                    {selectedParticipants.has(m.id) && <Check className="w-3 h-3" />}
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex gap-2 flex-wrap">
                {cp.participants.length > 0 ? cp.participants.map(p => (
                  <div key={p.id} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px]"
                    style={{ background: "rgba(25,37,64,0.4)", color: "rgba(163,170,196,0.6)" }}>
                    <div className="w-5 h-5 rounded-full flex items-center justify-center text-[7px] text-white overflow-hidden"
                      style={{ background: "rgba(245,158,11,0.7)" }}>
                      {(p as any).avatar_url ? <img src={(p as any).avatar_url} className="w-full h-full object-cover" /> : getInitials(p.name)}
                    </div>
                    {p.name.split(" ")[0]}
                  </div>
                )) : (
                  <span className="text-xs" style={{ color: "rgba(163,170,196,0.3)" }}>{t("project.no_participants")}</span>
                )}
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex gap-2 pt-1">
            {editing ? (
              <>
                <button onClick={() => setEditing(false)}
                  className="flex-1 rounded-xl py-3 text-sm font-medium active:scale-97"
                  style={{ background: "rgba(25,37,64,0.4)", color: "rgba(163,170,196,0.6)" }}>
                  {t("common.cancel")}
                </button>
                <button onClick={handleSave} disabled={!title.trim() || saving}
                  className="flex-1 rounded-xl py-3 text-sm font-medium active:scale-97 disabled:opacity-50"
                  style={{ background: "rgba(245,158,11,0.8)", color: "#fff" }}>
                  {saving ? t("common.saving") : t("common.save")}
                </button>
              </>
            ) : (
              <button onClick={handleDelete}
                className="flex-1 rounded-xl py-2.5 text-sm active:scale-97"
                style={{ background: "rgba(25,37,64,0.4)", color: "rgba(255,110,132,0.7)", border: "1px solid rgba(255,110,132,0.2)" }}>
                {t("project.delete_project")}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
