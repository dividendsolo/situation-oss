import { liftedCurve } from "./lab-board";
import { DASH, SCHEMES } from "./map-controller";

const EARTH_CIRCUMFERENCE = 40075016.6855785;
const WORLD_PX_AT_ZOOM_0 = 512;
export const ARC_STEPS = 48;
export const ARC_TAPER = 16;
export const GHOST_OPACITY = 0.7;
export const HIT_PX = 10;
const STRIDE = 8;

export function mercatorAt(lng, lat, altitude = 0) {
  const sin = Math.sin((lat * Math.PI) / 180);
  return [
    0.5 + lng / 360,
    0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI),
    altitude / (EARTH_CIRCUMFERENCE * Math.cos((lat * Math.PI) / 180)),
  ];
}

export function arcNormals(points) {
  const last = points.length - 1;
  return points.map((_, i) => {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(last, i + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    return [-dy / len, dx / len];
  });
}

export function arcAlong(points) {
  const out = [0];
  for (let i = 1; i < points.length; i++) {
    out.push(
      out[i - 1] +
        Math.hypot(
          points[i][0] - points[i - 1][0],
          points[i][1] - points[i - 1][1],
        ),
    );
  }
  return out;
}

function pushVertex(out, point, normal, side, half, opacity, along) {
  out.push(
    point[0],
    point[1],
    point[2],
    normal[0] * side,
    normal[1] * side,
    half,
    opacity,
    along,
  );
}

function pushQuad(out, merc, normals, along, k, half, opacity) {
  pushVertex(out, merc[k], normals[k], 1, half, opacity, along[k]);
  pushVertex(out, merc[k], normals[k], -1, half, opacity, along[k]);
  pushVertex(out, merc[k + 1], normals[k + 1], -1, half, opacity, along[k + 1]);
  pushVertex(out, merc[k], normals[k], 1, half, opacity, along[k]);
  pushVertex(out, merc[k + 1], normals[k + 1], -1, half, opacity, along[k + 1]);
  pushVertex(out, merc[k + 1], normals[k + 1], 1, half, opacity, along[k + 1]);
}

export function buildArcMesh(arcs, { curveAt, elevation, opacity = 1 }) {
  const out = [];
  const paths = [];
  for (const a of arcs) {
    if (a.kind === "jets" || a.open) continue;
    const merc = curveAt(a.from, a.to).map(([lng, lat, h]) =>
      mercatorAt(lng, lat, (elevation(lng, lat) || 0) + (h || 0)),
    );
    const normals = arcNormals(merc);
    const along = arcAlong(merc);
    const per = (merc.length - 1) / ARC_TAPER;
    for (let piece = 0; piece < ARC_TAPER; piece++) {
      const t = (piece + 1) / ARC_TAPER;
      const half = (0.6 + 1.9 * t) / 2;
      const alpha = (0.12 + 0.83 * t) * opacity;
      const start = Math.round(piece * per);
      const end = Math.round((piece + 1) * per);
      for (let k = start; k < end; k++)
        pushQuad(out, merc, normals, along, k, half, alpha);
    }
    paths.push({ id: a.id, points: merc });
  }
  return { vertices: new Float32Array(out), count: out.length / STRIDE, paths };
}

export function projectPath(points, matrix, width, height) {
  const out = new Float32Array(points.length * 2);
  for (let i = 0; i < points.length; i++) {
    const [x, y, z] = points[i];
    const w = matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15] || 1;
    out[i * 2] =
      ((matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12]) / w / 2 +
        0.5) *
      width;
    out[i * 2 + 1] =
      (0.5 -
        (matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13]) / w / 2) *
      height;
  }
  return out;
}

export function viewSize(gl, pixelRatio) {
  const canvas = gl.canvas;
  if (canvas?.clientWidth && canvas?.clientHeight)
    return [canvas.clientWidth, canvas.clientHeight];
  const ratio = pixelRatio || 1;
  return [gl.drawingBufferWidth / ratio, gl.drawingBufferHeight / ratio];
}

export function groundUnder(point, { project, unproject, elevation }) {
  const [lng, lat, height] = point;
  const target = project(lng, lat, (elevation(lng, lat) || 0) + (height || 0));
  if (!target) return [lng, lat];
  let ground = unproject(target[0], target[1]);
  if (!ground) return [lng, lat];
  for (let pass = 0; pass < 2; pass++) {
    const lift = elevation(ground[0], ground[1]) || 0;
    const drawn = project(ground[0], ground[1], lift);
    const flat = project(ground[0], ground[1], 0);
    if (!drawn || !flat) break;
    const next = unproject(
      target[0] + flat[0] - drawn[0],
      target[1] + flat[1] - drawn[1],
    );
    if (!next) break;
    ground = next;
  }
  return ground;
}

