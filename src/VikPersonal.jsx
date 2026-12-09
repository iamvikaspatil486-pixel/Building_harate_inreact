import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@supabase/supabase-js";

/*
  vikPersonal — private photo page (React + Vite + Tailwind + Supabase)

  .env:
    VITE_SUPABASE_URL=...
    VITE_SUPABASE_ANON_KEY=...

  Supabase:
    1. Storage -> new bucket named "photos" (keep it PRIVATE)
    2. Auth -> Users -> add your own user (email + password)
    3. Run the storage policy SQL once (see chat message)
*/

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
);
const BUCKET = "photos";

// Shrink big phone photos before upload so the free storage lasts longer
async function compress(file, max = 2000, quality = 0.85) {
  if (!file.type.startsWith("image/") || file.type === "image/gif") return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d").drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((r) => canvas.toBlob(r, "image/jpeg", quality));
    return blob && blob.size < file.size ? blob : file;
  } catch {
    return file; // e.g. HEIC the browser can't decode: upload as-is
  }
}

function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const signIn = async () => {
    setBusy(true);
    setError("");
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setError(error.message);
    setBusy(false);
  };

  return (
    <div className="min-h-screen bg-[#E9EDF1] text-[#16202E] flex items-center justify-center px-6">
      <div className="w-full max-w-sm">
        <h1 className="text-5xl font-bold tracking-tight mb-8">vikPersonal</h1>
        <input
          type="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full mb-3 px-4 py-3 bg-white border border-[#16202E]/20 focus:outline-none focus:border-[#2B4EFF] focus:ring-2 focus:ring-[#2B4EFF]/30"
        />
        <input
          type="password"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && signIn()}
          className="w-full mb-4 px-4 py-3 bg-white border border-[#16202E]/20 focus:outline-none focus:border-[#2B4EFF] focus:ring-2 focus:ring-[#2B4EFF]/30"
        />
        {error && <p className="text-sm text-red-700 mb-3">{error}</p>}
        <button
          onClick={signIn}
          disabled={busy || !email || !password}
          className="w-full py-3 bg-[#2B4EFF] text-white font-semibold disabled:opacity-50"
        >
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </div>
    </div>
  );
}

