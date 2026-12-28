import { useState } from 'react'

const HOME = 'https://github.com/dprohe/guitar_trainer'

export function AboutScreen() {
  const [licenses, setLicenses] = useState('')
  const show = async () => {
    const response = await fetch('/licenses.txt').catch(() => undefined)
    const text = response?.ok ? await response.text() : ''
    // The development server answers with the page itself.
    setLicenses(text && !text.startsWith('<') ? text : `The licenses could not be opened here. They are also at ${HOME}.`)
  }
  const link = (url: string, text: string) => <a href={url} target="_blank" rel="noreferrer">{text}</a>
  return (
    <>
      <h2>Guitar Trainer</h2>
      <p>Version {__APP_VERSION__}</p>
      <p>{link('https://dprohe.github.io/guitar_trainer/', 'User’s manual')} · {link(`${HOME}/releases`, 'New versions')} · {link(`${HOME}/issues`, 'Report a problem')}</p>
      <p>Free and open source under the MIT license. Your progress stays on your own devices.</p>
      <p>Tabs are read, drawn and played by {link('https://alphatab.net', 'alphaTab')}.</p>
      {licenses ? <pre className="licenses">{licenses}</pre> : <button onClick={() => void show()}>Show licenses</button>}
    </>
  )
}
