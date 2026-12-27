import Link from 'next/link'
import { StatusGuide } from '@/components/bits'
import { pageUser } from '@/lib/session'

export const metadata = { title: 'Help' }
const TERMS = [
  ['App', 'A product people use, such as the back office or the mobile app.', '/apps'],
  ['Page', 'One page in an app, with its screenshot.', '/screens'],
  ['Marker', 'A numbered box on a screenshot that explains one button or field.', '/screens'],
  ['Flow', 'The pages a user goes through to finish one task.', '/flows'],
  ['API', 'What a page calls to get or save data.', '/endpoints'],
  ['Service', 'A backend program that owns APIs and tables.', '/reference'],
  ['Role', 'A type of user in one app. Optional.', '/apps'],
] as const
export default async function Page() {
  await pageUser()
  return <>
    <div className="head"><h1>Help</h1></div>
    <div className="cols">
      <div className="stack">
        <section className="card"><h2>See how something works</h2><ol className="path stack" style={{ gap: '.6rem' }}>
          <li>Open <Link href="/flows">Flows</Link> and pick one.</li>
          <li>Click a number on the screenshot.</li>
          <li>Look at “Behind the scenes” to see the APIs and data it uses.</li>
        </ol></section>
        <section className="card"><h2>Edit a flow</h2><ol className="path stack" style={{ gap: '.6rem' }}>
          <li>Open <Link href="/flows">Flows</Link> and click Edit.</li>
          <li>Add, move, or remove steps, then click Save flow.</li>
        </ol></section>
        <section className="card"><h2>Add a page</h2><ol className="path stack" style={{ gap: '.6rem' }}>
          <li>Click <Link href="/isi">Add page</Link> and pick the app.</li>
          <li>Paste the page address and take the screenshot.</li>
          <li>Click the buttons that matter and link their APIs.</li>
          <li>Pick the flow that uses the page.</li>
        </ol><p className="quiet" style={{ margin: '.9rem 0 0' }}>Have a pustaka.json file? Pick the app, then click “Import pustaka.json”.</p></section>
      </div>
      <div className="stack">
        <section className="card"><h2>Flow status</h2><StatusGuide /></section>
        <section className="card"><h2>Access</h2><dl><dt>Viewer</dt><dd>Can read everything.</dd><dt>Editor</dt><dd>Can edit their own apps.</dd><dt>Admin</dt><dd>Can manage apps, users, and the archive.</dd></dl></section>
      </div>
    </div>
    <section className="card scroll"><h2>Words we use</h2><table><tbody>{TERMS.map(([t, d, href]) => <tr key={t}><td style={{ width: 130 }}><Link href={href}>{t}</Link></td><td>{d}</td></tr>)}</tbody></table></section>
  </>
}
