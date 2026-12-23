function still(canvas, scale, dark, details) {
  const ctx = canvas.getContext('2d')
  const w = canvas.width / scale, h = canvas.height / scale
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  const wash = ctx.createRadialGradient(w * .25, 0, 0, w * .25, 0, Math.max(w, h))
  wash.addColorStop(0, dark ? '#233a61' : '#f1f7ff')
  wash.addColorStop(.55, dark ? '#151e36' : '#d9e5f3')
  wash.addColorStop(1, dark ? '#090d18' : '#c1cce0')
  ctx.fillStyle = wash
  ctx.fillRect(0, 0, w, h)
  ctx.strokeStyle = dark ? '#ffffff38' : '#0d2b4c30'
  ctx.lineWidth = 1 / scale
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const d of details) {
    ctx.globalAlpha = 1
    ctx.beginPath()
    switch (d.type) {
      case 'Panel':
        ctx.roundRect(d.x, d.y, d.w, d.h, d.r)
        ctx.fillStyle = dark ? '#0b1025ae' : '#ffffff9c'
        break
      case 'Dial':
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2)
        ctx.fillStyle = d.lit ? '#417bdc' : dark ? '#344059' : '#eef6ff'
        break
      case 'Icon':
        ctx.fillStyle = dark ? '#edf4ff' : '#13213b'
        ctx.globalAlpha = d.alpha
        ctx.font = d.size + 'px system-ui'
        ctx.fillText(d.label, d.x, d.y)
        continue
      case 'Seek':
        ctx.fillStyle = dark ? '#404967' : '#b7c5d6'
        ctx.fillRect(d.x, d.y - 1, d.w, 2)
        ctx.fillStyle = '#5a9cff'
        ctx.fillRect(d.x, d.y - 1, d.w * d.done, 2)
        continue
    }
    ctx.fill()
    ctx.stroke()
  }
  ctx.globalAlpha = 1
}

async function renderer(canvas, code, lost) {
  const adapter = await navigator.gpu.requestAdapter()
  if (!adapter) return
  const device = await adapter.requestDevice()
  try {
    const format = navigator.gpu.getPreferredCanvasFormat()
    const target = format + '-srgb'
    const context = canvas.getContext('webgpu')
    const module = device.createShaderModule({ code })
    const visibility = GPUShaderStage.FRAGMENT | GPUShaderStage.VERTEX
    const layout = device.createBindGroupLayout({
      entries: [0, 1].map(binding => ({ binding, visibility, buffer: { type: 'uniform' } })),
    })
    const pipeline = await device.createRenderPipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
      vertex: { module, entryPoint: 'shader_vs' },
      fragment: { module, entryPoint: 'shader_fs', targets: [{ format: target }] },
    })
    const usage = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
    const frame = device.createBuffer({ size: 256, usage })
    const params = device.createBuffer({ size: 65536, usage })
    const group = device.createBindGroup({ layout, entries: [frame, params].map((buffer, binding) => ({ binding, resource: { buffer } })) })
    context.configure({ device, format, viewFormats: [target] })
    const attachment = { loadOp: 'clear', storeOp: 'store', view: null }
    const descriptor = { colorAttachments: [attachment] }
    const view = { format: target }
    const submit = [null]
    device.lost.then(lost)
    return {
      device,
      draw(memory, ptr, first, second) {
        device.queue.writeBuffer(frame, 0, memory, ptr, first)
        if (second) device.queue.writeBuffer(params, 0, memory, ptr + first, second)
        const encoder = device.createCommandEncoder()
        attachment.view = context.getCurrentTexture().createView(view)
        const pass = encoder.beginRenderPass(descriptor)
        pass.setPipeline(pipeline)
        pass.setBindGroup(0, group)
        pass.draw(3)
        pass.end()
        submit[0] = encoder.finish()
        device.queue.submit(submit)
      },
    }
  } catch (error) {
    device.destroy()
    throw error
  }
}

export function lighting({ wasm, handle, read, json, copyHeard }) {
  const canvas = document.querySelector('#light')
  const fallback = document.querySelector('#still')
  const ptr = wasm.blood_alloc(65536 + 256 + 16384, 16) >>> 0
  if (!ptr) throw Error('No memory for light')
  let gpu, samples, request = 0, scale = 1, last = 0, closed = false, losses = 0
  function cancel() {
    cancelAnimationFrame(request)
    request = last = 0
  }
  function redraw() {
    if (!request && !document.hidden && !closed) request = requestAnimationFrame(draw)
  }
  function draw(now) {
    request = 0
    if (document.hidden || closed) return
    const state = wasm.plasma_state(handle)
    if (!gpu) {
      still(fallback, scale, !!(state & 2), json(wasm.plasma_still(handle, now / 1000)))
      return
    }
    if (samples?.buffer !== wasm.memory.buffer) samples = new Float32Array(wasm.memory.buffer, ptr, 4096)
    copyHeard(samples)
    const dt = last ? Math.max(0, Math.min(.1, (now - last) / 1000)) : 1 / 60
    const packed = wasm.plasma_light(handle, now / 1000, dt, scale, ptr, 4096, ptr + 16384, 65536 + 256)
    if (!packed) throw Error('Invalid light uniforms')
    gpu.draw(wasm.memory.buffer, ptr + 16384, packed & 255, (packed >>> 8) & 0x7fffff)
    canvas.hidden = false
    fallback.hidden = true
    last = now
    if (packed < 0 && !(state & 4)) redraw()
    else last = 0
  }
  async function connect() {
    if (!navigator.gpu || closed) return
    try {
      const code = wasm.plasma_shader()
      if (!code) return
      const next = await renderer(canvas, read(code), () => {
        if (closed || gpu !== next) return
        gpu = null
        canvas.hidden = true
        fallback.hidden = false
        redraw()
        if (++losses <= 3) connect()
      })
      if (closed) next?.device.destroy()
      else {
        gpu = next
        redraw()
      }
    } catch (error) {
      console.warn('Using still light', error)
    }
  }
  document.addEventListener('visibilitychange', () => document.hidden ? cancel() : redraw())
  window.addEventListener('pagehide', event => {
    if (event.persisted) return
    closed = true
    cancel()
    gpu?.device.destroy()
  })
  connect()
  return ratio => {
    scale = ratio
    const width = Math.round(innerWidth * scale), height = Math.round(innerHeight * scale)
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = fallback.width = width
      canvas.height = fallback.height = height
    }
    redraw()
  }
}
