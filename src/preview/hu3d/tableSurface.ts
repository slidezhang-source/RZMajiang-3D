import { TABLE_OUTER } from '../../world/TableEnvironment';

// 桌心到桌沿按世界坐标着色。先铺满方桌，最后向地平线延展。
export const tableReveal = `
  uniform float reveal;
  float deskCoverage(vec2 p) {
    float d=max(abs(p.x),abs(p.y)) / ${(TABLE_OUTER / 2).toFixed(3)};
    float grain=.035*sin(3.*p.x+sin(4.*p.y))+.021*cos(5.*p.y-p.x);
    float front=smoothstep(.0,.78,reveal)*1.38-.18;
    float inner=1.-smoothstep(front-.25,front+.25,d+grain);
    float rim=1.-smoothstep(.97,1.015,d);
    float beyond=smoothstep(.73,1.,reveal);
    return mix(inner*rim,1.,beyond);
  }
`;
