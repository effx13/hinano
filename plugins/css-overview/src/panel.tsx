import type { ObjectAccess } from '@hinano/agent'
import type { PluginContext } from '@hinano/plugin-kit'
import { Tabs } from '@hinano/ui/layout'
import { createSignal } from 'solid-js'
import { CoverageView } from './coverage-view'
import { OverviewView } from './overview-view'

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'coverage', label: 'Coverage' },
] as const

/** The CSS overview panel UI: a tab for the overview and one for coverage. */
export function CssOverviewPanel(props: { context: PluginContext; objects: ObjectAccess }) {
  const [tab, setTab] = createSignal('overview')
  return (
    <div class="cssov">
      <Tabs tabs={TABS} active={tab()} onChange={setTab} />
      <div class="cssov-view" hidden={tab() !== 'overview'}>
        <OverviewView
          context={props.context}
          objects={props.objects}
          active={() => tab() === 'overview'}
        />
      </div>
      <div class="cssov-view" hidden={tab() !== 'coverage'}>
        <CoverageView context={props.context} />
      </div>
    </div>
  )
}
