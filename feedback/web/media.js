export async function media(file) {
  if (file.type.startsWith("image/")) {
    const image = await createImageBitmap(file)
    if (image.width > 8192 || image.height > 8192) {
      image.close()
      throw Error("Use an image up to 8192 pixels per side.")
    }
    return { source: image, dispose: () => image.close() }
  }
  if (!file.type.startsWith("video/")) throw Error("Choose a local image or video.")
  const video = document.createElement("video")
  video.muted = true
  video.playsInline = true
  video.loop = true
  const url = URL.createObjectURL(file)
  function dispose() {
    video.onseeked = video.onerror = video.onloadeddata = null
    video.pause()
    video.removeAttribute("src")
    video.load()
    URL.revokeObjectURL(url)
  }
  try {
    await new Promise((resolve, reject) => {
      video.onloadeddata = () => {
        if (!video.videoWidth || !video.videoHeight) return reject(Error("No video track found."))
        if (video.videoWidth > 8192 || video.videoHeight > 8192) return reject(Error("Video dimensions exceed 8192 pixels."))
        video.onseeked = resolve
        video.currentTime = 0
        if (!video.seeking) resolve()
      }
      video.onerror = () => reject(Error("Video could not be decoded. Try MP4 or WebM."))
      video.src = url
    })
    video.onloadeddata = video.onseeked = null
    return { source: video, video, dispose }
  } catch (error) {
    dispose()
    throw error
  }
}

export function download(blob, filename) {
  const link = document.createElement("a")
  link.href = URL.createObjectURL(blob)
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
