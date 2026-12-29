// The row above the prompt as the mod draws it, on one surface.
import { LastSessionRow } from '../../plugins/shelltime-last-session/hooks/ui/row'
import { Surface } from '../../tooling/engine/Surface'
import type { Theme } from '../../tooling/engine/Surface'
import { elementsFor, h } from '../../tooling/engine/runtime'
import type { SurfaceName } from '../../tooling/engine/runtime'
import { NOW, VIEWS } from './fixtures'
import type { ViewName } from './fixtures'

export type LastSessionPreviewProps = {
  surface: SurfaceName
  view: ViewName
  theme?: Theme
  // The band's width in cells.
  columns?: number
}

export function drawRow(surface: SurfaceName, view: ViewName) {
  return h(LastSessionRow as never, {
    ui: elementsFor(surface),
    last: VIEWS[view],
    now: NOW,
    isTerminal: surface === 'terminal',
  })
}

export function LastSessionPreview({ surface, view, theme, columns }: LastSessionPreviewProps) {
  return <Surface surface={surface} theme={theme} columns={columns} tree={drawRow(surface, view)} />
}
