import type { CSSProperties } from "react";
import type { Character } from "../../data/characters";

/**
 * A character picture whose mouth moves while SX AI speaks.
 * A copy of the lower face (the "jaw") drops a little and a dark mouth shows behind it, so the lips open
 * and close. Robots without lips glow instead (BUDDY's LED smile, NEXUS's visor).
 * The parent decides when: put the class `avatar-stage--speaking` on an ancestor while audio plays.
 *
 * `aspect` = width / height of the box the square image is shown in (object-fit: cover crops the sides).
 */
export function TalkingFace({ character, aspect = 296 / 360 }: { character: Character; aspect?: number }) {
  const m = character.mouth;
  const crop = Math.min(1, aspect); // visible fraction of the image width
  const toBoxX = (x: number) => ((x - (1 - crop) / 2) / crop) * 100;
  const style = {
    "--mx": `${toBoxX(m.x)}%`,
    "--my": `${m.y * 100}%`,
    "--mw": `${(m.w / crop) * 100}%`,
  } as CSSProperties;
  return (
    <span className={`avatar-face mouth--${m.kind}`} style={style}>
      <img className="avatar-img" src={character.hero} alt={`${character.name} avatar`} />
      <span className="avatar-mouth" aria-hidden="true" />
      <img className="avatar-img avatar-jaw" src={character.hero} alt="" aria-hidden="true" />
    </span>
  );
}
