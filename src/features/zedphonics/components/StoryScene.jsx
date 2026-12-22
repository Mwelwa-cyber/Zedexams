import Picture from './Picture'

const Art = ({ children }) => (
  <svg viewBox="0 0 200 150" fill="none" stroke="#2b2d51" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">{children}</svg>
)

/** Each story's one picture: something from the lessons, with a drawing behind it and one in front. */
const SCENES = {
  sam: {
    pic: 'cat',
    behind: (
      <>
        <ellipse cx="100" cy="131" rx="92" ry="15" fill="#ef5a5f" />
        <ellipse cx="100" cy="130" rx="74" ry="9.5" stroke="#fff" strokeDasharray="7 6" />
        <ellipse cx="100" cy="72" rx="50" ry="12" fill="#8d93a8" />
      </>
    ),
    front: (
      <>
        <path d="M50 72v50c0 7 22 12 50 12s50-5 50-12V72c0 7-22 12-50 12S50 79 50 72z" fill="#cfd4e2" />
        <path d="M50 86v24c0 7 22 12 50 12s50-5 50-12V86c0 7-22 12-50 12S50 93 50 86z" fill="#ff9a3d" />
        <path d="M60 100v13M140 100v13" stroke="#fff" strokeWidth="3" opacity=".7" />
      </>
    ),
  },
  ted: {
    pic: 'dog',
    behind: (
      <>
        <path d="M0 96q50-10 100-6t100 4v56H0z" fill="#8fcf4a" stroke="none" />
        <ellipse cx="100" cy="106" rx="80" ry="21" fill="#7a4a2a" />
        <path d="M152 98q6-24 20-22 16 2 22 24-20 6-42-2z" fill="#a0693f" />
        <g fill="#a0693f" strokeWidth="1.8"><circle cx="150" cy="62" r="4.5" /><circle cx="163" cy="48" r="3.6" /><circle cx="142" cy="42" r="3" /><circle cx="172" cy="68" r="3" /></g>
      </>
    ),
    front: (
      <>
        <path d="M20 106c4 13 40 21 80 21s76-8 80-21l22 6v40H-2v-40z" fill="#8fcf4a" stroke="none" />
        <path d="M20 106c4 13 40 21 80 21s76-8 80-21" />
      </>
    ),
  },
}

export default function StoryScene({ story }) {
  const { pic, behind, front } = SCENES[story.id]
  return (
    <div className={`zph-scene is-${story.tint} is-scene-${story.id}`} role="img" aria-label={story.scene}>
      <Art>{behind}</Art><span><Picture name={pic} /></span><Art>{front}</Art>
    </div>
  )
}
