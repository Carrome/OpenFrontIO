import { Execution, Game, Unit } from "../game/Game";

export class AirplaneExecution implements Execution {
  private mg: Game;
  private active: boolean = true;

  constructor(private airplane: Unit) {}

  init(mg: Game, ticks: number): void {
    this.mg = mg;
  }

  tick(ticks: number): void {
    if (!this.airplane.isActive()) {
      this.active = false;
      return;
    }

    // Airplane isn't part of the `Structures` group, so the generic
    // territory-loss cleanup in PlayerExecution.tick() never sees it.
    // Do the same check here: destroy it once its tile changes hands.
    const tileOwner = this.mg.owner(this.airplane.tile());
    if (tileOwner !== this.airplane.owner()) {
      const destroyer = tileOwner.isPlayer() ? tileOwner : undefined;
      this.airplane.delete(true, destroyer);
      this.active = false;
    }
  }

  isActive(): boolean {
    return this.active;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }
}
