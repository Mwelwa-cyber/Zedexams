import { Link } from 'react-router-dom'
import './ZedphonicsCard.css'

/** The way in to Zedphonics, on the learner's Home and the teacher's. The address is ZEDPHONICS_OPEN in lib/paths.js. */
export default function ZedphonicsCard({ className = '' }) {
  return (
    <Link to="/zedphonics" className={`zph-home-card ${className}`}>
      <img src="/images/zedphonics/tortoise.webp" alt="" width="64" height="52" loading="lazy" decoding="async" />
      <span><b>Zedphonics</b><small>Learn the sound of every letter</small></span>
      <em>Free</em>
    </Link>
  )
}
