/** The ZedExams robot, sitting beside the page. Decorative: it never says or shows an answer. */
export default function Robot({ pose = 'waving' }) {
  return <span className="zph-robot" aria-hidden="true"><img src={`/images/zedphonics/look/robot-${pose}.webp`} alt="" draggable="false" /></span>
}
