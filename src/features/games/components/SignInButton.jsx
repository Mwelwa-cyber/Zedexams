/** Sign in, and come back to the page this button is on (or to `to`). */
import { Link, useLocation } from 'react-router-dom'
import { joinLink } from '../../../utils/returnTo'

export default function SignInButton({ to = null, look = 'primary', label = 'Sign in' }) {
  const { pathname } = useLocation()
  return <Link to={joinLink('/login', to ?? pathname)} className={`lhx-btn lhx-btn-${look} lhx-btn-block`}>{label}</Link>
}
