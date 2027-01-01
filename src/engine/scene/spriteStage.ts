import { behindShield } from "./spriteShield";
import { onBoard, type BattleState, type BattleUnit } from "../core/battleState";
import { chooseLooks, fits, loadIndex, loadPerson, type Pack, type Person } from "./spriteLibrary";
import { diamondOf } from "./projection";

export function stageOf(scene: object) {
  return diamondOf(scene) ? (scene as { sprites?: SpriteStage }).sprites : undefined;
}

export class SpriteStage {
  private pack?: Pack;
  private people = new Map<string, Person>();
  private pending = new Set<string>();
  private units?: BattleUnit[];
  private log: BattleState["log"] = [];
  private dirty = false;
  private last = -Infinity;
  private disposed = false;
  idle = 0;

  dispose() {
    this.disposed = true;
    this.units = undefined;
    this.people.clear();
  }

  sync(enabled: boolean, state: BattleState | null) {
    const units = enabled ? state?.units : undefined;
    if (this.disposed) return;
    this.log = enabled && state ? state.log : [];
    if (this.units === units) return;
    this.units = units;
    if (!units) return;
    void this.load(units).catch(() => { /* A missing index leaves all tokens intact. */ });
  }

  private async load(units: BattleUnit[]) {
    const pack = this.pack ??= await loadIndex();
    if (this.units !== units) return;
    for (const [id, { kind, look }] of chooseLooks(pack, units)) {
      // Keep the same face when a neighbour leaves the board.
      if (this.pending.has(id) || this.people.has(id)) continue;
      this.pending.add(id);
      loadPerson(pack, kind, look).then(person => {
        if (this.disposed) return;
        this.people.set(id, person);
        this.dirty = true;
      }).catch(() => { /* Only this look falls back to a token. */ });
    }
  }

  // Keep the blade extended between the two contacts of one recorded attack.
  doubleHit(since: number, id: string, target?: string) {
    return this.log.slice(since).some(event => event.type === "attack" && event.attackerId === id &&
      event.targetId === target && event.secondDamage);
  }

  blocked(since: number, target: BattleUnit, hp: number) {
    return !!this.units && behindShield(this.log.slice(since), this.units, target, hp);
  }

  person(unit: BattleUnit) {
    if (!this.units || !this.pack) return;
    const person = this.people.get(unit.id);
    if (person && fits(unit, person.kind, this.pack)) return person;
  }

  // Loading never calls the renderer. Only the live scene consumes a new sheet.
  due(time: number, scale: number) {
    if (!this.units || document.hidden || !this.people.size) return false;
    if (!this.dirty && !scale && !this.idle) return false;
    if (scale && time - this.last < 75) return false;
    this.dirty = false;
    if (!this.units.some(u => onBoard(u) && this.person(u))) return false;
    this.last = time;
    this.idle = scale ? Math.floor(time / (75 * scale)) : 0;
    return true;
  }
}
