import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { motion } from "motion/react";
import { X, FolderTree } from "lucide-react";
import { createProject, fetchProjectTree, type ProjectTreeNode } from "../../api";
import { useProject } from "../../useProject";
import { useI18n } from "../../i18n/useI18n";
import { t } from "../../i18n";

const COLORS = [
  "#a7a5ff", "#645efb", "#af88ff", "#10B981", "#F59E0B", "#EF4444", "#3B82F6", "#EC4899",
];

interface FlatNode {
  id: number;
  name: string;
  depth: number;
  color: string;
}

function flattenTree(tree: ProjectTreeNode[], depth = 0): FlatNode[] {
  const out: FlatNode[] = [];
  for (const node of tree) {
    out.push({ id: node.id, name: node.name, depth, color: node.color });
    if (node.children.length > 0) {
      out.push(...flattenTree(node.children, depth + 1));
    }
  }
  return out;
}

export function CreateProjectScreen() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const [searchParams] = useSearchParams();
  const { reload, currentWorkspace } = useProject();

  const [name, setName] = useState("");
  const [color, setColor] = useState(COLORS[0]);
  const [parentId, setParentId] = useState<number | null>(
    searchParams.get("parent") ? parseInt(searchParams.get("parent")!, 10) : null
  );
  const [tree, setTree] = useState<FlatNode[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchProjectTree().then((t) => setTree(flattenTree(t))).catch(() => {});
  }, []);

  const handleSubmit = async () => {
    if (!name.trim()) {
      setError(t("project.enter_name"));
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      await createProject({ name: name.trim(), parent_id: parentId, color, workspace_id: currentWorkspace?.id });
      await reload();
      window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred("success");
      navigate("/profile");
    } catch (e: any) {
      setError(e.message || t("project.create_error"));
    } finally {
      setSubmitting(false);
    }
  };

  const parentProject = tree.find((p) => p.id === parentId);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(4px)" }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="w-full max-w-2xl flex flex-col overflow-hidden"
        style={{
          background: "rgba(25,37,64,0.6)",
          backdropFilter: "blur(20px)",
          border: "1px solid rgba(222,229,255,0.1)",
          borderRadius: "2rem",
          boxShadow: "0 0 50px rgba(78,69,228,0.15)",
          maxHeight: "90vh",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 lg:px-8 pt-6 lg:pt-8 pb-4 flex justify-between items-center">
          <h1 className="text-xl lg:text-2xl font-extrabold"
            style={{
              fontFamily: "'Manrope', sans-serif",
              backgroundImage: "linear-gradient(to right, #a7a5ff, #645efb)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
            }}
          >
            {parentId ? t("project.new_subteam") : t("project.new_project")}
          </h1>
          <button onClick={() => navigate("/profile")} className="w-10 h-10 flex items-center justify-center rounded-full">
            <X className="w-5 h-5" style={{ color: "rgba(163,170,196,0.6)" }} />
          </button>
        </div>

        {/* Content */}
        <div className="px-6 lg:px-8 pb-6 lg:pb-8 space-y-5 overflow-y-auto" style={{ WebkitOverflowScrolling: "touch" }}>
          {/* Name */}
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-widest mb-2 ml-1" style={{ color: "var(--color-primary, #a7a5ff)" }}>
              {t("project.name")}
            </label>
            <input
              value={name}
              onChange={(e) => { setName(e.target.value); setError(""); }}
              placeholder={t("project.example_name")}
              className="w-full text-lg font-bold py-3 px-4 rounded-xl outline-none"
              style={{
                fontFamily: "'Manrope', sans-serif",
                background: "rgba(0,0,0,0.3)",
                color: "#dee5ff",
                border: "none",
              }}
              autoFocus
            />
          </div>

          {/* Color */}
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-widest mb-2 ml-1" style={{ color: "rgba(163,170,196,0.6)" }}>
              {t("project.color")}
            </label>
            <div className="flex gap-2 flex-wrap">
              {COLORS.map((c) => (
                <button
                  key={c}
                  onClick={() => setColor(c)}
                  className="w-9 h-9 rounded-full transition-all active:scale-90"
                  style={{
                    background: c,
                    border: color === c ? "3px solid #fff" : "3px solid transparent",
                    boxShadow: color === c ? `0 0 12px ${c}80` : "none",
                  }}
                />
              ))}
            </div>
          </div>

          {/* Parent project (hierarchy) */}
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-widest mb-2 ml-1" style={{ color: "rgba(163,170,196,0.6)" }}>
              {t("project.parent_project")}
            </label>
            <p className="text-[11px] mb-3 ml-1" style={{ color: "rgba(163,170,196,0.4)" }}>
              {t("project.parent_desc")}
            </p>
            <div className="space-y-1.5 max-h-56 overflow-y-auto p-2 rounded-xl" style={{ background: "rgba(9,19,40,0.5)", border: "1px solid rgba(64,72,93,0.15)" }}>
              {/* No parent option */}
              <button
                onClick={() => setParentId(null)}
                className="w-full flex items-center gap-3 p-2.5 rounded-lg transition-all active:scale-[0.98] text-left"
                style={{
                  background: parentId === null ? "rgba(167,165,255,0.15)" : "transparent",
                  border: parentId === null ? "1px solid rgba(167,165,255,0.3)" : "1px solid transparent",
                }}
              >
                <FolderTree className="w-4 h-4 flex-shrink-0" style={{ color: parentId === null ? "#a7a5ff" : "rgba(163,170,196,0.4)" }} />
                <span className="text-sm" style={{ color: parentId === null ? "#a7a5ff" : "#dee5ff" }}>{t("project.root_project")}</span>
              </button>

              {tree.map((node) => (
                <button
                  key={node.id}
                  onClick={() => setParentId(node.id)}
                  className="w-full flex items-center gap-3 p-2.5 rounded-lg transition-all active:scale-[0.98] text-left"
                  style={{
                    background: parentId === node.id ? "rgba(167,165,255,0.15)" : "transparent",
                    border: parentId === node.id ? "1px solid rgba(167,165,255,0.3)" : "1px solid transparent",
                    paddingLeft: `${10 + node.depth * 20}px`,
                  }}
                >
                  <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: node.color }} />
                  <span className="text-sm truncate" style={{ color: parentId === node.id ? "#a7a5ff" : "#dee5ff" }}>{node.name}</span>
                </button>
              ))}
            </div>
          </div>

          {parentProject && (
            <div className="px-4 py-3 rounded-xl flex items-center gap-2" style={{ background: "rgba(167,165,255,0.08)", border: "1px solid rgba(167,165,255,0.2)" }}>
              <span className="text-xs" style={{ color: "rgba(163,170,196,0.6)" }}>{t("project.will_be_subteam")}</span>
              <span className="text-xs font-bold" style={{ color: "#a7a5ff" }}>{parentProject.name}</span>
            </div>
          )}

          {error && (
            <div className="flex items-center gap-2 text-sm px-1" style={{ color: "#ff6e84" }}>⚠ {error}</div>
          )}

          {/* Footer */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              onClick={() => navigate("/profile")}
              className="px-6 py-3 text-sm font-bold uppercase tracking-wider"
              style={{ color: "rgba(163,170,196,0.6)" }}
            >
              {t("common.cancel").toUpperCase()}
            </button>
            <button
              onClick={handleSubmit}
              disabled={submitting || !name.trim()}
              className="px-8 py-3 rounded-xl text-sm font-bold uppercase tracking-wider transition-all active:scale-95 disabled:opacity-40"
              style={{
                background: "linear-gradient(to right, #a7a5ff, #645efb)",
                color: "#1c00a0",
                boxShadow: "0 4px 15px rgba(100,94,251,0.3)",
              }}
            >
              {submitting ? t("common.creating") : t("common.create")}
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
