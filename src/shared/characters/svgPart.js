const SVG = 'http://www.w3.org/2000/svg'

/** Adds an SVG element to another one. An attribute that is null or undefined is left out. */
export function el(parent, name, attrs = {}) {
  const node = document.createElementNS(SVG, name)
  for (const [k, v] of Object.entries(attrs)) if (v != null) node.setAttribute(k, v)
  parent.appendChild(node)
  return node
}
