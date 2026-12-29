// The key ShellTime groups a git repository's sessions by, from its remote:
// `github.com/owner/name`, lowercased (shelltime/cli model/git_repository.go).
export function repositoryKey(remote: string): string | undefined {
  const text = remote.trim()
  if (text === '' || /[\\\s]/.test(text)) return undefined
  const url = /^(?:https?|ssh|git|git\+ssh|ssh\+git):\/\/(?:[^/@]*@)?([^/:]+)(?::\d+)?\/(.+)$/i.exec(text)
  // scp-like: [user@]host:path. Anything with a scheme of its own is no remote.
  const match = url ?? (text.includes('://') ? null : /^(?:[^/@:]*@)?([^/:@]+):(.+)$/.exec(text))
  if (match === null) return undefined
  const host = (match[1] ?? '').replace(/\.$/, '')
  // One letter is a Windows drive (C:/repo), not a server.
  if (host.length < 2) return undefined
  const segments = (match[2] ?? '').split('/').filter(segment => segment !== '')
  const last = segments.pop()?.replace(/\.git$/, '') ?? ''
  if (last !== '') segments.push(last)
  if (segments.length === 0 || segments.includes('..') || segments.includes('.')) return undefined
  return [host, ...segments].join('/').toLowerCase()
}

// The remote the CLI reads too: origin, else upstream, else the first.
export function pickRemote(remotes: readonly string[]): string | undefined {
  return ['origin', 'upstream'].find(name => remotes.includes(name)) ?? remotes[0]
}

export type ProjectEdge = { id: string; repository: string | null; pwd: string }

// The project of this folder: its repository's, else the folder's own. A path
// two machines share is nobody's in particular, so it matches neither.
export function findProject(
  edges: readonly ProjectEdge[],
  key: string | undefined,
  cwd: string,
): ProjectEdge | undefined {
  const byRepository = key === undefined ? undefined : edges.find(edge => edge.repository === key)
  if (byRepository !== undefined) return byRepository
  const byFolder = edges.filter(edge => !edge.repository && edge.pwd === cwd)
  return byFolder.length === 1 ? byFolder[0] : undefined
}

// `owner/name` for a repository, the folder's name otherwise.
export function projectName(edge: ProjectEdge): string {
  if (edge.repository) return edge.repository.split('/').slice(1).join('/')
  return edge.pwd.split('/').filter(Boolean).pop() ?? edge.pwd
}
