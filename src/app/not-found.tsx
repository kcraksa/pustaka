import Link from 'next/link'
export default function NotFound() {
  return <div className="card"><h1>Page not found</h1><p style={{ marginTop: '.75rem' }}>It may be archived, or the address is wrong. <Link href="/">Go to Home</Link></p></div>
}
