import {
  DrawerBody,
  DrawerHeader,
  DrawerHeaderTitle,
  OverlayDrawer,
  Button,
  makeStyles,
} from '@fluentui/react-components'
import { Dismiss24Regular } from '@fluentui/react-icons'
import { useDetailDrawer } from '@/contexts/DetailDrawerContext'
import { DETAIL_PANELS, DETAIL_TITLES } from './detailPanels'

const useStyles = makeStyles({
  drawer: { width: '480px', maxWidth: '90vw' },
})

/**
 * Typed detail drawer. Maps the current drawer `type` to a panel from the
 * DETAIL_PANELS registry (a fill-slot). Add entity kinds by extending that
 * registry — this shell stays unchanged.
 */
export default function DetailDrawer() {
  const styles = useStyles()
  const { state, close } = useDetailDrawer()

  const Panel = state.type ? DETAIL_PANELS[state.type] : undefined
  const title = state.type ? DETAIL_TITLES[state.type] ?? 'Detail' : ''

  return (
    <OverlayDrawer
      open={state.open}
      onOpenChange={(_, d) => {
        if (!d.open) close()
      }}
      position="end"
      className={styles.drawer}
    >
      <DrawerHeader>
        <DrawerHeaderTitle
          action={<Button appearance="subtle" icon={<Dismiss24Regular />} onClick={close} />}
        >
          {title}
        </DrawerHeaderTitle>
      </DrawerHeader>
      <DrawerBody>{Panel && state.id && <Panel id={state.id} />}</DrawerBody>
    </OverlayDrawer>
  )
}
