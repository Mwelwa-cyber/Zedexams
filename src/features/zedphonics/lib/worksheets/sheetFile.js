/**
 * A worksheet as something to look at, to save and to print. All three are made
 * on the teacher's own device from sheetDraw.js, so no finished file waits at a
 * public address for anyone to open without paying. The page asks
 * requireTeacherDownload before it calls downloadSheet or printSheet.
 */
import { makePdfExporter } from '../../../../utils/htmlPdfExport'
import { saveBlob } from '../../../../utils/saveBlob'
import { PAGE, drawSheet, filesIn } from './sheetDraw'
import { fetchPictures, picturesHere } from './sheetPictures'

const SHARP = 2.5 // 240 dots to the inch: clean dotted letters, and a file of about half a megabyte

const asUrl = (svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
/** With the outlines fetched so far. */
export const sheetUrl = (sheet) => asUrl(drawSheet(sheet, picturesHere(sheet)))
export const sheetFileName = (sheet) => `Zedphonics ${sheet.name.replace(/[:,]/g, '')}.pdf`

const load = (url) => new Promise((ok, fail) => {
  const img = new Image()
  img.onload = () => ok(img)
  img.onerror = () => fail(new Error('The worksheet could not be drawn.'))
  img.src = url
})

export async function sheetPdf(sheet) {
  const svg = drawSheet(sheet, await fetchPictures(sheet))
  const files = filesIn(svg)
  const [{ jsPDF }, img, ...outlines] = await Promise.all([import('jspdf'), load(asUrl(svg.replace(/<image [^>]*>/g, ''))), ...files.map((f) => load(f.href))])
  const canvas = document.createElement('canvas')
  canvas.width = PAGE.width * SHARP
  canvas.height = PAGE.height * SHARP
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  // The outlines go on by themselves: Safari can leave out a picture inside a picture.
  files.forEach(({ x, y, side }, i) => {
    const { naturalWidth: w, naturalHeight: h } = outlines[i]
    const fit = side / Math.max(w, h) * SHARP
    ctx.drawImage(outlines[i], (x + side / 2) * SHARP - w * fit / 2, (y + side / 2) * SHARP - h * fit / 2, w * fit, h * fit)
  })
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
  pdf.addImage(canvas.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, 210, 297)
  return pdf.output('blob')
}

export const downloadSheet = async (sheet) => saveBlob(await sheetPdf(sheet), sheetFileName(sheet))

export const printableHtml = (sheet) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${sheetFileName(sheet).replace('.pdf', '')}</title>
<style>@page{size:A4 portrait;margin:0}html,body{margin:0}svg{display:block;width:210mm;height:296.5mm}</style></head><body>${drawSheet(sheet, picturesHere(sheet))}</body></html>`

export const printSheet = makePdfExporter(printableHtml).print
