import jsPDF from 'jspdf'

let tamilFontLoaded = false
let tamilFontFailed = false

const fontFileName = 'NotoSansTamil-Regular.ttf'
const fontName = 'NotoSansTamil'

const fontPaths = [
  `/fonts/${fontFileName}`,
  `/fonts/Noto_Sans_Tamil/static/${fontFileName}`,
  `/fonts/Noto_Sans_Tamil/${fontFileName}`,
]

export const arrayBufferToBase64 = (buffer: ArrayBuffer) => {
  let binary = ''
  const bytes = new Uint8Array(buffer)
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary)
}

export const loadTamilFont = async (doc: jsPDF) => {
  if (tamilFontLoaded || tamilFontFailed) {
    return tamilFontLoaded
  }

  try {
    let buffer: ArrayBuffer | null = null
    for (const path of fontPaths) {
      const response = await fetch(path)
      if (response.ok) {
        buffer = await response.arrayBuffer()
        break
      }
    }
    if (!buffer) {
      tamilFontFailed = true
      return false
    }
    const base64 = arrayBufferToBase64(buffer)

    doc.addFileToVFS(fontFileName, base64)
    doc.addFont(fontFileName, fontName, 'normal')
    tamilFontLoaded = true
    return true
  } catch {
    tamilFontFailed = true
    return false
  }
}

export const setTamilFont = (doc: jsPDF) => {
  if (!tamilFontLoaded) {
    return false
  }
  doc.setFont(fontName, 'normal')
  return true
}
