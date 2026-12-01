import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';

// Crisp, saturated tabletop figurine inks so athletes pop off warm-paper pastel backdrops.
const inks: Record<string, readonly [string, string, string]> = {
  '#ffda27': ['#fff27d', '#ffda27', '#e5a312'],
  '#f44735': ['#ff7d68', '#f44735', '#c82b20'],
  '#254de4': ['#6e95ff', '#2f5af2', '#1d39a8'],
  '#f6a8d0': ['#ffc7e4', '#f696ca', '#d45a9a'],
  '#b5d66b': ['#d9f482', '#aed84f', '#6b9d2c'],
  '#fffdf4': ['#ffffff', '#fff9e6', '#e8dbb9'],
  '#ef9544': ['#ffc97d', '#f59536', '#c7611c'],
  '#9b73c7': ['#d8beff', '#a87ce6', '#7247ad'],
  '#a46b45': ['#e0ae82', '#b97846', '#7e4c2a'],
  '#aebbc5': ['#e2edf2', '#a8c0ce', '#638091'],
  '#87bbd6': ['#c4ebff', '#7ec0e6', '#468ab5'],
  '#c6d2cf': ['#f2f7f5', '#c2d6d0', '#82a29b'],
  '#f19a2b': ['#ffd070', '#f79c22', '#c26912'],
  '#ef83b6': ['#ffb8dc', '#f27ab4', '#bd4680'],
  '#8656a4': ['#c9a6f0', '#9662cc', '#60358f'],
  '#9664bb': ['#d6b6fa', '#a56ee0', '#6d3da1'],
  '#478ac4': ['#98d0ff', '#4b95dc', '#2a629c'],
  '#168a55': ['#6ed9a3', '#22a367', '#136e45'],
  '#a6a34c': ['#e6e37d', '#b8b546', '#7c7b27'],
  '#dfe5cb': ['#f7fce0', '#dce8b5', '#a8bd78'],
  '#a07b46': ['#e3c083', '#b88b48', '#7d5924'],
};

const INK_LINE = '#25464c';

type DrawingProps = { fill?: string; stroke?: string; children?: ReactNode };

export function PortraitFinish({ children, prefix }: { children: ReactNode; prefix: string }) {
  const used = new Map<string, string>();
  function paint(nodes: ReactNode): ReactNode {
    return Children.map(nodes, child => {
      if (!isValidElement<DrawingProps>(child)) return child;
      const props: DrawingProps = {};
      if (child.props.fill && inks[child.props.fill]) {
        const color = child.props.fill;
        const key = `${prefix}-${color.slice(1)}`;
        used.set(color, key);
        props.fill = `url(#${key})`;
      }
      if (child.props.stroke && inks[child.props.stroke]) props.stroke = inks[child.props.stroke]![1];
      if (child.props.stroke === '#191919' || child.props.stroke === '#293b36') props.stroke = INK_LINE;
      if (child.props.children) props.children = paint(child.props.children);
      return cloneElement(child as ReactElement<DrawingProps>, props);
    });
  }
  const artwork = paint(children);
  return <>
    <defs>{Array.from(used, ([color, key]) => <linearGradient key={key} id={key} x1="22" y1="12" x2="88" y2="112" gradientUnits="userSpaceOnUse">
      <stop stopColor={inks[color]![0]} />
      <stop offset=".55" stopColor={inks[color]![1]} />
      <stop offset="1" stopColor={inks[color]![2]} />
    </linearGradient>)}</defs>
    <g data-portrait-drawing="" transform="translate(6 5) scale(.9)">{artwork}</g>
  </>;
}
