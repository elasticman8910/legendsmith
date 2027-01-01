import { useEffect, useRef, useState } from "react";
import { gearGains } from "../../src/translate/gear";
import { improve, inventory, lockKey, optimize, pieceName, slots, wearer, wornAt, type Company, type Slot,
  type Wearer } from "../../src/story/gear";
import { Badge, Icon } from "../BattleIcon";
import { statNames } from "../FocusPicker";
import { Picture, type GearEditor } from "./Gear";

type Piece = ReturnType<typeof wornAt>;
type Change = { slot: Slot; old: Piece; piece: Piece; to?: string };
function label(user: Wearer, slot: Slot, p: Piece) {
  return p?.name ?? (typeof slot === "number" ? "Nothing" : pieceName(slot,user.ref,user.weapon));
}
export function differences(user: Wearer, old: Piece, piece: Piece) {
  const gains = (p: Piece) => gearGains(p?.gear ?? {},user.level,user.weapon);
  const before = gains(old), after = gains(piece);
  return (Object.keys(statNames) as (keyof typeof statNames)[]).flatMap(stat => {
    const delta = (after[stat] ?? 0) - (before[stat] ?? 0);
    return delta ? [{stat,delta}] : [];
  });
}

export function proposal(company: Company, order: string[], donors: string[] = [], single = order.length === 1) {
  const { setups, transfers } = optimize(company,order,donors,single);
  const units = [...order,...donors].flatMap(id => {
    const user = wearer(company,id);
    const worn = setups.find(r => r.character === id)?.worn;
    const changes: Change[] = slots.flatMap(slot => {
      const old = wornAt(user.worn,slot), piece = wornAt(worn,slot);
      return old === piece ? [] : [{ slot,old,piece,to: transfers.get(id + ":" + slot) }];
    });
    return changes.length ? [{user,changes}] : [];
  });
  return { setups, units, count: units.reduce((n,u) => n + u.changes.length,0) };
}

const total = (n: number) => n + (n === 1 ? " change" : " changes");
type Plan = ReturnType<typeof proposal>;
type Snapshot = { before: Company["setups"]; key: string; count: number; target: string };
function key(company: Company, order: string[]) {
  return JSON.stringify([order, company.party, company.gear, company.setups.map(r =>
    [r.character,r.worn,r.locked,r.setup.weapon,r.setup.promotion,r.loadouts])]);
}

export function useOptimize(editor: GearEditor | undefined, lineup: string[], prepare = false) {
  const [undo, remember] = useState<Snapshot>();
  const [target, select] = useState<string | null>(null);
  const company = editor?.company;
  const ids = company?.party.map(m => m.character) ?? [];
  const bench = ids.filter(id => !lineup.includes(id));
  const order = prepare ? lineup : [...lineup,...bench];
  const signature = company && key(company,order);
  useEffect(() => {
    if (undo && signature !== undo.key) remember(undefined);
  },[signature,undo]);
  useEffect(() => {
    if (!company) return;
    const read = () => select(new URLSearchParams(location.search).get("optimize"));
    read();
    window.addEventListener("popstate",read);
    return () => window.removeEventListener("popstate",read);
  },[!!company]);

  function open(id = "") {
    const url = new URL(location.href);
    url.searchParams.set("optimize",id);
    history.pushState({ gearPreview:true },"",url);
    select(id);
    window.scrollTo(0,0);
  }
  function close() {
    select(null);
    if (history.state?.gearPreview) history.back();
    else {
      const url = new URL(location.href);
      url.searchParams.delete("optimize");
      history.replaceState(null,"",url);
    }
  }
  function accept(plan: Plan) {
    if (!editor || !company) return;
    remember({ before:company.setups, count:plan.count, target:target!,
      key:key({...company,setups:plan.setups},order) });
    editor.edit(plan.setups);
    close();
  }
  function restore() {
    if (!editor || !undo) return;
    // Keep item edits made since Accept, removing rows created solely by Optimize.
    editor.edit(editor.company.setups.flatMap(r => {
      const previous = undo.before.find(b => b.character === r.character);
      if (!previous && !Object.keys(r.setup).length) return [];
      return [{...r,worn:previous?.worn}];
    }));
    remember(undefined);
  }
  const party = company && proposal(company,order);
  const count = party?.units.length ?? 0;
  const notice = (id = "") => undo?.target === id && undo.key === signature &&
    <div className="upgrade undo-line"><b>✓ {total(undo.count)} made</b><button onClick={restore}>Undo</button></div>;
  const card = notice() || (count > 0 && <section className="upgrade">
    <div><span aria-hidden="true">↑</span><b>Better gear is waiting</b>
      <small>{count} {count === 1 ? "unit" : "units"} could wear something stronger.</small></div>
    <button className="primary" onClick={() => open()}><span aria-hidden="true">☆ </span>Optimize party</button>
  </section>);
  const page = editor && target !== null && (!target || ids.includes(target)) &&
    <Preview editor={editor} single={target} prepare={prepare} close={close} accept={accept}
      order={target ? [target] : order} bench={!target || lineup.includes(target) ? bench : []}/>;
  function arrow(id: string) {
    const unit = company && wearer(company,id);
    if (unit && improve(unit,inventory(company!).filter(p => p.free)) !== unit.worn)
      return <span role="img" aria-label="Better gear is free" className="upgrade-arrow">↑</span>;
    return <span aria-hidden="true">›</span>;
  }
  return { page, card, arrow, open, notice, target };
}

