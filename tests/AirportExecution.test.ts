import { AirportExecution } from "../src/core/execution/AirportExecution";
import {
  Game,
  Player,
  PlayerInfo,
  PlayerType,
  UnitType,
} from "../src/core/game/Game";
import { setup } from "./util/Setup";

let game: Game;
let player: Player;

describe("AirportExecution", () => {
  beforeEach(async () => {
    game = await setup("half_land_half_ocean", { instantBuild: true }, [
      new PlayerInfo("player", PlayerType.Human, null, "player_id"),
    ]);

    player = game.player("player_id");
    player.addGold(BigInt(10_000_000));
    game.config().structureMinDist = () => 10;
  });

  test("Builds an Airport on owned territory", () => {
    player.conquer(game.ref(7, 10));
    const spawn = player.canBuild(UnitType.Airport, game.ref(7, 10));
    if (spawn === false) {
      throw new Error("Unable to build airport for test");
    }
    const airport = player.buildUnit(UnitType.Airport, spawn, {});
    const execution = new AirportExecution(airport);
    execution.init(game, 0);
    execution.tick(0);

    expect(airport.type()).toBe(UnitType.Airport);
    expect(airport.isActive()).toBe(true);
    expect(execution.isActive()).toBe(true);
  });

  test("Cannot build an Airport outside own territory", () => {
    const spawn = player.canBuild(UnitType.Airport, game.ref(0, 0));
    expect(spawn).toBe(false);
  });

  test("Cost scales with the number of airports already built", () => {
    player.conquer(game.ref(7, 10));

    const firstCost = game.config().unitInfo(UnitType.Airport).cost(game, player);
    const firstSpawn = player.canBuild(UnitType.Airport, game.ref(7, 10));
    if (firstSpawn === false) {
      throw new Error("Unable to build first airport for test");
    }
    player.buildUnit(UnitType.Airport, firstSpawn, {});

    const secondCost = game.config().unitInfo(UnitType.Airport).cost(game, player);

    expect(secondCost).toBeGreaterThan(firstCost);
  });

  test("Upgrading an Airport increases its level", () => {
    player.conquer(game.ref(7, 10));
    const spawn = player.canBuild(UnitType.Airport, game.ref(7, 10));
    if (spawn === false) {
      throw new Error("Unable to build airport for test");
    }
    const airport = player.buildUnit(UnitType.Airport, spawn, {});

    expect(airport.level()).toBe(1);
    airport.increaseLevel();
    expect(airport.level()).toBe(2);
  });
});
