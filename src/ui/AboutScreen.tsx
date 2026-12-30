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
      <p>Recorded drums, with thanks to their makers:</p>
      <ul>
        <li>{link('https://github.com/sfzinstruments/karoryfer.unruly-drums', 'Unruly Drums')} by Karoryfer Samples, with cymbals from
          their {link('https://github.com/sfzinstruments/karoryfer.big-rusty-drums', 'Big Rusty Drums')} and {link('https://github.com/sfzinstruments/karoryfer.swirly-drums', 'Swirly Drums')}. Public domain (CC0).</li>
        <li>MS Basic, the sounds of {link('https://github.com/musescore/MuseScore', 'MuseScore')}: Fluid (R3) by Frank Wen, mono version by Michael Cowgill, adapted by
          S. Christian Collins. MIT license.</li>
      </ul>
      {licenses ? <pre className="licenses">{licenses}</pre> : <button onClick={() => void show()}>Show licenses</button>}
    </>
  )
}
