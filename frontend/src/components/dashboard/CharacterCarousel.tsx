import { useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, SlidersHorizontal, UserRound } from "lucide-react";
import { CHARACTERS, CHARACTER_BY_ID } from "../../data/characters";
import type { CharacterId } from "../../services/api";
import { useApp } from "../../state/AppContext";
import { Modal } from "../ui";

export function CharacterCarousel() {
  const { settings, updateSettings, toast } = useApp();
  const selected = settings?.selected_character ?? "sx-core";
  const track = useRef<HTMLDivElement>(null);
  const [details, setDetails] = useState(false);

  const choose = async (id: CharacterId) => {
    if (id === selected) return;
    try {
      await updateSettings({ selected_character: id });
      toast(`${CHARACTER_BY_ID[id].name} selected. The personality will shape AI chat replies from Phase 3.`, "ok");
    } catch {
      /* toast already shown */
    }
  };

  const scroll = (dir: number) => track.current?.scrollBy({ left: dir * 220, behavior: "smooth" });
  const current = CHARACTER_BY_ID[selected];

  return (
    <section className="card characters" aria-label="Choose your AI character">
      <div className="card-head">
        <h2 className="card-title"><UserRound size={20} /> Choose Your AI Character</h2>
        <span className="spacer" />
        <span className="muted characters-sub">Personalities for the same local AI — not separate models</span>
        <button className="btn btn--ghost btn--sm" onClick={() => setDetails(true)}>
          <SlidersHorizontal size={15} /> Customize
        </button>
      </div>
      <div className="carousel">
        <button className="icon-btn icon-btn--round carousel-arrow" onClick={() => scroll(-1)} aria-label="Scroll left">
          <ChevronLeft size={18} />
        </button>
        <div className="carousel-track" ref={track} role="radiogroup" aria-label="AI character">
          {CHARACTERS.map((c) => (
            <button key={c.id} role="radio" aria-checked={c.id === selected}
              className={`char-card${c.id === selected ? " char-card--selected" : ""}`}
              style={{ "--accent": c.accent } as React.CSSProperties}
              onClick={() => choose(c.id)} title={`${c.name} — ${c.role}`}>
              <img src={c.image} alt="" />
              {c.id === selected && <span className="char-check"><Check size={13} strokeWidth={3} /></span>}
              <span className="char-name">{c.name}</span>
            </button>
          ))}
        </div>
        <button className="icon-btn icon-btn--round carousel-arrow" onClick={() => scroll(1)} aria-label="Scroll right">
          <ChevronRight size={18} />
        </button>
      </div>

      <Modal open={details} onClose={() => setDetails(false)} title={`${current.name} — ${current.role}`}
        actions={<button className="btn btn--primary" onClick={() => setDetails(false)}>Done</button>}>
        <div style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
          <img src={current.image} alt="" style={{ width: 96, height: 96, borderRadius: 16, objectFit: "cover",
            boxShadow: `0 0 24px ${current.accent}66` }} />
          <div className="stack" style={{ gap: 8 }}>
            <p style={{ margin: 0, color: "var(--text-2)", lineHeight: 1.6 }}>{current.personality}</p>
            <p style={{ margin: 0, fontSize: 13 }}><strong>Tone:</strong> <span className="muted">{current.tone}</span></p>
          </div>
        </div>
        <p className="muted" style={{ fontSize: 12.5, marginTop: 16, lineHeight: 1.6 }}>
          Characters change how SX AI talks, not which AI model it uses — every character runs on your local model
          and needs no paid service. Editing personalities, voices and creating your own characters arrives with
          the Character Studio together with AI chat (Phase 3).
        </p>
      </Modal>
    </section>
  );
}
