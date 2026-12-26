// WebGL renderer for the floor plans: rooms extruded into 3D blocks, the route as an animated ribbon,
// light beams over the destination and the floor-change shaft.
// Same orthographic camera as app.js (proj1/project), so the DOM overlay (labels, pins, dot) stays aligned.
// Batch rendering: each floor is ONE vertex buffer built once (plate, slab, room tops, walls, outlines)
// and drawn with ONE draw call. Selection highlight, on-route border and fades are shader uniforms,
// so tapping a room or changing the route never rebuilds the floor geometry.
// Tower B uses rectangles and can render without earcut. Other polygons use the CDN triangulator.
'use strict';

const MapGL = (() => {
  const ROOM_H = 26;     // room block height (plan px, ~1 m at ~25 px/m: low enough to see the route behind)
  const SLAB = 22;       // floor slab thickness under the plate (plan px), same as .slab in styles.css
  const PAD = 18;        // plate margin around the drawing, same as PAD in app.js
  const DEPTH = 12000;   // plan px mapped onto the clip depth range
  const STRIDE = 12;     // floats per vertex: pos(3) off(2) col(4) info(2) dist(1)
  // info.x: room id (>= 0), -2 plate border, -1 anything else; beams: side (-1..1).
  // info.y: route side (-1..1) or beam height (0..1). dist: plan px along the route.
  // off: offset in SCREEN px along a plan direction (ribbons) or along the screen x axis (beams, mode 2)

  const VS = `
    precision highp float; precision mediump int;
    attribute vec3 aPos; attribute vec2 aOff; attribute vec4 aCol; attribute vec2 aInfo; attribute float aDist;
    uniform vec4 uCam;      // s, tx, ty, raise factor for highlighted rooms
    uniform vec4 uRot;      // cos spin, sin spin, cos tilt, sin tilt
    uniform vec4 uView;     // map w, h, plan PW, PH
    uniform float uZ;       // floor z in the stack
    uniform vec3 uHl;       // highlighted room ids: selected, destination, start (-9 = none)
    uniform int uMode;      // 0 floor mesh, 1 route ribbon, 2 beam
    varying vec4 vCol; varying vec2 vInfo; varying float vDist; varying float vHl;
    void main() {
      vec3 p = aPos;
      float id = aInfo.x;
      vHl = uMode != 0 || id < 0.0 ? 0.0 : id == uHl.x ? 1.0 : id == uHl.y ? 2.0 : id == uHl.z ? 3.0 : 0.0;
      if (vHl > 0.0) p.z *= uCam.w;                       // highlighted room rises
      vec2 dir = uMode == 2 ? vec2(uRot.x, -uRot.y) : aOff; // beams: plan direction that maps to screen x
      float len = uMode == 2 ? aOff.x : 1.0;
      p.xy += dir * len / uCam.x;                          // screen px -> plan px
      float qx = p.x - uView.z * 0.5, qy = p.y - uView.w * 0.5, z = p.z + uZ;
      float rx = qx * uRot.x - qy * uRot.y, ry = qx * uRot.y + qy * uRot.x;
      float vy = ry * uRot.z - z * uRot.w, vz = ry * uRot.w + z * uRot.z;
      vec2 sc = uView.xy * 0.5 + uCam.yz + uCam.x * vec2(rx, vy);
      gl_Position = vec4(sc.x / uView.x * 2.0 - 1.0, 1.0 - sc.y / uView.y * 2.0, -vz / ${DEPTH.toFixed(1)}, 1.0);
      vCol = aCol; vInfo = aInfo; vDist = aDist * uCam.x;   // distance along the route in screen px
    }`;
  const FS = `
    precision mediump float; precision mediump int;
    uniform int uMode; uniform float uAlpha, uTime, uOnRoute;
    uniform vec3 uHlCol[3];
    varying vec4 vCol; varying vec2 vInfo; varying float vDist; varying float vHl;
    void main() {
      vec4 c = vCol;
      if (uMode == 0) {
        if (vInfo.x == -2.0 && uOnRoute > 0.5) c = vec4(0.102, 0.451, 0.910, 1.0);  // plate border on the route
        if (vHl > 0.0) c.rgb = mix(c.rgb, vHl == 1.0 ? uHlCol[0] : vHl == 2.0 ? uHlCol[1] : uHlCol[2], 0.45);
      } else if (uMode == 1) {
        // chevrons flowing toward the destination: a V across the ribbon, tip pointing ahead, moving with time
        float f = fract((vDist + abs(vInfo.y) * 7.0) / 26.0 - uTime * 1.4);
        float chev = smoothstep(0.0, 0.08, f) * (1.0 - smoothstep(0.22, 0.30, f));
        if (abs(vInfo.y) < 0.8) c.rgb = mix(c.rgb, vec3(1.0), chev * 0.28);
      } else {
        // beam: bright at the floor, fading up, slow pulse, soft sides
        float h = vInfo.y, side = 1.0 - abs(vInfo.x);
        c.a *= (1.0 - h) * (0.65 + 0.35 * sin(uTime * 3.0)) * smoothstep(0.0, 0.6, side);
      }
      gl_FragColor = vec4(c.rgb, c.a * uAlpha);
    }`;

  const hex = (h, a = 1) => {
    const n = parseInt(String(h || '#cfe0e8').replace('#', '').padEnd(6, '0').slice(0, 6), 16);
    return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255, a];
  };
  const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k, c[3]];

  // ---- geometry builders: push triangles into a flat float array
  function vert(out, x, y, z, ox, oy, col, ix, iy, dist = 0) { out.push(x, y, z, ox, oy, col[0], col[1], col[2], col[3], ix, iy, dist); }
  function poly(out, pts, z, col, id) {
    const flat = pts.flat(), tri = pts.length === 4 && typeof earcut !== "function" ? [0,1,2,0,2,3] : earcut(flat);
    for (const i of tri) vert(out, flat[2 * i], flat[2 * i + 1], z, 0, 0, col, id, 0);
  }
  // vertical walls along a closed ring, lit by a fixed light so the 4 sides read as a solid block
  function walls(out, pts, z0, z1, col, id) {
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length], len = Math.hypot(bx - ax, by - ay) || 1;
      const lit = 0.62 + 0.25 * Math.abs((by - ay) / len * 0.8 + (bx - ax) / len * 0.6); // |normal . light|
      const c = shade(col, lit);
      vert(out, ax, ay, z0, 0, 0, c, id, 0); vert(out, bx, by, z0, 0, 0, c, id, 0); vert(out, bx, by, z1, 0, 0, c, id, 0);
      vert(out, ax, ay, z0, 0, 0, c, id, 0); vert(out, bx, by, z1, 0, 0, c, id, 0); vert(out, ax, ay, z1, 0, 0, c, id, 0);
    }
  }
  // a line of constant SCREEN width (half width hw px) at height z; round joints so turns have no notches
  function ribbon(out, pts, z, hw, col, id, closed, withDist) {
    const n = pts.length, segs = closed ? n : n - 1;
    let d = 0;
    for (let i = 0; i < segs; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % n], len = Math.hypot(bx - ax, by - ay);
      if (!len) continue;
      const nx = -(by - ay) / len * hw, ny = (bx - ax) / len * hw, d1 = d + len;
      const v = (x, y, s, dd) => vert(out, x, y, z, nx * s, ny * s, col, id, withDist ? s : 0, withDist ? dd : 0);
      v(ax, ay, -1, d); v(bx, by, -1, d1); v(bx, by, 1, d1);
      v(ax, ay, -1, d); v(bx, by, 1, d1); v(ax, ay, 1, d);
      d = d1;
      disc(out, bx, by, z, hw, col, id, d, withDist);
    }
    if (!closed && n) disc(out, pts[0][0], pts[0][1], z, hw, col, id, 0, withDist);
    return d;
  }
  function disc(out, x, y, z, r, col, id, dist, withDist) {
    const K = 8;
    for (let k = 0; k < K; k++) {
      const a0 = k / K * 2 * Math.PI, a1 = (k + 1) / K * 2 * Math.PI;
      // side 0.9 keeps chevrons off the joint discs (shader draws chevrons only for |side| < 0.8)
      vert(out, x, y, z, 0, 0, col, id, withDist ? 0.9 : 0, dist);
      vert(out, x, y, z, Math.cos(a0) * r, Math.sin(a0) * r, col, id, withDist ? 0.9 : 0, dist);
      vert(out, x, y, z, Math.cos(a1) * r, Math.sin(a1) * r, col, id, withDist ? 0.9 : 0, dist);
    }
  }
  // screen-facing vertical quad: half width hw px, from the floor up to height h (plan px)
  function beam(out, x, y, hw, h, col) {
    const v = (s, t) => vert(out, x, y, t * h, s * hw, 0, col, s, t);
    v(-1, 0); v(1, 0); v(1, 1); v(-1, 0); v(1, 1); v(-1, 1);
  }
  const rect = fr => [[fr[0], fr[1]], [fr[2], fr[1]], [fr[2], fr[3]], [fr[0], fr[3]]];

  // One floor -> one float array (drawn as one batch)
  function floorMesh(f, frame) {
    const out = [], fr = [frame[0] - PAD, frame[1] - PAD, frame[2] + PAD, frame[3] + PAD], r = rect(fr);
    if (!f.data) { // no map yet: a see-through plate
      poly(out, r, 0, [1, 1, 1, 0.45], -1);
      ribbon(out, r, 0.5, 1, hex('#9aa0a6'), -1, true);
      return out;
    }
    if (f.data.relief) {
      // The surveyed footprint replaces the legacy rectangular plate.
      for (const [id, room] of f.data.rooms.entries()) {
        const ring = room.polygon, color = hex(room.color);
        walls(out,ring,-SLAB,0,hex('#99b3bc'),-1);
        poly(out,ring,0,color,id);
        ribbon(out,ring,0.3,0.65,shade(color,0.86),-1,true);
      }
      for (const [x,y,u,v,h,tint] of f.data.relief) {
        const ring = rect([x,y,u,v]), color = hex(tint);
        const shadow = rect([x+3,y+4,u+5,v+6]);
        poly(out,shadow,0.6,hex('#244b5b',0.18),-1);
        walls(out,ring,0,h,color,-1);
        poly(out,ring,h,color,-1);
        ribbon(out,ring,h+0.2,0.36,shade(color,0.79),-1,true);
      }
      return out;
    }
    const slab = hex('#dfe3e8');
    poly(out, r, -SLAB, slab, -1);
    walls(out, r, -SLAB, 0, slab, -1);
    poly(out, r, 0, [1, 1, 1, 1], -1);
    ribbon(out, r, 0.5, 1.5, hex('#c4c7c5'), -2, true);
    f.data.rooms.forEach((room, id) => {
      const col = hex(room.color);
      walls(out, room.polygon, 0, ROOM_H, col, id);
      poly(out, room.polygon, ROOM_H, col, id);
      ribbon(out, room.polygon, ROOM_H + 0.3, 1.1, [1, 1, 1, 1], id, true);
    });
    return out;
  }

  function create(canvas) {
    const gl = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: false });
    if (!gl) return null;
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    const U = {};
    for (const n of ['uCam', 'uRot', 'uView', 'uZ', 'uHl', 'uMode', 'uAlpha', 'uTime', 'uOnRoute', 'uHlCol']) U[n] = gl.getUniformLocation(prog, n);
    const A = [['aPos', 3], ['aOff', 2], ['aCol', 4], ['aInfo', 2], ['aDist', 1]].map(([n, k]) => [gl.getAttribLocation(prog, n), k]);
    A.forEach(([loc]) => gl.enableVertexAttribArray(loc));
    gl.uniform3fv(U.uHlCol, [0.102, 0.451, 0.910, 0.851, 0.188, 0.145, 0.094, 0.502, 0.220]); // blue, red, green as in app.js
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);

    const upload = arr => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
      return { b, n: arr.length / STRIDE };
    };
    const free = m => m && gl.deleteBuffer(m.b);
    const draw = (m, mode) => {
      if (!m || !m.n) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, m.b);
      let o = 0;
      for (const [loc, k] of A) { gl.vertexAttribPointer(loc, k, gl.FLOAT, false, STRIDE * 4, o * 4); o += k; }
      gl.uniform1i(U.uMode, mode);
      gl.drawArrays(gl.TRIANGLES, 0, m.n);
    };

    let floors = [], route = {}, plan = { w: 1, h: 1 }, t0 = performance.now();

    return {
      ROOM_H,
      // floors: [{ id, data, frame }] in level order. Built once per data load.
      setFloors(list, PW, PH) {
        floors.forEach(f => free(f.mesh));
        plan = { w: PW, h: PH };
        floors = list.map(f => ({ id: f.id, mesh: upload(floorMesh(f, f.frame)) }));
      },
      // route: { segments: [{ floor, pts }], beams: [{ floor, at }] } or null. Rebuilt only when the route changes.
      setRoute(r) {
        Object.values(route).forEach(m => { free(m.casing); free(m.line); free(m.beams); });
        route = {};
        if (!r) return;
        for (const s of r.segments) {
          const out = [];
          ribbon(out, s.pts, 1.5, 7.5, [1, 1, 1, 1], -1, false, false);             // white casing
          const line = [];
          ribbon(line, s.pts, 2, 4.8, hex('#1a73e8'), -1, false, true);         // blue line with flow
          route[s.floor] = { casing: upload(out), line: upload(line) };
        }
        for (const b of r.beams) {
          const out = [];
          beam(out, b.at[0], b.at[1], 16, 150, hex(b.color, 0.55));
          (route[b.floor] = route[b.floor] || {}).beams = upload(out);
        }
      },
      // cam: app.js camera. view: per floor { z, alpha, onRoute }. hl: room ids [sel, to, from] on the shown floor
      render(cam, view, { w, h, hl, raise, xray }) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
          canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
        }
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        const a = cam.spin * Math.PI / 180, t = cam.tilt * Math.PI / 180;
        gl.uniform4f(U.uCam, cam.s, cam.tx, cam.ty, raise);
        gl.uniform4f(U.uRot, Math.cos(a), Math.sin(a), Math.cos(t), Math.sin(t));
        gl.uniform4f(U.uView, w, h, plan.w, plan.h);
        gl.uniform1f(U.uTime, (performance.now() - t0) / 1000);
        // lowest floor first: the stack is seen from above, so higher floors are nearer
        floors.forEach((f, i) => {
          const v = view[i];
          if (!v || v.alpha <= 0.01) return;
          gl.uniform1f(U.uZ, v.z);
          gl.uniform1f(U.uAlpha, v.alpha);
          gl.uniform1f(U.uOnRoute, v.onRoute ? 1 : 0);
          gl.uniform3fv(U.uHl, v.hl || [-9, -9, -9]);
          gl.depthMask(true);
          draw(f.mesh, 0);
          const r = route[f.id];
          if (!r) return;
          gl.disable(gl.DEPTH_TEST);
          draw(r.casing, 1); draw(r.line, 1);
          gl.enable(gl.DEPTH_TEST);
          gl.depthMask(false);
          if (xray) { // the route behind a room block shows through, faint
            gl.disable(gl.DEPTH_TEST);
            gl.uniform1f(U.uAlpha, v.alpha * 0.35);
            draw(r.line, 1);
            gl.enable(gl.DEPTH_TEST);
            gl.uniform1f(U.uAlpha, v.alpha);
          }
          draw(r.beams, 2);
        });
        gl.depthMask(true);
      }
    };
  }


  return { create, floorMesh, ribbon, ROOM_H, STRIDE };
})();

if (typeof module !== 'undefined') module.exports = MapGL;