function Gallery({ user }) {
  const [photos, setPhotos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [open, setOpen] = useState(null); // index of photo in lightbox
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fileRef = useRef(null);

  const load = useCallback(async () => {
    setError("");
    const { data, error } = await supabase.storage.from(BUCKET).list(user.id, {
      limit: 500,
      sortBy: { column: "created_at", order: "desc" },
    });
    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }
    const files = (data || []).filter((f) => f.name && !f.name.startsWith("."));
    if (!files.length) {
      setPhotos([]);
      setLoading(false);
      return;
    }
    const paths = files.map((f) => `${user.id}/${f.name}`);
    const { data: signed, error: signErr } = await supabase.storage
      .from(BUCKET)
      .createSignedUrls(paths, 3600);
    if (signErr) setError(signErr.message);
    setPhotos(
      (signed || [])
        .filter((s) => s.signedUrl)
        .map((s) => ({ path: s.path, url: s.signedUrl }))
    );
    setLoading(false);
  }, [user.id]);

  useEffect(() => {
    load();
  }, [load]);

  const upload = async (fileList) => {
    const files = Array.from(fileList);
    if (!files.length) return;
    setError("");
    for (let i = 0; i < files.length; i++) {
      setStatus(`Uploading ${i + 1} of ${files.length}…`);
      const body = await compress(files[i]);
      const ext = body.type === "image/jpeg" ? "jpg" : (files[i].name.split(".").pop() || "bin").toLowerCase();
      const path = `${user.id}/${Date.now()}-${i}.${ext}`;
      const { error } = await supabase.storage
        .from(BUCKET)
        .upload(path, body, { contentType: body.type || files[i].type });
      if (error) {
        setError(`${files[i].name}: ${error.message}`);
        break;
      }
    }
    setStatus("");
    if (fileRef.current) fileRef.current.value = "";
    load();
  };

  const remove = async () => {
    const photo = photos[open];
    if (!photo) return;
    const { error } = await supabase.storage.from(BUCKET).remove([photo.path]);
    if (error) {
      setError(error.message);
    } else {
      setOpen(null);
      load();
    }
    setConfirmDelete(false);
  };

  // Lightbox keyboard controls
  useEffect(() => {
    if (open === null) return;
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(null);
      if (e.key === "ArrowRight") setOpen((i) => Math.min(i + 1, photos.length - 1));
      if (e.key === "ArrowLeft") setOpen((i) => Math.max(i - 1, 0));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, photos.length]);

  useEffect(() => setConfirmDelete(false), [open]);

  return (
    <div className="min-h-screen bg-[#E9EDF1] text-[#16202E]">
      <header className="sticky top-0 z-10 bg-[#E9EDF1]/95 backdrop-blur border-b border-[#16202E]/15">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <h1 className="text-2xl font-bold tracking-tight">vikPersonal</h1>
          <div className="flex items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => upload(e.target.files)}
            />
            <button
              onClick={() => fileRef.current?.click()}
              disabled={!!status}
              className="px-4 py-2 bg-[#2B4EFF] text-white font-semibold disabled:opacity-50"
            >
              Add photos
            </button>
            <button
              onClick={() => supabase.auth.signOut()}
              className="px-3 py-2 border border-[#16202E]/30 font-medium"
            >
              Sign out
            </button>
          </div>
        </div>
        {status && <div className="bg-[#2B4EFF] text-white text-sm px-4 py-1.5 text-center">{status}</div>}
      </header>

      <main className="max-w-6xl mx-auto px-4 py-4">
        {error && <p className="mb-4 text-sm text-red-700">{error}</p>}

        {loading ? (
          <p className="text-center py-24 opacity-60">Loading photos…</p>
        ) : photos.length === 0 ? (
          <div className="text-center py-24">
            <p className="text-lg mb-4">No photos yet.</p>
            <button
              onClick={() => fileRef.current?.click()}
              className="px-5 py-3 border-2 border-[#16202E] font-semibold"
            >
              Add your first photos
            </button>
          </div>
        ) : (
          <div className="columns-2 sm:columns-3 lg:columns-4 gap-3">
            {photos.map((p, i) => (
              <img
                key={p.path}
                src={p.url}
                alt=""
                loading="lazy"
                onClick={() => setOpen(i)}
                className="w-full mb-3 cursor-pointer bg-[#16202E]/10 break-inside-avoid"
              />
            ))}
          </div>
        )}
      </main>

      {open !== null && photos[open] && (
        <div className="fixed inset-0 z-50 bg-[#0E1520]/95 flex flex-col" onClick={() => setOpen(null)}>
          <div className="flex items-center justify-between p-3 text-white" onClick={(e) => e.stopPropagation()}>
            <span className="text-sm opacity-70">
              {open + 1} / {photos.length}
            </span>
            <div className="flex gap-2">
              {confirmDelete ? (
                <>
                  <button onClick={remove} className="px-3 py-1.5 bg-red-600 font-semibold">
                    Delete forever
                  </button>
                  <button onClick={() => setConfirmDelete(false)} className="px-3 py-1.5 border border-white/40">
                    Cancel
                  </button>
                </>
              ) : (
                <button onClick={() => setConfirmDelete(true)} className="px-3 py-1.5 border border-white/40">
                  Delete
                </button>
              )}
              <button onClick={() => setOpen(null)} className="px-3 py-1.5 border border-white/40">
                Close
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 flex items-center justify-center px-2 pb-2">
            <img
              src={photos[open].url}
              alt=""
              onClick={(e) => e.stopPropagation()}
              className="max-w-full max-h-full object-contain"
            />
          </div>

          <div className="flex justify-between p-3 text-white" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => setOpen((i) => Math.max(i - 1, 0))}
              disabled={open === 0}
              className="px-5 py-2 border border-white/40 disabled:opacity-30"
            >
              Prev
            </button>
            <button
              onClick={() => setOpen((i) => Math.min(i + 1, photos.length - 1))}
              disabled={open === photos.length - 1}
              className="px-5 py-2 border border-white/40 disabled:opacity-30"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function VikPersonal() {
  const [session, setSession] = useState(undefined); // undefined = still checking

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  if (session === undefined) return <div className="min-h-screen bg-[#E9EDF1]" />;
  return session ? <Gallery user={session.user} /> : <Login />;
}

