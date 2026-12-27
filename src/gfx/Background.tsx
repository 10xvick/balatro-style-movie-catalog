import { useEffect, useRef, useState } from 'react';
import { hex3 } from '../lib/theme';
import { useStore } from '../lib/store';

// Port of Balatro's swirling "paint" background shader. Rendered into a tiny canvas
// (≈1/4 resolution, nearest-neighbour upscaled) with a capped frame-rate => pixel look + very low GPU/RAM use.
const VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 R; uniform float T; uniform vec3 c1; uniform vec3 c2; uniform vec3 c3;
void main(){
  float len=length(R);
  vec2 uv=(gl_FragCoord.xy-0.5*R)/len;
  float ul=length(uv);
  float ang=atan(uv.y,uv.x)+301.8-20.*(0.25*ul+0.75);
  vec2 mid=(R/len)/2.;
  uv=vec2(ul*cos(ang)+mid.x,ul*sin(ang)+mid.y)-mid;
  uv*=30.;
  float sp=T*7.;
  vec2 uv2=vec2(uv.x+uv.y);
  for(int i=0;i<5;i++){
    uv2+=sin(max(uv.x,uv.y))+uv;
    uv+=0.5*vec2(cos(5.1123314+0.353*uv2.y+sp*0.131121),sin(uv2.x-0.113*sp));
    uv-=cos(uv.x+uv.y)-sin(uv.x*0.711-uv.y);
  }
  float cm=2.075;
  float pr=min(2.,max(0.,length(uv)*0.035*cm));
  float a=max(0.,1.-cm*abs(1.-pr));
  float b=max(0.,1.-cm*abs(pr));
  float c=1.-min(1.,a+b);
  float light=0.2*max(a*5.-4.,0.)+0.4*max(b*5.-4.,0.);
  vec3 col=0.0857*c1+0.9143*(c1*a+c2*b+c3*c)+light;
  gl_FragColor=vec4(col,1.);
}`;

export function Background({ colors }: { colors: [string, string, string] }) {
  const bg = useStore((s) => s.s.bg);
  const low = useStore((s) => s.s.low);
  return <BG colors={colors} mode={bg} low={low} />;
}

function BG({ colors, mode, low }: { colors: [string, string, string]; mode: string; low: boolean }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const target = useRef<number[]>([]);
  const snap = useRef<() => void>(() => {});
  const [fallback, setFallback] = useState(false);
  target.current = [...hex3(colors[0]), ...hex3(colors[1]), ...hex3(colors[2])];

  useEffect(() => {
    snap.current();
  }, [colors[0], colors[1], colors[2]]);

  useEffect(() => {
    const canvas = cv.current!;
    const gl = canvas.getContext('webgl', {
      antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'low-power', preserveDrawingBuffer: false,
    });
    if (!gl) {
      setFallback(true);
      return;
    }
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      setFallback(true);
      return;
    }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uR = gl.getUniformLocation(prog, 'R'), uT = gl.getUniformLocation(prog, 'T');
    const u1 = gl.getUniformLocation(prog, 'c1'), u2 = gl.getUniformLocation(prog, 'c2'), u3 = gl.getUniformLocation(prog, 'c3');

    let cur = target.current.slice();
    let raf = 0, last = 0, t0 = performance.now(), alive = true;
    const fps = mode === 'static' ? 0 : low ? 15 : mode === 'slow' ? 20 : 30;
    const speed = mode === 'slow' ? 0.5 : 1;

    const resize = () => {
      const diag = Math.hypot(innerWidth, innerHeight);
      const s = low ? Math.max(5, Math.round(diag / 380)) : Math.max(3, Math.round(diag / 560));
      canvas.width = Math.max(32, Math.ceil(innerWidth / s));
      canvas.height = Math.max(32, Math.ceil(innerHeight / s));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    const draw = (now: number) => {
      gl.uniform2f(uR, canvas.width, canvas.height);
      gl.uniform1f(uT, mode === 'static' ? 12 : ((now - t0) / 1000) * speed);
      gl.uniform3f(u1, cur[0], cur[1], cur[2]);
      gl.uniform3f(u2, cur[3], cur[4], cur[5]);
      gl.uniform3f(u3, cur[6], cur[7], cur[8]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const loop = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(loop);
      if (document.hidden || now - last < 1000 / fps - 2) return;
      last = now;
      const tg = target.current;
      for (let i = 0; i < 9; i++) cur[i] += (tg[i] - cur[i]) * 0.07;
      draw(now);
    };
    snap.current = () => {
      if (mode !== 'static') return; // live modes fade smoothly
      cur = target.current.slice();
      draw(performance.now());
    };
    resize();
    let rt = 0;
    const onResize = () => {
      clearTimeout(rt);
      rt = window.setTimeout(() => {
        resize();
        if (mode === 'static') draw(performance.now());
      }, 150);
    };
    window.addEventListener('resize', onResize);
    const lost = (e: Event) => {
      e.preventDefault();
      setFallback(true);
    };
    canvas.addEventListener('webglcontextlost', lost);
    if (fps === 0) draw(performance.now());
    else raf = requestAnimationFrame(loop);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      clearTimeout(rt);
      window.removeEventListener('resize', onResize);
      canvas.removeEventListener('webglcontextlost', lost);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }, [mode, low]);

  return (
    <>
      <canvas ref={cv} className="bgcanvas" style={{ display: fallback ? 'none' : 'block' }} />
      {fallback && (
        <div
          className="bgcanvas"
          style={{ background: `radial-gradient(circle at 30% 30%, ${colors[0]}, ${colors[1]} 60%, ${colors[2]})` }}
        />
      )}
    </>
  );
}