function Preview({editor, single, prepare, order, bench, close, accept}: {
  editor: GearEditor; single: string; prepare: boolean; order: string[]; bench: string[];
  close: () => void; accept: (plan: Plan) => void;
}) {
  const [borrow,setBorrow] = useState(false);
  const acted = useRef(false);
  const {company,names} = editor;
  const regular = proposal(company,order);
  const extra = bench.length ? proposal(company,order.filter(id => !bench.includes(id)),bench,!!single) : regular;
  const transfers = extra.units.some(u => u.changes.some(c => c.to));
  const plan = borrow && transfers ? extra : regular;
  const {units,count} = plan;
  useEffect(() => {
    function escape(e: KeyboardEvent) { if (e.key === "Escape") close(); }
    window.addEventListener("keydown",escape);
    return () => window.removeEventListener("keydown",escape);
  },[close]);
  const stock = inventory(company).filter(p => p.free || (borrow && !p.gear.armor?.element &&
    p.holders.some(h => bench.includes(h.id) && !wearer(company,h.id).locked.includes(lockKey(h.slot)))));
  const locked = order.flatMap(id => {
    const user = wearer(company,id);
    return slots.filter(s => user.locked.includes(lockKey(s)) &&
      wornAt(improve(user,stock,[s]),s) !== wornAt(user.worn,s)).map(slot => ({user,slot}));
  });
  return <main className="prepare optimize">
    <header><button onClick={close}><Icon name="back"/>Back</button>
      <h1>{single ? "Optimize" : "Optimize party"}</h1>
      <div className="turn">{units.length} {units.length === 1 ? "unit" : "units"}, {total(count)}</div>
    </header>
    {!count && <section>Nothing better is free.</section>}
    {units.map(({user,changes}) => {
      const id = user.id;
      return <section key={id}>
        <h2><Badge unit={{rosterRef:user.ref,name:names[id],faction:"ally",promotedLetters:user.promotion?.letters}}/>
          {names[id]}<small>trains {user.focus.map(k => statNames[k]).join(", ")}</small></h2>
        {changes.map(({slot,old,piece,to}) => <div className="piece-row" key={slot}>
          <Picture slot={slot} piece={piece} weapon={user.weapon}/>
          <span><b>{label(user,slot,piece)}</b><small>was {old || typeof slot === "string" ? label(user,slot,old) : "nothing"}
            {to && " · goes to " + names[to]}</small></span>
          <span>{differences(user,old,piece).map(({stat,delta}) =>
            <small key={stat} className={delta > 0 ? "gear-gain" : "loss"}>
              {statNames[stat]} {delta > 0 ? "+" : "−"}{Math.abs(delta).toFixed(1)}
            </small>)}</span>
        </div>)}
        {locked.filter(l => l.user.id === id).map(({slot}) =>
          <p key={slot}>{label(user,slot,wornAt(user.worn,slot))} stays. You locked it.</p>)}
      </section>;
    })}
    {locked.filter(l => !units.some(u => u.user.id === l.user.id)).map(({user,slot}) =>
      <p key={user.id+":"+slot}>{names[user.id]} · {label(user,slot,wornAt(user.worn,slot))} stays. You locked it.</p>)}
    {transfers && <section><label><input type="checkbox" checked={borrow} onChange={e => setBorrow(e.target.checked)}/>
      <span>Also use gear from units {prepare ? "staying behind" : "outside the last line-up"}
        <small>Shows who would lose what.</small></span></label></section>}
    {!!count && <><p>Weapon types, training and items stay as they are.</p>
      <div className="actions"><button onClick={close}>Cancel</button>
        <button className="primary" onClick={() => {
          if (acted.current) return;
          acted.current = true;
          accept(plan);
        }}>Accept {total(count)}</button>
      </div></>}
  </main>;
}
