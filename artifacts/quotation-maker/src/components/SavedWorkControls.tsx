import { useState } from "react";
import { FolderOpen, Save, Trash2, X } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import {
  deleteSavedWork, readSavedWork, saveWork,
  type SavedWorkKind, type SavedWorkRecord,
} from "@/lib/savedWork";

interface SavedWorkControlsProps<T> {
  kind: SavedWorkKind;
  title: string;
  summary: string;
  data: T;
  isData: (value: unknown) => value is T;
  onLoad: (data: T) => void;
  disabled?: boolean;
}

export function SavedWorkControls<T>({
  kind, title, summary, data, isData, onLoad, disabled = false,
}: SavedWorkControlsProps<T>) {
  const { toast } = useToast();
  const [records, setRecords] = useState<SavedWorkRecord<T>[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const subject = kind === "quotation" ? "quotation" : "test report";

  const openSavedWork = () => {
    try {
      setRecords(readSavedWork(kind, isData));
      setIsOpen(true);
    } catch (error) {
      toast({
        title: `Could not load saved ${subject}s`,
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
    }
  };

  const saveCurrentWork = () => {
    try {
      setRecords(saveWork(kind, { title: title.trim() || `Untitled ${subject}`, summary, data }, isData));
      toast({ title: `${kind === "quotation" ? "Quotation" : "Test report"} saved on this device` });
    } catch (error) {
      toast({
        title: `Could not save ${subject}`,
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
    }
  };

  const loadRecord = (record: SavedWorkRecord<T>) => {
    onLoad(record.data);
    setIsOpen(false);
    toast({ title: `${kind === "quotation" ? "Quotation" : "Test report"} loaded` });
  };

  const removeRecord = (record: SavedWorkRecord<T>) => {
    try {
      setRecords(deleteSavedWork(kind, record.id, isData));
      toast({ title: "Saved item deleted" });
    } catch (error) {
      toast({
        title: `Could not delete saved ${subject}`,
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
    }
  };

  return (
    <>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={saveCurrentWork}
          disabled={disabled}
          className="inline-flex items-center gap-1.5 border border-blue-200 bg-white text-blue-800 hover:bg-blue-50 rounded-lg px-3 py-2 text-xs font-medium disabled:opacity-50"
        >
          <Save className="w-3.5 h-3.5" /> Save
        </button>
        <button
          type="button"
          onClick={openSavedWork}
          className="inline-flex items-center gap-1.5 border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 rounded-lg px-3 py-2 text-xs font-medium"
        >
          <FolderOpen className="w-3.5 h-3.5" /> Load
        </button>
      </div>

      {isOpen && (
        <div className="fixed inset-0 z-[60] bg-black/40 flex items-center justify-center p-4" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setIsOpen(false);
        }}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="saved-work-title"
            className="bg-white w-full max-w-xl max-h-[80vh] rounded-2xl shadow-2xl flex flex-col"
          >
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200">
              <div>
                <h2 id="saved-work-title" className="font-semibold text-slate-800">Saved {kind === "quotation" ? "quotations" : "test reports"}</h2>
                <p className="text-xs text-slate-500 mt-0.5">Saved only on this device. Loading replaces the current work.</p>
              </div>
              <button type="button" onClick={() => setIsOpen(false)} aria-label="Close saved items" className="p-2 rounded-lg hover:bg-slate-100">
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div className="overflow-y-auto p-4 space-y-2">
              {records.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-8">No saved {subject}s yet.</p>
              ) : records.map((record) => (
                <article key={record.id} className="border border-slate-200 rounded-xl p-3 flex items-center gap-3">
                  <button type="button" onClick={() => loadRecord(record)} className="min-w-0 flex-1 text-left rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500">
                    <span className="block font-medium text-sm text-slate-800 truncate">{record.title}</span>
                    <span className="block text-xs text-slate-600 mt-1">{record.summary}</span>
                    <span className="block text-[11px] text-slate-400 mt-1">{new Date(record.savedAt).toLocaleString()}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeRecord(record)}
                    aria-label={`Delete ${record.title}`}
                    className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </article>
              ))}
            </div>
          </section>
        </div>
      )}
    </>
  );
}
