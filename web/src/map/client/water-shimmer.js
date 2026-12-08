import earcut, { flatten } from "earcut";
import { SCHEMES } from "./map-controller";

const WARMTH = { dawn: 0.5, day: 0.0, dusk: 0.6 };
const SUN_DIR = {
  day: [0.1, -0.55, 0.83],
  dawn: [0.8, -0.35, 0.3],
  dusk: [-0.8, -0.35, 0.3],
  night: [-0.3, -0.6, 0.74],
};
const LIGHT = { day: 1.0, dawn: 1.0, dusk: 1.0, night: 0.35 };
const WATER_URL = "/board_water.geojson";

function mercator(lng, lat) {
  const sinLat = Math.sin((lat * Math.PI) / 180);
  const x = 0.5 + lng / 360;
  const y = 0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI);
  return [Math.max(0, Math.min(1, x || 0)), Math.max(0, Math.min(1, y || 0))];
}

export function seaFlows(month) {
  const summer = (from, to) => month >= from && month <= to;
  return [
    { lng: 51.5, lat: 27.0, toward: 140 },
    {
      lng: 58.5,
      lat: 24.6,
      toward: summer(5, 9) ? 45 : summer(4, 4) || month === 10 ? 135 : 225,
    },
    {
      lng: 62.0,
      lat: 16.0,
      toward: summer(5, 9) ? 45 : summer(4, 4) || month === 10 ? 200 : 225,
    },
    {
      lng: 48.0,
      lat: 12.6,
      toward: summer(6, 9) ? 70 : summer(5, 5) ? 90 : 255,
    },
    { lng: 36.5, lat: 24.5, toward: 160 },
    { lng: 41.0, lat: 16.0, toward: summer(4, 10) ? 160 : 340 },
    { lng: 30.0, lat: 33.8, toward: 155 },
  ];
}
const SEA_COUNT = 7;

export function seaUniforms(month) {
  const pos = new Float32Array(SEA_COUNT * 2);
  const dir = new Float32Array(SEA_COUNT * 2);
  seaFlows(month).forEach((sea, i) => {
    const [x, y] = mercator(sea.lng, sea.lat);
    const b = (sea.toward * Math.PI) / 180;
    pos[i * 2] = x;
    pos[i * 2 + 1] = y;
    dir[i * 2] = Math.sin(b);
    dir[i * 2 + 1] = -Math.cos(b);
  });
  return { pos, dir };
}

export function worldCopies(map) {
  const b = map?.getBounds?.();
  if (!b) return [0];
  const west = Math.floor((b.getWest() + 180) / 360);
  const east = Math.floor((b.getEast() + 180) / 360);
  const out = [];
  for (let k = Math.max(west, -3); k <= Math.min(east, 3); k++) out.push(k);
  return out.length ? out : [0];
}

export function buildWaterMesh(features) {
  if (!features?.length) return null;
  const out = [];
  for (const f of features) {
    const geo = f?.geometry;
    if (!geo) continue;
    const polys =
      geo.type === "MultiPolygon"
        ? geo.coordinates
        : geo.type === "Polygon"
          ? [geo.coordinates]
          : [];
    for (const rings of polys) {
      if (!rings?.length || rings[0].length < 4) continue;
      const data = flatten(rings);
      const idx = earcut(data.vertices, data.holes, data.dimensions);
      const pts = [];
      for (let i = 0; i < data.vertices.length; i += data.dimensions) {
        pts.push(mercator(data.vertices[i], data.vertices[i + 1]));
      }
      for (const i of idx) out.push(pts[i][0], pts[i][1]);
    }
  }
  if (!out.length) return null;
  return { vertices: new Float32Array(out), count: out.length / 2 };
}

const VERTEX_SOURCE = `#version 300 es
uniform mat4 u_matrix;
uniform float u_worldOffset;
uniform float u_time;
uniform vec4 u_waterColor;
uniform float u_glintWarmth;

in vec2 a_pos;
out vec2 v_mercator;
out float v_time;
out float v_glintWarmth;

void main() {
  vec2 pos = vec2(a_pos.x + u_worldOffset, a_pos.y);
  v_mercator = a_pos;
  v_time = u_time;
  v_glintWarmth = u_glintWarmth;
  gl_Position = u_matrix * vec4(pos, 0.0, 1.0);
}`;

