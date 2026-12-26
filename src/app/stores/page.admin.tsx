"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Empty, Loading, Modal, Notice, PageTitle } from "@/components/ui";
import { api, errorText, fmtDateTime, useLoad } from "@/lib/client";

interface StoreRow { id: string; name: string; active: number; submittedAt: number | null }

export default function StoresPage() {
  const { data, error, reload } = useLoad<{ stores: StoreRow[] }>("/api/admin/stores");
  const [editing, setEditing] = useState<StoreRow | "new" | null>(null);
  if (!data) return <Loading error={error} />;
  return (
    <>
      <PageTitle title="סניפים" sub="כדי להזמין בוחרים סניף ומקלידים את הקוד שקבעתם לו.">
        <button className="btn btn-primary" onClick={() => setEditing("new")}><Plus size={17} /> הוספת סניף</button>
      </PageTitle>
      {error && <Notice>{error}</Notice>}
      <div className="card overflow-x-auto">
        {data.stores.length === 0 ? <Empty title="עדיין אין סניפים" /> : (
          <table className="table">
            <thead><tr><th>סניף</th><th>מצב</th><th>הזמנה</th><th><span className="sr-only">פעולות</span></th></tr></thead>
            <tbody>
              {data.stores.map((s) => (
                <tr key={s.id} className={s.active ? "" : "opacity-55"}>
                  <td className="font-medium">{s.name}</td><td>{s.active ? "פעיל" : "מושבת"}</td>
                  <td className="text-muted">{s.submittedAt ? `נשלחה ${fmtDateTime(s.submittedAt)}` : "לא נשלחה"}</td>
                  <td className="text-left"><button className="btn btn-sm" onClick={() => setEditing(s)}>עריכה וקוד</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {editing && <StoreForm store={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={reload} />}
    </>
  );
}

function StoreForm({ store, onClose, onSaved }: { store: StoreRow | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const [name, setName] = useState(store?.name ?? "");
  const [code, setCode] = useState("");
  const [active, setActive] = useState(store ? !!store.active : true);
  const [error, setError] = useState("");
  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api("/api/admin/stores", "POST", { id: store?.id, name, code, active });
      await onSaved();
      onClose();
    } catch (err) {
      setError(errorText(err));
    }
  }
  return (
    <Modal title={store ? `עריכת ${store.name}` : "סניף חדש"} onClose={onClose}>
      <form className="space-y-4" onSubmit={save}>
        <label className="label"><span>שם הסניף</span><input className="input" required maxLength={150} value={name} onChange={(e) => setName(e.target.value)} placeholder="פפאיה רחובות" /></label>
        <label className="label"><span>{store ? "קוד חדש (ריק = בלי שינוי)" : "קוד כניסה, לפחות 4 תווים"}</span><input className="input" autoComplete="off" required={!store} minLength={4} maxLength={100} value={code} onChange={(e) => setCode(e.target.value)} /></label>
        <p className="text-xs text-muted">העתיקו את הקוד עכשיו כדי למסור לזכיין. אחרי השמירה אי אפשר לראות אותו, רק להחליף.</p>
        {store && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> סניף פעיל</label>}
        {error && <Notice>{error}</Notice>}
        <button className="btn btn-primary w-full">שמירה</button>
      </form>
    </Modal>
  );
}
