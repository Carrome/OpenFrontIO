import { AirplaneExecution } from "../src/core/execution/AirplaneExecution";
import { MoveAirplaneExecution } from "../src/core/execution/MoveAirplaneExecution";
import {
  Game,
  Player,
  PlayerInfo,
  PlayerType,
  UnitType,
} from "../src/core/game/Game";
import { setup } from "./util/Setup";
import { UseRealAttackLogic } from "./util/TestConfig";

// The test map is only 16x16, much smaller than the production
// airportRange()/airplaneDefenseRange() (45/20) — override to small
// values so in-range vs out-of-range tiles can both fit on the map.
class TestAviationConfig extends UseRealAttackLogic {
  airportRange(): number {
    return 6;
  }
  airplaneDefenseRange(): number {
    return 3;
  }
}

let game: Game;
let player: Player;
let enemy: Player;

describe("AirplaneExecution", () => {
  beforeEach(async () => {
    game = await setup(
      "half_land_half_ocean",
      { instantBuild: true },
      [
        new PlayerInfo("player", PlayerType.Human, null, "player_id"),
        new PlayerInfo("enemy", PlayerType.Human, null, "enemy_id"),
      ],
      undefined,
      TestAviationConfig,
    );

    player = game.player("player_id");
    enemy = game.player("enemy_id");
    player.addGold(BigInt(10_000_000));
    enemy.addGold(BigInt(10_000_000));
    game.config().structureMinDist = () => 1;
  });

  test("Cannot build an Airplane without an Airport in range", () => {
    player.conquer(game.ref(7, 8));
    const spawn = player.canBuild(UnitType.Airplane, game.ref(7, 8));
    expect(spawn).toBe(false);
  });

  test("Builds an Airplane within an Airport's range", () => {
    player.conquer(game.ref(7, 5));
    player.conquer(game.ref(7, 8));
    const airportSpawn = player.canBuild(UnitType.Airport, game.ref(7, 5));
    if (airportSpawn === false) {
      throw new Error("Unable to build airport for test");
    }
    player.buildUnit(UnitType.Airport, airportSpawn, {});

    const spawn = player.canBuild(UnitType.Airplane, game.ref(7, 8));
    if (spawn === false) {
      throw new Error("Unable to build airplane for test");
    }
    const airplane = player.buildUnit(UnitType.Airplane, spawn, {});
    const execution = new AirplaneExecution(airplane);
    execution.init(game, 0);
    execution.tick(0);

    expect(airplane.type()).toBe(UnitType.Airplane);
    expect(airplane.hasHealth()).toBe(false);
    expect(airplane.isActive()).toBe(true);
    expect(execution.isActive()).toBe(true);
  });

  test("Cannot build a second Airplane once the Airport's slots are full", () => {
    player.conquer(game.ref(7, 5));
    player.conquer(game.ref(7, 8));
    player.conquer(game.ref(6, 8));
    const airportSpawn = player.canBuild(UnitType.Airport, game.ref(7, 5));
    if (airportSpawn === false) {
      throw new Error("Unable to build airport for test");
    }
    // Level 1 airport => 1 slot.
    player.buildUnit(UnitType.Airport, airportSpawn, {});

    const firstSpawn = player.canBuild(UnitType.Airplane, game.ref(7, 8));
    if (firstSpawn === false) {
      throw new Error("Unable to build first airplane for test");
    }
    player.buildUnit(UnitType.Airplane, firstSpawn, {});

    const secondSpawn = player.canBuild(UnitType.Airplane, game.ref(6, 8));
    expect(secondSpawn).toBe(false);
  });

  test("Airplane defense bonus applies within its range but not outside it", () => {
    enemy.conquer(game.ref(7, 5));
    enemy.conquer(game.ref(7, 8));
    const airportSpawn = enemy.canBuild(UnitType.Airport, game.ref(7, 5));
    if (airportSpawn === false) {
      throw new Error("Unable to build airport for test");
    }
    enemy.buildUnit(UnitType.Airport, airportSpawn, {});
    const planeSpawn = enemy.canBuild(UnitType.Airplane, game.ref(7, 8));
    if (planeSpawn === false) {
      throw new Error("Unable to build airplane for test");
    }
    enemy.buildUnit(UnitType.Airplane, planeSpawn, {});

    const inRange = game
      .config()
      .attackLogic(game, 100, player, enemy, game.ref(7, 9));
    const outOfRange = game
      .config()
      .attackLogic(game, 100, player, enemy, game.ref(1, 0));

    expect(inRange.attackerTroopLoss).toBeGreaterThan(
      outOfRange.attackerTroopLoss,
    );
  });

  test("Repositioning an Airplane succeeds within range and fails outside it", () => {
    player.conquer(game.ref(7, 5));
    player.conquer(game.ref(7, 8));
    player.conquer(game.ref(6, 8));
    player.conquer(game.ref(1, 15));
    const airportSpawn = player.canBuild(UnitType.Airport, game.ref(7, 5));
    if (airportSpawn === false) {
      throw new Error("Unable to build airport for test");
    }
    player.buildUnit(UnitType.Airport, airportSpawn, {});
    const planeSpawn = player.canBuild(UnitType.Airplane, game.ref(7, 8));
    if (planeSpawn === false) {
      throw new Error("Unable to build airplane for test");
    }
    const airplane = player.buildUnit(UnitType.Airplane, planeSpawn, {});

    new MoveAirplaneExecution(player, airplane.id(), game.ref(6, 8)).init(
      game,
      0,
    );
    expect(airplane.tile()).toBe(game.ref(6, 8));

    new MoveAirplaneExecution(player, airplane.id(), game.ref(1, 15)).init(
      game,
      0,
    );
    // Move rejected: tile stays at the last valid position.
    expect(airplane.tile()).toBe(game.ref(6, 8));
  });

  test("Airplane is destroyed when its tile is conquered by another player", () => {
    player.conquer(game.ref(7, 5));
    player.conquer(game.ref(7, 8));
    const airportSpawn = player.canBuild(UnitType.Airport, game.ref(7, 5));
    if (airportSpawn === false) {
      throw new Error("Unable to build airport for test");
    }
    player.buildUnit(UnitType.Airport, airportSpawn, {});
    const planeSpawn = player.canBuild(UnitType.Airplane, game.ref(7, 8));
    if (planeSpawn === false) {
      throw new Error("Unable to build airplane for test");
    }
    const airplane = player.buildUnit(UnitType.Airplane, planeSpawn, {});
    const execution = new AirplaneExecution(airplane);
    execution.init(game, 0);
    execution.tick(0);
    expect(airplane.isActive()).toBe(true);

    enemy.conquer(game.ref(7, 8));
    execution.tick(1);

    expect(airplane.isActive()).toBe(false);
    expect(execution.isActive()).toBe(false);
  });
});
