const Art = ({ children }) => (
  <svg viewBox="0 0 240 150" fill="none" stroke="#2b2d51" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">{children}</svg>
)
const url = (file) => `/images/zedphonics/stories/${file}.webp`
const Cut = ({ file }) => <img src={url(file)} alt="" draggable="false" />

/** What a sentence shows: a cut-out from the owner's art, with a drawing behind it and one in front. */
const SCENES = {
  tin: { says: 'A cat sits in a tin.', file: 'cat-in-tin', behind: <ellipse cx="120" cy="134" rx="72" ry="10" fill="#c5dcd3" stroke="none" /> },
  mat: {
    says: 'A tin is on a mat.', file: 'cat-in-tin',
    behind: (
      <>
        <path d="M46 104h148l36 38H10z" fill="#ef7a5f" />
        <path d="M52 110h136l24 26H28z" stroke="#fff" strokeWidth="2.2" strokeDasharray="8 6" />
        <path d="M10 142v5M32 142v5M54 142v5M76 142v5M98 142v5M120 142v5M142 142v5M164 142v5M186 142v5M208 142v5M230 142v5" stroke="#c9503a" strokeWidth="3" />
      </>
    ),
  },
  pit: {
    says: 'A dog is in a pit.', file: 'dog',
    behind: (
      <>
        <path d="M0 92q60-10 120-6t120 4v60H0z" fill="#8fcf4a" stroke="none" />
        <ellipse cx="120" cy="104" rx="92" ry="24" fill="#7a4a2a" />
        <path d="M178 94q8-26 26-24 20 2 28 27-28 7-54-3z" fill="#a0693f" />
        <g fill="#a0693f" strokeWidth="1.8"><circle cx="190" cy="56" r="4.5" /><circle cx="204" cy="42" r="3.6" /><circle cx="214" cy="60" r="3" /></g>
      </>
    ),
    front: (
      <>
        <path d="M28 104c4 15 46 24 92 24s88-9 92-24l28 6v42H0v-42z" fill="#8fcf4a" stroke="none" />
        <path d="M28 104c4 15 46 24 92 24s88-9 92-24" />
      </>
    ),
  },
}

/** A whole painted picture (the covers), or one of the scenes above. */
export default function StoryPicture({ name, says }) {
  const scene = SCENES[name]
  if (!scene) return <span className="zph-tale-pic is-painted" role="img" aria-label={says}><Cut file={name} /></span>
  return (
    <span className={`zph-tale-pic is-scene is-scene-${name}`} role="img" aria-label={scene.says}>
      <Art>{scene.behind}</Art><Cut file={scene.file} />{scene.front && <Art>{scene.front}</Art>}
    </span>
  )
}
