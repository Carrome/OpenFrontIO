import { EventBus } from "../../core/EventBus";
import { UnitType } from "../../core/game/Game";
import { TileRef } from "../../core/game/GameMap";
import { Controller } from "../Controller";
import { MouseUpEvent, UnitSelectionEvent } from "../InputHandler";
import { MapRenderer } from "../render/gl";
import { TransformHandler } from "../TransformHandler";
import { MoveAirplaneIntentEvent } from "../Transport";
import { GameView, UnitView } from "../view";

const AIRPLANE_SELECTION_RADIUS = 10;

/**
 * Controller for airplane selection state + click-to-reposition handling.
 *
 * v1 simplification vs. the original mockup: click-select-then-click-move
 * (same pattern as WarshipSelectionController), not literal drag-and-drop —
 * there's no precedent in this codebase for dragging a map entity by the
 * pointer (only drag-to-select-box exists), so this reuses the proven
 * click-based flow instead.
 */
export class AirplaneSelectionController implements Controller {
  private selectedUnit: UnitView | null = null;

  constructor(
    private game: GameView,
    private eventBus: EventBus,
    private transformHandler: TransformHandler,
    private view: MapRenderer,
  ) {}

  tick() {
    if (this.selectedUnit !== null && !this.selectedUnit.isActive()) {
      this.selectedUnit = null;
    }
  }

  init() {
    this.eventBus.on(UnitSelectionEvent, (e) => this.onUnitSelection(e));
    this.eventBus.on(MouseUpEvent, (e) => this.onMouseUp(e));
  }

  /**
   * Find player-owned airplanes near the given cell, sorted by distance.
   */
  private findAirplanesNearCell(clickRef: TileRef): UnitView[] {
    const myPlayer = this.game.myPlayer();
    if (!myPlayer) return [];
    return this.game
      .units(UnitType.Airplane)
      .filter(
        (unit) =>
          unit.isActive() &&
          !unit.isUnderConstruction() &&
          unit.owner() === myPlayer &&
          this.game.manhattanDist(unit.tile(), clickRef) <=
            AIRPLANE_SELECTION_RADIUS,
      )
      .sort(
        (a, b) =>
          this.game.manhattanDist(a.tile(), clickRef) -
          this.game.manhattanDist(b.tile(), clickRef),
      );
  }

  /**
   * Resolve a left-click in the world:
   *  - selected airplane + clicked own land → move it, then deselect
   *  - selected airplane + clicked elsewhere → leave it selected (don't
   *    steal the click from the attack/build flows)
   *  - otherwise → if there's a nearby owned airplane, select the closest one
   */
  private onMouseUp(event: MouseUpEvent) {
    const cell = this.transformHandler.screenToWorldCoordinates(
      event.x,
      event.y,
    );
    if (!this.game.isValidCoord(cell.x, cell.y)) return;
    const clickRef = this.game.ref(cell.x, cell.y);
    if (!this.game.isLand(clickRef)) return;

    const myPlayer = this.game.myPlayer();

    if (this.selectedUnit) {
      if (myPlayer && this.game.owner(clickRef) === myPlayer) {
        this.eventBus.emit(
          new MoveAirplaneIntentEvent(this.selectedUnit.id(), clickRef),
        );
        this.eventBus.emit(new UnitSelectionEvent(this.selectedUnit, false));
      }
      return;
    }

    const nearbyAirplanes = this.findAirplanesNearCell(clickRef);
    if (nearbyAirplanes.length > 0) {
      this.eventBus.emit(new UnitSelectionEvent(nearbyAirplanes[0], true));
    }
  }

  /**
   * Mirrors WarshipSelectionController's handling of the same shared event:
   * both controllers blindly track whatever UnitSelectionEvent broadcasts
   * and push the identical id list to view.setSelectedUnits, so it doesn't
   * matter which controller's listener runs first — they always agree on
   * the resulting visual selection for a given event.
   */
  private onUnitSelection(event: UnitSelectionEvent) {
    this.selectedUnit = null;

    if (!event.isSelected) {
      this.view.setSelectedUnits([]);
      return;
    }

    this.selectedUnit = event.unit;
    this.view.setSelectedUnits(event.unit ? [event.unit.id()] : []);
  }
}