const FRAGMENT_SOURCE = `#version 300 es
precision highp float;

uniform vec4 u_waterColor;
uniform float u_time;
uniform float u_glintWarmth;
uniform sampler2D u_normals;
uniform vec3 u_sunDir;
uniform float u_light;

in vec2 v_mercator;
out vec4 fragColor;

uniform vec2 u_seaPos[7];
uniform vec2 u_seaDir[7];

vec2 flowAt(vec2 m) {
  vec2 sum = vec2(0.0);
  float wsum = 0.0;
  for (int i = 0; i < 7; i++) {
    vec2 d = m - u_seaPos[i];
    float w = exp(-dot(d, d) / 0.00018);
    sum += u_seaDir[i] * w;
    wsum += w;
  }
  if (wsum < 1e-6) return normalize(u_seaDir[0]);
  vec2 f = sum / wsum;
  return length(f) > 1e-4 ? normalize(f) : u_seaDir[0];
}

vec2 rot(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }

vec2 flowLayer(vec2 uv, vec2 dir, float speed, float t) {
  float ph0 = fract(t * 0.08);
  float ph1 = fract(t * 0.08 + 0.5);
  vec2 shift = dir * speed / 0.08;
  vec2 a = texture(u_normals, uv - shift * ph0).rg * 2.0 - 1.0;
  vec2 b = texture(u_normals, uv - shift * ph1 + 0.37).rg * 2.0 - 1.0;
  float wa = 1.0 - abs(1.0 - 2.0 * ph0);
  return a * wa + b * (1.0 - wa);
}

vec3 waveNormal(vec2 uv, float t, vec2 dir) {
  vec2 xy = flowLayer(uv,        dir,             0.030, t) * 0.60
          + flowLayer(uv * 2.30, rot(dir,  0.45), 0.040, t) * 0.30
          + flowLayer(uv * 0.41, rot(dir, -0.35), 0.015, t) * 0.45;
  return normalize(vec3(xy, 1.0));
}

void main() {
  vec2 uv = v_mercator * 60.0;
  vec3 n = waveNormal(uv, u_time, flowAt(v_mercator));

  vec3 view = normalize(vec3(0.0, -0.62, 0.78));
  vec3 sun = normalize(u_sunDir);
  vec3 h = normalize(sun + view);

  vec3 base = u_waterColor.rgb;
  vec3 deep = base * 0.80;
  vec3 sky = mix(base, vec3(0.86, 0.91, 0.96), 0.55);

  float fresnel = pow(1.0 - clamp(dot(n, view), 0.0, 1.0), 4.0);
  float diffuse = 0.88 + 0.12 * dot(n, sun);
  vec3 color = mix(deep, sky, clamp(fresnel * 2.2, 0.0, 1.0)) * diffuse;

  float spec = pow(max(dot(n, h), 0.0), 220.0);
  vec3 sunColor = mix(vec3(1.0, 0.98, 0.92), vec3(1.0, 0.78, 0.45), clamp(u_glintWarmth, 0.0, 1.0));
  sunColor = mix(vec3(0.75, 0.85, 1.0), sunColor, step(0.99, u_light));
  color = mix(base, color, mix(0.6, 1.0, u_light));
  color += sunColor * spec * 1.4 * u_light;

  fragColor = vec4(color, u_waterColor.a);
}`;

const FRAGMENT_STILL = FRAGMENT_SOURCE;

