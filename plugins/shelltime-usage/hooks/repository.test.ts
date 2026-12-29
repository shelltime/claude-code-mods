import { expect, test } from 'claude-code/testing'

import { findProject, pickRemote, projectName, repositoryKey } from './repository'

test('every way to write a remote is one key', () => {
  for (const remote of [
    'https://github.com/Acme/App.git',
    'https://token@github.com/acme/app',
    'git@github.com:acme/app.git\n',
    'ssh://git@github.com:22/acme/app.git',
    'https://github.com/acme/app/',
  ]) {
    expect(repositoryKey(remote), remote).toBe('github.com/acme/app')
  }
})

test('a local path is no repository', () => {
  for (const remote of ['', '/srv/app.git', '../app', 'C:/work/app', 'file:///srv/app']) {
    expect(repositoryKey(remote), remote).toBeUndefined()
  }
})

test('reads origin, then upstream, then the first remote', () => {
  expect(pickRemote(['fork', 'origin'])).toBe('origin')
  expect(pickRemote(['fork', 'upstream'])).toBe('upstream')
  expect(pickRemote(['fork', 'other'])).toBe('fork')
  expect(pickRemote([])).toBeUndefined()
})

test('finds the project by its repository, else by a folder only one machine has', () => {
  const app = { id: '1', repository: 'github.com/acme/app', pwd: '/elsewhere' }
  const notes = { id: '2', repository: null, pwd: '/work/notes' }
  const shared = { id: '3', repository: null, pwd: '/work/tmp' }
  const edges = [app, notes, shared, { ...shared, id: '4' }]
  expect(findProject(edges, 'github.com/acme/app', '/work/app')).toBe(app)
  expect(findProject(edges, undefined, '/work/notes')).toBe(notes)
  expect(findProject(edges, undefined, '/work/tmp')).toBeUndefined()
  expect(findProject(edges, 'github.com/acme/other', '/elsewhere')).toBeUndefined()
  expect([app, notes].map(projectName)).toEqual(['acme/app', 'notes'])
})
