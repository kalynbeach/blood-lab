const vertex = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec4 color;
layout(location=2) in float diameter;
uniform vec2 viewport;
uniform float scale;
out vec4 ink;
out float contour;

void main() {
  gl_Position = vec4((position.xy / viewport - 0.5) * vec2(2., -2.), position.z * 2. - 1., 1.);
  gl_PointSize = max(1., diameter * scale);
  contour = diameter;
  ink = color;
}`

const fragment = `#version 300 es
precision highp float;
uniform bool dust;
in vec4 ink;
in float contour;
out vec4 pixel;

void main() {
  pixel = ink;
  if (dust) pixel.a *= 1. - smoothstep(0.28, 0.5, length(gl_PointCoord - 0.5));
  else {
    float width = max(fwidth(contour), 0.0001);
    float line = 1. - smoothstep(0., width, abs(fract(contour) - 0.5));
    pixel.rgb += 0.19 * line * (1. - smoothstep(0.35, 0.8, width));
  }
}`

function grid(side) {
  const cells = new Uint32Array((side - 1) ** 2 * 6)
  let k = 0
  for (let y = 0; y < side - 1; y++) {
    for (let x = 0; x < side - 1; x++) {
      const i = y * side + x
      cells[k++] = i
      cells[k++] = i + 1
      cells[k++] = i + side
      cells[k++] = i + 1
      cells[k++] = i + side + 1
      cells[k++] = i + side
    }
  }
  return cells
}

function resize(canvas, width, height, ratio) {
  const w = Math.round(width * ratio), h = Math.round(height * ratio)
  if (canvas.width !== w) canvas.width = w
  if (canvas.height !== h) canvas.height = h
}

export function renderer(canvas) {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false })
  if (!gl) throw Error("Resonance needs WebGL 2. Enable graphics acceleration or try another browser.")
  const program = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  const viewport = gl.getUniformLocation(program, "viewport")
  const scale = gl.getUniformLocation(program, "scale")
  const dust = gl.getUniformLocation(program, "dust")
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
  for (const [index, length, offset] of [[0, 3, 0], [1, 4, 12], [2, 1, 28]]) {
    gl.enableVertexAttribArray(index)
    gl.vertexAttribPointer(index, length, gl.FLOAT, false, 32, offset)
  }
  gl.clearColor(9 / 255, 11 / 255, 14 / 255, 1)
  gl.enable(gl.DEPTH_TEST)
  gl.depthFunc(gl.LEQUAL)
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
  let lastSide = 0
  return ({ side, grains }, vertices, width, height, ratio) => {
    resize(canvas, width, height, ratio)
    if (gl.drawingBufferWidth !== canvas.width || gl.drawingBufferHeight !== canvas.height) throw Error("The graphics device cannot draw this frame.")
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.uniform2f(viewport, width, height)
    gl.uniform1f(scale, ratio)
    if (side !== lastSide) {
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, grid(side), gl.STATIC_DRAW)
      lastSide = side
    }
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STREAM_DRAW)
    gl.depthMask(true)
    gl.disable(gl.BLEND)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.uniform1i(dust, 0)
    gl.drawElements(gl.TRIANGLES, (side - 1) ** 2 * 6, gl.UNSIGNED_INT, 0)
    if (grains) {
      gl.depthMask(false)
      gl.enable(gl.BLEND)
      gl.uniform1i(dust, 1)
      gl.drawArrays(gl.POINTS, side * side, grains)
    }
  }
}

export function overlay(ctx, ops, width, height, ratio) {
  resize(ctx.canvas, width, height, ratio)
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.clearRect(0, 0, width, height)
  ctx.textBaseline = "middle"
  for (const { k, x, y, w, h, s, c, t } of ops) {
    if (k === 2) {
      ctx.fillStyle = c
      ctx.textAlign = ["left", "center", "right"][h]
      ctx.font = `${w % 2 ? 700 : 400} ${s}px ${w < 2 ? "system-ui" : "Menlo, ui-monospace, monospace"}`
      ctx.fillText(t, x, y)
    } else if (k === 0 && !s) {
      ctx.fillStyle = c
      ctx.fillRect(x, y, w, h)
    } else {
      ctx.beginPath()
      if (k === 0) ctx.roundRect(x, y, w, h, s)
      else if (k === 1) {
        ctx.moveTo(x, y)
        ctx.lineTo(w, h)
      } else ctx.arc(x, y, s, 0, Math.PI * 2)
      if (k === 1 || k === 4) {
        ctx.strokeStyle = c
        ctx.lineWidth = k === 1 ? s : w
        ctx.stroke()
      } else {
        ctx.fillStyle = c
        ctx.fill()
      }
    }
  }
}
