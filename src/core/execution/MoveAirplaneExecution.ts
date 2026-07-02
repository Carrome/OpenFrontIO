import { Execution, Game, Player, UnitType } from "../game/Game";
import { TileRef } from "../game/GameMap";

export class MoveAirplaneExecution implements Execution {
  constructor(
    private readonly owner: Player,
    private readonly unitId: number,
    private readonly position: TileRef,
  ) {}

  init(mg: Game, _ticks: number): void {
    if (!mg.isValidRef(this.position)) {
      console.warn(
        `MoveAirplaneExecution: position ${this.position} not valid`,
      );
      return;
    }
    const airplane = this.owner
      .units(UnitType.Airplane)
      .find((u) => u.id() === this.unitId);
    if (!airplane) {
      console.warn(`MoveAirplaneExecution: airplane ${this.unitId} not found`);
      return;
    }
    if (!airplane.isActive() || airplane.isUnderConstruction()) {
      console.warn(
        `MoveAirplaneExecution: airplane ${this.unitId} is not active`,
      );
      return;
    }
    if (!mg.isLand(this.position) || mg.owner(this.position) !== this.owner) {
      console.warn(
        `MoveAirplaneExecution: position ${this.position} is not owned land`,
      );
      return;
    }
    // Exclude the airplane itself so its own slot doesn't count against the
    // capacity of the airport it (or a different one) is being moved into.
    if (this.owner.findAirportForAirplane(this.position, airplane) === false) {
      console.warn(
        `MoveAirplaneExecution: position ${this.position} is out of range of an airport with a free slot`,
      );
      return;
    }
    airplane.move(this.position);
  }

  tick(_ticks: number): void {}

  isActive(): boolean {
    return false;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }
}
