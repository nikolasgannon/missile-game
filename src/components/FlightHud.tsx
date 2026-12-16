import React from 'react';
import { HudSnapshot } from '../game/engine';
import {
  BoosterFlameIcon,
  FinishFlagIcon,
  FuelTankIcon,
  JettisonIcon,
  MissileMiniIcon,
} from './SvgIcons';

interface FlightHudProps {
  hud: HudSnapshot;
  precisionIgnitionUnlocked: boolean;
  onBackToMenu: () => void;
  onTriggerJettison: () => void;
  onSetBoostActive: (active: boolean) => void;
}

export const FlightHud: React.FC<FlightHudProps> = ({
  hud,
  precisionIgnitionUnlocked,
  onBackToMenu,
  onTriggerJettison,
  onSetBoostActive,
}) => {
  const isAiming =
    hud.launchState === 'READY_TO_AIM' || hud.launchState === 'SPOOLING_AIM';
  const isSpooling = hud.launchState === 'SPOOLING_AIM';
  const isInFlight = hud.launchState === 'IN_FLIGHT';

  const progressPct = Math.min(
    100,
    Math.max(
      0,
      (hud.distanceMeters / Math.max(1, hud.levelDistanceMeters)) * 100,
    ),
  );

  const fuelBarGradient =
    !hud.engineEnabled && hud.fuelPct > 0
      ? 'from-sky-400 via-cyan-400 to-teal-300'
      : hud.fuelPct > 45
        ? 'from-emerald-500 via-lime-400 to-yellow-300'
        : hud.fuelPct > 18
          ? 'from-orange-500 via-amber-400 to-yellow-300'
          : 'from-red-700 via-red-500 to-orange-400';

  // Rule 2: Ignition Spool Ring SVG calculations
  const spoolRadius = 42;
  const spoolCircumference = 2 * Math.PI * spoolRadius;
  const spoolDashOffset = spoolCircumference * (1 - hud.spoolProgress);
  const spoolColor =
    hud.spoolProgress >= 0.78
      ? '#4ade80'
      : hud.spoolProgress >= 0.45
        ? '#facc15'
        : '#fb923c';

  const isSavingFuel = hud.fuelPct > 0 && !hud.engineEnabled;
  const isEcoBurn = hud.fuelPct > 0 && hud.engineEnabled && hud.fuelBurnRate <= 0.85;
  const isHeavyBurn = hud.fuelPct > 0 && hud.engineEnabled && hud.fuelBurnRate >= 1.18;
  const showSpeedLines = isInFlight && !hud.underwater && hud.momentumLevel > 0.22;
  const speedLineOpacity = showSpeedLines
    ? Math.min(0.68, ((hud.momentumLevel - 0.22) / 0.78) * 0.68)
    : 0;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {/* Earned Gradual Speed-Buildup Side Lines (rewards smooth low-level flying & timed momentum past 140m) */}
      {showSpeedLines && (
        <div
          data-testid="momentum-speed-lines"
          className="pointer-events-none fixed inset-0 overflow-hidden transition-opacity duration-300"
          style={{ opacity: speedLineOpacity }}
        >
          {[
            { side: 'left', offset: '2%', delay: '0s', dur: 0.72, h: 78, w: 2 },
            { side: 'left', offset: '5.5%', delay: '0.24s', dur: 0.58, h: 108, w: 2.5 },
            { side: 'left', offset: '9.5%', delay: '0.46s', dur: 0.84, h: 64, w: 1.5 },
            { side: 'left', offset: '13%', delay: '0.12s', dur: 0.66, h: 88, w: 1.5 },
            { side: 'right', offset: '2%', delay: '0.16s', dur: 0.7, h: 82, w: 2 },
            { side: 'right', offset: '5.5%', delay: '0.38s', dur: 0.56, h: 112, w: 2.5 },
            { side: 'right', offset: '9.5%', delay: '0.06s', dur: 0.82, h: 66, w: 1.5 },
            { side: 'right', offset: '13%', delay: '0.3s', dur: 0.64, h: 90, w: 1.5 },
          ].map((line, idx) => (
            <div
              key={idx}
              className="animate-speed-line absolute top-0 rounded-full bg-gradient-to-b from-transparent via-cyan-100/90 to-transparent"
              style={{
                [line.side]: line.offset,
                width: `${line.w}px`,
                height: `${line.h}px`,
                animationDelay: line.delay,
                animationDuration: `${Math.max(0.34, line.dur - hud.momentumLevel * 0.24).toFixed(2)}s`,
              }}
            />
          ))}
        </div>
      )}
      {/* Rule 2: READY_TO_AIM & SPOOLING_AIM Hold-to-Aim Rail Pitch + Ignition Ring */}
      {isAiming && (
        <>
          <div className="fixed top-[13%] left-1/2 flex -translate-x-1/2 flex-col items-center gap-1.5">
            <div className="relative flex h-20 w-20 items-center justify-center">
              <svg width="80" height="80" viewBox="0 0 96 96">
                <circle
                  cx="48"
                  cy="48"
                  r={spoolRadius}
                  fill="rgba(15, 23, 42, 0.55)"
                  stroke="rgba(255, 255, 255, 0.22)"
                  strokeWidth="7"
                />
                <circle
                  cx="48"
                  cy="48"
                  r={spoolRadius}
                  fill="none"
                  stroke={isSpooling ? spoolColor : '#38bdf8'}
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={spoolCircumference}
                  strokeDashoffset={isSpooling ? spoolDashOffset : spoolCircumference}
                  transform="rotate(-90 48 48)"
                />
              </svg>
              <div className="absolute flex flex-col items-center leading-none">
                <span
                  data-testid="aim-pitch-readout"
                  className="font-arcade arcade-shadow text-lg text-white"
                >
                  {hud.aimPitchDeg}°
                </span>
                <span className="font-hud text-[9px] font-bold tracking-wider text-amber-200">
                  {isSpooling
                    ? `${Math.round(hud.spoolProgress * 100)}%`
                    : 'PITCH'}
                </span>
              </div>
            </div>

            <div className="rounded-full border-2 border-slate-950 bg-slate-900/90 px-3 py-0.5 text-center shadow-[0_3px_0_#020617]">
              <span className="font-arcade arcade-shadow-sm text-[10px] tracking-wide text-amber-300 whitespace-nowrap">
                {isSpooling
                  ? precisionIgnitionUnlocked && hud.spoolProgress >= 0.78
                    ? 'PEAK IGNITION · RELEASE!'
                    : 'DRAG TO AIM · RELEASE TO FIRE'
                  : 'HOLD & DRAG TO AIM · RELEASE'}
              </span>
            </div>
          </div>

          {hud.launchState === 'READY_TO_AIM' && (
            <div
              className="pointer-events-auto fixed left-3 z-20"
              style={{ bottom: 'max(14px, env(safe-area-inset-bottom))' }}
            >
              <button
                type="button"
                aria-label="Back to Upgrade Pad"
                onClick={onBackToMenu}
                className="font-arcade arcade-shadow-sm rounded-xl border-2 border-b-4 border-slate-950 bg-slate-800/95 px-3.5 py-2 text-xs text-white active:translate-y-0.5"
              >
                &lt; PAD
              </button>
            </div>
          )}
        </>
      )}

      {/* Underwater Blue-Tint Diving Overlay with Live Depth Readout */}
      {isInFlight && (hud.underwater || hud.cameraUnderwater) && (
        <div
          data-testid="underwater-overlay"
          className="fixed inset-0 border-[5px] border-cyan-300/55 transition-opacity duration-200"
          style={{
            background:
              'radial-gradient(circle at 50% 45%, rgba(14,165,233,0.16) 35%, rgba(4,62,96,0.58) 100%)',
          }}
        >
          <div className="font-arcade arcade-shadow fixed top-[13%] left-1/2 -translate-x-1/2 rounded-full border-2 border-cyan-300 bg-cyan-950/90 px-3.5 py-1 text-[11px] tracking-widest text-cyan-200 whitespace-nowrap">
            {hud.waterFizzling
              ? 'ENGINE QUENCHED · FIZZLED OUT'
              : `SUBMERGED · DEPTH ${hud.depthMeters}m`}
          </div>
        </div>
      )}

      {/* Brief Waterline Splash / Breach Lens Transition Flash when skimming in or out */}
      {isInFlight && hud.waterTransitionPulse && (
        <div
          data-testid="water-transition-pulse"
          className="fixed inset-0 transition-opacity duration-300"
          style={{
            background:
              hud.waterTransitionPulse === 'enter'
                ? 'linear-gradient(180deg, rgba(186,230,253,0.48) 0%, rgba(14,165,233,0.22) 45%, rgba(6,78,120,0.35) 100%)'
                : 'radial-gradient(circle at 50% 60%, rgba(224,242,254,0.42) 0%, rgba(56,189,248,0.16) 60%, transparent 100%)',
          }}
        />
      )}

      {/* Active Radar Lock / AA Flak Danger Vignette */}
      {isInFlight && hud.radarLockProgress > 0.08 && (
        <div
          className="fixed inset-0 transition-opacity duration-100"
          style={{
            boxShadow: `inset 0 0 ${Math.round(hud.radarLockProgress * 95)}px rgba(239,68,68,${
              0.25 + hud.radarLockProgress * 0.5
            })`,
          }}
        >
          <div className="fixed top-28 left-1/2 flex -translate-x-1/2 flex-col items-center gap-1">
            <span className="font-arcade arcade-shadow text-sm tracking-widest text-red-400">
              AA RADAR LOCK {Math.round(hud.radarLockProgress * 100)}%
            </span>
            <div className="h-2.5 w-44 overflow-hidden rounded-full border-2 border-red-950 bg-slate-950">
              <div
                className="h-full bg-gradient-to-r from-amber-400 to-red-600"
                style={{ width: `${Math.round(hud.radarLockProgress * 100)}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* 3D-Projected Red Corner Target Brackets ([ ]) + Boss Bracket */}
      {isInFlight &&
        hud.projectedTargets.map((t) => (
          <div
            key={t.id}
            className="fixed -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${t.xPct}%`, top: `${t.yPct}%` }}
          >
            <div className="relative flex h-12 w-12 items-center justify-center">
              <span
                className={`absolute top-0 left-0 h-3 w-3 border-t-[3px] border-l-[3px] ${
                  t.isFinish ? 'border-yellow-300' : 'border-red-500'
                }`}
              />
              <span
                className={`absolute top-0 right-0 h-3 w-3 border-t-[3px] border-r-[3px] ${
                  t.isFinish ? 'border-yellow-300' : 'border-red-500'
                }`}
              />
              <span
                className={`absolute bottom-0 left-0 h-3 w-3 border-b-[3px] border-l-[3px] ${
                  t.isFinish ? 'border-yellow-300' : 'border-red-500'
                }`}
              />
              <span
                className={`absolute right-0 bottom-0 h-3 w-3 border-r-[3px] border-b-[3px] ${
                  t.isFinish ? 'border-yellow-300' : 'border-red-500'
                }`}
              />
            </div>
            <div
              className={`font-hud arcade-shadow-sm mt-0.5 text-center text-xs font-bold whitespace-nowrap ${
                t.isFinish ? 'text-yellow-300' : 'text-red-400'
              }`}
            >
              {t.label ?? `${t.distanceMeters}m`}
            </div>
          </div>
        ))}

      {/* Left Edge: Vertical Finish-Flag Progress Bar */}
      {isInFlight && (
        <div
          className="fixed top-1/2 left-2.5 flex -translate-y-1/2 flex-col items-center gap-1.5"
          aria-label="Flight Distance Progress"
        >
          <div className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-slate-950 bg-lime-500 shadow-[0_2px_0_#14532d]">
            <FinishFlagIcon className="h-4 w-4" />
          </div>
          <div className="relative h-52 w-3.5 overflow-visible rounded-full border-2 border-slate-950 bg-slate-900/85 shadow-[0_2px_8px_rgba(0,0,0,0.55)]">
            <div
              className="absolute inset-x-0 bottom-0 rounded-full bg-gradient-to-t from-sky-400 via-emerald-400 to-yellow-300"
              style={{ height: `${Math.max(4, progressPct)}%` }}
            />
            <div
              className="absolute left-1/2 -translate-x-1/2 translate-y-1/2"
              style={{ bottom: `${progressPct}%` }}
            >
              <MissileMiniIcon className="h-6 w-6 drop-shadow-[0_2px_3px_rgba(0,0,0,0.9)]" />
            </div>
          </div>
          <span className="font-hud arcade-shadow-sm text-[11px] font-bold text-white">
            {hud.distanceMeters}m
          </span>
        </div>
      )}

      {/* Right Edge: Bold Vertical FUEL SIDE BAR + Save/Coast Toggle + Auxiliary Booster Hold Trigger */}
      {isInFlight && (
        <div
          data-testid="fuel-sidebar"
          className="pointer-events-auto fixed top-[52%] right-2 z-20 flex -translate-y-1/2 flex-col items-center gap-1.5"
          style={{ right: 'max(8px, env(safe-area-inset-right))' }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {/* Fuel Header Badge */}
          <div
            className={`flex h-8 w-8 items-center justify-center rounded-full border-2 border-slate-950 shadow-[0_2px_0_#020617] ${
              isSavingFuel
                ? 'bg-cyan-400'
                : hud.fuelPct > 0
                  ? 'bg-amber-500'
                  : 'bg-slate-700'
            }`}
          >
            <FuelTankIcon className="h-5 w-5" />
          </div>

          {/* Vertical Fuel Tank Gauge */}
          <div
            aria-label={`Fuel ${hud.fuelPct}%`}
            className={`relative h-44 w-6 overflow-hidden rounded-full border-[2.5px] bg-slate-950/90 shadow-[0_4px_12px_rgba(0,0,0,0.65)] ${
              isSavingFuel ? 'border-cyan-300' : 'border-slate-950'
            }`}
          >
            <div
              className={`absolute inset-x-0 bottom-0 bg-gradient-to-t transition-[height] duration-75 ${fuelBarGradient}`}
              style={{ height: `${Math.max(0, Math.min(100, hud.fuelPct))}%` }}
            />
            {/* Quarter Tick Marks for instant glanceability */}
            <div className="pointer-events-none absolute inset-x-0 top-1/4 h-[1.5px] bg-slate-950/65" />
            <div className="pointer-events-none absolute inset-x-0 top-1/2 h-[1.5px] bg-slate-950/65" />
            <div className="pointer-events-none absolute inset-x-0 top-3/4 h-[1.5px] bg-slate-950/65" />
          </div>

          <span
            data-testid="fuel-pct-readout"
            className={`font-arcade arcade-shadow-sm text-xs leading-none ${
              isSavingFuel
                ? 'text-cyan-300'
                : hud.fuelPct > 20
                  ? 'text-amber-300'
                  : 'text-red-400'
            }`}
          >
            {hud.fuelPct}%
          </span>

          {/* Hold-to-Burn / Release-to-Save Live Fuel Rate Indicator (no tap button!) */}
          <div
            data-testid="fuel-state-badge"
            className={`font-arcade arcade-shadow-sm flex w-[56px] flex-col items-center justify-center rounded-xl border-2 py-1 text-[9px] leading-tight ${
              hud.fuelPct <= 0
                ? 'border-slate-950 bg-slate-900/85 text-slate-400'
                : isSavingFuel
                  ? 'border-cyan-300 bg-cyan-950/90 text-cyan-200'
                  : isEcoBurn
                    ? 'border-emerald-400 bg-emerald-950/90 text-emerald-200'
                    : isHeavyBurn
                      ? 'border-red-400 bg-red-950/90 text-red-200'
                      : 'border-amber-500 bg-amber-950/90 text-amber-200'
            }`}
          >
            <span>
              {hud.fuelPct <= 0
                ? 'EMPTY'
                : isSavingFuel
                  ? 'SAVING'
                  : `${hud.fuelBurnRate.toFixed(1)}x`}
            </span>
            <span className="font-hud text-[7.5px] font-bold tracking-tight text-white/90">
              {hud.fuelPct <= 0
                ? 'GLIDE'
                : isSavingFuel
                  ? 'HOLD BURN'
                  : isEcoBurn
                    ? 'ECO FLOW'
                    : isHeavyBurn
                      ? 'HIGH BURN'
                      : 'BURNING'}
            </span>
          </div>

          {/* Gem-Unlocked Auxiliary BOOSTER Hold Control (works even at 0% Fuel!) */}
          {hud.boosterLevel > 0 && (
            <button
              type="button"
              tabIndex={-1}
              data-testid="boost-btn"
              disabled={hud.boosterPct <= 0}
              aria-label={`Hold Auxiliary Booster (${hud.boosterPct}%)`}
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture?.(e.pointerId);
                onSetBoostActive(true);
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                onSetBoostActive(false);
              }}
              onPointerCancel={(e) => {
                e.stopPropagation();
                onSetBoostActive(false);
              }}
              onPointerLeave={() => onSetBoostActive(false)}
              className={`relative mt-1 flex w-[56px] flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-b-[4px] py-1.5 active:translate-y-0.5 ${
                hud.boosterPct <= 0
                  ? 'border-slate-950 bg-slate-800/85 text-slate-400'
                  : hud.boosting
                    ? 'border-cyan-200 bg-gradient-to-b from-cyan-300 via-violet-500 to-fuchsia-700 text-white shadow-[0_0_16px_rgba(34,211,238,0.85)]'
                    : 'border-indigo-950 bg-gradient-to-b from-violet-500 via-purple-600 to-indigo-800 text-white shadow-[0_3px_0_#1e1b4b]'
              }`}
            >
              {/* Booster Charge Fill Bar */}
              <div
                className="pointer-events-none absolute inset-x-0 bottom-0 bg-cyan-400/35"
                style={{ height: `${hud.boosterPct}%` }}
              />
              <BoosterFlameIcon className="relative z-10 h-4 w-4" />
              <span className="font-arcade arcade-shadow-sm relative z-10 text-[9px] leading-none">
                BOOST
              </span>
              <span className="font-hud relative z-10 text-[9px] font-bold text-cyan-200">
                {hud.boosterPct}%
              </span>
            </button>
          )}
        </div>
      )}

      {/* Floating Speed (km/h) & Flight State Cues */}
      {isInFlight && (
        <div className="fixed top-[20%] left-1/2 flex -translate-x-1/2 flex-col items-center gap-1">
          <div className="font-arcade arcade-shadow flex items-baseline gap-1 text-[clamp(1.25rem,4.2vw,1.85rem)] text-white">
            <span>{hud.speedKmh}</span>
            <span className="font-hud text-xs font-bold text-amber-300">
              km/h
            </span>
          </div>
          {hud.waterFizzling ? (
            <span className="font-arcade arcade-shadow-sm text-xs tracking-wider text-cyan-200">
              WATER QUENCH · FIZZLED OUT
            </span>
          ) : hud.boosting ? (
            <span
              data-testid="boosting-banner"
              className="font-arcade arcade-shadow-sm rounded-full border border-cyan-300 bg-violet-950/90 px-2.5 py-0.5 text-[11px] tracking-wider text-cyan-200"
            >
              AUX BOOSTER · HOLD TRIM!
            </span>
          ) : hud.skidding ? (
            <span className="font-arcade arcade-shadow-sm text-xs tracking-wider text-orange-400">
              TERRAIN SKID!
            </span>
          ) : hud.stalling ? (
            <span
              data-testid="stall-warning"
              className="font-arcade arcade-shadow-sm rounded-full border border-red-400/70 bg-red-950/85 px-2.5 py-0.5 text-[11px] tracking-wider text-red-300"
            >
              STALL · NOSE DOWN!
            </span>
          ) : hud.speedSurgeActive ? (
            <span
              data-testid="momentum-surge-banner"
              className="font-arcade arcade-shadow-sm rounded-full border border-emerald-300 bg-emerald-950/85 px-2.5 py-0.5 text-[11px] tracking-wider text-emerald-200"
            >
              MOMENTUM SURGE!
            </span>
          ) : isSavingFuel ? (
            <span
              data-testid="coasting-banner"
              className="font-arcade arcade-shadow-sm rounded-full border border-cyan-400/70 bg-slate-950/80 px-2.5 py-0.5 text-[11px] tracking-wider text-cyan-200"
            >
              GLIDING · SAVING FUEL
            </span>
          ) : hud.fuelCutoff ? (
            <span className="font-arcade arcade-shadow-sm text-[11px] tracking-wider text-sky-200">
              FUEL CUTOFF · BALLISTIC GLIDE
            </span>
          ) : hud.momentumLevel >= 0.35 ? (
            <span
              data-testid="momentum-flow-banner"
              className="font-arcade arcade-shadow-sm rounded-full border border-sky-300/80 bg-slate-950/75 px-2.5 py-0.5 text-[10px] tracking-wider text-sky-200"
            >
              SPEED FLOW {Math.round(hud.momentumLevel * 100)}%
            </span>
          ) : null}
          {hud.windKmh >= 6 && !hud.skidding && !hud.underwater && (
            <span
              data-testid="wind-readout"
              className="font-hud arcade-shadow-sm text-[11px] font-bold tracking-wide text-cyan-200"
            >
              WIND {hud.windDir < 0 ? '←' : '→'} {hud.windKmh} km/h
            </span>
          )}
          {hud.groundSkimSeconds > 0 && !hud.skidding && (
            <span className="font-arcade arcade-shadow-sm text-xs tracking-wider text-lime-300">
              SKIM BONUS +{hud.groundSkimSeconds}s
            </span>
          )}
        </div>
      )}

      {/* Active Tech Lab Hardware Button: Stage Jettison */}
      {hud.stageJettisonAvailable && (
        <div
          className="pointer-events-auto fixed left-1/2 -translate-x-1/2"
          style={{ bottom: 'max(24px, env(safe-area-inset-bottom))' }}
        >
          <button
            type="button"
            tabIndex={-1}
            aria-label="Activate Stage Jettison"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              e.currentTarget.blur();
              onTriggerJettison();
            }}
            className="flex items-center gap-2 rounded-2xl border-2 border-b-[5px] border-sky-950 bg-gradient-to-b from-cyan-400 via-sky-500 to-blue-700 px-4 py-2 text-white shadow-[0_4px_0_#082f49] active:translate-y-1"
          >
            <JettisonIcon className="h-5 w-5" />
            <span className="font-arcade arcade-shadow-sm text-xs tracking-wide">
              JETTISON
            </span>
          </button>
        </div>
      )}
    </div>
  );
};

