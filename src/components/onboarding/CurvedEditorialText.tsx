import { useId } from 'react';

interface CurvedEditorialTextProps {
  activeSlide: number;
}

const LYRIC_SETS = [
  [
    '♫  We Dance Together Where Time Feels Frozen In Soft Silence',
    '♫  Heartbeats Whisper Secrets Gently Across The Endless Midnight Sky',
    '♫  Even as seasons change around us, I hold onto the tune reminding me you',
    '♫  When the night grows quiet, my heart searches softly for the melodies you once left behind',
  ],
  [
    '♫  Every Harmonic Detail Preserved In Deep Crimson Stillness',
    '♫  Resonance Moves Gently Through Warm Studio Air And Candlelight',
    '♫  Pure Uncompressed Frequencies Reveal Every Breath Between The Strings',
    '♫  Listen closer to the space where silence meets the resonance of true sound',
  ],
  [
    '♫  From Intimate Indian Ragas To Late Night Jazz Rooms',
    '♫  Your Personal Library Flows Effortlessly Across Every Room',
    '♫  Curated Collections Crafted For Deep Unhurried Listening',
    '♫  Enter your private listening room and feel every song come alive around you',
  ],
];

function describeArc(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const startRad = (startDeg * Math.PI) / 180;
  const endRad = (endDeg * Math.PI) / 180;
  const x1 = cx + r * Math.cos(startRad);
  const y1 = cy + r * Math.sin(startRad);
  const x2 = cx + r * Math.cos(endRad);
  const y2 = cy + r * Math.sin(endRad);
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

export function CurvedEditorialText({ activeSlide }: CurvedEditorialTextProps) {
  const uid = useId().replace(/:/g, '');
  const lines = LYRIC_SETS[activeSlide % LYRIC_SETS.length];

  const cx = 4;
  const cy = 310;
  const rings = [
    { r: 362, start: -76, end: 22, opacity: 0.36, size: 8.8 },
    { r: 347, start: -78, end: 26, opacity: 0.52, size: 9.1 },
    { r: 332, start: -80, end: 28, opacity: 0.7, size: 9.4 },
    { r: 317, start: -82, end: 34, opacity: 0.95, size: 9.9 },
  ];

  return (
    <svg
      viewBox="0 0 390 620"
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        overflow: 'visible',
      }}
    >
      <defs>
        {rings.map((ring, idx) => (
          <path
            key={idx}
            id={`${uid}-arc-${idx}`}
            d={describeArc(cx, cy, ring.r, ring.start, ring.end)}
          />
        ))}
      </defs>

      {rings.map((ring, idx) => (
        <text
          key={idx}
          fill="#ffffff"
          fillOpacity={ring.opacity}
          fontSize={ring.size}
          fontWeight={idx === 3 ? 500 : 400}
          letterSpacing="0.015em"
        >
          <textPath href={`#${uid}-arc-${idx}`} startOffset="4%">
            {lines[idx]}
          </textPath>
        </text>
      ))}
    </svg>
  );
}
