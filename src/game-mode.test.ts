import { describe, expect, it } from 'vitest';
import { hudShown, nextMode, overlayFor, simRuns, worldInput, type GameMode, type GameModeEvent } from './game-mode.ts';

/** Runs a sequence of events from `start`. */
function run(start: GameMode, ...events: GameModeEvent[]): GameMode {
  return events.reduce(nextMode, start);
}

describe('nextMode', () => {
  it('starts playing on the first lock and pauses when it is lost', () => {
    expect(run('start', 'lock-gained')).toBe('playing');
    expect(run('start', 'lock-gained', 'lock-lost')).toBe('paused');
    expect(run('paused', 'lock-gained')).toBe('playing');
  });

  it('keeps the shop open while the lock is released, and resumes on close', () => {
    expect(run('playing', 'open-shop', 'lock-lost')).toBe('shop');
    expect(run('playing', 'open-shop', 'lock-lost', 'lock-gained')).toBe('shop');
    expect(run('playing', 'open-shop', 'close-shop')).toBe('resuming');
    expect(run('playing', 'open-shop', 'close-shop', 'lock-gained')).toBe('playing');
  });

  it('pauses when the lock cannot be taken back', () => {
    expect(run('playing', 'open-shop', 'close-shop', 'lock-failed')).toBe('paused');
    expect(run('paused', 'lock-failed')).toBe('paused');
  });

  it('pauses when the unlock from opening the shop lands after the lock was asked back', () => {
    // The shop closes before the release from opening it arrives: the request resolves while still locked, then the
    // late unlock must not leave the game stuck in `resuming`.
    expect(run('playing', 'open-shop', 'close-shop', 'lock-lost')).toBe('paused');
    expect(run('playing', 'open-shop', 'close-shop', 'lock-gained', 'lock-lost')).toBe('paused');
    expect(run('playing', 'open-shop', 'close-shop', 'lock-lost', 'lock-gained')).toBe('playing');
  });

  it('never stays in resuming once the lock request has an answer', () => {
    for (const answer of ['lock-gained', 'lock-lost', 'lock-failed'] as const) {
      expect(run('resuming', answer)).not.toBe('resuming');
    }
  });

  it('only opens the shop while playing', () => {
    expect(run('paused', 'open-shop')).toBe('paused');
    expect(run('start', 'open-shop')).toBe('start');
    expect(run('playing', 'close-shop')).toBe('playing');
  });

  it('opens the fast-travel list from play, like the map', () => {
    expect(run('playing', 'open-travel')).toBe('travel');
    expect(run('playing', 'open-travel', 'close-travel')).toBe('playing');
    expect(run('playing', 'open-travel', 'lock-lost')).toBe('paused');
    expect(run('map', 'open-travel')).toBe('map');
    expect(simRuns('travel')).toBe(true);
    expect(worldInput('travel')).toBe(false);
    expect(overlayFor('travel')).toBe('hidden');
  });

  it('opens the grove map from play, keeps the lock, and pauses when the lock is lost', () => {
    expect(run('playing', 'open-map')).toBe('map');
    expect(run('playing', 'open-map', 'close-map')).toBe('playing');
    expect(run('playing', 'open-map', 'lock-lost')).toBe('paused');
    expect(run('shop', 'open-map')).toBe('shop');
    expect(run('paused', 'open-map')).toBe('paused');
    expect(run('playing', 'open-map', 'open-shop')).toBe('map');
    expect(simRuns('map')).toBe(true);
    expect(worldInput('map')).toBe(false);
    expect(overlayFor('map')).toBe('hidden');
  });

  it('opens the statistics from play, like the map', () => {
    expect(run('playing', 'open-stats')).toBe('stats');
    expect(run('playing', 'open-stats', 'close-stats')).toBe('playing');
    expect(run('playing', 'open-stats', 'lock-lost')).toBe('paused');
    expect(run('map', 'open-stats')).toBe('map');
    expect(run('playing', 'open-stats', 'open-shop')).toBe('stats');
    expect(simRuns('stats')).toBe(true);
    expect(worldInput('stats')).toBe(false);
    expect(overlayFor('stats')).toBe('hidden');
    expect(hudShown('stats')).toBe(true);
  });

  it("runs the ending: flight, play beside Grandpa's Tree, final screen, title", () => {
    expect(run('playing', 'start-ending', 'end-cinematic', 'show-final', 'quit-to-title')).toBe('start');
    for (const from of ['playing', 'shop', 'resuming', 'map', 'travel', 'stats'] as const) {
      expect(run(from, 'start-ending')).toBe('cinematic');
    }
    expect(run('paused', 'start-ending')).toBe('paused');
    expect(run('start', 'start-ending')).toBe('start');
    expect(run('playing', 'end-cinematic')).toBe('playing');
    expect(run('shop', 'show-final')).toBe('shop');
  });

  it('keeps the flight and the final screen when the pointer lock changes', () => {
    for (const event of ['lock-gained', 'lock-lost', 'lock-failed'] as const) {
      expect(run('cinematic', event)).toBe('cinematic');
      expect(run('final', event)).toBe('final');
    }
    expect(run('cinematic', 'open-shop', 'open-map', 'open-stats', 'open-travel')).toBe('cinematic');
    expect(run('cinematic', 'quit-to-title')).toBe('cinematic');
  });

  it('hides the HUD and stops the world in the flight and on the final screen', () => {
    for (const mode of ['cinematic', 'final', 'start'] as const) {
      expect(hudShown(mode)).toBe(false);
      expect(worldInput(mode)).toBe(false);
      expect(overlayFor(mode === 'start' ? 'paused' : mode)).not.toBe('start');
    }
    expect(simRuns('cinematic')).toBe(false);
    expect(simRuns('final')).toBe(false);
    expect(hudShown('playing')).toBe(true);
  });

  it('returns to the title screen from paused only', () => {
    expect(run('paused', 'quit-to-title')).toBe('start');
    expect(run('playing', 'quit-to-title')).toBe('playing');
    expect(run('shop', 'quit-to-title')).toBe('shop');
  });

  it('can be forced to play in debug runs', () => {
    expect(run('start', 'force-play')).toBe('playing');
    expect(run('shop', 'force-play')).toBe('playing');
  });
});

describe('mode rules', () => {
  it('runs the simulation everywhere but the start and pause screens', () => {
    expect(simRuns('start')).toBe(false);
    expect(simRuns('paused')).toBe(false);
    expect(simRuns('playing')).toBe(true);
    expect(simRuns('shop')).toBe(true);
    expect(simRuns('resuming')).toBe(true);
  });

  it('only takes world input while playing', () => {
    expect(worldInput('playing')).toBe(true);
    expect(worldInput('shop')).toBe(false);
    expect(worldInput('resuming')).toBe(false);
  });

  it('shows the overlay on the start and pause screens', () => {
    expect(overlayFor('start')).toBe('start');
    expect(overlayFor('paused')).toBe('paused');
    expect(overlayFor('shop')).toBe('hidden');
    expect(overlayFor('playing')).toBe('hidden');
  });
});
