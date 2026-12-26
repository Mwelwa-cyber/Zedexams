import { expect, it } from 'vitest'
import { takeLeftOutPicturesFromSite } from './sitePicture'

const app = 'https://localhost'
const fail = (src) => {
  const img = document.createElement('img')
  img.src = src
  document.body.append(img)
  img.dispatchEvent(new Event('error'))
  return img
}

it('takes a lesson picture the app left out from the website, once', () => {
  takeLeftOutPicturesFromSite(document, app)
  const img = fail(`${app}/images/zedphonics/rabbit.webp`)
  expect(img.src).toBe('https://zedexams.com/images/zedphonics/rabbit.webp')
  img.dispatchEvent(new Event('error'))
  expect(img.src).toBe('https://zedexams.com/images/zedphonics/rabbit.webp')
  expect(fail(`${app}/notes/leaf.webp`).src).toBe(`${app}/notes/leaf.webp`)
})
