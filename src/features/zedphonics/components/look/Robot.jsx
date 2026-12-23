/** The ZedExams robot, sitting beside the page, who hops when something went right. Decorative: it never shows an answer. */
export default function Robot({ pose = 'waving', happy = false }) {
  return <span className={`zph-robot ${happy ? 'is-happy' : ''}`} aria-hidden="true"><img src={`/images/zedphonics/look/robot-${pose}.webp`} alt="" draggable="false" /></span>
}
