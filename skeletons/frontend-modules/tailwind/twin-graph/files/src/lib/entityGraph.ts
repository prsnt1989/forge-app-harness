/**
 * Entity-graph data shapes shared by the graph viewer, node, and detail panel.
 * Generic "entity types + relationships" model — rename/extend fields to match
 * the domain, but keep the shape stable so the viewer keeps working.
 */

export interface EntityProperty {
  name: string
  display_name?: string
  description?: string
  type?: string
  required?: boolean
  unique?: boolean
  indexed?: boolean
  enum_values?: string[]
}

export interface EntityType {
  api_name: string
  display_name: string
  plural_display_name?: string
  description?: string
  primary_key?: string
  icon?: string | null
  title_property?: string
  backing_table?: { table_name?: string } | null
  properties?: EntityProperty[]
}

export interface EntityRelationship {
  api_name: string
  display_name: string
  description?: string
  from_object_type: string
  to_object_type: string
  cardinality: 'one_to_one' | 'one_to_many' | 'many_to_one' | 'many_to_many' | string
  inverse_name?: string | null
  is_required?: boolean
}

export interface EntityGraphData {
  object_types: EntityType[]
  relationships: EntityRelationship[]
}
