import { Link } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import './ZedphonicsCard.css'

/** The way in to Zedphonics, on the learner's Home. A teacher finds it in the side menu. The address is ZEDPHONICS_BASE in lib/paths.js. */
export default function ZedphonicsCard() {
  const { isPremium } = useAuth()
  return (
    <Link to="/zedphonics" className="zph-home-card">
      <img src="/images/zedphonics/tortoise.webp" alt="" width="64" height="52" loading="lazy" decoding="async" />
      <span><b>Zedphonics</b><small>{isPremium ? 'Learn to read, one sound at a time' : 'Learn the sound of every letter'}</small></span>
      {!isPremium && <em>Free</em>}
    </Link>
  )
}
