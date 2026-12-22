import React from 'react';

// Every drawing is made on a 120 x 80 sheet. `a` is one side of the family,
// `b` the other, `n` a person who belongs to neither.
const FILL = {
  a: 'fill-[hsl(var(--male))]',
  b: 'fill-[hsl(var(--female))]',
  n: 'fill-[hsl(var(--unknown))]',
};

const Box = ({ x, y, w = 18, h = 10, c = 'n', r = 2.5 }) => (
  <rect x={x} y={y} width={w} height={h} rx={r} className={FILL[c]} />
);
const Line = ({ d }) => <path d={d} className="fill-none stroke-muted-foreground" strokeOpacity={0.55} strokeWidth={1.2} />;

function polar(cx, cy, r, degrees) {
  const angle = (degrees * Math.PI) / 180;
  return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
}

/** One slice of a ring, from `from` to `to` degrees, with a gap around it. */
function Slice({ cx, cy, inner, outer, from, to, c, gap = 1.6 }) {
  const [x1, y1] = polar(cx, cy, outer, from + gap);
  const [x2, y2] = polar(cx, cy, outer, to - gap);
  const [x3, y3] = polar(cx, cy, inner, to - gap);
  const [x4, y4] = polar(cx, cy, inner, from + gap);
  const large = to - from > 180 ? 1 : 0;
  return <path d={`M${x1} ${y1}A${outer} ${outer} 0 ${large} 1 ${x2} ${y2}L${x3} ${y3}A${inner} ${inner} 0 ${large} 0 ${x4} ${y4}Z`} className={FILL[c]} />;
}

function rings(cx, cy, start, sweep, sizes) {
  return sizes.flatMap(([inner, outer, slices]) => Array.from({ length: slices }, (_, index) => {
    const step = sweep / slices;
    return (
      <Slice
        key={`${inner}-${index}`}
        cx={cx} cy={cy} inner={inner} outer={outer}
        from={start + index * step} to={start + (index + 1) * step}
        c={index < slices / 2 ? 'a' : 'b'}
      />
    );
  }));
}

function hTree(x, y, size, depth, horizontal, c) {
  if (!depth) return [];
  const [dx, dy] = horizontal ? [size, 0] : [0, size];
  return [
    <Line key={`${x}-${y}-l`} d={`M${x - dx} ${y - dy}L${x + dx} ${y + dy}`} />,
    ...[-1, 1].flatMap((side) => {
      const colour = c || (side < 0 ? 'a' : 'b');
      const [px, py] = [x + dx * side, y + dy * side];
      return [
        ...hTree(px, py, size * (horizontal ? 0.75 : 0.68), depth - 1, !horizontal, colour),
        <circle key={`${px}-${py}`} cx={px} cy={py} r={1.4 + depth * 0.6} className={FILL[colour]} />,
      ];
    }),
  ];
}

function branch(x, y, length, angle, depth, c) {
  if (!depth) return [];
  const [x2, y2] = polar(x, y, length, angle);
  return [
    <path key={`${x2}-${y2}`} d={`M${x} ${y}L${x2} ${y2}`} className="fill-none stroke-muted-foreground" strokeOpacity={0.55} strokeWidth={0.6 + depth * 0.7} strokeLinecap="round" />,
    ...[-1, 1].flatMap((side) => branch(x2, y2, length * 0.72, angle + side * 27, depth - 1, c || (side < 0 ? 'a' : 'b'))),
    depth <= 2 ? <circle key={`${x2}-${y2}-c`} cx={x2} cy={y2} r={3} className={FILL[c || 'n']} /> : null,
  ];
}

