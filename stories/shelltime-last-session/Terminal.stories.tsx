import type { Meta, StoryObj } from '@storybook/react-vite'

import { VIEWS } from './fixtures'
import { LastSessionPreview } from './LastSessionPreview'

const meta = {
  title: 'shelltime-last-session/Terminal',
  component: LastSessionPreview,
  args: { surface: 'terminal', view: 'full' },
  argTypes: {
    surface: { table: { disable: true } },
    view: { control: 'select', options: Object.keys(VIEWS) },
    columns: { control: { type: 'range', min: 30, max: 160 } },
    theme: { control: 'inline-radio', options: ['light', 'dark'] },
  },
} satisfies Meta<typeof LastSessionPreview>

export default meta
type Story = StoryObj<typeof meta>

export const Full: Story = {}

export const Cloud: Story = { args: { view: 'cloud' } }

export const NoSummary: Story = { args: { view: 'noSummary' } }

export const ManyPullRequests: Story = { args: { view: 'manyPullRequests' } }

export const Narrow: Story = { args: { columns: 44 } }
