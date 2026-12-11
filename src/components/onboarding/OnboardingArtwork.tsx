import { useId } from 'react';

interface OnboardingArtworkProps {
  activeSlide: number;
}

interface WedgeSegment {
  id: string;
  startDeg: number;
  endDeg: number;
  imageUrl: string;
  label: string;
  imgX: number;
  imgY: number;
  imgSize: number;
}

const SEGMENTS: WedgeSegment[] = [
  {
    id: 'seg-1',
    startDeg: -104,
    endDeg: -63,
    imageUrl: '/artwork/vocal-crimson-blue.jpg',
    label: 'Live rock vocalist under blue and crimson stage lighting',
    imgX: -35,
    imgY: 16,
    imgSize: 215,
  },
  {
    id: 'seg-2',
    startDeg: -61,
    endDeg: -20,
    imageUrl: '/artwork/studio-vocal-warm.jpg',
    label: 'Studio vocalist wearing headphones near condenser microphone',
    imgX: 72,
    imgY: 54,
    imgSize: 225,
  },
  {
    id: 'seg-3',
    startDeg: -18,
    endDeg: 22,
    imageUrl: '/artwork/stage-trending-hero.jpg',
    label: 'Indie singer silhouette bathed in amber stage spotlight',
    imgX: 118,
    imgY: 205,
    imgSize: 235,
  },
  {
    id: 'seg-4',
    startDeg: 24,
    endDeg: 64,
    imageUrl: '/artwork/soul-jazz-vocal.jpg',
    label: 'Soul and jazz vocalist in tinted sunglasses in warm studio light',
    imgX: 60,
    imgY: 365,
    imgSize: 225,
  },
  {
    id: 'seg-5',
    startDeg: 66,
    endDeg: 106,
    imageUrl: '/artwork/indie-female-vocal.jpg',
    label: 'Indie female vocalist performing at vintage stage microphone',
    imgX: -52,
    imgY: 438,
    imgSize: 210,
  },
];

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeAnnularSector(
  cx: number,
  cy: number,
  innerR: number,
  outerR: number,
  startDeg: number,
  endDeg: number
): string {
  const outerStart = polarToCartesian(cx, cy, outerR, startDeg);
  const outerEnd = polarToCartesian(cx, cy, outerR, endDeg);
  const innerEnd = polarToCartesian(cx, cy, innerR, endDeg);
  const innerStart = polarToCartesian(cx, cy, innerR, startDeg);
  const largeArc = endDeg - startDeg <= 180 ? '0' : '1';

  return [
    `M ${outerStart.x.toFixed(2)} ${outerStart.y.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${outerEnd.x.toFixed(2)} ${outerEnd.y.toFixed(2)}`,
    `L ${innerEnd.x.toFixed(2)} ${innerEnd.y.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${innerStart.x.toFixed(2)} ${innerStart.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

export function OnboardingArtwork({ activeSlide }: OnboardingArtworkProps) {
  const uid = useId().replace(/:/g, '');
  const cx = 4;
  const cy = 310;
  const innerR = 176;
  const outerR = 304;

  // Rotate segment order subtly per slide for live visual progression
  const rotatedSegments = SEGMENTS.map((seg, idx) => {
    const shifted = SEGMENTS[(idx + activeSlide) % SEGMENTS.length];
    return { ...seg, imageUrl: shifted.imageUrl, label: shifted.label };
  });

  return (
    <svg
      viewBox="0 0 390 620"
      className="v-onboarding-wheel-svg"
      role="img"
      aria-label="VELORA circular collage featuring five diverse live and studio music artist performances"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}
    >
      <defs>
        <radialGradient id={`${uid}-inner-disc`} cx="35%" cy="40%" r="72%">
          <stop offset="0%" stopColor="#1d2426" stopOpacity="0.96" />
          <stop offset="55%" stopColor="#0e1114" stopOpacity="0.97" />
          <stop offset="100%" stopColor="#07080a" stopOpacity="0.99" />
        </radialGradient>

        <radialGradient id={`${uid}-rim-glow`} cx="15%" cy="50%" r="85%">
          <stop offset="50%" stopColor="var(--v-accent)" stopOpacity="0" />
          <stop offset="92%" stopColor="var(--v-accent)" stopOpacity="0.16" />
          <stop offset="100%" stopColor="var(--v-accent)" stopOpacity="0" />
        </radialGradient>

        {rotatedSegments.map((seg) => (
          <clipPath key={seg.id} id={`${uid}-${seg.id}`}>
            <path d={describeAnnularSector(cx, cy, innerR + 4, outerR, seg.startDeg, seg.endDeg)} />
          </clipPath>
        ))}
      </defs>

      {/* Outer atmospheric glow */}
      <circle cx={cx} cy={cy} r={outerR + 14} fill={`url(#${uid}-rim-glow)`} aria-hidden="true" />

      {/* Five radial photographic segments */}
      <g aria-hidden="true">
        {rotatedSegments.map((seg) => (
          <g key={seg.id} clipPath={`url(#${uid}-${seg.id})`}>
            <image
              href={seg.imageUrl}
              x={seg.imgX}
              y={seg.imgY}
              width={seg.imgSize}
              height={seg.imgSize}
              preserveAspectRatio="xMidYMid slice"
            />
            <path
              d={describeAnnularSector(cx, cy, innerR + 4, outerR, seg.startDeg, seg.endDeg)}
              fill="none"
              stroke="rgba(255, 255, 255, 0.24)"
              strokeWidth="1.2"
            />
          </g>
        ))}
      </g>

      {/* Inner frosted dark circle for editorial headline */}
      <circle
        cx={cx}
        cy={cy}
        r={innerR}
        fill={`url(#${uid}-inner-disc)`}
        stroke="rgba(255, 255, 255, 0.1)"
        strokeWidth="1"
        aria-hidden="true"
      />
    </svg>
  );
}