const DRAWINGS = {
  ancestor: () => (
    <>
      <Line d="M26 40H36M36 22V58M36 22H48M36 58H48M66 22H74M74 13V31M74 13H86M74 31H86M66 58H74M74 49V67M74 49H86M74 67H86" />
      <Box x={8} y={35} />
      <Box x={48} y={17} c="a" /><Box x={48} y={53} c="b" />
      <Box x={86} y={8} c="a" /><Box x={86} y={26} c="b" /><Box x={86} y={44} c="a" /><Box x={86} y={62} c="b" />
    </>
  ),
  descendant: () => (
    <>
      <Line d="M60 18V27M24 27H96M24 27V35M60 27V35M96 27V35M24 45V53M12 53H36M12 53V60M36 53V60M96 45V53M84 53H108M84 53V60M108 53V60" />
      <Box x={51} y={8} />
      <Box x={15} y={35} c="a" /><Box x={51} y={35} c="b" /><Box x={87} y={35} c="a" />
      {[3, 27, 75, 99].map((x, index) => <Box key={x} x={x} y={60} c={index % 2 ? 'a' : 'b'} />)}
    </>
  ),
  hourglass: () => (
    <>
      <Line d="M36 16V24M84 16V24M36 24H84M60 24V35M60 45V56M30 56H90M30 56V64M60 56V64M90 56V64" />
      <Box x={27} y={6} c="a" /><Box x={75} y={6} c="b" />
      <Box x={51} y={35} />
      <Box x={21} y={64} c="b" /><Box x={51} y={64} c="a" /><Box x={81} y={64} c="b" />
    </>
  ),
  symmetrical: () => (
    <>
      <Line d="M51 40H42M42 24V56M42 24H30M42 56H30M69 40H78M78 16V64M78 16H90M78 40H90M78 64H90" />
      <Box x={51} y={35} />
      <Box x={12} y={19} c="a" /><Box x={12} y={51} c="b" />
      <Box x={90} y={11} c="a" /><Box x={90} y={35} c="b" /><Box x={90} y={59} c="a" />
    </>
  ),
  'family-chart': () => (
    <>
      <Line d="M22 19H38M82 19H98M30 19V30H48V38M90 19V30H72V38M46 43H74M60 43V56M36 56H84M36 56V63M84 56V63" />
      <Box x={6} y={14} w={16} c="a" /><Box x={38} y={14} w={16} c="b" /><Box x={66} y={14} w={16} c="a" /><Box x={98} y={14} w={16} c="b" />
      <Box x={38} y={38} w={18} c="a" /><Box x={64} y={38} w={18} c="b" />
      <Box x={27} y={63} c="b" /><Box x={75} y={63} c="a" />
    </>
  ),
  tree: () => (
    <>
      <Line d="M20 18V30M10 30H32M10 30V38M32 30V38M56 18V30M48 30H66M48 30V38M66 30V38M66 46V56M58 56H76M58 56V62M76 56V62M100 18V30M92 30H108M92 30V38M108 30V38" />
      {[[13, 10, 'a'], [49, 10, 'b'], [93, 10, 'a'], [3, 38, 'b'], [25, 38, 'a'], [41, 38, 'a'], [59, 38, 'b'], [51, 62, 'a'], [69, 62, 'b'], [85, 38, 'a'], [101, 38, 'b']].map(([x, y, c]) => <Box key={`${x}-${y}`} x={x} y={y} w={14} h={8} c={c} />)}
    </>
  ),
  virtual: () => (
    <>
      {[[62, 0.35], [44, 0.55], [26, 0.75]].map(([y, o]) => <ellipse key={y} cx={60} cy={y} rx={50 - (62 - y) * 0.5} ry={9} className="fill-muted-foreground" fillOpacity={o * 0.35} />)}
      <Line d="M60 60L36 43M60 60L84 43M36 43L28 25M36 43L48 25M84 43L74 25M84 43L94 25" />
      <circle cx={60} cy={60} r={6} className={FILL.n} />
      <circle cx={36} cy={43} r={5} className={FILL.a} /><circle cx={84} cy={43} r={5} className={FILL.b} />
      {[28, 48, 74, 94].map((x, index) => <circle key={x} cx={x} cy={24} r={4} className={FILL[index % 2 ? 'b' : 'a']} />)}
    </>
  ),
  'double-ancestor': () => (
    <>
      <Line d="M48 40H72M30 40H26M26 22V58M26 22H20M26 58H20M90 40H94M94 22V58M94 22H100M94 58H100" />
      <Box x={30} y={35} c="a" /><Box x={72} y={35} c="b" />
      <Box x={4} y={17} w={16} c="a" /><Box x={4} y={53} w={16} c="b" />
      <Box x={100} y={17} w={16} c="a" /><Box x={100} y={53} w={16} c="b" />
    </>
  ),
  fan: () => (
    <>
      {rings(60, 68, 180, 180, [[13, 27, 2], [28, 42, 4], [43, 57, 8]])}
      <circle cx={60} cy={67} r={10} className={FILL.n} />
    </>
  ),
  circular: () => (
    <>
      {rings(60, 40, 90, 360, [[10, 18, 2], [19, 27, 4], [28, 36, 8]])}
      <circle cx={60} cy={40} r={8} className={FILL.n} />
    </>
  ),
  'radial-descendant': () => (
    <>
      {Array.from({ length: 10 }, (_, index) => {
        const angle = index * 36;
        const inner = polar(60, 40, 17, Math.floor(index / 2) * 72 + 18);
        const outer = polar(60, 40, 33, angle);
        return (
          <React.Fragment key={index}>
            <Line d={`M60 40L${inner[0]} ${inner[1]}L${outer[0]} ${outer[1]}`} />
            <circle cx={inner[0]} cy={inner[1]} r={3.2} className={FILL[index % 4 < 2 ? 'a' : 'b']} />
            <circle cx={outer[0]} cy={outer[1]} r={3} className={FILL[index % 2 ? 'b' : 'a']} />
          </React.Fragment>
        );
      })}
      <circle cx={60} cy={40} r={6} className={FILL.n} />
    </>
  ),
  'square-tree': () => (
    <>
      <Box x={24} y={4} w={35} h={35} c="a" /><Box x={24} y={41} w={35} h={35} c="b" />
      <Box x={61} y={4} w={17} h={35} c="a" /><Box x={61} y={41} w={17} h={35} c="b" />
      {[4, 22, 41, 59].map((y, index) => <Box key={y} x={80} y={y} w={16} h={17} c={index % 2 ? 'b' : 'a'} />)}
    </>
  ),
  'fractal-h-tree': () => <>{hTree(60, 40, 26, 5, true)}<circle cx={60} cy={40} r={5} className={FILL.n} /></>,
  'fractal-tree': () => <>{branch(60, 78, 22, -90, 5)}</>,
  relationship: () => (
    <>
      <Line d="M18 55V25H43M61 25H77M95 25H103V55" />
      <Box x={9} y={55} c="a" /><Box x={43} y={20} c="b" /><Box x={77} y={20} c="a" /><Box x={94} y={55} c="b" />
    </>
  ),
  genogram: () => (
    <>
      <Line d="M42 18H78M60 18V44M34 44H86M34 44V54M60 44V54M86 44V54" />
      <rect x={28} y={11} width={14} height={14} rx={1.5} className={FILL.a} />
      <circle cx={85} cy={18} r={7.5} className={FILL.b} />
      <circle cx={34} cy={61} r={7} className={FILL.b} />
      <rect x={53} y={54} width={14} height={14} rx={1.5} className={FILL.a} />
      <circle cx={86} cy={61} r={7} className={FILL.b} />
    </>
  ),
  sociogram: () => (
    <>
      <Line d="M60 40L28 20M60 40L94 16M60 40L100 52M60 40L70 70M60 40L24 58M28 20L24 58M94 16L100 52" />
      <circle cx={60} cy={40} r={8} className={FILL.n} />
      {[[28, 20, 6, 'a'], [94, 16, 5, 'b'], [100, 52, 6, 'a'], [70, 70, 5, 'b'], [24, 58, 5, 'b']].map(([x, y, r, c]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={r} className={FILL[c]} />)}
    </>
  ),
  timeline: () => (
    <>
      <Line d="M30 6V74M54 6V74M78 6V74M102 6V74" />
      {[[10, 42, 'a'], [24, 50, 'b'], [44, 34, 'a'], [38, 60, 'b'], [66, 44, 'a']].map(([x, w, c], index) => <Box key={x} x={x} y={8 + index * 14} w={w} h={7} r={3.5} c={c} />)}
      {[[28, 11.5], [50, 25.5], [62, 39.5], [82, 53.5]].map(([x, y]) => <circle key={x} cx={x} cy={y} r={2} className="fill-card" />)}
    </>
  ),
  lifespan: () => (
    <>
      <Line d="M8 74H112" />
      {[[8, 58, 'n'], [22, 50, 'a'], [32, 56, 'b'], [46, 40, 'a'], [54, 48, 'b'], [70, 36, 'a'], [80, 30, 'b']].map(([x, w, c], index) => <Box key={x} x={x} y={8 + index * 9} w={w} h={5} r={2.5} c={c} />)}
    </>
  ),
  statistics: () => (
    <>
      <Slice cx={34} cy={40} inner={13} outer={25} from={-90} to={110} c="a" /><Slice cx={34} cy={40} inner={13} outer={25} from={110} to={270} c="b" />
      {[42, 32, 24, 14].map((w, index) => <Box key={w} x={70} y={17 + index * 13} w={w} h={7} c={index % 2 ? 'b' : 'a'} />)}
    </>
  ),
  distribution: () => (
    <>
      <Line d="M10 72H110" />
      {[20, 34, 52, 60, 44, 28, 16].map((h, index) => <Box key={index} x={14 + index * 13.5} y={71 - h} w={10} h={h} c={index % 2 ? 'b' : 'a'} />)}
    </>
  ),
};

/**
 * A small drawing of what a chart type looks like. Charts that grow sideways
 * are turned round for a language read from the right, as the charts are.
 */
export function ChartThumbnail({ type, className }) {
  const Drawing = DRAWINGS[type];
  if (!Drawing) return null;
  return (
    <svg viewBox="0 0 120 80" aria-hidden="true" className={`${className || ''} rtl:-scale-x-100`}>
      <Drawing />
    </svg>
  );
}

export const THUMBNAIL_TYPES = Object.keys(DRAWINGS);
export default ChartThumbnail;
