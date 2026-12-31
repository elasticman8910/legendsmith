import { useState } from "react";
import { equip, pieces, recommendation } from "../../src/story/gear";
import { memberName } from "../../src/story/lineupBattle";
import { useStory } from "../StorySession";
import { benefits, Picture } from "./Gear";

export function Reward({ id, found }: { id: string; found?: boolean }) {
  const { progress, story, update } = useStory();
  const [worn,setWorn] = useState("");
  const piece = pieces.get(id)!;
  const { suitable, best } = recommendation(progress,piece);
  const name = (id: string) => memberName(story,progress.party.find(m => m.character === id)!);
  const slot = piece.weapon ? "weapon" : piece.armor ? "armor" : 0;
  return <div className="reward">
    <div className="piece-row"><Picture slot={slot} piece={piece}/><span><b>{piece.name}</b>
      {best && !worn && <small className="gear-gain">{benefits(piece,best.user)} on {name(best.user.id)}</small>}
      {!worn && <small>Fits {suitable.map(name).join(", ") || "nobody here"}{best && " · better than worn"}</small>}
    </span></div>
    {found && (worn ? <strong>Worn by {worn}</strong> : best ?
      <button className="primary" onClick={() => {
        update({ ...progress, setups: equip(progress,best.user.id,best.slot,id) });
        setWorn(name(best.user.id));
      }}>Put on</button> : <strong>In the stash</strong>)}
  </div>;
}
