import { createContext, useContext, useState, useCallback, type ReactNode } from 'react'

/**
 * Generic detail-drawer state. `type` is a free-form entity kind (e.g. 'sku',
 * 'supplier', 'account', 'order') and `id` the record to load. The drawer maps
 * `type` to a panel via the panel registry (see DetailDrawer + the fill-slot
 * detailPanels.tsx).
 */
export interface DrawerState {
  open: boolean
  type: string | null
  id: string | null
}

interface DetailDrawerContextValue {
  state: DrawerState
  /** Open the drawer for an entity kind + id. */
  open: (type: string, id: string) => void
  close: () => void
}

const DetailDrawerContext = createContext<DetailDrawerContextValue>({
  state: { open: false, type: null, id: null },
  open: () => {},
  close: () => {},
})

export function useDetailDrawer() {
  return useContext(DetailDrawerContext)
}

export function DetailDrawerProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DrawerState>({ open: false, type: null, id: null })

  const open = useCallback((type: string, id: string) => setState({ open: true, type, id }), [])
  const close = useCallback(() => setState({ open: false, type: null, id: null }), [])

  return (
    <DetailDrawerContext.Provider value={{ state, open, close }}>
      {children}
    </DetailDrawerContext.Provider>
  )
}
