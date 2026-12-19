import kit from "../registry.json"

export const isComponent = (slug) => slug in kit.components
export const COMPONENT_COUNT = Object.keys(kit.components).length
