import type { WeatherKind } from '../lib/weather';

type Phase = 'dawn' | 'day' | 'dusk' | 'night';

interface Props {
  phase: Phase;
  /** Real weather; undefined draws a plain clear sky for the time of day. */
  kind?: WeatherKind;
}

const STARS: [number, number, number][] = [
  [40, 30, 1.6], [92, 62, 1.2], [150, 24, 1.8], [205, 70, 1.3], [250, 22, 1.5],
  [30, 110, 1.3], [118, 128, 1.1], [220, 120, 1.4], [330, 96, 1.2], [372, 40, 1.5],
];

// Overcast skies hide the sun and dim the moon.
const COVERED = new Set<WeatherKind>(['cloudy', 'fog', 'drizzle', 'rain', 'storm', 'snow']);
const WET = new Set<WeatherKind>(['drizzle', 'rain', 'storm']);

function Cloud({ x, y, s = 1, dark = false, drift = 0 }: { x: number; y: number; s?: number; dark?: boolean; drift?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <g className={`sky-cloud-drift sky-cloud-drift-${drift}`}>
        <g className={`sky-cloud${dark ? ' is-dark' : ''}`}>
          <circle cx="0" cy="0" r="15" />
          <circle cx="20" cy="-9" r="19" />
          <circle cx="44" cy="-1" r="15" />
          <rect x="-15" y="-1" width="74" height="16" rx="8" />
        </g>
      </g>
    </g>
  );
}

function Drops({ count, heavy }: { count: number; heavy: boolean }) {
  return (
    <g className="sky-rain">
      {Array.from({ length: count }, (_, i) => {
        const x = 18 + ((i * 397) % 364);
        const y = 60 + ((i * 53) % 70);
        return (
          <line
            key={i}
            x1={x} y1={y} x2={x - 4} y2={y + (heavy ? 16 : 11)}
            className="sky-drop"
            style={{ animationDelay: `${-(i % 7) * 0.17}s`, animationDuration: `${heavy ? 0.7 : 1.1}s` }}
          />
        );
      })}
    </g>
  );
}

/** Scenery behind the Dashboard hero: sun / moon, stars, clouds, rain, fog, lightning. */
export function HeroSky({ phase, kind = 'clear' }: Props) {
  const night = phase === 'night';
  const covered = COVERED.has(kind);
  const wet = WET.has(kind);
  const showStars = night && (kind === 'clear' || kind === 'partly');

  return (
    <svg className="hero-sky" viewBox="0 0 400 200" preserveAspectRatio="xMaxYMin slice" aria-hidden="true">
      <defs>
        {/* one hero per page, so fixed ids are safe; colours come from CSS (stop-color) */}
        <linearGradient id="sky-cloud-light" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="sky-stop-light-top" />
          <stop offset="1" className="sky-stop-light-bottom" />
        </linearGradient>
        <linearGradient id="sky-cloud-dark" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="sky-stop-dark-top" />
          <stop offset="1" className="sky-stop-dark-bottom" />
        </linearGradient>
      </defs>
      {showStars && (
        <g className="sky-stars">
          {STARS.map(([x, y, r], i) => (
            <circle key={i} cx={x} cy={y} r={r} style={{ animationDelay: `${(i % 5) * 0.7}s` }} />
          ))}
        </g>
      )}

      {/* sun or moon */}
      <g className={`sky-body${covered ? ' is-covered' : ''}`} transform="translate(262 46)">
        <circle r="52" className="sky-glow" />
        {night ? (
          <>
            <circle r="21" className="sky-orb" />
            <circle cx="-7" cy="-5" r="4" className="sky-crater" />
            <circle cx="6" cy="7" r="3" className="sky-crater" />
            <circle cx="8" cy="-8" r="2" className="sky-crater" />
          </>
        ) : (
          <>
            <g className="sky-rays">
              {Array.from({ length: 10 }, (_, i) => (
                <line key={i} x1="0" y1="-30" x2="0" y2="-40" transform={`rotate(${i * 36})`} />
              ))}
            </g>
            <circle r="21" className="sky-orb" />
          </>
        )}
      </g>

      {/* clouds */}
      {kind === 'partly' && (
        <>
          <Cloud x={236} y={70} s={1.05} drift={1} />
          <Cloud x={150} y={28} s={0.6} drift={2} />
        </>
      )}
      {kind === 'cloudy' && (
        <>
          <Cloud x={196} y={50} s={1.5} dark drift={1} />
          <Cloud x={300} y={98} s={1.1} drift={2} />
          <Cloud x={120} y={30} s={0.9} drift={3} />
        </>
      )}
      {wet && (
        <>
          <Cloud x={180} y={46} s={1.6} dark drift={1} />
          <Cloud x={292} y={80} s={1.2} dark drift={3} />
          <Cloud x={100} y={30} s={1} dark drift={2} />
          <Drops count={kind === 'drizzle' ? 14 : 26} heavy={kind !== 'drizzle'} />
        </>
      )}
      {kind === 'storm' && <polygon className="sky-bolt" points="222,70 206,102 220,102 212,130 242,90 226,90 236,70" />}
      {kind === 'snow' && (
        <>
          <Cloud x={186} y={48} s={1.5} drift={1} />
          <Cloud x={296} y={82} s={1.1} drift={2} />
          <g className="sky-snow">
            {Array.from({ length: 22 }, (_, i) => (
              <circle key={i} cx={14 + ((i * 331) % 372)} cy={70 + ((i * 47) % 60)} r={1.6 + (i % 3) * 0.5} style={{ animationDelay: `${-(i % 9) * 0.45}s` }} />
            ))}
          </g>
        </>
      )}
      {kind === 'fog' && (
        <g className="sky-fog">
          <rect x="-20" y="30" width="300" height="14" rx="7" />
          <rect x="120" y="62" width="300" height="14" rx="7" />
          <rect x="-40" y="96" width="320" height="14" rx="7" />
          <rect x="90" y="130" width="330" height="14" rx="7" />
        </g>
      )}
    </svg>
  );
}
