// The /shelltime pane as the mod draws it, on one surface.
import { UsagePane } from '../../plugins/shelltime-usage/hooks/ui/pane'
import { Surface } from '../../tooling/engine/Surface'
import type { Theme } from '../../tooling/engine/Surface'
import { elementsFor, h } from '../../tooling/engine/runtime'
import type { SurfaceName } from '../../tooling/engine/runtime'
import { NOW, VIEWS } from './fixtures'
import type { ViewName } from './fixtures'

export type UsagePanePreviewProps = {
  surface: SurfaceName
  view: ViewName
  theme?: Theme
  // The pane's width in cells.
  columns?: number
}

export function drawPane(surface: SurfaceName, view: ViewName, columns = 48) {
  return h(UsagePane as never, {
    ui: elementsFor(surface),
    surface,
    columns,
    view: VIEWS[view],
    now: NOW,
    onRange: () => {},
    onRefresh: () => {},
  })
}

export function UsagePanePreview({ surface, view, theme, columns = 48 }: UsagePanePreviewProps) {
  return <Surface surface={surface} theme={theme} columns={columns} tree={drawPane(surface, view, columns)} />
}
