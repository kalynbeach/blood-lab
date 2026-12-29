export function screen(canvas, synth) {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, preserveDrawingBuffer: true })
  if (!gl) throw Error("Feedback needs WebGL 2. Enable hardware acceleration and reload.")
  const program = gl.createProgram()
  function attach(type, source) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  attach(gl.VERTEX_SHADER, `#version 300 es
void main() {
  gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0);
}`)
  attach(gl.FRAGMENT_SHADER, synth.shader)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  gl.disable(gl.DITHER)
  gl.clearColor(0, 0, 0, 1)
  const uniforms = gl.getUniformLocation(program, "u")
  gl.uniform1i(gl.getUniformLocation(program, "inputImage"), 1)
  const data = new Float32Array(32)
  function texture(w, h) {
    const tex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    return tex
  }
  gl.activeTexture(gl.TEXTURE1)
  const input = texture(1, 1)
  gl.activeTexture(gl.TEXTURE0)
  const buffers = [gl.createFramebuffer(), gl.createFramebuffer()]
  let pair = [], front = 0
  function resize(width, height) {
    const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE)
    if (width > limit || height > limit) throw Error("This GPU cannot render that resolution.")
    const next = []
    function bind(index, tex) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, buffers[index])
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    }
    for (const i of [0, 1]) {
      const tex = texture(width, height)
      next.push(tex)
      bind(i, tex)
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        for (const entry of next) gl.deleteTexture(entry)
        pair.forEach((old, j) => bind(j, old))
        throw Error("No room for frame history. Choose a smaller resolution.")
      }
    }
    for (const tex of pair) gl.deleteTexture(tex)
    pair = next
    canvas.width = width
    canvas.height = height
    gl.viewport(0, 0, width, height)
    data[28] = width
    data[29] = height
    synth.transport(5)
  }
  function draw(target, display) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target)
    gl.bindTexture(gl.TEXTURE_2D, pair[front])
    data[31] = display
    gl.uniform4fv(uniforms, data)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  function frame() {
    const pass = synth.render(data)
    if (!pass) throw Error("Frame refused")
    if (pass >= 2) {
      for (const buffer of buffers) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, buffer)
        gl.clear(gl.COLOR_BUFFER_BIT)
      }
    }
    if (pass !== 3) {
      draw(buffers[1 - front], 0)
      front = 1 - front
    }
    draw(null, 1)
    return data
  }
  resize(canvas.width, canvas.height)
  return {
    frame, resize,
    input(source) {
      if (source) {
        gl.activeTexture(gl.TEXTURE1)
        gl.bindTexture(gl.TEXTURE_2D, input)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
        gl.activeTexture(gl.TEXTURE0)
        data[30] = (source.videoWidth || source.width) / (source.videoHeight || source.height)
      } else data[30] = 0
    },
    dispose() {
      for (const buffer of buffers) gl.deleteFramebuffer(buffer)
      for (const tex of [...pair, input]) gl.deleteTexture(tex)
      gl.deleteProgram(program)
    },
  }
}