function segmentDistance(px, py, x0, y0, x1, y1) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = dx * dx + dy * dy;
  const t = len
    ? Math.min(1, Math.max(0, ((px - x0) * dx + (py - y0) * dy) / len))
    : 0;
  return Math.hypot(px - (x0 + dx * t), py - (y0 + dy * t));
}

export function nearestArc(paths, point, maxPx = HIT_PX) {
  let best = null;
  let bestD = maxPx;
  for (const path of paths) {
    const p = path.points;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const d = segmentDistance(
        point.x,
        point.y,
        p[i],
        p[i + 1],
        p[i + 2],
        p[i + 3],
      );
      if (d < bestD) {
        bestD = d;
        best = path.id;
      }
    }
  }
  return best;
}

const VERTEX_SOURCE = `#version 300 es
uniform mat4 u_matrix;
uniform float u_world_size;

in vec3 a_pos;
in vec2 a_normal;
in float a_half;
in float a_opacity;
in float a_along;

out float v_opacity;
out float v_along;
out float v_width;

void main() {
  vec2 offset = a_normal * (a_half / u_world_size);
  v_opacity = a_opacity;
  v_along = a_along;
  v_width = a_half * 2.0;
  gl_Position = u_matrix * vec4(a_pos.xy + offset, a_pos.z, 1.0);
}`;

const FRAGMENT_SOURCE = `#version 300 es
precision highp float;

uniform vec4 u_color;
uniform float u_world_size;
uniform float u_dash[8];
uniform int u_dash_count;
uniform float u_dash_total;

in float v_opacity;
in float v_along;
in float v_width;

out vec4 fragColor;

void main() {
  float unit = v_along * u_world_size / max(v_width, 0.5);
  float seg = mod(unit, u_dash_total);
  float acc = 0.0;
  float on = 0.0;
  float edge = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= u_dash_count) break;
    float d = u_dash[i];
    if (seg < acc + d) {
      on = 1.0 - mod(float(i), 2.0);
      edge = min(seg - acc, acc + d - seg);
      break;
    }
    acc += d;
  }
  float feather = 1.0 / max(v_width, 1.0);
  float alpha = v_opacity * on * smoothstep(0.0, feather, edge);
  if (alpha <= 0.004) discard;
  fragColor = vec4(u_color.rgb, alpha);
}`;

function hexColor(hex) {
  return [
    parseInt(hex.slice(1, 3), 16) / 255,
    parseInt(hex.slice(3, 5), 16) / 255,
    parseInt(hex.slice(5, 7), 16) / 255,
  ];
}

function dashArray(step) {
  const pattern = DASH[((step % DASH.length) + DASH.length) % DASH.length];
  const values = new Float32Array(8);
  pattern.forEach((value, i) => {
    values[i] = value;
  });
  return {
    values,
    count: pattern.length,
    total: pattern.reduce((a, b) => a + b, 0),
  };
}

function meshKey(mapController, terrainOn) {
  const arcs = mapController.hasArcsTarget
    ? mapController.arcsTarget.textContent
    : "[]";
  return `${arcs}|${mapController.focused ?? ""}|${mapController.ghost ? "ghost" : ""}|${terrainOn ? "t" : "f"}`;
}

