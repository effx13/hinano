import type { RemoteObject, RemoteObjectId } from '../runtime'

export type NodeId = number

export interface DOMNode {
  nodeId: NodeId
  parentId?: NodeId
  nodeType: number
  nodeName: string
  localName: string
  nodeValue: string
  childNodeCount?: number
  children?: DOMNode[]
  attributes?: string[]
  shadowRoots?: DOMNode[]
  shadowRootType?: 'open' | 'closed' | 'user-agent'
  contentDocument?: DOMNode
  documentURL?: string
  isSVG?: boolean
}

export interface BoxModel {
  content: number[]
  padding: number[]
  border: number[]
  margin: number[]
  width: number
  height: number
}

export interface CSSProperty {
  name: string
  value: string
  important?: boolean
  disabled?: boolean
}

export interface CSSRuleMatch {
  selector: string
  /** The parts of a selector list that match the node. */
  matchingSelectors?: string[]
  origin: 'regular' | 'inline' | 'user-agent'
  styleSheetUrl?: string
  media?: string[]
  properties: CSSProperty[]
}

declare module '../messages' {
  interface ProtocolMethods {
    'DOM.enable': { params: Record<string, never>; result: Record<string, never> }
    'DOM.disable': { params: Record<string, never>; result: Record<string, never> }
    'CSS.enable': { params: Record<string, never>; result: Record<string, never> }
    'CSS.disable': { params: Record<string, never>; result: Record<string, never> }
    'Overlay.enable': { params: Record<string, never>; result: Record<string, never> }
    'Overlay.disable': { params: Record<string, never>; result: Record<string, never> }
    'DOM.getDocument': { params: { depth?: number }; result: { root: DOMNode } }
    'DOM.requestChildNodes': {
      params: { nodeId: NodeId; depth?: number; limit?: number }
      result: Record<string, never>
    }
    'DOM.querySelector': {
      params: { nodeId: NodeId; selector: string }
      result: { nodeId: NodeId }
    }
    'DOM.querySelectorAll': {
      params: { nodeId: NodeId; selector: string }
      result: { nodeIds: NodeId[] }
    }
    'DOM.performSearch': {
      params: { query: string }
      result: { searchId: string; resultCount: number }
    }
    'DOM.getSearchResults': {
      params: { searchId: string; fromIndex: number; toIndex: number }
      result: { nodeIds: NodeId[] }
    }
    'DOM.discardSearchResults': { params: { searchId: string }; result: Record<string, never> }
    'DOM.getOuterHTML': { params: { nodeId: NodeId }; result: { outerHTML: string } }
    'DOM.setOuterHTML': {
      params: { nodeId: NodeId; outerHTML: string }
      result: Record<string, never>
    }
    'DOM.setAttributeValue': {
      params: { nodeId: NodeId; name: string; value: string }
      result: Record<string, never>
    }
    'DOM.setAttributesAsText': {
      params: { nodeId: NodeId; text: string; name?: string }
      result: Record<string, never>
    }
    'DOM.removeAttribute': {
      params: { nodeId: NodeId; name: string }
      result: Record<string, never>
    }
    'DOM.setNodeValue': { params: { nodeId: NodeId; value: string }; result: Record<string, never> }
    'DOM.removeNode': { params: { nodeId: NodeId }; result: Record<string, never> }
    'DOM.scrollIntoViewIfNeeded': { params: { nodeId: NodeId }; result: Record<string, never> }
    'DOM.getBoxModel': { params: { nodeId: NodeId }; result: { model: BoxModel } }
    'DOM.resolveNode': {
      params: { nodeId: NodeId; objectGroup?: string }
      result: { object: RemoteObject }
    }
    'DOM.requestNode': { params: { objectId: RemoteObjectId }; result: { nodeId: NodeId } }
    /** Assigns a node to the next free `tempN` global and returns that name. */
    'DOM.storeAsGlobal': { params: { nodeId: NodeId }; result: { name: string } }
    'DOM.setInspectedNode': { params: { nodeId: NodeId }; result: Record<string, never> }
    'CSS.getComputedStyleForNode': {
      params: { nodeId: NodeId }
      result: { computedStyle: CSSProperty[] }
    }
    'CSS.getMatchedStylesForNode': {
      params: { nodeId: NodeId }
      result: { inlineStyle?: CSSProperty[]; matchedCSSRules: CSSRuleMatch[] }
    }
    'CSS.setInlineStyle': {
      params: { nodeId: NodeId; text: string }
      result: Record<string, never>
    }
    'Overlay.highlightNode': { params: { nodeId: NodeId }; result: Record<string, never> }
    'Overlay.hideHighlight': { params: Record<string, never>; result: Record<string, never> }
    'Overlay.setInspectMode': {
      params: { mode: 'searchForNode' | 'none' }
      result: Record<string, never>
    }
  }

  interface ProtocolEvents {
    'DOM.documentUpdated': Record<string, never>
    'DOM.setChildNodes': { parentId: NodeId; nodes: DOMNode[] }
    'DOM.childNodeInserted': { parentNodeId: NodeId; previousNodeId: NodeId; node: DOMNode }
    'DOM.childNodeRemoved': { parentNodeId: NodeId; nodeId: NodeId }
    'DOM.childNodeCountUpdated': { nodeId: NodeId; childNodeCount: number }
    'DOM.attributeModified': { nodeId: NodeId; name: string; value: string }
    'DOM.attributeRemoved': { nodeId: NodeId; name: string }
    'DOM.characterDataModified': { nodeId: NodeId; characterData: string }
    'Overlay.inspectNodeRequested': { nodeId: NodeId }
    'Overlay.inspectModeCanceled': Record<string, never>
  }
}
