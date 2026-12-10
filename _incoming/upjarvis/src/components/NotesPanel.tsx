import { useCallback, useEffect, useState } from "react";
import {
  Check,
  Clock,
  Download,
  FileCheck2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { JarvisNote, ScheduledTaskPayload } from "../types/jarvis";
import { GlassButton } from "./ui/GlassButton";

interface ProofReceiptItem {
  id: string;
  timestamp: string;
  category: string;
  query: string;
  summary: string;
  references?: Array<{ title: string; url: string }>;
}

function formatCategoryLabel(raw: string): string {
  return raw
    .split("_")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

interface NotesPanelProps {
  notes: JarvisNote[];
  language: "en" | "fr";
  onAddNote: (title: string, content: string, source: "manual" | "voice") => void;
  onUpdateNote: (id: string, title: string, content: string) => void;
  onDeleteNote: (id: string) => void;
  onStatusToast?: (msg: string, tone?: "success" | "info" | "error") => void;
}

export function NotesPanel({
  notes,
  language,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
  onStatusToast,
}: NotesPanelProps) {
  const [section, setSection] = useState<"notes" | "schedule">("notes");
  const [search, setSearch] = useState("");
  const [draftTitle, setDraftTitle] = useState("");
  const [draftContent, setDraftContent] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);

  const [tasks, setTasks] = useState<ScheduledTaskPayload[]>([]);
  const [receipts, setReceipts] = useState<ProofReceiptItem[]>([]);
  const [loadingRecords, setLoadingRecords] = useState(false);

  const isFr = language === "fr";

  const loadScheduleAndProofs = useCallback(async () => {
    setLoadingRecords(true);
    try {
      const [schedRes, proofRes] = await Promise.all([
        fetch("/api/jarvis/schedule"),
        fetch("/api/jarvis/proofs"),
      ]);
      if (schedRes.ok) {
        const sData = (await schedRes.json()) as {
          tasks?: ScheduledTaskPayload[];
        };
        setTasks(sData.tasks ?? []);
      }
      if (proofRes.ok) {
        const pData = (await proofRes.json()) as {
          receipts?: ProofReceiptItem[];
        };
        setReceipts(pData.receipts ?? []);
      }
    } catch {
      onStatusToast?.(
        isFr
          ? "Impossible de charger les rappels."
          : "Could not load scheduled reminders.",
        "error"
      );
    } finally {
      setLoadingRecords(false);
    }
  }, [isFr, onStatusToast]);

  useEffect(() => {
    if (section === "schedule") {
      void loadScheduleAndProofs();
    }
  }, [section, loadScheduleAndProofs]);

  const handleTaskStatus = async (
    id: string,
    status: "completed" | "cancelled"
  ) => {
    try {
      const res = await fetch(`/api/jarvis/schedule/${encodeURIComponent(id)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error("Failed");
      setTasks((prev) =>
        prev.map((t) => (t.id === id ? { ...t, status } : t))
      );
      onStatusToast?.(
        status === "completed"
          ? isFr
            ? "Rappel terminé"
            : "Reminder completed"
          : isFr
            ? "Rappel annulé"
            : "Reminder cancelled",
        "success"
      );
    } catch {
      onStatusToast?.(
        isFr ? "Échec de mise à jour" : "Could not update reminder",
        "error"
      );
    }
  };

  const filtered = notes.filter(
    (note) =>
      note.title.toLowerCase().includes(search.toLowerCase()) ||
      note.content.toLowerCase().includes(search.toLowerCase())
  );

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftTitle.trim() && !draftContent.trim()) return;
    const title = draftTitle.trim() || (isFr ? "Note rapide" : "Quick Note");
    const content = draftContent.trim();

    if (editingId) {
      onUpdateNote(editingId, title, content);
      setEditingId(null);
    } else {
      onAddNote(title, content, "manual");
    }
    setDraftTitle("");
    setDraftContent("");
  };

  const handleEdit = (note: JarvisNote) => {
    setEditingId(note.id);
    setDraftTitle(note.title);
    setDraftContent(note.content);
  };

  const exportNote = (note: JarvisNote) => {
    const blob = new Blob([`# ${note.title}\n\n${note.content}\n`], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${
      note.title.toLowerCase().replace(/[^a-z0-9]+/gi, "-") || "note"
    }.txt`;
    a.click();
    URL.revokeObjectURL(url);
    onStatusToast?.(
      isFr ? "Note exportée" : "Note exported",
      "success"
    );
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-white">
            {isFr
              ? "Notes, rappels et preuves"
              : "Notes, Reminders & Proofs"}
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            {isFr
              ? "Mémos vocaux, rappels planifiés et reçus d'exécution enregistrés."
              : "Voice memos, scheduled reminders, and saved execution receipts."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-xl border border-white/[0.09] bg-[#070A10]/85 p-1">
            <button
              type="button"
              onClick={() => setSection("notes")}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-all whitespace-nowrap ${
                section === "notes"
                  ? "border border-amber-200/35 bg-amber-300/12 text-amber-100"
                  : "border border-transparent text-slate-400 hover:text-slate-200"
              }`}
            >
              {isFr ? `Notes · ${notes.length}` : `Notes · ${notes.length}`}
            </button>
            <button
              type="button"
              onClick={() => setSection("schedule")}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-all whitespace-nowrap ${
                section === "schedule"
                  ? "border border-amber-200/35 bg-amber-300/12 text-amber-100"
                  : "border border-transparent text-slate-400 hover:text-slate-200"
              }`}
            >
              {isFr ? "Rappels & Preuves" : "Reminders & Proofs"}
            </button>
          </div>

          {section === "notes" ? (
            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isFr ? "Rechercher..." : "Filter notes..."}
                className="glass-input h-9 w-full rounded-xl pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500"
              />
            </div>
          ) : (
            <GlassButton
              variant="secondary"
              size="sm"
              loading={loadingRecords}
              onClick={() => void loadScheduleAndProofs()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{isFr ? "Actualiser" : "Refresh"}</span>
            </GlassButton>
          )}
        </div>
      </div>

      {section === "notes" ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSave}
            className="glass-surface lg:col-span-5 rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-white">
                {editingId
                  ? isFr
                    ? "Modifier la note"
                    : "Edit Note"
                  : isFr
                    ? "Nouvelle note"
                    : "New Note"}
              </h3>
              {editingId && (
                <GlassButton
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setEditingId(null);
                    setDraftTitle("");
                    setDraftContent("");
                  }}
                >
                  {isFr ? "Annuler" : "Cancel"}
                </GlassButton>
              )}
            </div>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="note-title"
                  className="block text-xs font-medium text-slate-400 mb-1.5"
                >
                  {isFr ? "Titre" : "Title"}
                </label>
                <input
                  id="note-title"
                  type="text"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  placeholder={
                    isFr ? "Ex. Liste de tâches" : "e.g. Sprint Action Items"
                  }
                  className="glass-input h-10 w-full rounded-xl px-3 text-sm text-slate-100 placeholder:text-slate-600"
                />
              </div>

              <div>
                <label
                  htmlFor="note-body"
                  className="block text-xs font-medium text-slate-400 mb-1.5"
                >
                  {isFr ? "Contenu" : "Content"}
                </label>
                <textarea
                  id="note-body"
                  rows={5}
                  value={draftContent}
                  onChange={(e) => setDraftContent(e.target.value)}
                  placeholder={
                    isFr
                      ? "Écrivez votre note ou dites « Prends une note... »"
                      : "Write your note or say 'Take a note...'"
                  }
                  className="glass-input w-full rounded-xl px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-600 resize-y"
                />
              </div>
            </div>

            <GlassButton
              type="submit"
              variant="primary"
              size="lg"
              className="w-full"
              disabled={!draftTitle.trim() && !draftContent.trim()}
            >
              <Plus className="h-4 w-4" />
              <span>
                {editingId
                  ? isFr
                    ? "Mettre à jour"
                    : "Update Note"
                  : isFr
                    ? "Enregistrer la note"
                    : "Save Note"}
              </span>
            </GlassButton>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {filtered.length === 0 ? (
              <div className="glass-surface rounded-2xl border-dashed p-10 text-center">
                <p className="text-sm font-medium text-slate-200">
                  {isFr ? "Aucune note enregistrée" : "No notes saved yet"}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  {isFr
                    ? "Ajoutez une note à gauche ou demandez à Jarvis d'en créer une."
                    : "Add one on the left or ask Jarvis to take a note by voice."}
                </p>
              </div>
            ) : (
              filtered.map((note) => (
                <article
                  key={note.id}
                  className="glass-surface rounded-2xl p-4 transition-colors hover:border-white/[0.16]"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <h4 className="font-display text-base font-semibold text-white truncate">
                        {note.title}
                      </h4>
                      <div className="mt-1 flex items-center gap-2 text-xs text-slate-400 tabular-nums">
                        <span>
                          {note.source === "voice"
                            ? isFr
                              ? "Vocal"
                              : "Voice"
                            : isFr
                              ? "Manuel"
                              : "Manual"}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {new Date(note.updatedAt).toLocaleString(
                            isFr ? "fr-FR" : "en-US",
                            {
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            }
                          )}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <GlassButton
                        variant="secondary"
                        size="sm"
                        onClick={() => handleEdit(note)}
                      >
                        {isFr ? "Éditer" : "Edit"}
                      </GlassButton>
                      <GlassButton
                        variant="icon"
                        size="icon"
                        className="h-8 w-8 rounded-lg"
                        onClick={() => exportNote(note)}
                        aria-label="Export note"
                        tooltip={isFr ? "Exporter (.txt)" : "Export (.txt)"}
                      >
                        <Download className="h-3.5 w-3.5" />
                      </GlassButton>
                      <GlassButton
                        variant="icon"
                        size="icon"
                        className="h-8 w-8 rounded-lg hover:border-rose-400/45 hover:text-rose-300"
                        onClick={() => onDeleteNote(note.id)}
                        aria-label="Delete note"
                        tooltip={isFr ? "Supprimer" : "Delete"}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </GlassButton>
                    </div>
                  </div>
                  {note.content && (
                    <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-300">
                      {note.content}
                    </p>
                  )}
                </article>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <section className="glass-surface rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-amber-300" />
              <h3 className="font-display text-base font-semibold text-white">
                {isFr ? "Rappels planifiés" : "Scheduled Reminders"}
              </h3>
            </div>

            {tasks.length === 0 ? (
              <p className="text-xs text-slate-400">
                {isFr
                  ? "Aucun rappel planifié. Dites « Rappelle-moi dans 15 minutes... »"
                  : "No scheduled reminders yet. Try 'Remind me in 15 minutes to check notes'."}
              </p>
            ) : (
              <div className="space-y-2.5">
                {tasks.map((task) => (
                  <div
                    key={task.id}
                    className="rounded-xl border border-white/[0.08] bg-[#070A10]/75 p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">
                        {task.title}
                      </p>
                      <p className="mt-0.5 font-mono text-xs text-slate-400 tabular-nums truncate">
                        {task.dueLocalLabel} · {task.status}
                      </p>
                    </div>
                    {task.status === "scheduled" && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <GlassButton
                          variant="icon"
                          size="icon"
                          className="h-8 w-8 rounded-lg hover:border-emerald-400/50 hover:text-emerald-300"
                          onClick={() =>
                            void handleTaskStatus(task.id, "completed")
                          }
                          aria-label="Mark completed"
                          tooltip={isFr ? "Terminer" : "Complete"}
                        >
                          <Check className="h-3.5 w-3.5" />
                        </GlassButton>
                        <GlassButton
                          variant="icon"
                          size="icon"
                          className="h-8 w-8 rounded-lg hover:border-rose-400/50 hover:text-rose-300"
                          onClick={() =>
                            void handleTaskStatus(task.id, "cancelled")
                          }
                          aria-label="Cancel reminder"
                          tooltip={isFr ? "Annuler" : "Cancel"}
                        >
                          <X className="h-3.5 w-3.5" />
                        </GlassButton>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="glass-surface rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <FileCheck2 className="h-4 w-4 text-amber-300" />
              <h3 className="font-display text-base font-semibold text-white">
                {isFr ? "Preuves & Recherches sauvegardées" : "Saved Execution Receipts"}
              </h3>
            </div>

            {receipts.length === 0 ? (
              <p className="text-xs text-slate-400">
                {isFr
                  ? "Les recherches, rapports et actions exécutées apparaîtront ici."
                  : "Completed research reports, tool actions, and sources will appear here."}
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {receipts.map((rec) => (
                  <div
                    key={rec.id}
                    className="rounded-xl border border-white/[0.08] bg-[#070A10]/75 p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-amber-200 truncate">
                        {formatCategoryLabel(rec.category)}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                        {new Date(rec.timestamp).toLocaleTimeString(
                          isFr ? "fr-FR" : "en-US",
                          { hour: "2-digit", minute: "2-digit" }
                        )}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-slate-100 truncate">
                      {rec.query}
                    </p>
                    <p className="text-xs text-slate-400 line-clamp-2">
                      {rec.summary}
                    </p>
                    {rec.references && rec.references.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {rec.references.slice(0, 3).map((ref, idx) => (
                          <a
                            key={idx}
                            href={ref.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] text-amber-200/90 hover:text-amber-100 underline decoration-amber-300/40 underline-offset-2 truncate max-w-[200px]"
                          >
                            {ref.title}
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
