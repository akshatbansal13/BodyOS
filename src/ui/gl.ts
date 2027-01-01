// Small WebGL renderer
export interface Body3D { setColors(c: Float32Array, selected: number): void; destroy(): void; yaw: number }
const VS = `attribute vec3 p;attribute vec3 n;attribute vec2 a;uniform mat3 r;uniform vec2 s;uniform vec3 col[48];uniform float sel;varying vec3 N,C;varying float E,S;varying vec2 I;
void main(){vec3 q=r*(p*.01-vec3(0.,90.,0.));gl_Position=vec4(q.x*s.x,q.y*s.y,-q.z*.004,1.);N=r*n;int i=int(a.x+.5);C=col[i];E=a.y/60.;S=abs(ceil(a.x/2.)-sel)<.5&&a.x>.5?1.:0.;I=vec2(a.x/255.,1.);}`;
const FS = `precision mediump float;varying vec3 N,C;varying float E,S;varying vec2 I;uniform float pick;uniform vec3 edge;
void main(){if(pick>.5){gl_FragColor=vec4(I.x,0.,0.,1.);return;}vec3 n=normalize(N);float k=max(dot(n,normalize(vec3(-.45,.6,.75))),0.),f=max(dot(n,normalize(vec3(.8,.1,.35))),0.),rim=pow(1.-max(n.z,0.),3.);
vec3 c=C*(.42+.62*k+.2*f)+rim*.07;float g=smoothstep(0.,.55,E);c=mix(mix(c*.5,edge,S),c,g);gl_FragColor=vec4(c,1.);}`;

export async function createBody(cv: HTMLCanvasElement, mesh: { nv: number; ni: number; data: string }, yaw: number, onPick: (label: number) => void): Promise<Body3D> {
  const gl = cv.getContext("webgl", { antialias: true, alpha: true, premultipliedAlpha: false }); if (!gl) throw new Error("3D is not available in this browser.");
  const bin = Uint8Array.from(atob(mesh.data), (c) => c.charCodeAt(0));
  const raw = await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer();
  const { nv, ni } = mesh, prog = gl.createProgram()!;
  for (const [t, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) { const s = gl.createShader(t)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); }
  gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error("3D could not start on this device.");
  gl.useProgram(prog);
  const attr = (name: string, data: ArrayBufferView<ArrayBuffer>, size: number, type: number, norm: boolean) => { const l = gl.getAttribLocation(prog, name); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, type, norm, 0, 0); };
  // Pad to 4 bytes
  const n3 = new Int8Array(raw, nv * 6, nv * 3), n4 = new Int8Array(nv * 4); for (let i = 0; i < nv; i++) n4.set(n3.subarray(i * 3, i * 3 + 3), i * 4);
  attr("p", new Float32Array(new Int16Array(raw.slice(0, nv * 6))), 3, gl.FLOAT, false);
  { const l = gl.getAttribLocation(prog, "n"); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, n4, gl.STATIC_DRAW); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.BYTE, true, 4, 0); }
  attr("a", new Float32Array(new Uint8Array(raw, nv * 9, nv * 2)), 2, gl.FLOAT, false);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(raw.slice(nv * 11, nv * 11 + ni * 2)), gl.STATIC_DRAW);
  const U = (n: string) => gl.getUniformLocation(prog, n), uR = U("r"), uS = U("s"), uC = U("col"), uP = U("pick"), uSel = U("sel"), uE = U("edge");
  gl.enable(gl.DEPTH_TEST);
  let pitch = 0.06, colors = new Float32Array(144), sel = -1, raf = 0, dead = false;
  const api: Body3D = { yaw, setColors(c, s) { colors = c as Float32Array<ArrayBuffer>; sel = s; draw(); }, destroy() { dead = true; cancelAnimationFrame(raf); ro.disconnect(); gl.getExtension("WEBGL_lose_context")?.loseContext(); } };
  const render = (pick: boolean) => {
    const w = cv.width, h = cv.height, cy = Math.cos(api.yaw), sy = Math.sin(api.yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), k = Math.min(1 / 94, w / h / 48);
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix3fv(uR, false, [cy, sp * sy, -cp * sy, 0, cp, sp, sy, -sp * cy, cp * cy]);
    gl.uniform2f(uS, k * (h / w), k); gl.uniform3fv(uC, colors); gl.uniform1f(uSel, sel); gl.uniform1f(uP, +pick); gl.uniform3f(uE, 1, 1, 1);
    gl.drawElements(gl.TRIANGLES, ni, gl.UNSIGNED_SHORT, 0);
  };
  const draw = () => { if (!dead) { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => render(false)); } };
  const ro = new ResizeObserver(() => { const d = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(cv.clientWidth * d); cv.height = Math.round(cv.clientHeight * d); draw(); }); ro.observe(cv);
  let down: { x: number; y: number; moved: number } | null = null;
  cv.onpointerdown = (e) => { down = { x: e.clientX, y: e.clientY, moved: 0 }; cv.setPointerCapture(e.pointerId); };
  cv.onpointermove = (e) => { if (!down) return; const dx = e.clientX - down.x, dy = e.clientY - down.y; down.moved += Math.abs(dx) + Math.abs(dy); down.x = e.clientX; down.y = e.clientY; api.yaw += dx * 0.011; if (e.pointerType === "mouse") pitch = Math.max(-0.5, Math.min(0.6, pitch + dy * 0.006)); draw(); };
  cv.onpointercancel = () => { down = null; };
  cv.onpointerup = (e) => {
    const tap = down && down.moved < 6; down = null; if (!tap) return;
    render(true); const b = cv.getBoundingClientRect(), px = new Uint8Array(4); gl.readPixels(((e.clientX - b.left) / b.width) * cv.width, (1 - (e.clientY - b.top) / b.height) * cv.height, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); render(false);
    onPick(px[3] === 255 ? px[0] : 0);
  };
  cv.onkeydown = (e) => { const d = { ArrowLeft: -0.2, ArrowRight: 0.2 }[e.key]; if (d) { api.yaw += d; draw(); e.preventDefault(); } };
  return api;
}