export function arcLayer(mapController) {
  const layer = {
    id: "arcs-3d",
    type: "custom",
    renderingMode: "3d",

    mapController,
    program: null,
    buffer: null,
    vertexCount: 0,
    paths: [],
    screenPaths: [],
    meshKey: null,
    worldSize: 0,
    color: [1, 1, 1],
    matrix: null,
    viewport: null,

    onAdd(map, gl) {
      this.gl = gl;
      this.map = map;
      this.initShaders(gl);
    },

    onRemove(_map, gl) {
      if (this.program) {
        gl.deleteProgram(this.program);
        this.program = null;
      }
      if (this.buffer) {
        gl.deleteBuffer(this.buffer);
        this.buffer = null;
      }
      this.vertexCount = 0;
      this.map = null;
      this.gl = null;
    },

    compileProgram(gl, vertexSource, fragmentSource) {
      const vs = gl.createShader(gl.VERTEX_SHADER);
      gl.shaderSource(vs, vertexSource);
      gl.compileShader(vs);
      const fs = gl.createShader(gl.FRAGMENT_SHADER);
      gl.shaderSource(fs, fragmentSource);
      gl.compileShader(fs);
      const program = gl.createProgram();
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      return program;
    },

    initShaders(gl) {
      this.program = this.compileProgram(gl, VERTEX_SOURCE, FRAGMENT_SOURCE);
      this.aPos = gl.getAttribLocation(this.program, "a_pos");
      this.aNormal = gl.getAttribLocation(this.program, "a_normal");
      this.aHalf = gl.getAttribLocation(this.program, "a_half");
      this.aOpacity = gl.getAttribLocation(this.program, "a_opacity");
      this.aAlong = gl.getAttribLocation(this.program, "a_along");
      this.uMatrixLoc = gl.getUniformLocation(this.program, "u_matrix");
      this.uWorldSizeLoc = gl.getUniformLocation(this.program, "u_world_size");
      this.uColorLoc = gl.getUniformLocation(this.program, "u_color");
      this.uDashLoc = gl.getUniformLocation(this.program, "u_dash");
      this.uDashCountLoc = gl.getUniformLocation(this.program, "u_dash_count");
      this.uDashTotalLoc = gl.getUniformLocation(this.program, "u_dash_total");
    },

    arcsFor() {
      const mc = this.mapController;
      const live = (mc.arcs || []).filter(
        (a) => mc.focused == null || a.id === mc.focused,
      );
      const ghost = mc.ghost?.arcs || [];
      return { live, ghost };
    },

    buildMesh() {
      const { live, ghost } = this.arcsFor();
      const map = this.map;
      const zoom = map.getZoom();
      const curveAt = (from, to) => liftedCurve(from, to, ARC_STEPS, zoom);
      const elevation = (lng, lat) => map.queryTerrainElevation({ lng, lat });
      const a = buildArcMesh(live, { curveAt, elevation });
      const b = buildArcMesh(ghost, {
        curveAt,
        elevation,
        opacity: GHOST_OPACITY,
      });
      const vertices = new Float32Array(a.vertices.length + b.vertices.length);
      vertices.set(a.vertices, 0);
      vertices.set(b.vertices, a.vertices.length);
      this.paths = [...a.paths, ...b.paths];
      this.vertexCount = vertices.length / STRIDE;
      const gl = this.gl;
      if (!this.buffer) this.buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
    },

    hitTest(point) {
      return nearestArc(this.screenPaths, point);
    },

    projectPoint(lng, lat, altitude) {
      return projectPath(
        [mercatorAt(lng, lat, altitude)],
        this.matrix,
        this.viewport[0],
        this.viewport[1],
      );
    },

    liftToGround(points) {
      if (!this.matrix || !this.map)
        return points.map(([lng, lat]) => [lng, lat]);
      const elevation = (lng, lat) =>
        this.map.queryTerrainElevation({ lng, lat }) || 0;
      const unproject = (x, y) => {
        const at = this.map.unproject([x, y]);
        return at ? [at.lng, at.lat] : null;
      };
      return points.map((point) =>
        groundUnder(point, {
          project: (lng, lat, altitude) =>
            this.projectPoint(lng, lat, altitude),
          unproject,
          elevation,
        }),
      );
    },

    render(gl, options) {
      const matrix =
        options?.defaultProjectionData?.mainMatrix ||
        options?.modelViewProjectionMatrix;
      if (!matrix || !this.program) return;
      const map = this.map;
      const terrainOn = !!map.getTerrain();
      const key = meshKey(this.mapController, terrainOn);
      if (key !== this.meshKey) {
        this.meshKey = key;
        this.buildMesh();
      }
      this.worldSize = WORLD_PX_AT_ZOOM_0 * 2 ** map.getZoom();
      const scheme = SCHEMES[this.mapController.schemeName] || SCHEMES.night;
      this.color = hexColor(scheme.arc);
      this.matrix = matrix;
      this.viewport = viewSize(gl, map.getPixelRatio());
      this.screenPaths = this.paths.map((path) => ({
        id: path.id,
        points: projectPath(
          path.points,
          matrix,
          this.viewport[0],
          this.viewport[1],
        ),
      }));
      if (this.vertexCount === 0) return;
      const dash = dashArray(this.mapController.dashStep || 0);

      gl.useProgram.call(gl, this.program);
      gl.uniformMatrix4fv(this.uMatrixLoc, false, matrix);
      gl.uniform1f(this.uWorldSizeLoc, this.worldSize);
      gl.uniform4f(this.uColorLoc, ...this.color, 1);
      gl.uniform1fv(this.uDashLoc, dash.values);
      gl.uniform1i(this.uDashCountLoc, dash.count);
      gl.uniform1f(this.uDashTotalLoc, dash.total);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      const stride = STRIDE * Float32Array.BYTES_PER_ELEMENT;
      [
        [this.aPos, 3, 0],
        [this.aNormal, 2, 3],
        [this.aHalf, 1, 5],
        [this.aOpacity, 1, 6],
        [this.aAlong, 1, 7],
      ].forEach(([loc, size, offset]) => {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(
          loc,
          size,
          gl.FLOAT,
          false,
          stride,
          offset * Float32Array.BYTES_PER_ELEMENT,
        );
      });

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.drawArrays(gl.TRIANGLES, 0, this.vertexCount);
      gl.depthMask(true);
    },
  };
  return layer;
}