export function waterShimmerLayer(mapController) {
  const layer = {
    id: "water-shimmer",
    type: "custom",
    renderingMode: "2d",

    mapController,
    startTime: Date.now(),
    waterColor: [0, 0, 0, 1],
    prevSchemeName: null,
    schemeChanged: false,
    waterFeatures: null,

    program: null,
    stillProgram: null,
    aPos: null,
    uMatrixLoc: null,
    uTimeLoc: null,
    uWaterColorLoc: null,
    uGlintWarmthLoc: null,
    stillUWaterColorLoc: null,
    stillUGlintWarmthLoc: null,
    buffer: null,
    vertexCount: 0,

    onAdd(map, gl) {
      this.gl = gl;
      this.map = map;
      this.initShaders(gl);

      this.loadWater();
    },

    loadWater() {
      if (typeof fetch === "undefined") return;
      fetch(WATER_URL)
        .then((r) => r.json())
        .then((geo) => {
          this.waterFeatures = geo.features;
          if (this.map) this.map.triggerRepaint();
        })
        .catch(() => {});
    },

    onRemove(_map, gl) {
      if (this.program) {
        gl.deleteProgram(this.program);
        this.program = null;
      }
      if (this.stillProgram) {
        gl.deleteProgram(this.stillProgram);
        this.stillProgram = null;
      }
      if (this.buffer) {
        gl.deleteBuffer(this.buffer);
        this.buffer = null;
      }
      this.map = null;
      this.gl = null;
    },

    uploadMesh(gl) {
      const mesh = buildWaterMesh(this.waterFeatures);
      this.waterFeatures = null;
      if (!mesh) return;
      this.buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
      this.vertexCount = mesh.count;
    },

    initShaders(gl) {
      this.program = this.compileProgram(gl, VERTEX_SOURCE, FRAGMENT_SOURCE);
      this.aPos = gl.getAttribLocation(this.program, "a_pos");
      this.uMatrixLoc = gl.getUniformLocation(this.program, "u_matrix");
      this.uTimeLoc = gl.getUniformLocation(this.program, "u_time");
      this.uWaterColorLoc = gl.getUniformLocation(this.program, "u_waterColor");
      this.uGlintWarmthLoc = gl.getUniformLocation(
        this.program,
        "u_glintWarmth",
      );
      this.uNormalsLoc = gl.getUniformLocation(this.program, "u_normals");
      this.uWorldOffsetLoc = gl.getUniformLocation(
        this.program,
        "u_worldOffset",
      );
      this.uSeaPosLoc = gl.getUniformLocation(this.program, "u_seaPos");
      this.uSeaDirLoc = gl.getUniformLocation(this.program, "u_seaDir");
      this.uSunDirLoc = gl.getUniformLocation(this.program, "u_sunDir");
      this.uLightLoc = gl.getUniformLocation(this.program, "u_light");
      this.normalsImage = null;
      this.normalsTexture = null;
      if (typeof Image !== "undefined") {
        const img = new Image();
        img.onload = () => {
          this.normalsImage = img;
          if (this.map) this.map.triggerRepaint();
        };
        img.src = "/water_normals.jpg";
      }

      this.stillProgram = this.compileProgram(
        gl,
        VERTEX_SOURCE,
        FRAGMENT_STILL,
      );
      this.stillAPos = gl.getAttribLocation(this.stillProgram, "a_pos");
      this.stillUMatrixLoc = gl.getUniformLocation(
        this.stillProgram,
        "u_matrix",
      );
      this.stillUWaterColorLoc = gl.getUniformLocation(
        this.stillProgram,
        "u_waterColor",
      );
      this.stillUGlintWarmthLoc = gl.getUniformLocation(
        this.stillProgram,
        "u_glintWarmth",
      );
    },

    compileProgram(gl, vertexSource, fragmentSource) {
      const vs = gl.createShader(gl.VERTEX_SHADER);
      gl.shaderSource(vs, vertexSource);
      gl.compileShader(vs);
      const fs = gl.createShader(gl.FRAGMENT_SHADER);
      gl.shaderSource(fs, fragmentSource);
      gl.compileShader(fs);
      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      return prog;
    },

    render(gl, options) {
      const modelViewProjectionMatrix =
        options?.defaultProjectionData?.mainMatrix ||
        options?.modelViewProjectionMatrix;
      if (!this.program) return;
      if (this.waterFeatures) this.uploadMesh(gl);
      if (this.vertexCount === 0) return;

      const mc = this.mapController;

      if (mc.schemeName !== this.prevSchemeName) {
        this.schemeChanged = true;
        this.prevSchemeName = mc.schemeName;
        const scheme = SCHEMES[mc.schemeName] || SCHEMES.day;
        const hex = scheme.water;
        const r = parseInt(hex.slice(1, 3), 16) / 255;
        const g = parseInt(hex.slice(3, 5), 16) / 255;
        const b = parseInt(hex.slice(5, 7), 16) / 255;
        this.waterColor = [r, g, b, 1];
      }

      if (!this.normalsImage) return;
      if (!this.normalsTexture) {
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          this.normalsImage,
        );
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
        gl.texParameteri(
          gl.TEXTURE_2D,
          gl.TEXTURE_MIN_FILTER,
          gl.LINEAR_MIPMAP_LINEAR,
        );
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.generateMipmap(gl.TEXTURE_2D);
        this.normalsTexture = tex;
      }

      const time = mc.reduceMotion ? 0 : (Date.now() - this.startTime) / 1000;
      const schemeWarmth = WARMTH[mc.schemeName] || 0;
      const sunDir = SUN_DIR[mc.schemeName] || SUN_DIR.day;

      gl.useProgram.call(gl, this.program);
      gl.uniformMatrix4fv(this.uMatrixLoc, false, modelViewProjectionMatrix);
      gl.uniform1f(this.uTimeLoc, time);
      gl.uniform4f(this.uWaterColorLoc, ...this.waterColor);
      gl.uniform1f(this.uGlintWarmthLoc, schemeWarmth);
      gl.uniform3f(this.uSunDirLoc, ...sunDir);
      gl.uniform1f(this.uLightLoc, LIGHT[mc.schemeName] ?? 1.0);
      const flows = seaUniforms(new Date().getUTCMonth() + 1);
      gl.uniform2fv(this.uSeaPosLoc, flows.pos);
      gl.uniform2fv(this.uSeaDirLoc, flows.dir);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.normalsTexture);
      gl.uniform1i(this.uNormalsLoc, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      gl.enableVertexAttribArray(this.aPos);
      gl.vertexAttribPointer(this.aPos, 2, gl.FLOAT, false, 0, 0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.disable(gl.DEPTH_TEST);
      for (const k of worldCopies(this.map)) {
        gl.uniform1f(this.uWorldOffsetLoc, k);
        gl.drawArrays(gl.TRIANGLES, 0, this.vertexCount);
      }
    },
  };
  return layer;
}
