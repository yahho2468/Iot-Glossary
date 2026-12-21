const MAX_EDGE = 1600
// 이미지는 본문 안에 함께 저장된다. D1은 한 행에 2MB까지만 담을 수 있으므로 그 전에 알려 준다.
const MAX_DATA_URL_LENGTH = 1_500_000

const readAsDataUrl = (file: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result))
  reader.onerror = () => reject(new Error('이미지를 읽지 못했습니다.'))
  reader.readAsDataURL(file)
})

// 휴대폰 사진처럼 큰 이미지는 화면에 필요한 크기로 줄인다. 움직이는 GIF와 SVG는 그대로 둔다.
const shrink = async (file: File) => {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas.toDataURL(file.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp', 0.85)
}

export const readImageForDocument = async (file: File) => {
  if (!file.type.startsWith('image/')) throw new Error('이미지 파일만 넣을 수 있습니다.')
  let dataUrl = await readAsDataUrl(file)
  if (file.size > 200_000 && !/gif|svg/.test(file.type)) {
    const smaller = await shrink(file).catch(() => dataUrl)
    if (smaller.length < dataUrl.length) dataUrl = smaller
  }
  if (!/^data:image\/(png|jpeg|gif|webp|svg\+xml);base64,/i.test(dataUrl)) throw new Error('PNG, JPG, GIF, WebP, SVG 이미지만 넣을 수 있습니다.')
  if (dataUrl.length > MAX_DATA_URL_LENGTH) throw new Error('이미지가 너무 커서 저장할 수 없습니다. 더 작은 이미지로 바꿔 주세요.')
  return dataUrl
}
