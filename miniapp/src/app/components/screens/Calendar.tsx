import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useNavigate, useLocation } from "react-router";
import { ChevronLeft, ChevronRight, Loader2, X, Clock, Users, CalendarDays, Calendar as CalendarIcon, Grid3X3 } from "lucide-react";
import { fetchEvents, fetchProjects, type ProjectData, createEvent, updateEvent, deleteEvent, fetchTasks, fetchTeamMembers, fetchCalendarProjects, fetchMe, type EventData, type TaskData, type MemberData, type CalendarProjectData } from "../../api";
import { ProjectDetailModal } from "./ProjectDetailModal";
import { useProject } from "../../useProject";
import { useI18n } from "../../i18n/useI18n";
import { getFakeEvents, getFakeCalendarProjects, getFakeTasks, isOnboardingActive } from "../../onboardingData";
import { t } from "../../i18n";

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const HOUR_HEIGHT = 44;
// Days via t() - computed dynamically
// Months via t() - computed dynamically
// Fixed colors by type — no user choice
const TYPE_COLORS = {
  task: "rgba(59,130,246,0.7)",        // blue
  meeting: "rgba(167,165,255,0.7)",    // purple
  project: "rgba(245,158,11,0.7)",     // orange
  done: "rgba(16,185,129,0.7)",        // green
  overdue: "rgba(239,68,68,0.7)",      // red
};

function getTaskColor(task: TaskData): string {
  if (task.status === "done") return TYPE_COLORS.done;
  if (task.deadline) {
    const dl = new Date(task.deadline);
    if (dl < new Date() && task.status !== "done") return TYPE_COLORS.overdue;
  }
  return TYPE_COLORS.task;
}
function getStatusBadge(status: string): string {
  switch (status) {
    case "done": return "✓";
    case "in_progress": return "▶";
    case "review": return "👁";
    default: return "task";
  }
}

function getStatusColor(status: string): string {
  switch (status) {
    case "todo": return "#6B7280";
    case "in_progress": return "#a7a5ff";
    case "review": return "#F59E0B";
    case "done": return "#10B981";
    default: return "#6B7280";
  }
}

function getStatusLabel(status: string): string {
  switch (status) {
    case "in_progress": return t("task_status.in_progress");
    case "review": return t("task_status.review");
    case "done": return t("task_status.done");
    default: return "";
  }
}

function getMeetingColor(event: EventData): string {
  const end = new Date(event.end_at);
  if (end < new Date()) return TYPE_COLORS.done; // past meetings are "done" for now
  return TYPE_COLORS.meeting;
}
const REMIND_OPTIONS = [
  { value: 0, label: t("calendar.remind_none") },
  { value: 5, label: t("calendar.remind_5min") },
  { value: 15, label: t("calendar.remind_15min") },
  { value: 30, label: t("calendar.remind_30min") },
  { value: 60, label: t("calendar.remind_1h") },
];

function pad(n: number): string { return n < 10 ? `0${n}` : `${n}`; }

function toLocalISO(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
}

function getWeekDays(date: Date): Date[] {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(d.setDate(diff));
  monday.setHours(0, 0, 0, 0);
  return Array.from({ length: 7 }, (_, i) => {
    const dd = new Date(monday);
    dd.setDate(monday.getDate() + i);
    return dd;
  });
}

function formatWeekRange(days: Date[]): string {
  const f = days[0], l = days[6];
  if (f.getMonth() === l.getMonth()) {
    return `${f.getDate()}–${l.getDate()} ${["",t("calendar.month_short_1"),t("calendar.month_short_2"),t("calendar.month_short_3"),t("calendar.month_short_4"),t("calendar.month_short_5"),t("calendar.month_short_6"),t("calendar.month_short_7"),t("calendar.month_short_8"),t("calendar.month_short_9"),t("calendar.month_short_10"),t("calendar.month_short_11"),t("calendar.month_short_12")][f.getMonth() + 1]} ${f.getFullYear()}`;
  }
  return `${f.getDate()} ${["",t("calendar.month_short_1"),t("calendar.month_short_2"),t("calendar.month_short_3"),t("calendar.month_short_4"),t("calendar.month_short_5"),t("calendar.month_short_6"),t("calendar.month_short_7"),t("calendar.month_short_8"),t("calendar.month_short_9"),t("calendar.month_short_10"),t("calendar.month_short_11"),t("calendar.month_short_12")][f.getMonth() + 1]} – ${l.getDate()} ${["",t("calendar.month_short_1"),t("calendar.month_short_2"),t("calendar.month_short_3"),t("calendar.month_short_4"),t("calendar.month_short_5"),t("calendar.month_short_6"),t("calendar.month_short_7"),t("calendar.month_short_8"),t("calendar.month_short_9"),t("calendar.month_short_10"),t("calendar.month_short_11"),t("calendar.month_short_12")][l.getMonth() + 1]}`;
}

function getInitials(name: string): string {
  return name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
}

function EventBlock({ event, onClick }: { event: EventData; onClick: () => void }) {
  const start = new Date(event.start_at);
  const end = new Date(event.end_at);
  const startMin = start.getHours() * 60 + start.getMinutes();
  const endMin = end.getHours() * 60 + end.getMinutes();
  const top = (startMin / 60) * HOUR_HEIGHT;
  const height = Math.max(((endMin - startMin) / 60) * HOUR_HEIGHT, 24);
  const isSmall = height < 40;
  const isMedium = height >= 40 && height < 80;

  return (
    <div
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      onMouseDown={(e) => e.stopPropagation()}
      className="absolute left-1 right-1 rounded-lg px-2.5 py-1.5 cursor-pointer overflow-hidden transition-all hover:brightness-110 active:scale-[0.98] select-none"
      style={{ top, height, background: getMeetingColor(event).replace("0.7)", "0.35)"), borderLeft: `5px solid ${getMeetingColor(event)}`, zIndex: 10 }}
    >
      {/* Small: just title */}
      {isSmall && (
        <div className="flex items-center gap-1">
          <span className="text-[6px] font-bold uppercase px-1 py-px rounded flex-shrink-0" style={{ background: getMeetingColor(event), color: "#fff" }}>meet</span>
          <p className="text-[10px] font-medium truncate leading-tight" style={{ color: "#dee5ff" }}>{event.title}</p>
        </div>
      )}

      {/* Medium: title + time */}
      {isMedium && (
        <>
          <div className="flex items-center gap-1.5 mb-0.5">
            <span className="text-[7px] font-bold uppercase px-1.5 py-px rounded flex-shrink-0" style={{ background: getMeetingColor(event), color: "#fff" }}>{t("calendar.meeting")}</span>
          </div>
          <p className="text-[11px] font-semibold truncate" style={{ color: "#dee5ff" }}>{event.title}</p>
          <p className="text-[10px]" style={{ color: "rgba(163,170,196,0.6)" }}>
            {pad(start.getHours())}:{pad(start.getMinutes())} – {pad(end.getHours())}:{pad(end.getMinutes())}
          </p>
        </>
      )}

      {/* Large: title + time + participants */}
      {!isSmall && !isMedium && (
        <>
          <div className="flex items-center gap-1.5 mb-0.5">
            <span className="text-[7px] font-bold uppercase px-1.5 py-px rounded flex-shrink-0" style={{ background: getMeetingColor(event), color: "#fff" }}>{t("calendar.meeting")}</span>
          </div>
          <p className="text-xs font-semibold mb-0.5" style={{ color: "#dee5ff" }}>{event.title}</p>
          <p className="text-[10px] mb-1" style={{ color: "rgba(163,170,196,0.6)" }}>
            {pad(start.getHours())}:{pad(start.getMinutes())} – {pad(end.getHours())}:{pad(end.getMinutes())}
          </p>
          {event.participants.length > 0 && (
            <div className="flex items-center gap-1 flex-wrap">
              {event.participants.slice(0, 5).map((p) => (
                <div key={p.id} className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center text-[7px] border border-white/20 overflow-hidden" style={{ color: "#dee5ff" }} title={p.name}>
                  {(p as any).avatar_url ? <img src={(p as any).avatar_url} className="w-full h-full object-cover" /> : p.name.split(" ").map(w => w[0]).join("").slice(0, 2)}
                </div>
              ))}
              {event.participants.length > 5 && (
                <span className="text-[9px]" style={{ color: "rgba(163,170,196,0.6)" }}>+{event.participants.length - 5}</span>
              )}
            </div>
          )}
          {event.description && height > 120 && (
            <p className="text-[9px] mt-1 line-clamp-2" style={{ color: "rgba(163,170,196,0.6)" }}>{event.description}</p>
          )}
        </>
      )}
    </div>
  );
}

