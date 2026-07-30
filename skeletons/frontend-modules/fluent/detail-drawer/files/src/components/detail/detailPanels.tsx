import type { ComponentType } from 'react'

/**
 * FILL SLOT: the domain's concrete detail panels + wiring.
 *
 * 1. DETAIL_PANELS — map each entity kind to a panel component. Every panel
 *    takes a single `{ id }` prop and fetches/renders that record (Fluent
 *    components recommended for visual consistency with the drawer).
 * 2. DETAIL_TITLES — the drawer header title per entity kind.
 * 3. DRAWER_TOOL_MAP — map agent tool names to the entity kind they open and
 *    which arg holds the record id, so ToolEventBridge can pop the drawer when
 *    that tool completes.
 *
 * Example (delete and replace with real entities):
 *
 *   import SkuDetailPanel from './panels/SkuDetailPanel'
 *   export const DETAIL_PANELS = { sku: SkuDetailPanel }
 *   export const DETAIL_TITLES = { sku: 'SKU Detail' }
 *   export const DRAWER_TOOL_MAP = { get_sku_detail: { type: 'sku', idArg: 'sku_id' } }
 */

export interface DetailPanelProps {
  id: string
}

export const DETAIL_PANELS: Record<string, ComponentType<DetailPanelProps>> = {}

export const DETAIL_TITLES: Record<string, string> = {}

export interface DrawerToolMapping {
  /** Entity kind (key into DETAIL_PANELS). */
  type: string
  /** Which tool-call arg holds the record id. */
  idArg: string
}

export const DRAWER_TOOL_MAP: Record<string, DrawerToolMapping> = {}
