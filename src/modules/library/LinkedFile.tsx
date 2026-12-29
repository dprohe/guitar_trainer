import { useEffect, useState, type ReactNode } from 'react'
import { canUseFiles, findFile, pickFiles, relinkFile, type FileType } from '../../ui/files'
import { errorText } from '../../ui/services'

interface Props {
  fileId: string
  /** Name of the file, shown when it has to be found again */
  name: string
  type: FileType
  /** Shown once it is known where the file is */
  children: (path: string) => ReactNode
}

export function LinkedFile({ fileId, name, type, children }: Props) {
  /** null means the file moved, or was never linked on this device */
  const [path, setPath] = useState<string | null>()
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    findFile(fileId).then((found) => { if (current) setPath(found) }, (e: unknown) => { if (current) setError(errorText(e)) })
    return () => { current = false }
  }, [fileId])

  const find = async () => {
    try {
      const { files: [file], unsupported } = await pickFiles(false, type)
      if (!file) {
        if (unsupported.length > 0) setMessage(`“${unsupported[0]}” is not ${type === 'tab' ? 'a tab' : 'an audio'} file this app can read.`)
        return
      }
      const others = await relinkFile(fileId, file.path)
      setMessage(others ? `Also found ${others} other ${others === 1 ? 'file' : 'files'} from the same folder.` : '')
      setPath(file.path)
    } catch (e) {
      setError(errorText(e))
    }
  }

  if (error) return <p role="alert" className="error">{error}</p>
  if (path === undefined) return null
  if (path === null) {
    return canUseFiles()
      ? <p role="alert">“{name}” was not found on this device. <button onClick={() => void find()}>Find the file</button> {message}</p>
      : <p role="alert">Files can only be played in the computer or phone app.</p>
  }
  return <>{message && <p role="status">{message}</p>}{children(path)}</>
}