// Event detail/edit modal
function EventDetailModal({ event, members, onClose, onDelete, onUpdated }: {
  event: EventData; members: MemberData[]; onClose: () => void; onDelete: () => void; onUpdated: () => void;
}) {
  const start = new Date(event.start_at);
  const end = new Date(event.end_at);

  const [title, setTitle] = useState(event.title);
  const [description, setDescription] = useState(event.description || "");
  const [dateStr, setDateStr] = useState(`${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`);
  const [startTime, setStartTime] = useState(`${pad(start.getHours())}:${pad(start.getMinutes())}`);
  const [endTime, setEndTime] = useState(`${pad(end.getHours())}:${pad(end.getMinutes())}`);
  const [remindBefore, setRemindBefore] = useState(event.remind_before);
  const [selectedParticipants, setSelectedParticipants] = useState<Set<number>>(new Set(event.participants.map(p => p.id)));
  const [saving, setSaving] = useState(false);
  const [membersExpanded, setMembersExpanded] = useState(false);

  const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
  const fromMin = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  const handleStartTimeChange = (newStart: string) => {
    const oldStartMin = toMin(startTime);
    const oldEndMin = toMin(endTime);
    const newStartMin = toMin(newStart);
    const duration = oldEndMin - oldStartMin;
    setStartTime(newStart);
    if (newStartMin > oldStartMin && duration > 0) {
      setEndTime(fromMin(Math.min(newStartMin + duration, 23 * 60 + 59)));
    }
    if (newStartMin >= toMin(endTime)) {
      setEndTime(fromMin(Math.min(newStartMin + 60, 23 * 60 + 59)));
    }
  };

  const allSelected = members.length > 0 && members.every(m => selectedParticipants.has(m.id));

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateEvent(event.id, {
        title: title.trim(),
        description: description.trim() || undefined,
        start_at: `${dateStr}T${startTime}:00`,
        end_at: `${dateStr}T${endTime}:00`,
        color: TYPE_COLORS.meeting,
        remind_before: remindBefore,
        participant_ids: Array.from(selectedParticipants),
      });
      onUpdated();
      onClose();
    } catch {}
    setSaving(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
      <div className="fixed inset-0" style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(4px)" }} onClick={onClose} />
      <div className="relative p-5 w-full max-w-[420px] space-y-4 shadow-2xl max-h-[85vh] overflow-y-auto" style={{ background: "rgba(9,19,40,0.6)", backdropFilter: "blur(24px)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: "2rem", WebkitOverflowScrolling: "touch" }}>
        <div className="flex items-center justify-between">
          <h3 className="font-semibold" style={{ color: "#dee5ff", fontFamily: "'Manrope', sans-serif" }}>{t("calendar.edit_event")}</h3>
          <button onClick={onClose} className="p-1" style={{ color: "rgba(163,170,196,0.6)" }}><X className="w-4 h-4" /></button>
        </div>

        {/* Title */}
        <input value={title} onChange={(e) => setTitle(e.target.value)}
          className="w-full rounded-xl px-3 py-2.5 text-sm outline-none" style={{ background: "rgba(0,0,0,0.3)", color: "#dee5ff", border: "none" }} />

        {/* Description */}
        <textarea value={description} onChange={(e) => setDescription(e.target.value)}
          placeholder={t("task.description")}
          rows={2}
          className="w-full rounded-xl px-3 py-2 text-sm outline-none resize-none" style={{ background: "rgba(0,0,0,0.3)", color: "#dee5ff", border: "none" }} />

        {/* Date + Time */}
        <div className="flex items-center gap-2">
          <input type="date" value={dateStr} onChange={(e) => setDateStr(e.target.value)}
            className="flex-1 rounded-lg px-2 py-1.5 text-sm outline-none" style={{ background: "rgba(0,0,0,0.3)", color: "#dee5ff", border: "none", colorScheme: "dark" }} />
          <input type="time" value={startTime} onChange={(e) => handleStartTimeChange(e.target.value)}
            className="w-24 rounded-lg px-2 py-1.5 text-sm outline-none text-center" style={{ background: "rgba(0,0,0,0.3)", color: "#dee5ff", border: "none", colorScheme: "dark" }} />
          <span style={{ color: "rgba(163,170,196,0.6)" }}>–</span>
          <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)}
            className="w-24 rounded-lg px-2 py-1.5 text-sm outline-none text-center" style={{ background: "rgba(0,0,0,0.3)", color: "#dee5ff", border: "none", colorScheme: "dark" }} />
        </div>

        {/* Remind */}
        <div>
          <span className="block mb-1.5 text-[10px] tracking-widest uppercase" style={{ color: "rgba(163,170,196,0.6)" }}>{t("calendar.remind_label")}</span>
          <div className="flex gap-1.5 flex-wrap">
            {REMIND_OPTIONS.map((opt) => (
              <button key={opt.value} onClick={() => setRemindBefore(opt.value)}
                className="px-2.5 py-1 rounded-lg text-[11px] transition-all active:scale-95"
                style={remindBefore === opt.value ? { background: "linear-gradient(to right, #a7a5ff, #645efb)", color: "#fff" } : { background: "rgba(25,37,64,0.4)", color: "rgba(163,170,196,0.6)", border: "1px solid rgba(109,117,140,0.2)" }}>
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Participants */}
        {members.length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] tracking-widest uppercase flex items-center gap-1" style={{ color: "rgba(163,170,196,0.6)" }}><Users className="w-3 h-3" /> {t("project.participants_label")}</span>
              <button onClick={() => { if (allSelected) setSelectedParticipants(new Set()); else setSelectedParticipants(new Set(members.map(m => m.id))); }}
                className="text-[10px] px-2 py-0.5 rounded-lg transition-all active:scale-95"
                style={allSelected ? { background: "linear-gradient(to right, #a7a5ff, #645efb)", color: "#fff" } : { background: "rgba(25,37,64,0.4)", color: "rgba(163,170,196,0.6)", border: "1px solid rgba(109,117,140,0.2)" }}>
                {allSelected ? t("project.remove_all") : t("project.select_all")}
              </button>
            </div>
            <div className="flex gap-2 flex-wrap">
              {(membersExpanded ? members : members.slice(0, 6)).map((m) => (
                <button key={m.id}
                  onClick={() => setSelectedParticipants(prev => { const n = new Set(prev); if (n.has(m.id)) n.delete(m.id); else n.add(m.id); return n; })}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] transition-all active:scale-95"
                  style={selectedParticipants.has(m.id) ? { background: "linear-gradient(to right, #a7a5ff, #645efb)", color: "#fff" } : { background: "rgba(25,37,64,0.4)", color: "rgba(163,170,196,0.6)", border: "1px solid rgba(109,117,140,0.2)" }}>
                  <div className="w-4 h-4 rounded-full bg-gradient-primary flex items-center justify-center text-[7px] text-white">{getInitials(m.name)}</div>
                  {m.name.split(" ")[0]}
                </button>
              ))}
              {members.length > 6 && !membersExpanded && (
                <button onClick={() => setMembersExpanded(true)}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] active:scale-95"
                  style={{ background: "rgba(167,165,255,0.1)", color: "#a7a5ff", border: "1px solid rgba(167,165,255,0.2)" }}>
                  {`+${members.length - 6}`}
                </button>
              )}
              {members.length > 6 && membersExpanded && (
                <button onClick={() => setMembersExpanded(false)}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] active:scale-95"
                  style={{ color: "rgba(163,170,196,0.4)" }}>
                  {t("common.close")}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Actions */}
        <div className="flex gap-2 pt-2">
          <button onClick={handleSave} disabled={!title.trim() || saving}
            className="flex-1 rounded-xl py-3 text-sm font-medium active:scale-97 disabled:opacity-50"
            style={{ background: "linear-gradient(to right, #a7a5ff, #645efb)", color: "#fff" }}>
            {saving ? t("common.saving") : t("common.save")}
          </button>
          <button onClick={onDelete}
            className="px-4 py-3 rounded-xl text-sm active:scale-97"
            style={{ background: "rgba(25,37,64,0.4)", color: "rgba(255,110,132,0.7)", border: "1px solid rgba(255,110,132,0.2)" }}>
            {t("common.delete")}
          </button>
        </div>
      </div>
    </div>
  );
}

