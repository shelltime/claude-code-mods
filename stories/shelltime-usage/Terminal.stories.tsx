import type { Meta, StoryObj } from '@storybook/react-vite'

import { VIEWS } from './fixtures'
import { UsagePanePreview } from './UsagePanePreview'

const meta = {
  title: 'shelltime-usage/Terminal',
  component: UsagePanePreview,
  args: { surface: 'terminal', view: 'week', columns: 48 },
  argTypes: {
    surface: { table: { disable: true } },
    view: { control: 'select', options: Object.keys(VIEWS) },
    columns: { control: { type: 'range', min: 28, max: 90 } },
    theme: { control: 'inline-radio', options: ['light', 'dark'] },
  },
} satisfies Meta<typeof UsagePanePreview>

export default meta
type Story = StoryObj<typeof meta>

export const Week: Story = {}

export const Today: Story = { args: { view: 'today' } }

export const Month: Story = { args: { view: 'month' } }

export const RunningOut: Story = { args: { view: 'runningOut' } }

export const Loading: Story = { args: { view: 'loading' } }

export const FirstLoad: Story = { args: { view: 'first' } }

export const NewProject: Story = { args: { view: 'newProject' } }

export const SignedOut: Story = { args: { view: 'signedOut' } }

export const Unreachable: Story = { args: { view: 'unreachable' } }

export const Narrow: Story = { args: { columns: 30 } }
