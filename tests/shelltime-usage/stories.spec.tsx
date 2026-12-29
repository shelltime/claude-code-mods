// @vitest-environment jsdom
// Every story draws through the preview harness, with no element the harness
// cannot paint.
import { composeStories } from '@storybook/react-vite'
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, test } from 'vitest'

import preview from '../../.storybook/preview'
import * as desktop from '../../stories/shelltime-usage/Desktop.stories'
import * as overview from '../../stories/shelltime-usage/Overview.stories'
import * as terminal from '../../stories/shelltime-usage/Terminal.stories'

afterEach(cleanup)

for (const [file, stories] of Object.entries({ desktop, terminal, overview })) {
  describe(file, () => {
    for (const [name, Story] of Object.entries(composeStories(stories, preview))) {
      test(name, () => {
        const { container } = render(<Story />)
        const surfaces = container.querySelectorAll('[data-surface]')
        expect(surfaces.length).toBeGreaterThan(0)
        for (const surface of surfaces) {
          expect(surface.textContent).toMatch(/This session\$1\.23/)
          expect(surface.textContent).toMatch(/Claude Code/)
          expect(surface.textContent).not.toMatch(/<\w+>|NaN|undefined/)
        }
      })
    }
  })
}
