import { useState, useEffect } from "react";
import { Loader2, Plus, Calendar, Users } from "lucide-react";
import { fetchCalendarProjects, fetchTeamMembers, type CalendarProjectData, type MemberData } from "../../api";
import { useProject } from "../../useProject";
import { ProjectDetailModal } from "./ProjectDetailModal";
import { CreateProjectModal } from "./CreateProjectModal";
import { useI18n } from "../../i18n/useI18n";
import { getFakeCalendarProjects, isOnboardingActive } from "../../onboardingData";
import { t } from "../../i18n";


const STATUS_SECTIONS = [
  { id: "in_progress", label: "in_progress", color: "#60A5FA" },
  { id: "todo", label: "planned", color: "#F59E0B" },
  { id: "done", label: "completed", color: "#34D399" },
];

export function ListView() {
  const { currentProject, projects: workspaceProjects } = useProject();
  const { t } = useI18n();
  const [projects, setProjects] = useState<CalendarProjectData[]>([]);
  const [loading, setLoading] = useState(true);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [selectedProject, setSelectedProject] = useState<CalendarProjectData | null>(null);
  const [members, setMembers] = useState<MemberData[]>([]);
  const [showCreateProject, setShowCreateProject] = useState(false);

  const loadProjects = async () => {
    setLoading(true);
    if (isOnboardingActive()) {
      setProjects(getFakeCalendarProjects() as any[]);
      setMembers([]);
      setLoading(false);
      return;
    }
    try {
      const [rawData, mems] = await Promise.all([
        fetchCalendarProjects(currentProject?.id || undefined),
        currentProject?.id ? fetchTeamMembers(currentProject.id) : Promise.resolve([]),
      ]);
      // Filter by workspace projects when no specific project selected
      let data = rawData;
      if (!currentProject?.id && workspaceProjects.length >= 0) {
        const wsProjectIds = new Set(workspaceProjects.map(p => p.id));
        data = rawData.filter(cp => wsProjectIds.has(cp.project_id ?? cp.id));
      }
      setProjects(data);
      setMembers(mems);
    } catch {}
    setLoading(false);
  };

  useEffect(() => { loadProjects(); }, [currentProject?.id]);


  const toggleSection = (id: string) => {
    setCollapsed(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  };

  return (
    <div data-tour="page-content" className="h-full flex flex-col">
      <header className="flex-shrink-0 px-4 lg:px-8 pt-6 pb-4">
        <div className="flex justify-between items-end mb-4">
          <div>
            <h1 className="text-2xl lg:text-3xl font-extrabold" style={{ fontFamily: "'Manrope', sans-serif", color: "#dee5ff" }}>
              {t("common.projects")}
            </h1>
            <p className="text-sm mt-0.5" style={{ color: "rgba(163,170,196,0.5)" }}>
              {projects.length} {t("common.projects")}
            </p>
            <div className="h-0.5 w-16 rounded-full mt-2" style={{ background: "linear-gradient(to right, #F59E0B, #F97316)" }} />
          </div>
          <button
            onClick={() => setShowCreateProject(true)}
            className="px-4 py-2 rounded-xl text-sm font-medium active:scale-95 flex items-center gap-2"
            style={{ background: "rgba(245,158,11,0.15)", color: "#F59E0B", border: "1px solid rgba(245,158,11,0.3)" }}>
            <Plus className="w-4 h-4" /> {t("project.new_project")}
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-4 lg:px-8 pb-6" style={{ WebkitOverflowScrolling: "touch" }}>
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 animate-spin" style={{ color: "#F59E0B" }} />
          </div>
        ) : projects.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3">
            <div className="w-16 h-16 rounded-2xl flex items-center justify-center" style={{ background: "rgba(245,158,11,0.1)" }}>
              <Calendar className="w-8 h-8" style={{ color: "rgba(245,158,11,0.4)" }} />
            </div>
            <p className="text-sm" style={{ color: "rgba(163,170,196,0.4)" }}>{t("common.no_projects")}</p>
            <p className="text-xs" style={{ color: "rgba(163,170,196,0.3)" }}>{t("common.create_project_hint")}</p>
          </div>
        ) : (
          STATUS_SECTIONS.map(section => {
            const sectionProjects = projects.filter(p => p.status === section.id);
            if (sectionProjects.length === 0) return null;
            const isCollapsed = collapsed.has(section.id);

            return (
              <div key={section.id} className="mb-5">
                <button
                  onClick={() => toggleSection(section.id)}
                  className="flex items-center gap-2.5 mb-3 px-1 py-1 transition-all active:scale-[0.98]">
                  <svg className={`w-4 h-4 transition-transform ${isCollapsed ? "-rotate-90" : ""}`} style={{ color: "rgba(163,170,196,0.4)" }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 9l6 6 6-6"/></svg>
                  <span className="text-sm font-bold" style={{ color: section.color }}>{t("listview." + section.id)}</span>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg" style={{ background: `${section.color}20`, color: section.color }}>{sectionProjects.length}</span>
                </button>

                {!isCollapsed && (
                  <div className="space-y-3 ml-1">
                    {sectionProjects.map(cp => {
                      const pct = cp.subtask_total > 0 ? Math.round((cp.subtask_done / cp.subtask_total) * 100) : 0;
                      return (
                        <div key={cp.id}
                          className="rounded-2xl overflow-hidden transition-all"
                          style={{ background: "rgba(15,22,40,0.5)", border: "1px solid rgba(245,158,11,0.15)", borderLeft: `5px solid ${section.color}` }}>
                          
                          {/* Header */}
                          <div
                            className="px-5 py-4 cursor-pointer transition-all hover:brightness-110"
                            onClick={() => setSelectedProject(cp)}>
                            <div className="flex items-center justify-between mb-2">
                              <div className="flex items-center gap-2.5 flex-1 min-w-0">
                                <span className="text-[8px] font-bold uppercase px-2 py-0.5 rounded" style={{ background: "rgba(245,158,11,0.7)", color: "#fff" }}>{t("common.project")}</span>
                                <h3 className="text-sm font-bold truncate" style={{ color: "#dee5ff" }}>{cp.title}</h3>
                              </div>
                              <div className="flex items-center gap-3 flex-shrink-0">
                                <span className="text-sm font-bold" style={{ color: section.color }}>{pct}%</span>

                              </div>
                            </div>

                            <div className="flex items-center gap-3 text-[11px] mb-2" style={{ color: "rgba(163,170,196,0.5)" }}>
                              <span className="flex items-center gap-1"><Calendar className="w-3 h-3" />{cp.start_date} — {cp.end_date}</span>
                              {cp.participants.length > 0 && (
                                <span className="flex items-center gap-1"><Users className="w-3 h-3" />{cp.participants.length} {t("common.participants")}</span>
                              )}
                            </div>

                            {/* Progress bar */}
                            <div className="w-full h-2 rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.08)" }}>
                              <div className="h-full rounded-full transition-all" style={{ width: pct + "%", background: pct === 100 ? "#34D399" : section.color }} />
                            </div>
                          </div>

                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {showCreateProject && (
        <CreateProjectModal projectId={currentProject?.id || (workspaceProjects.length > 0 ? workspaceProjects[0].id : 0)} members={members} onClose={() => setShowCreateProject(false)} onCreated={loadProjects} />
      )}

      {selectedProject && (
        <ProjectDetailModal cp={selectedProject} members={members}
          onClose={() => setSelectedProject(null)}
          onUpdated={loadProjects}
        />
      )}
    </div>
  );
}
