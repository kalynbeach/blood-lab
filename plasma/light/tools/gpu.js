const bytes = async path => {
  const reply = await fetch(path)
  if (!reply.ok) throw new Error(path + ' ' + reply.status)
  return reply.arrayBuffer()
}

async function open(count) {
  const adapter = await navigator.gpu.requestAdapter()
  const device = await adapter.requestDevice({ requiredFeatures: ['timestamp-query'] })
  device.addEventListener('uncapturederror', e => { throw e.error })
  let code = new TextDecoder().decode(await bytes('module.wgsl'))
  if (count) {
    const result = 'return clamp(shade(pos.xy / frame.resolution, pos.xy), vec4f(0.0), vec4f(1.0));'
    if (!code.includes(result)) throw new Error('Missing shader budget probe site')
    code = code.replace(result, 'let seen = shade(pos.xy / frame.resolution, pos.xy); let steps = u32(shaderIterationBudget); return vec4f(f32(steps & 255u)/255.0, f32(steps >> 8u)/255.0, seen.y*0.0, 1.0);')
  }
  const module = device.createShaderModule({ code })
  for (const m of (await module.getCompilationInfo()).messages) console.log(m.lineNum, m.type, m.message)
  const start = performance.now()
  const pipeline = await device.createRenderPipelineAsync({
    layout: 'auto',
    vertex: { module, entryPoint: 'shader_vs' },
    fragment: { module, entryPoint: 'shader_fs', targets: [{ format: 'rgba8unorm' }] },
  })
  return { device, pipeline, compile: performance.now() - start }
}

let host
window.draw = async (name, samples, count) => {
  host ??= open(count)
  const { device, pipeline, compile } = await host
  const frame = await bytes(name + '.frame')
  const params = await bytes(name + '.params')
  const [w, h] = new Float32Array(frame)
  const uniform = data => {
    const buffer = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
    device.queue.writeBuffer(buffer, 0, data)
    return buffer
  }
  const bind = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [uniform(frame), uniform(params)].map((buffer, binding) => ({ binding, resource: { buffer } })) })
  const texture = device.createTexture({ size: [w, h], format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC })
  const querySet = device.createQuerySet({ type: 'timestamp', count: 2 })
  const resolve = device.createBuffer({ size: 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC })
  const read = device.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST })
  const times = []
  for (let i = 0; i < samples; i++) {
    const encoder = device.createCommandEncoder()
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view: texture.createView(), loadOp: 'clear', storeOp: 'store' }],
      timestampWrites: { querySet, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 },
    })
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, bind)
    pass.draw(3)
    pass.end()
    encoder.resolveQuerySet(querySet, 0, 2, resolve, 0)
    encoder.copyBufferToBuffer(resolve, 0, read, 0, 16)
    device.queue.submit([encoder.finish()])
    await read.mapAsync(GPUMapMode.READ)
    const [begin, end] = new BigUint64Array(read.getMappedRange())
    times.push(Number(end - begin)/1e6)
    read.unmap()
  }
  const stride = Math.ceil(w*4/256)*256
  const pixels = device.createBuffer({ size: stride*h, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST })
  const encoder = device.createCommandEncoder()
  encoder.copyTextureToBuffer({ texture }, { buffer: pixels, bytesPerRow: stride }, [w, h])
  device.queue.submit([encoder.finish()])
  await pixels.mapAsync(GPUMapMode.READ)
  const source = new Uint8Array(pixels.getMappedRange())
  let loops = 0
  if (count) {
    for (let y = 0; y < h; y++) {
      const start = y*stride
      for (let i = start; i < start + w*4; i += 4) loops = Math.max(loops, source[i] + 256 * source[i + 1])
    }
  } else {
    const out = new Uint8Array(w*h*4)
    for (let y = 0; y < h; y++) out.set(source.subarray(y*stride, y*stride + w*4), y*w*4)
    const reply = await fetch(name + '.webgpu', { method: 'POST', body: out })
    if (!reply.ok) throw new Error(name + '.webgpu upload failed ' + reply.status)
  }
  for (const b of [pixels, resolve, read]) b.destroy()
  querySet.destroy()
  texture.destroy()
  return { times, compile, loops }
}