function QuickCreateForm({ date, startHour, endHour, projectId, allProjects, workspaceName, members: initialMembers, onClose, onCreated }: {
  date: Date; startHour: number; endHour: number; projectId: number;
  allProjects: ProjectData[]; workspaceName: string; members: MemberData[]; onClose: () => void; onCreated: () => void;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [selectedProjectId, setSelectedProjectId] = useState(projectId);
  const [isAllCompany, setIsAllCompany] = useState(!projectId || projectId === 0);
  const [members, setMembers] = useState<MemberData[]>(initialMembers);
  const [showProjectDD, setShowProjectDD] = useState(false);
  const [membersExpanded, setMembersExpanded] = useState(false);

  // Load members when project changes
  useEffect(() => {
    if (isAllCompany) {
      // Load members from all projects, deduplicate by id
      Promise.all(allProjects.map(p => fetchTeamMembers(p.id).catch(() => []))).then(results => {
        const map = new Map<number, MemberData>();
        results.flat().forEach(m => { if (!map.has(m.id)) map.set(m.id, m); });
        setMembers(Array.from(map.values()));
      });
      if (allProjects.length > 0) setSelectedProjectId(allProjects[0].id);
    } else if (selectedProjectId && selectedProjectId !== projectId) {
      fetchTeamMembers(selectedProjectId).then(setMembers).catch(() => {});
    }
    setSelectedParticipants(new Set());
  }, [selectedProjectId, isAllCompany]);
  const [remindBefore, setRemindBefore] = useState(30);
  const [selectedParticipants, setSelectedParticipants] = useState<Set<number>>(new Set());
  const [creating, setCreating] = useState(false);
  const [recurrenceType, setRecurrenceType] = useState<string>("none");
  const [recurrenceDays, setRecurrenceDays] = useState<number[]>([]);

  // Editable date/time
  const initStart = new Date(date);
  const startMinutes = Math.floor(startHour * 60);
  const roundedStart = Math.round(startMinutes / 30) * 30;
  initStart.setHours(Math.floor(roundedStart / 60), roundedStart % 60, 0, 0);
  const initEnd = new Date(initStart);
  const endMinutes = Math.floor(endHour * 60);
  const roundedEnd = Math.round(endMinutes / 30) * 30;
  initEnd.setHours(Math.floor(roundedEnd / 60), roundedEnd % 60, 0, 0);

  const [dateStr, setDateStr] = useState(`${initStart.getFullYear()}-${pad(initStart.getMonth() + 1)}-${pad(initStart.getDate())}`);
  const [startTime, setStartTime] = useState(`${pad(initStart.getHours())}:${pad(initStart.getMinutes())}`);
  const [endTime, setEndTime] = useState(`${pad(initEnd.getHours())}:${pad(initEnd.getMinutes())}`);

  const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
  const fromMin = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

  const handleStartTimeChange = (newStart: string) => {
    const oldStartMin = toMin(startTime);
    const oldEndMin = toMin(endTime);
    const newStartMin = toMin(newStart);
    const duration = oldEndMin - oldStartMin;

    setStartTime(newStart);

    if (newStartMin > oldStartMin && duration > 0) {
      // Moved forward — shift end by same amount
      setEndTime(fromMin(Math.min(newStartMin + duration, 23 * 60 + 59)));
    }
    // Moved backward — keep end as is (Google Calendar behavior)
    // But ensure end > start
    if (newStartMin >= toMin(endTime)) {
      setEndTime(fromMin(Math.min(newStartMin + 60, 23 * 60 + 59)));
    }
  };

  const allSelected = members.length > 0 && members.every(m => selectedParticipants.has(m.id));
  const toggleAll = () => {
    if (allSelected) {
      setSelectedParticipants(new Set());
    } else {
      setSelectedParticipants(new Set(members.map(m => m.id)));
    }
  };

  const handleCreate = async () => {
    if (!title.trim()) return;
    setCreating(true);
    try {
      let recurrence_rule: string | undefined;
      if (recurrenceType !== "none") {
        if (recurrenceType === "daily") {
          recurrence_rule = JSON.stringify({ type: "daily" });
        } else if (recurrenceType === "weekly") {
          const evDate = new Date(`${dateStr}T${startTime}:00`);
          const dayOfWeek = (evDate.getDay() + 6) % 7;
          recurrence_rule = JSON.stringify({ type: "weekly", days: [dayOfWeek], interval: 1 });
        } else if (recurrenceType === "monthly") {
          const evDate = new Date(`${dateStr}T${startTime}:00`);
          recurrence_rule = JSON.stringify({ type: "monthly", day: evDate.getDate() });
        } else if (recurrenceType === "custom" && recurrenceDays.length > 0) {
          recurrence_rule = JSON.stringify({ type: "weekly", days: [...recurrenceDays].sort(), interval: 1 });
        }
      }
      await createEvent({
        title: title.trim(),
        description: description.trim() || undefined,
        start_at: `${dateStr}T${startTime}:00`,
        end_at: `${dateStr}T${endTime}:00`,
        project_id: selectedProjectId,
        color: TYPE_COLORS.meeting,
        remind_before: remindBefore,
        participant_ids: Array.from(selectedParticipants),
        recurrence_rule,
      });
      onCreated();
      onClose();
    } catch {}
    setCreating(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
      <div className="fixed inset-0" style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(4px)" }} onClick={onClose} />
      <div className="relative p-5 w-full max-w-[400px] space-y-4 shadow-2xl" style={{ background: "rgba(9,19,40,0.6)", backdropFilter: "blur(24px)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: "2rem" }}>
        <div className="flex items-center justify-between">
          <h3 className="font-semibold" style={{ color: "#dee5ff", fontFamily: "'Manrope', sans-serif" }}>{t("calendar.new_event")}</h3>
          <button onClick={onClose} className="p-1" style={{ color: "rgba(163,170,196,0.6)" }}><X className="w-4 h-4" /></button>
        </div>

        <input value={title} onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") handleCreate(); }}
          placeholder={t("calendar.title_placeholder")}
          className="w-full rounded-xl px-3 py-2.5 text-sm outline-none" style={{ background: "rgba(0,0,0,0.3)", color: "#dee5ff", border: "none" }} autoFocus />

        {/* Project selector */}
        {allProjects.length > 1 && (
          <div className="relative">
            <button onClick={() => setShowProjectDD(!showProjectDD)}
              className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm transition-all"
              style={{ background: "rgba(0,0,0,0.2)", color: "#dee5ff", border: "1px solid rgba(255,255,255,0.06)" }}>
              <div className="flex items-center gap-2">
                <div className="w-2.5 h-2.5 rounded-full" style={{ background: isAllCompany ? "#a7a5ff" : (allProjects.find(p => p.id === selectedProjectId)?.color || "#a7a5ff") }} />
                <span className="text-xs">{isAllCompany ? `${workspaceName} ` : (allProjects.find(p => p.id === selectedProjectId)?.name || t("create_task.select_project"))}</span>
              </div>
              <svg className={`w-3.5 h-3.5 transition-transform ${showProjectDD ? "rotate-180" : ""}`} style={{ color: "rgba(163,170,196,0.4)" }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 9l6 6 6-6"/></svg>
            </button>
            {showProjectDD && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setShowProjectDD(false)} />
                <div className="absolute left-0 right-0 top-full mt-1 z-20 rounded-xl py-1 max-h-[150px] overflow-y-auto"
                  style={{ background: "rgba(15,25,48,0.97)", border: "1px solid rgba(255,255,255,0.1)", backdropFilter: "blur(20px)" }}>
                  <button onClick={() => { setIsAllCompany(true); setShowProjectDD(false); }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs transition-colors hover:bg-white/5"
                    style={{ color: isAllCompany ? "#a7a5ff" : "#dee5ff", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                    <div className="w-2 h-2 rounded-full" style={{ background: "#a7a5ff" }} />
                    <span className="font-medium">{workspaceName} </span>
                  </button>
                  {allProjects.map(p => (
                    <button key={p.id} onClick={() => { setSelectedProjectId(p.id); setIsAllCompany(false); setShowProjectDD(false); }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-xs transition-colors hover:bg-white/5"
                      style={{ color: !isAllCompany && selectedProjectId === p.id ? "#a7a5ff" : "#dee5ff" }}>
                      <div className="w-2 h-2 rounded-full" style={{ background: p.color || "#a7a5ff" }} />
                      <span className="truncate">{p.name}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        <textarea value={description} onChange={(e) => setDescription(e.target.value)}
          placeholder={t("task.description")}
          rows={2}
          className="w-full rounded-xl px-3 py-2 text-sm outline-none resize-none" style={{ background: "rgba(0,0,0,0.3)", color: "#dee5ff", border: "none" }} />

        {/* Editable date and time */}
        <div className="flex items-center gap-2">
          <input type="date" value={dateStr} onChange={(e) => setDateStr(e.target.value)}
            className="flex-1 rounded-lg px-2 py-1.5 text-sm outline-none" style={{ background: "rgba(0,0,0,0.3)", color: "#dee5ff", border: "none", colorScheme: "dark" }} />
          <input type="time" value={startTime} onChange={(e) => handleStartTimeChange(e.target.value)}
            className="w-24 rounded-lg px-2 py-1.5 text-sm outline-none text-center" style={{ background: "rgba(0,0,0,0.3)", color: "#dee5ff", border: "none", colorScheme: "dark" }} />
          <span style={{ color: "rgba(163,170,196,0.6)" }}>–</span>
          <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)}
            className="w-24 rounded-lg px-2 py-1.5 text-sm outline-none text-center" style={{ background: "rgba(0,0,0,0.3)", color: "#dee5ff", border: "none", colorScheme: "dark" }} />
        </div>

        <div>
          <span className="block mb-1.5 text-[10px] tracking-widest uppercase" style={{ color: "rgba(163,170,196,0.6)" }}>{t("calendar.remind_label")}</span>
          <div className="flex gap-1.5 flex-wrap">
            {REMIND_OPTIONS.map((opt) => (
              <button key={opt.value} onClick={() => setRemindBefore(opt.value)}
                className="px-2.5 py-1 rounded-lg text-[11px] transition-all active:scale-95"
                style={remindBefore === opt.value ? { background: "linear-gradient(to right, #a7a5ff, #645efb)", color: "#fff" } : { background: "rgba(25,37,64,0.4)", color: "rgba(163,170,196,0.6)", border: "1px solid rgba(109,117,140,0.2)" }}>
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Recurrence */}
        <div>
          <span className="block mb-1.5 text-[10px] tracking-widest uppercase" style={{ color: "rgba(163,170,196,0.6)" }}>{t("task_detail.recurrence")}</span>
          <div className="flex gap-1.5 flex-wrap">
            {([
              { id: "none", label: t("task_detail.no_repeat") },
              { id: "daily", label: t("task_detail.repeat_daily") },
              { id: "custom", label: t("task_detail.custom_days") },
              { id: "weekly", label: t("task_detail.repeat_weekly") },
              { id: "monthly", label: t("calendar.month") },
            ] as const).map((opt) => (
              <button key={opt.id}
                onClick={() => { setRecurrenceType(opt.id); if (opt.id !== "custom") setRecurrenceDays([]); }}
                className="px-2.5 py-1 rounded-lg text-[11px] transition-all active:scale-95"
                style={recurrenceType === opt.id
                  ? { background: "linear-gradient(to right, #a7a5ff, #645efb)", color: "#fff" }
                  : { background: "rgba(25,37,64,0.4)", color: "rgba(163,170,196,0.6)", border: "1px solid rgba(109,117,140,0.2)" }}>
                {opt.label}
              </button>
            ))}
          </div>
          {recurrenceType === "custom" && (
            <div className="flex gap-1.5 mt-2">
              {([t("calendar.mon"),t("calendar.tue"),t("calendar.wed"),t("calendar.thu"),t("calendar.fri"),t("calendar.sat"),t("calendar.sun")] as const).map((day, idx) => (
                <button key={idx}
                  onClick={() => setRecurrenceDays(prev => prev.includes(idx) ? prev.filter(d => d !== idx) : [...prev, idx])}
                  className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold transition-all active:scale-95"
                  style={recurrenceDays.includes(idx)
                    ? { background: "linear-gradient(135deg, #a7a5ff, #645efb)", color: "#fff", border: "2px solid #a7a5ff" }
                    : { background: "rgba(0,0,0,0.2)", color: "rgba(163,170,196,0.5)", border: "2px solid rgba(255,255,255,0.06)" }}>
                  {day}
                </button>
              ))}
            </div>
          )}
        </div>

        {members.length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] tracking-widest uppercase flex items-center gap-1" style={{ color: "rgba(163,170,196,0.6)" }}><Users className="w-3 h-3" /> {t("project.participants_label")}</span>
              <button onClick={toggleAll}
                className="text-[10px] px-2 py-0.5 rounded-lg transition-all active:scale-95"
                style={allSelected ? { background: "linear-gradient(to right, #a7a5ff, #645efb)", color: "#fff" } : { background: "rgba(25,37,64,0.4)", color: "rgba(163,170,196,0.6)", border: "1px solid rgba(109,117,140,0.2)" }}>
                {allSelected ? t("project.remove_all") : t("project.select_all")}
              </button>
            </div>
            <div className="flex gap-2 flex-wrap">
              {(membersExpanded ? members : members.slice(0, 6)).map((m) => (
                <button key={m.id}
                  onClick={() => setSelectedParticipants(prev => { const n = new Set(prev); if (n.has(m.id)) n.delete(m.id); else n.add(m.id); return n; })}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] transition-all active:scale-95"
                  style={selectedParticipants.has(m.id) ? { background: "linear-gradient(to right, #a7a5ff, #645efb)", color: "#fff" } : { background: "rgba(25,37,64,0.4)", color: "rgba(163,170,196,0.6)", border: "1px solid rgba(109,117,140,0.2)" }}>
                  <div className="w-4 h-4 rounded-full bg-gradient-primary flex items-center justify-center text-[7px] text-white">{getInitials(m.name)}</div>
                  {m.name.split(" ")[0]}
                </button>
              ))}
              {members.length > 6 && !membersExpanded && (
                <button onClick={() => setMembersExpanded(true)}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] active:scale-95"
                  style={{ background: "rgba(167,165,255,0.1)", color: "#a7a5ff", border: "1px solid rgba(167,165,255,0.2)" }}>
                  {`+${members.length - 6}`}
                </button>
              )}
              {members.length > 6 && membersExpanded && (
                <button onClick={() => setMembersExpanded(false)}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] active:scale-95"
                  style={{ color: "rgba(163,170,196,0.4)" }}>
                  {t("common.close")}
                </button>
              )}
            </div>
          </div>
        )}

        <button onClick={handleCreate} disabled={!title.trim() || creating}
          className="w-full rounded-xl py-3 text-sm font-medium active:scale-97 disabled:opacity-50"
          style={{ background: "linear-gradient(to right, #a7a5ff, #645efb)", color: "#fff" }}>
          {creating ? t("common.creating") : t("common.create")}
        </button>
      </div>
    </div>
  );
}

type ViewMode = "day" | "week" | "month" | "year";

function getViewLabels(): Record<ViewMode, string> { return { day: t("calendar.day_view"), week: t("calendar.week"), month: t("calendar.month"), year: t("calendar.year") }; }
const VIEW_ICON_COMPONENTS: Record<ViewMode, typeof Clock> = { day: Clock, week: CalendarDays, month: CalendarIcon, year: Grid3X3 };

function getMonthDays(year: number, month: number): (Date | null)[][] {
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
}



export function Calendar() {
  useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const { currentProject, projects, workspaces, currentWorkspace } = useProject();
  const [currentDate, setCurrentDate] = useState(new Date());
  // Navigate to date from sidebar mini calendar
  useEffect(() => {
    const navDate = (location.state as any)?.date;
    if (navDate) {
      setCurrentDate(new Date(navDate + "T12:00:00"));
      setViewMode("day");
      // Clear state to prevent re-triggering
      window.history.replaceState({}, "");
    }
  }, [location.state]);

  const [viewMode, setViewMode] = useState<ViewMode>("week");
  const [events, setEvents] = useState<EventData[]>([]);
  const [tasks, setTasks] = useState<TaskData[]>([]);
  const [members, setMembers] = useState<MemberData[]>([]);
  const [allProjects, setAllProjects] = useState<ProjectData[]>([]);
  const [calProjects, setCalProjects] = useState<CalendarProjectData[]>([]);
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);
  const [selectedMembers, setSelectedMembers] = useState<Set<number>>(new Set());
  const [showMemberPanel, setShowMemberPanel] = useState(false);
  const [projectsExpanded, setProjectsExpanded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [quickCreate, setQuickCreate] = useState<{ date: Date; startHour: number; endHour: number } | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<EventData | null>(null);
  const [selectedCalProject, setSelectedCalProject] = useState<CalendarProjectData | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  // Mini calendar state

  // Drag-to-create hint state
  const [showDragHint, setShowDragHint] = useState(true);

  const weekDays = useMemo(() => getWeekDays(currentDate), [currentDate.toDateString()]);
  const weekKey = `${weekDays[0].getFullYear()}-${weekDays[0].getMonth()}-${weekDays[0].getDate()}`;

  // Date range for data loading depends on view mode
  const dateRange = useMemo(() => {
    if (viewMode === "day") {
      const start = new Date(currentDate); start.setHours(0, 0, 0, 0);
      const end = new Date(currentDate); end.setDate(end.getDate() + 1); end.setHours(0, 0, 0, 0);
      return { start, end };
    } else if (viewMode === "year") {
      const start = new Date(currentDate.getFullYear(), 0, 1);
      const end = new Date(currentDate.getFullYear() + 1, 0, 1);
      return { start, end };
    } else if (viewMode === "month") {
      const start = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1);
      const end = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1);
      return { start, end };
    } else {
      const start = weekDays[0];
      const end = new Date(weekDays[6]); end.setDate(end.getDate() + 1);
      return { start, end };
    }
  }, [viewMode, currentDate.toDateString(), weekKey]);

  const loadData = useCallback(async () => {
    setLoading(true);
    if (isOnboardingActive()) {
      setEvents(getFakeEvents() as any[]);
      setTasks(getFakeTasks().filter((t: any) => t.deadline) as any[]);
      setCalProjects(getFakeCalendarProjects() as any[]);
      setLoading(false);
      return;
    }
    const start = toLocalISO(dateRange.start);
    const end = toLocalISO(dateRange.end);
    try {
      const startDate = dateRange.start.toISOString().split("T")[0];
      const endDate = dateRange.end.toISOString().split("T")[0];
      const pid = currentProject?.id;
      const [evts, tsks, cps] = await Promise.all([
        fetchEvents(pid, start, end),
        fetchTasks(pid),
        fetchCalendarProjects(pid || undefined, startDate, endDate),
      ]);
      // Filter by workspace projects when no specific project selected
      if (!pid && projects.length > 0) {
        const wsIds = new Set(projects.map(p => p.id));
        setEvents(evts.filter(e => wsIds.has(e.project_id)));
        setTasks(tsks.filter(t => t.deadline && t.project_id && wsIds.has(t.project_id)));
        setCalProjects(cps.filter(c => wsIds.has(c.project_id)));
      } else if (!pid && projects.length === 0) {
        setEvents([]);
        setTasks([]);
        setCalProjects([]);
      } else {
        setEvents(evts);
        setTasks(tsks.filter(t => t.deadline));
        setCalProjects(cps);
      }
    } catch {}
    setLoading(false);
  }, [currentProject?.id, dateRange.start.toISOString()]);

  useEffect(() => { loadData(); }, [loadData]);

  useEffect(() => {
    const pid = currentProject?.id;
    if (pid) {
      fetchTeamMembers(pid).then(setMembers).catch(() => {});
    }
    fetchProjects().then(setAllProjects).catch(() => {});
  }, [currentProject?.id]);

  // Load current user and initialize selectedMembers
  useEffect(() => {
    fetchMe().then(u => {
      setCurrentUserId(u.id);
      setSelectedMembers(new Set([u.id]));
    }).catch(() => {});
  }, []);

  const scrolledRef = useRef(false);

  useEffect(() => {
    if (!loading && gridRef.current && !scrolledRef.current) {
      gridRef.current.scrollTop = 7 * HOUR_HEIGHT;
      scrolledRef.current = true;
    }
  }, [loading]);

  // Auto-hide drag hint after 5 seconds
  useEffect(() => {
    if (showDragHint) {
      const timer = setTimeout(() => setShowDragHint(false), 5000);
      return () => clearTimeout(timer);
    }
  }, [showDragHint]);

  // Hide drag hint when user creates an event (they already know how)
  useEffect(() => {
    if (quickCreate) setShowDragHint(false);
  }, [quickCreate]);

  // Filter tasks/events by selected members
  const visibleTasks = useMemo(() => {
    if (selectedMembers.size === 0 || isOnboardingActive()) return tasks;
    return tasks.filter(t => t.assignee_id && selectedMembers.has(t.assignee_id));
  }, [tasks, selectedMembers]);

  const visibleEvents = useMemo(() => {
    if (selectedMembers.size === 0 || isOnboardingActive()) return events;
    return events.filter(ev => ev.participants.some(p => selectedMembers.has(p.id)));
  }, [events, selectedMembers]);

  const navigate_ = (dir: -1 | 1) => {
    const d = new Date(currentDate);
    if (viewMode === "day") d.setDate(d.getDate() + dir);
    else if (viewMode === "week") d.setDate(d.getDate() + dir * 7);
    else if (viewMode === "month") d.setMonth(d.getMonth() + dir);
    else d.setFullYear(d.getFullYear() + dir);
    setCurrentDate(d);
  };
  const goToday = () => setCurrentDate(new Date());

  const headerTitle = useMemo(() => {
    if (viewMode === "day") {
      return currentDate.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
    } else if (viewMode === "year") {
      return `${currentDate.getFullYear()}`;
    } else if (viewMode === "month") {
      const m = ["",t("calendar.month_short_1"),t("calendar.month_short_2"),t("calendar.month_short_3"),t("calendar.month_short_4"),t("calendar.month_short_5"),t("calendar.month_short_6"),t("calendar.month_short_7"),t("calendar.month_short_8"),t("calendar.month_short_9"),t("calendar.month_short_10"),t("calendar.month_short_11"),t("calendar.month_short_12")][currentDate.getMonth() + 1];
      return `${m.charAt(0).toUpperCase() + m.slice(1)} ${currentDate.getFullYear()}`;
    }
    return formatWeekRange(weekDays);
  }, [viewMode, currentDate.toDateString(), weekDays]);

  // Drag selection state
  const [dragState, setDragState] = useState<{ dayIndex: number; startY: number; currentY: number } | null>(null);
  const isDragging = useRef(false);

  const getHourFromY = (y: number, roundToHour = false) => {
    const rawMinutes = (y / HOUR_HEIGHT) * 60;
    if (roundToHour) return Math.round(rawMinutes / 60);
    return Math.round(rawMinutes / 30) * 30 / 60;
  };

  const handleMouseDown = (dayIndex: number, e: React.MouseEvent) => {
    // Allow with any project
    const rect = e.currentTarget.getBoundingClientRect();
    const y = e.clientY - rect.top;
    isDragging.current = false;
    setDragState({ dayIndex, startY: y, currentY: y });

    const handleMove = (me: MouseEvent) => {
      isDragging.current = true;
      const newY = me.clientY - rect.top;
      setDragState(prev => prev ? { ...prev, currentY: Math.max(0, Math.min(newY, 24 * HOUR_HEIGHT)) } : null);
    };

    const handleUp = () => {
      document.removeEventListener("mousemove", handleMove);
      document.removeEventListener("mouseup", handleUp);

      setDragState(prev => {
        if (!prev) return null;
        if (isDragging.current) {
          // Drag: 15-min precision
          const startHour = getHourFromY(Math.min(prev.startY, prev.currentY));
          const endHour = getHourFromY(Math.max(prev.startY, prev.currentY));
          setQuickCreate({ date: weekDays[prev.dayIndex], startHour, endHour: Math.max(endHour, startHour + 0.5) });
        } else {
          // Click: round to full hour
          const startHour = getHourFromY(prev.startY, true);
          setQuickCreate({ date: weekDays[prev.dayIndex], startHour, endHour: startHour + 1 });
        }
        return null;
      });
    };

    document.addEventListener("mousemove", handleMove);
    document.addEventListener("mouseup", handleUp);
  };

  // Mobile touch: tap = 1h event, long press = start drag selection, swipe = scroll
  const touchRef = useRef<{
    dayIdx: number;
    startY: number;
    startClientY: number;
    rect: DOMRect;
    moved: boolean;
    longPressed: boolean;
    timer: ReturnType<typeof setTimeout> | null;
  } | null>(null);

  const handleTouchStartGrid = (dayIndex: number, e: React.TouchEvent) => {
    // Allow with any project
    const rect = e.currentTarget.getBoundingClientRect();
    const y = e.touches[0].clientY - rect.top;
    const clientY = e.touches[0].clientY;

    const ref = {
      dayIdx: dayIndex,
      startY: y,
      startClientY: clientY,
      rect,
      moved: false,
      longPressed: false,
      timer: setTimeout(() => {
        // Long press activated — start selection mode
        ref.longPressed = true;
        window.Telegram?.WebApp?.HapticFeedback?.impactOccurred("medium");
        setDragState({ dayIndex, startY: y, currentY: y });
      }, 400) as ReturnType<typeof setTimeout>,
    };
    touchRef.current = ref;
  };

  const handleTouchMoveGrid = (e: React.TouchEvent) => {
    if (!touchRef.current) return;

    const dy = Math.abs(e.touches[0].clientY - touchRef.current.startClientY);

    if (!touchRef.current.longPressed) {
      // Not yet long-pressed — if moved, cancel long press (it's a scroll)
      if (dy > 5) {
        touchRef.current.moved = true;
        if (touchRef.current.timer) {
          clearTimeout(touchRef.current.timer);
          touchRef.current.timer = null;
        }
      }
    } else {
      // Long press active — update drag selection
      e.preventDefault(); // prevent scroll while dragging
      const rect = touchRef.current.rect;
      const y = e.touches[0].clientY - rect.top;
      setDragState(prev => prev ? { ...prev, currentY: Math.max(0, Math.min(y, 24 * HOUR_HEIGHT)) } : null);
    }
  };

  const handleTouchEndGrid = () => {
    if (!touchRef.current) return;
    const ref = touchRef.current;

    // Clear timer
    if (ref.timer) { clearTimeout(ref.timer); ref.timer = null; }

    if (ref.longPressed) {
      // End drag selection
      setDragState(prev => {
        if (!prev) return null;
        const startHour = getHourFromY(Math.min(prev.startY, prev.currentY));
        const endHour = getHourFromY(Math.max(prev.startY, prev.currentY));
        setQuickCreate({ date: weekDays[prev.dayIndex], startHour, endHour: Math.max(endHour, startHour + 0.5) });
        return null;
      });
    } else if (!ref.moved) {
      // Quick tap — create 1h event, round to full hour
      const startHour = getHourFromY(ref.startY, true);
      setQuickCreate({ date: weekDays[ref.dayIdx], startHour, endHour: startHour + 1 });
    }
    // else: was a scroll, do nothing

    touchRef.current = null;
  };

  const handleDeleteEvent = async (eventId: number) => {
    setEvents(prev => prev.filter(e => e.id !== eventId));
    setSelectedEvent(null);
    try { await deleteEvent(eventId); } catch { loadData(); }
  };

  const isToday = (date: Date) => date.toDateString() === new Date().toDateString();
  const now = new Date();
  const nowTop = ((now.getHours() * 60 + now.getMinutes()) / 60) * HOUR_HEIGHT;

  return (
    <div data-tour="page-content" className="h-full flex flex-col">
      <div className="flex-shrink-0 pt-3 pb-2">
        {/* Single header row */}
        <div className="flex items-center gap-2 mb-2 px-4 lg:px-6 overflow-x-auto" style={{ WebkitOverflowScrolling: "touch", scrollbarWidth: "none" }}>
          {/* Left: navigation */}
          <div className="flex items-center gap-0.5">
            <button onClick={() => navigate_(-1)} className="p-1 rounded-lg active:scale-95 transition-all hover:bg-white/5" style={{ color: "rgba(163,170,196,0.5)" }}><ChevronLeft className="w-4 h-4" /></button>
            <button onClick={() => navigate_(1)} className="p-1 rounded-lg active:scale-95 transition-all hover:bg-white/5" style={{ color: "rgba(163,170,196,0.5)" }}><ChevronRight className="w-4 h-4" /></button>
          </div>
          <h2 className="text-sm font-bold whitespace-nowrap flex-shrink-0" style={{ fontFamily: "'Manrope', sans-serif", color: "#dee5ff" }}>{headerTitle}</h2>
          <button onClick={goToday} className="px-2.5 py-1 text-[11px] font-medium rounded-md active:scale-95"
            style={{ background: "rgba(167,165,255,0.1)", color: "#a7a5ff", border: "1px solid rgba(167,165,255,0.2)" }}>{t("calendar.today")}</button>
          
          {/* Spacer */}
          <div className="flex-1" />

          {/* Right: view switcher + team */}
          <div className="flex items-center gap-1.5">
            <div className="flex" style={{ background: "rgba(20,31,56,0.5)", borderRadius: "8px", padding: "2px" }}>
              {(["day", "week", "month", "year"] as ViewMode[]).map(v => (
                <button key={v} onClick={() => setViewMode(v)}
                  className="px-2.5 py-1 rounded-md text-[11px] font-medium transition-all active:scale-95"
                  style={viewMode === v
                    ? { background: "linear-gradient(135deg, #a7a5ff, #645efb)", color: "#fff" }
                    : { color: "rgba(163,170,196,0.5)" }}>
                  {getViewLabels()[v]}
                </button>
              ))}
            </div>

            {/* Team filter */}
            <div className="relative">
              <button onClick={() => setShowMemberPanel(!showMemberPanel)}
                className="p-1.5 rounded-lg text-[11px] font-medium transition-all active:scale-95 flex items-center gap-1"
                style={{ color: selectedMembers.size > 0 && selectedMembers.size < members.length ? "#a7a5ff" : "rgba(163,170,196,0.5)" }}>
                <Users className="w-4 h-4" />
              </button>
              {showMemberPanel && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setShowMemberPanel(false)} />
                  <div className="absolute right-0 top-full mt-1 z-40 w-56 rounded-xl py-2 px-2 shadow-2xl"
                    style={{ background: "rgba(15,25,48,0.97)", border: "1px solid rgba(255,255,255,0.1)", backdropFilter: "blur(20px)" }}>
                    <div className="flex items-center justify-between px-2 mb-2">
                      <span className="text-[10px] font-bold uppercase tracking-widest" style={{ color: "rgba(163,170,196,0.5)" }}>{t("project.participants_label")}</span>
                      <button onClick={() => {
                        const allSelected = members.every(m => selectedMembers.has(m.id));
                        setSelectedMembers(allSelected ? (currentUserId ? new Set([currentUserId]) : new Set()) : new Set(members.map(m => m.id)));
                      }}
                        className="text-[10px] px-2 py-0.5 rounded-lg"
                        style={members.every(m => selectedMembers.has(m.id))
                          ? { background: "linear-gradient(to right, #a7a5ff, #645efb)", color: "#fff" }
                          : { background: "rgba(25,37,64,0.4)", color: "rgba(163,170,196,0.6)" }}>
                        {members.every(m => selectedMembers.has(m.id)) ? t("common.all") : t("project.select_all")}
                      </button>
                    </div>
                    {members.map(m => (
                      <button key={m.id} onClick={() => setSelectedMembers(prev => { const n = new Set(prev); if (n.has(m.id)) n.delete(m.id); else n.add(m.id); return n; })}
                        className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg mb-0.5 transition-all"
                        style={selectedMembers.has(m.id) ? { background: "rgba(167,165,255,0.1)" } : {}}>
                        <div className="w-6 h-6 rounded-full overflow-hidden flex items-center justify-center text-[8px] font-bold flex-shrink-0"
                          style={{ background: "rgba(167,165,255,0.3)", color: "#dee5ff" }}>
                          {(m as any).avatar_url ? <img src={(m as any).avatar_url} className="w-full h-full object-cover" /> : getInitials(m.name)}
                        </div>
                        <span className="text-[11px] truncate flex-1 text-left" style={{ color: selectedMembers.has(m.id) ? "#dee5ff" : "rgba(163,170,196,0.5)" }}>
                          {m.name.split(" ")[0]}
                        </span>
                        {selectedMembers.has(m.id) && <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: "#a7a5ff" }} />}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Day headers — only for week and day views */}
        {viewMode === "week" && (
          <>
          <div className="grid grid-cols-[50px_repeat(7,1fr)] gap-0">
            <div />
            {weekDays.map((day, i) => {
              const todayDay = isToday(day);
              return (
                <div key={i} className="text-center py-1.5 cursor-pointer rounded-lg overflow-hidden flex flex-col items-center justify-center"
                  style={todayDay ? { background: "linear-gradient(135deg, #a7a5ff, #645efb)" } : {}}
                  onClick={() => { setCurrentDate(day); setViewMode("day"); }}>
                  <div className="text-[10px] tracking-wider uppercase font-medium" style={{ color: todayDay ? "#fff" : "rgba(163,170,196,0.5)" }}>{[t("calendar.mon"),t("calendar.tue"),t("calendar.wed"),t("calendar.thu"),t("calendar.fri"),t("calendar.sat"),t("calendar.sun")][i]}</div>
                  <div className="text-sm font-bold" style={{ color: todayDay ? "#fff" : "#dee5ff" }}>{day.getDate()}</div>
                </div>
              );
            })}
          </div>
          {/* All-day project bars — compact with limit */}
          {calProjects.length > 0 && (() => {
            const MAX_VISIBLE = 2;
            const visibleProjects = projectsExpanded ? calProjects : calProjects.slice(0, MAX_VISIBLE);
            const hiddenCount = calProjects.length - MAX_VISIBLE;

            const renderBar = (cp: typeof calProjects[0]) => {
              const cpStart = new Date(cp.start_date + "T00:00:00");
              const cpEnd = new Date(cp.end_date + "T23:59:59");
              const weekStart = weekDays[0];
              const weekEnd = new Date(weekDays[6]); weekEnd.setHours(23, 59, 59);
              const visStart = cpStart < weekStart ? 0 : Math.max(0, Math.floor((cpStart.getTime() - weekStart.getTime()) / 86400000));
              const visEnd = cpEnd > weekEnd ? 6 : Math.min(6, Math.floor((cpEnd.getTime() - weekStart.getTime()) / 86400000));
              if (visStart > 6 || visEnd < 0) return null;
              const pct = cp.subtask_total > 0 ? Math.round((cp.subtask_done / cp.subtask_total) * 100) : 0;
              const projColor = cp.status === "done" ? TYPE_COLORS.done : (cpEnd < new Date() && cp.status !== "done") ? TYPE_COLORS.overdue : TYPE_COLORS.project;
              return (
                <div key={cp.id} className="grid grid-cols-[50px_repeat(7,1fr)] gap-0 mb-px">
                  <div />
                  {weekDays.map((_, i) => {
                    if (i < visStart || i > visEnd) return <div key={i} />;
                    const isFirst = i === visStart;
                    const isLast = i === visEnd;
                    return (
                      <div key={i} className="cursor-pointer hover:brightness-110 transition-all"
                        onClick={() => setSelectedCalProject(cp)}
                        style={{
                          background: projColor, height: 18,
                          borderRadius: isFirst && isLast ? "4px" : isFirst ? "4px 0 0 4px" : isLast ? "0 4px 4px 0" : "0",
                          display: "flex", alignItems: "center", paddingLeft: isFirst ? 6 : 0, gap: 4,
                        }}>
                        {isFirst && (
                          <>
                            <span className="text-[9px] font-semibold truncate" style={{ color: "#fff" }}>{cp.title}</span>
                            <span className="text-[8px] font-medium flex-shrink-0 mr-1" style={{ color: "rgba(255,255,255,0.7)" }}>{pct}%</span>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            };

            return (
              <div className="mt-1">
                {visibleProjects.map(renderBar)}
                {hiddenCount > 0 && !projectsExpanded && (
                  <button onClick={() => setProjectsExpanded(true)}
                    className="grid grid-cols-[50px_repeat(7,1fr)] gap-0 w-full">
                    <div />
                    <div className="col-span-7 text-[10px] font-medium py-0.5 px-2 text-left active:scale-[0.99]"
                      style={{ color: "rgba(245,158,11,0.7)" }}>
                      {`+${hiddenCount}`}
                    </div>
                  </button>
                )}
                {projectsExpanded && hiddenCount > 0 && (
                  <button onClick={() => setProjectsExpanded(false)}
                    className="grid grid-cols-[50px_repeat(7,1fr)] gap-0 w-full">
                    <div />
                    <div className="col-span-7 text-[10px] font-medium py-0.5 px-2 text-left active:scale-[0.99]"
                      style={{ color: "rgba(163,170,196,0.4)" }}>
                      {t("common.close")}
                    </div>
                  </button>
                )}
              </div>
            );
          })()}
          </>
        )}
        {viewMode === "day" && (() => {
          const isTodayFlag = isToday(currentDate);
          const DAYS_FULL = [t("calendar.day_full_0"),t("calendar.day_full_1"),t("calendar.day_full_2"),t("calendar.day_full_3"),t("calendar.day_full_4"),t("calendar.day_full_5"),t("calendar.day_full_6")];
          const dayName = DAYS_FULL[currentDate.getDay()];
          const monthName = ["",t("calendar.month_short_1"),t("calendar.month_short_2"),t("calendar.month_short_3"),t("calendar.month_short_4"),t("calendar.month_short_5"),t("calendar.month_short_6"),t("calendar.month_short_7"),t("calendar.month_short_8"),t("calendar.month_short_9"),t("calendar.month_short_10"),t("calendar.month_short_11"),t("calendar.month_short_12")][currentDate.getMonth() + 1];
          return (
            <div
              className="flex flex-col items-center justify-center py-4"
              style={isTodayFlag ? { background: "linear-gradient(135deg, #a7a5ff, #645efb)" } : { background: "rgba(20,31,56,0.5)" }}
            >
              <span className="text-sm" style={{ color: isTodayFlag ? "rgba(255,255,255,0.8)" : "rgba(163,170,196,0.5)" }}>{dayName}</span>
              <span className="text-4xl font-bold leading-tight" style={{ fontFamily: "'Manrope', sans-serif", color: isTodayFlag ? "#fff" : "#dee5ff" }}>{currentDate.getDate()}</span>
              <span className="text-xs" style={{ color: isTodayFlag ? "rgba(255,255,255,0.6)" : "rgba(163,170,196,0.4)" }}>{monthName} {currentDate.getFullYear()}</span>
            </div>
          );
        })()}
        {viewMode === "month" && (
          <div className="grid grid-cols-7 gap-0 mb-1">
            {[t("calendar.mon"), t("calendar.tue"), t("calendar.wed"), t("calendar.thu"), t("calendar.fri"), t("calendar.sat"), t("calendar.sun")].map(d => (
              <div key={d} className="text-center text-[10px] text-muted-foreground py-1">{d}</div>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-1 min-h-0">
      <div ref={gridRef} className="flex-1 overflow-y-auto overflow-x-hidden" style={{ WebkitOverflowScrolling: "touch" }}>
        {loading ? (
          <div className="flex items-center justify-center py-20"><Loader2 className="w-8 h-8 text-primary animate-spin" /></div>

        ) : viewMode === "year" ? (
          /* ===== YEAR VIEW ===== */
          <div className="px-4 lg:px-6 pb-4 grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3" style={{ minHeight: "calc(100vh - 140px)" }}>
            {Array.from({ length: 12 }, (_, mi) => {
              const monthNum = mi + 1;
              const monthName = ["",t("calendar.month_short_1"),t("calendar.month_short_2"),t("calendar.month_short_3"),t("calendar.month_short_4"),t("calendar.month_short_5"),t("calendar.month_short_6"),t("calendar.month_short_7"),t("calendar.month_short_8"),t("calendar.month_short_9"),t("calendar.month_short_10"),t("calendar.month_short_11"),t("calendar.month_short_12")][monthNum];
              const weeks = getMonthDays(currentDate.getFullYear(), monthNum);
              const monthEvents = visibleEvents.filter(ev => new Date(ev.start_at).getMonth() === mi);
              const monthTasks = visibleTasks.filter(t => t.deadline && new Date(t.deadline).getMonth() === mi);
              const isCurrentMonth = mi === new Date().getMonth() && currentDate.getFullYear() === new Date().getFullYear();

              return (
                <div key={mi} className={`glass-card rounded-xl p-5 cursor-pointer hover:bg-secondary/30 transition-colors active:scale-[0.98] flex flex-col ${isCurrentMonth ? "ring-1 ring-primary/50" : ""}`}
                  onClick={() => { setCurrentDate(new Date(currentDate.getFullYear(), mi, 1)); setViewMode("month"); }}>
                  <div className="flex items-center justify-between mb-3">
                    <h3 className={`text-base font-semibold capitalize ${isCurrentMonth ? "text-primary" : ""}`}>{monthName}</h3>
                    <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                      {monthEvents.length > 0 && <span className="text-primary">{monthEvents.length}</span>}
                      {monthTasks.length > 0 && <span>{monthTasks.length}</span>}
                    </div>
                  </div>
                  <div className="grid grid-cols-7 gap-0 flex-1">
                    {[t("calendar.mon"), t("calendar.tue"), t("calendar.wed"), t("calendar.thu"), t("calendar.fri"), t("calendar.sat"), t("calendar.sun")].map(d => (
                      <div key={d} className="text-center text-xs text-muted-foreground/50 pb-2">{d}</div>
                    ))}
                    {weeks.flat().map((day, i) => {
                      if (!day) return <div key={i} className="text-center text-sm py-2" />;
                      const dayEvents = monthEvents.filter(ev => new Date(ev.start_at).getDate() === day.getDate());
                      const today = isToday(day);
                      return (
                        <div key={i} className={`text-center text-sm py-2 relative ${today ? "text-primary font-bold" : dayEvents.length > 0 ? "text-foreground font-medium" : "text-muted-foreground/30"}`}>
                          {today ? (
                            <span className="w-8 h-8 rounded-full bg-primary text-white inline-flex items-center justify-center text-sm">{day.getDate()}</span>
                          ) : day.getDate()}
                          {dayEvents.length > 0 && (
                            <div className="flex justify-center gap-0.5 mt-1">
                              {dayEvents.slice(0, 3).map((ev, ei) => (
                                <div key={ei} className="w-1.5 h-1.5 rounded-full" style={{ background: ev.color || "rgba(167,165,255,0.7)" }} />
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

        ) : viewMode === "month" ? (
          /* ===== MONTH VIEW ===== */
          <div className="px-4 lg:px-6 pb-4 h-full">
            {getMonthDays(currentDate.getFullYear(), currentDate.getMonth() + 1).map((week, wi, arr) => (
              <div key={wi} className="grid grid-cols-7 gap-0" style={{ minHeight: `calc((100vh - 180px) / ${arr.length})` }}>
                {week.map((day, di) => {
                  if (!day) return <div key={di} className="border-t border-border/20 border-l first:border-l-0 p-1.5" />;
                  const dayStr = day.toDateString();
                  const dayEvents = visibleEvents.filter(ev => new Date(ev.start_at).toDateString() === dayStr);
                  const dayTasks = visibleTasks.filter(t => t.deadline && new Date(t.deadline).toDateString() === dayStr);
                  const today = isToday(day);
                  const maxShow = 4;

                  return (
                    <div key={di}
                      className={`border-t border-border/20 border-l first:border-l-0 p-1.5 cursor-pointer hover:bg-secondary/30 transition-colors ${today ? "bg-primary/5" : ""}`}
                      onClick={() => { setCurrentDate(day); setViewMode("day"); }}
                    >
                      <div className={`text-sm font-semibold mb-1.5 ${today ? "w-7 h-7 rounded-full flex items-center justify-center" : ""}`}
                        style={today ? { background: "linear-gradient(135deg, #a7a5ff, #645efb)", color: "#fff" } : { color: "#dee5ff" }}>
                        {day.getDate()}
                      </div>
                      {dayEvents.slice(0, maxShow).map(ev => {
                        const s = new Date(ev.start_at);
                        return (
                          <div key={ev.id} className="text-[10px] px-1.5 py-0.5 rounded mb-0.5 truncate text-white flex items-center gap-1" style={{ background: ev.color || "rgba(167,165,255,0.7)" }}
                            onClick={(e) => { e.stopPropagation(); setSelectedEvent(ev); }}>
                            <span className="text-[8px] opacity-70">{pad(s.getHours())}:{pad(s.getMinutes())}</span>
                            <span className="truncate">{ev.title}</span>
                          </div>
                        );
                      })}
                      {dayTasks.slice(0, Math.max(0, maxShow - dayEvents.length)).map(t => (
                        <div key={`t${t.id}`} className="text-[10px] px-1.5 py-0.5 rounded mb-0.5 truncate text-white flex items-center gap-1" style={{ background: getTaskColor(t) }}>
                          <span className="flex-shrink-0">{getStatusBadge(t.status)}</span> {t.title}
                        </div>
                      ))}
                      {(dayEvents.length + dayTasks.length) > maxShow && (
                        <div className="text-[9px] text-primary px-1 mt-0.5">{`+${dayEvents.length + dayTasks.length - maxShow}`}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>

        ) : viewMode === "day" ? (
          /* ===== DAY VIEW ===== */
          <div className="grid grid-cols-[50px_1fr] gap-0 relative" style={{ height: 24 * HOUR_HEIGHT }}>
            {/* Drag-to-create hint */}
            {showDragHint && (
              <div className="absolute top-2 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-xl text-[11px] animate-pulse cursor-pointer"
                style={{ background: "rgba(167,165,255,0.15)", color: "#a7a5ff", border: "1px solid rgba(167,165,255,0.2)", backdropFilter: "blur(8px)" }}
                onClick={() => setShowDragHint(false)}>
                
              </div>
            )}
            <div className="relative">
              {HOURS.map((h) => (
                <div key={h} className="absolute w-full text-right pr-2 text-[10px]" style={{ top: h * HOUR_HEIGHT - 6, color: "rgba(163,170,196,0.3)" }}>
                  {h > 0 ? `${h}:00` : ""}
                </div>
              ))}
            </div>
            <div className={`relative border-l border-border ${isToday(currentDate) ? "bg-primary/5" : ""}`}
              onMouseDown={(e) => {
                // Allow with any project
                const rect = e.currentTarget.getBoundingClientRect();
                const y = e.clientY - rect.top;
                isDragging.current = false;
                setDragState({ dayIndex: 0, startY: y, currentY: y });
                const handleMove = (me: MouseEvent) => {
                  isDragging.current = true;
                  setDragState(prev => prev ? { ...prev, currentY: Math.max(0, Math.min(me.clientY - rect.top, 24 * HOUR_HEIGHT)) } : null);
                };
                const handleUp = () => {
                  document.removeEventListener("mousemove", handleMove);
                  document.removeEventListener("mouseup", handleUp);
                  setDragState(prev => {
                    if (!prev) return null;
                    if (isDragging.current) {
                      const sh = getHourFromY(Math.min(prev.startY, prev.currentY));
                      const eh = getHourFromY(Math.max(prev.startY, prev.currentY));
                      setQuickCreate({ date: currentDate, startHour: sh, endHour: Math.max(eh, sh + 0.25) });
                    } else {
                      setQuickCreate({ date: currentDate, startHour: getHourFromY(prev.startY, true), endHour: getHourFromY(prev.startY, true) + 1 });
                    }
                    return null;
                  });
                };
                document.addEventListener("mousemove", handleMove);
                document.addEventListener("mouseup", handleUp);
              }}
              onTouchStart={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const y = e.touches[0].clientY - rect.top;
                touchRef.current = { dayIdx: 0, startY: y, startClientY: e.touches[0].clientY, rect, moved: false, longPressed: false, timer: setTimeout(() => { if (touchRef.current) { touchRef.current.longPressed = true; window.Telegram?.WebApp?.HapticFeedback?.impactOccurred("medium"); setDragState({ dayIndex: 0, startY: y, currentY: y }); } }, 400) as any };
              }}
              onTouchMove={(e) => { handleTouchMoveGrid(e); }}
              onTouchEnd={() => {
                if (!touchRef.current) return;
                const ref = touchRef.current;
                if (ref.timer) clearTimeout(ref.timer);
                if (ref.longPressed) {
                  setDragState(prev => { if (!prev) return null; const sh = getHourFromY(Math.min(prev.startY, prev.currentY)); const eh = getHourFromY(Math.max(prev.startY, prev.currentY)); setQuickCreate({ date: currentDate, startHour: sh, endHour: Math.max(eh, sh + 0.25) }); return null; });
                } else if (!ref.moved) {
                  setQuickCreate({ date: currentDate, startHour: getHourFromY(ref.startY, true), endHour: getHourFromY(ref.startY, true) + 1 });
                }
                touchRef.current = null;
              }}
              style={{ cursor: "crosshair" }}
            >
              {dragState && dragState.dayIndex === 0 && (
                <div className="absolute left-1 right-1 rounded-lg z-30 pointer-events-none" style={{ top: Math.min(dragState.startY, dragState.currentY), height: Math.abs(dragState.currentY - dragState.startY) || HOUR_HEIGHT, background: "rgba(99,102,241,0.3)", border: "2px solid rgba(99,102,241,0.6)" }} />
              )}
              {HOURS.map(h => <div key={h} className="absolute w-full border-t" style={{ top: h * HOUR_HEIGHT, borderColor: "rgba(255,255,255,0.03)" }} />)}
              {isToday(currentDate) && (
                <div className="absolute left-0 right-0 z-20" style={{ top: nowTop }}>
                  <div className="w-2 h-2 rounded-full absolute -left-1 -top-1" style={{ background: "#a7a5ff", boxShadow: "0 0 8px rgba(167,165,255,0.5)" }} /><div className="h-[2px]" style={{ background: "#a7a5ff" }} />
                </div>
              )}
              {visibleEvents.filter(ev => new Date(ev.start_at).toDateString() === currentDate.toDateString()).map(ev => (
                <EventBlock key={ev.id} event={ev} onClick={() => setSelectedEvent(ev)} />
              ))}
              {(() => {
                const dayTasksFiltered = visibleTasks.filter(t => t.deadline && new Date(t.deadline).toDateString() === currentDate.toDateString());
                return dayTasksFiltered.map((t, tIdx) => {
                  const taskColor = getTaskColor(t);
                  const dlDate = new Date(t.deadline!);
                  const topPos = ((dlDate.getHours() * 60 + dlDate.getMinutes()) / 60) * HOUR_HEIGHT;
                  const sameTimeCount = dayTasksFiltered.filter(other => {
                    const otherDate = new Date(other.deadline!);
                    return Math.abs(dlDate.getTime() - otherDate.getTime()) < 3600000;
                  }).length;
                  const sameTimeIdx = dayTasksFiltered.filter(other => {
                    const otherDate = new Date(other.deadline!);
                    return Math.abs(dlDate.getTime() - otherDate.getTime()) < 3600000 && other.id < t.id;
                  }).length;
                  const offsetTop = sameTimeCount > 1 ? sameTimeIdx * (Math.max(HOUR_HEIGHT * 0.75, 28) + 2) : 0;
                  return (
                    <div key={`t${t.id}`} onClick={(e) => { e.stopPropagation(); navigate(`/task/${t.id}`); }}
                      className="absolute left-1 right-1 rounded-lg px-2 py-1 cursor-pointer overflow-hidden transition-all hover:brightness-110 active:scale-[0.98] select-none"
                      style={{ top: topPos + offsetTop, height: Math.max(HOUR_HEIGHT * 0.75, 28), background: taskColor.replace("0.7)", "0.35)"), borderLeft: `5px solid ${taskColor}`, zIndex: 5 + tIdx }}>
                      <div className="flex items-center gap-1">
                        <span className="text-[6px] font-bold uppercase px-1 py-px rounded flex-shrink-0" style={{ background: taskColor, color: "#fff" }}>{getStatusBadge(t.status)}</span>
                        <p className="text-[10px] font-medium truncate leading-tight" style={{ color: "#dee5ff" }}>{t.title}</p>
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          </div>

        ) : (
          <>
          {/* ===== WEEK VIEW ===== */}
          <div className="grid grid-cols-[50px_repeat(7,1fr)] gap-0 relative" style={{ height: 24 * HOUR_HEIGHT }}>
            {/* Drag-to-create hint */}
            {showDragHint && (
              <div className="absolute top-2 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-xl text-[11px] animate-pulse cursor-pointer"
                style={{ background: "rgba(167,165,255,0.15)", color: "#a7a5ff", border: "1px solid rgba(167,165,255,0.2)", backdropFilter: "blur(8px)" }}
                onClick={() => setShowDragHint(false)}>
                
              </div>
            )}
            <div className="relative">
              {HOURS.map((h) => (
                <div key={h} className="absolute w-full text-right pr-2 text-[10px]" style={{ top: h * HOUR_HEIGHT - 6, color: "rgba(163,170,196,0.3)" }}>
                  {h > 0 ? `${h}:00` : ""}
                </div>
              ))}
            </div>

            {weekDays.map((day, dayIdx) => {
              const dayStr = day.toDateString();
              const dayEvents = visibleEvents.filter(ev => new Date(ev.start_at).toDateString() === dayStr);
              const dayTasks = visibleTasks.filter(t => t.deadline && new Date(t.deadline).toDateString() === dayStr);

              return (
                <div key={dayIdx}
                  className={`relative border-l border-border ${isToday(day) ? "bg-primary/5" : ""}`}
                  onMouseDown={(e) => handleMouseDown(dayIdx, e)}
                  onTouchStart={(e) => handleTouchStartGrid(dayIdx, e)}
                  onTouchMove={handleTouchMoveGrid}
                  onTouchEnd={handleTouchEndGrid}
                  style={{ cursor: "crosshair" }}
                >
                  {/* Drag selection highlight */}
                  {dragState && dragState.dayIndex === dayIdx && (
                    <div className="absolute left-1 right-1 rounded-lg z-30 pointer-events-none"
                      style={{
                        top: Math.min(dragState.startY, dragState.currentY),
                        height: Math.abs(dragState.currentY - dragState.startY) || HOUR_HEIGHT,
                        background: "rgba(99, 102, 241, 0.3)",
                        border: "2px solid rgba(99, 102, 241, 0.6)",
                      }}
                    />
                  )}
                  {HOURS.map((h) => (
                    <div key={h} className="absolute w-full border-t" style={{ top: h * HOUR_HEIGHT, borderColor: "rgba(255,255,255,0.03)" }} />
                  ))}

                  {isToday(day) && (
                    <div className="absolute left-0 right-0 z-20" style={{ top: nowTop }}>
                      <div className="w-2 h-2 rounded-full absolute -left-1 -top-1" style={{ background: "#a7a5ff", boxShadow: "0 0 8px rgba(167,165,255,0.5)" }} />
                      <div className="h-[2px]" style={{ background: "#a7a5ff" }} />
                    </div>
                  )}

                  {dayEvents.map((ev) => (
                    <EventBlock key={ev.id} event={ev} onClick={() => setSelectedEvent(ev)} />
                  ))}

                  {dayTasks.map((t, tIdx) => {
                    const taskColor = getTaskColor(t);
                    const dlDate = new Date(t.deadline!);
                    const topPos = ((dlDate.getHours() * 60 + dlDate.getMinutes()) / 60) * HOUR_HEIGHT;
                    // Offset overlapping tasks vertically
                    const sameTimeCount = dayTasks.filter(other => {
                      const otherDate = new Date(other.deadline!);
                      return Math.abs(dlDate.getTime() - otherDate.getTime()) < 3600000;
                    }).length;
                    const sameTimeIdx = dayTasks.filter(other => {
                      const otherDate = new Date(other.deadline!);
                      return Math.abs(dlDate.getTime() - otherDate.getTime()) < 3600000 && other.id < t.id;
                    }).length;
                    const offsetTop = sameTimeCount > 1 ? sameTimeIdx * (Math.max(HOUR_HEIGHT * 0.75, 28) + 2) : 0;
                    return (
                      <div key={`t${t.id}`}
                        onClick={(e) => { e.stopPropagation(); navigate(`/task/${t.id}`); }}
                        className="absolute left-1 right-1 rounded-lg px-2 py-1 cursor-pointer overflow-hidden transition-all hover:brightness-110 active:scale-[0.98] select-none"
                        style={{ top: topPos + offsetTop, height: Math.max(HOUR_HEIGHT * 0.75, 28), background: taskColor.replace("0.7)", "0.35)"), borderLeft: `5px solid ${taskColor}`, zIndex: 5 + tIdx }}>
                        <div className="flex items-center gap-1">
                          <span className="text-[6px] font-bold uppercase px-1 py-px rounded flex-shrink-0" style={{ background: taskColor, color: "#fff" }}>{getStatusBadge(t.status)}</span>
                          <p className="text-[10px] font-medium truncate leading-tight" style={{ color: "#dee5ff" }}>{t.title}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
          </>
        )}
      </div>

      </div>

      {quickCreate && (
        <QuickCreateForm date={quickCreate.date} startHour={quickCreate.startHour} endHour={quickCreate.endHour}
          projectId={currentProject?.id || (allProjects.length > 0 ? allProjects[0].id : 0)} allProjects={allProjects} workspaceName={currentWorkspace?.name || t("common.project")} members={members} onClose={() => setQuickCreate(null)} onCreated={loadData} />
      )}

      {selectedEvent && (
        <EventDetailModal event={selectedEvent} members={members} onClose={() => setSelectedEvent(null)}
          onDelete={() => handleDeleteEvent(selectedEvent.id)} onUpdated={loadData} />
      )}

      {selectedCalProject && (
        <ProjectDetailModal cp={selectedCalProject} members={members}
          onClose={() => setSelectedCalProject(null)}
          onUpdated={loadData}
        />
      )}
    </div>
  );
}
