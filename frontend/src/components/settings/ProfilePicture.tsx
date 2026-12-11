import { useEffect, useRef, useState } from "react";
import { Check, ImagePlus, Trash2 } from "lucide-react";
import { api, ON_PHONE, phoneBlobUrl } from "../../services/api";
import type { UserSettings } from "../../services/api";
import { CHARACTERS, CHARACTER_BY_ID } from "../../data/characters";
import { initials } from "../../services/format";
import { useApp } from "../../state/AppContext";
import { Modal } from "../ui";

/** Bumped after a new photo is chosen, so the <img> reloads it. */
let photoVersion = Date.now();

/** The round profile picture: your photo, a character, or your initials. */
export function Avatar({ settings, className = "avatar" }: { settings: UserSettings | null; className?: string }) {
  const a = settings?.avatar ?? "";
  const name = settings?.display_name?.trim() || "";
  if (a === "photo") return <span className={`${className} avatar--pic`}><PhotoImg /></span>;
  if (a && CHARACTER_BY_ID[a]) return <span className={`${className} avatar--pic`}><img src={CHARACTER_BY_ID[a].image} alt="" /></span>;
  return <span className={className}>{initials(name)}</span>;
}

/** Your photo. On the phone it is fetched with the pairing token (a plain <img> could not send it). */
function PhotoImg() {
  const src = `/api/profile/photo?v=${photoVersion}`;
  const [url, setUrl] = useState(ON_PHONE ? "" : src);
  useEffect(() => {
    if (!ON_PHONE) return;
    let made = "";
    phoneBlobUrl(src).then((u) => { made = u; setUrl(u); }).catch(() => setUrl(""));
    return () => { if (made) URL.revokeObjectURL(made); };
  }, [src]);
  return url ? <img src={url} alt="" /> : null;
}

/** Turns any picture into a small square WebP (so a 10 MB phone photo becomes ~30 KB). */
async function squareWebp(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 320;
  canvas.getContext("2d")!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, 320, 320);
  bmp.close();
  return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("Could not read the picture"))), "image/webp", 0.9));
}

export function ProfilePictureModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { settings, updateSettings, toast } = useApp();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const current = settings?.avatar ?? "";

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      await api.setProfilePhoto(await squareWebp(file));
      photoVersion = Date.now();
      await updateSettings({ avatar: "photo" }); // re-render with the new picture
      toast("Profile picture changed.", "ok");
      onClose();
    } catch (e) {
      toast(`Could not use that picture: ${(e as Error).message}`, "error");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const choose = async (id: UserSettings["avatar"]) => {
    await updateSettings({ avatar: id });
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Profile picture" wide>
      <p className="muted" style={{ marginTop: 4 }}>Pick a character, use your own photo, or show your initials. Your photo stays on this PC.</p>
      <div className="pic-grid">
        <button className={`pic-opt${current === "" ? " is-on" : ""}`} onClick={() => void choose("")}>
          <span className="avatar pic-big">{initials(settings?.display_name?.trim() || "")}</span>
          <small>Initials</small>
          {current === "" && <Check size={16} className="pic-check" />}
        </button>
        {CHARACTERS.map((c) => (
          <button key={c.id} className={`pic-opt${current === c.id ? " is-on" : ""}`} onClick={() => void choose(c.id)}>
            <span className="avatar pic-big avatar--pic"><img src={c.image} alt="" /></span>
            <small>{c.id === "sx-core" ? "SX AI" : c.name}</small>
            {current === c.id && <Check size={16} className="pic-check" />}
          </button>
        ))}
        <button className={`pic-opt${current === "photo" ? " is-on" : ""}`} onClick={() => fileRef.current?.click()} disabled={busy}>
          {current === "photo"
            ? <Avatar settings={settings} className="avatar pic-big" />
            : <span className="avatar pic-big pic-add"><ImagePlus size={26} /></span>}
          <small>{busy ? "Saving…" : current === "photo" ? "Change photo" : "My photo"}</small>
          {current === "photo" && <Check size={16} className="pic-check" />}
        </button>
      </div>
      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden
        onChange={(e) => void pickPhoto(e.target.files?.[0])} />
      {current === "photo" && (
        <button className="btn btn--ghost btn--sm" style={{ marginTop: 12 }}
          onClick={async () => { await api.removeProfilePhoto(); await updateSettings({ avatar: "" }); onClose(); }}>
          <Trash2 size={14} /> Remove my photo
        </button>
      )}
    </Modal>
  );
}
