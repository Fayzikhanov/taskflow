/**
 * Global project + workspace selector state.
 * Stores selected IDs in localStorage, provides hook for all screens.
 */
import { useState, useEffect, useCallback, useMemo, createContext, useContext, type ReactNode } from "react";
import { fetchProjects, fetchWorkspaces, type ProjectData, type WorkspaceData } from "./api";

interface ProjectContextType {
  projects: ProjectData[];
  allProjects: ProjectData[];
  currentProject: ProjectData | null;
  setCurrentProjectId: (id: number | null) => void;
  workspaces: WorkspaceData[];
  currentWorkspace: WorkspaceData | null;
  setCurrentWorkspaceId: (id: number) => void;
  loading: boolean;
  reload: () => Promise<void>;
}

const ProjectContext = createContext<ProjectContextType>({
  projects: [],
  allProjects: [],
  currentProject: null,
  setCurrentProjectId: () => {},
  workspaces: [],
  currentWorkspace: null,
  setCurrentWorkspaceId: () => {},
  loading: true,
  reload: async () => {},
});

const PROJECT_KEY = "taskflow_project_id";
const WORKSPACE_KEY = "taskflow_workspace_id";

export function ProjectProvider({ children }: { children: ReactNode }) {
  const [allProjects, setAllProjects] = useState<ProjectData[]>([]);
  const [workspaces, setWorkspaces] = useState<WorkspaceData[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(() => {
    const saved = localStorage.getItem(PROJECT_KEY);
    return saved ? parseInt(saved, 10) : null;
  });
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<number | null>(() => {
    const saved = localStorage.getItem(WORKSPACE_KEY);
    return saved ? parseInt(saved, 10) : null;
  });
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    try {
      const [projectsData, wsData] = await Promise.all([
        fetchProjects(),
        fetchWorkspaces().catch(() => []),
      ]);
      setAllProjects(projectsData);
      setWorkspaces(wsData);

      // Auto-select workspace
      if (wsData.length > 0) {
        const savedWsId = localStorage.getItem(WORKSPACE_KEY);
        const savedWsNum = savedWsId ? parseInt(savedWsId, 10) : null;
        if (!savedWsNum || !wsData.some(w => w.id === savedWsNum)) {
          setSelectedWorkspaceId(wsData[0].id);
          localStorage.setItem(WORKSPACE_KEY, String(wsData[0].id));
        }
      }

      // Auto-select project — only if previously saved and still exists
      if (projectsData.length > 0) {
        const savedId = localStorage.getItem(PROJECT_KEY);
        const savedNum = savedId ? parseInt(savedId, 10) : null;
        if (savedNum && projectsData.some(p => p.id === savedNum)) {
          setSelectedProjectId(savedNum);
        }
        // Otherwise leave null — shows all teams view
      }
    } catch {}
    setLoading(false);
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  // Ensure workspace is always selected
  useEffect(() => {
    if (!selectedWorkspaceId && workspaces.length > 0) {
      const firstWs = workspaces[0];
      setSelectedWorkspaceId(firstWs.id);
      localStorage.setItem(WORKSPACE_KEY, String(firstWs.id));
    }
    // If selected workspace no longer exists, reset to first
    if (selectedWorkspaceId && workspaces.length > 0 && !workspaces.some(w => w.id === selectedWorkspaceId)) {
      const firstWs = workspaces[0];
      setSelectedWorkspaceId(firstWs.id);
      localStorage.setItem(WORKSPACE_KEY, String(firstWs.id));
      setSelectedProjectId(null);
      localStorage.removeItem(PROJECT_KEY);
    }
  }, [workspaces, selectedWorkspaceId]);

  // Filter projects by current workspace (always filtered, never show all)
  const projects = useMemo(() => {
    if (!selectedWorkspaceId) return [];
    return allProjects.filter(p => p.workspace_id === selectedWorkspaceId);
  }, [allProjects, selectedWorkspaceId]);

  const setCurrentProjectId = useCallback((id: number | null) => {
    setSelectedProjectId(id);
    if (id) localStorage.setItem(PROJECT_KEY, String(id));
    else localStorage.removeItem(PROJECT_KEY);
  }, []);

  const setCurrentWorkspaceId = useCallback((id: number) => {
    setSelectedWorkspaceId(id);
    localStorage.setItem(WORKSPACE_KEY, String(id));
    // Clear project selection when switching workspace
    setSelectedProjectId(null);
    localStorage.removeItem(PROJECT_KEY);
  }, []);

  const currentProject = selectedProjectId === null ? null : (projects.find(p => p.id === selectedProjectId) || null);
  const currentWorkspace = workspaces.find(w => w.id === selectedWorkspaceId) || workspaces[0] || null;

  return (
    <ProjectContext.Provider value={{
      projects, allProjects, currentProject, setCurrentProjectId,
      workspaces, currentWorkspace, setCurrentWorkspaceId,
      loading, reload: loadData,
    }}>
      {children}
    </ProjectContext.Provider>
  );
}

export function useProject() {
  return useContext(ProjectContext);
}
