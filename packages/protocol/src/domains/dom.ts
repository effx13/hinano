import type { RemoteObject, RemoteObjectId } from '../runtime'

/**
 * Agent-assigned id of a DOM node.
 *
 * @remarks
 * Ids are only meaningful for nodes the client has been sent, and all of them become invalid
 * after the next `DOM.getDocument` or `DOM.disable`. `0` means "no node" in results such as
 * `DOM.querySelector`.
 */
export type NodeId = number

/**
 * A DOM node as the Elements tree sees it, modelled on CDP's `DOM.Node`.
 *
 * @remarks
 * Whitespace-only text nodes and hinano's own host elements are left out of the tree.
 */
export interface DOMNode {
  nodeId: NodeId
  /** Id of the tree parent, present once the parent itself has been sent. Shadow roots point at their host. */
  parentId?: NodeId
  /** The standard `Node.nodeType`: 1 element, 3 text, 8 comment, 9 document, 10 doctype, 11 fragment or shadow root. */
  nodeType: number
  /** `Node.nodeName`, such as `'DIV'`, `'#text'` or `'#document'`. */
  nodeName: string
  /** Lowercase tag name for elements, `''` otherwise. */
  localName: string
  /** Text of text and comment nodes, cut to 10,000 characters. `''` for other nodes. */
  nodeValue: string
  /** Number of visible children, even when {@link DOMNode.children} has not been sent or is cut short. */
  childNodeCount?: number
  /**
   * Children that have been sent, at most 150 unless a larger `limit` was requested.
   * Absent until requested, except that a single short text child is always inlined.
   */
  children?: DOMNode[]
  /** Element attributes as a flat `[name1, value1, name2, value2, …]` list. Values are cut to 10,000 characters. */
  attributes?: string[]
  /** Open shadow root of an element. Closed roots are not visible to the agent. */
  shadowRoots?: DOMNode[]
  /** Set on shadow root nodes. The built-in agent only reports `'open'`. */
  shadowRootType?: 'open' | 'closed' | 'user-agent'
  /** Document of a same-origin `<iframe>`. Cross-origin frames have none. */
  contentDocument?: DOMNode
  /** URL of a document node. */
  documentURL?: string
  /** `true` for elements in the SVG namespace; absent otherwise. */
  isSVG?: boolean
}

/**
 * Layout boxes of a node.
 *
 * @remarks
 * Each box is a quad of 8 numbers `[x1, y1, x2, y2, x3, y3, x4, y4]`, clockwise from the
 * top-left corner, in CSS pixels relative to the top-level viewport (iframe offsets are
 * added in).
 */
export interface BoxModel {
  /** Content box quad. */
  content: number[]
  /** Padding box quad. */
  padding: number[]
  /** Border box quad. */
  border: number[]
  /** Margin box quad. */
  margin: number[]
  /** Border-box width in CSS pixels. */
  width: number
  /** Border-box height in CSS pixels. */
  height: number
}

/** One CSS declaration. */
export interface CSSProperty {
  /** Property name, such as `'margin-top'` or a custom property `'--accent'`. */
  name: string
  /** Value without the `!important` flag. */
  value: string
  /** Set when the declaration had `!important`. */
  important?: boolean
  /** Reserved for declarations switched off in the UI. The built-in agent does not set it. */
  disabled?: boolean
}

/** A style rule that applies to a node, returned by `CSS.getMatchedStylesForNode`. */
export interface CSSRuleMatch {
  /** The rule's full selector text. */
  selector: string
  /** The parts of a selector list that match the node. */
  matchingSelectors?: string[]
  /** Where the rule comes from. The built-in agent reads page stylesheets only, so this is `'regular'`. */
  origin: 'regular' | 'inline' | 'user-agent'
  /** URL of the stylesheet. Absent for `<style>` elements and constructed stylesheets. */
  styleSheetUrl?: string
  /** Conditions of the enclosing `@media` and `@supports` rules, outermost first. */
  media?: string[]
  /** The rule's declarations in source order. */
  properties: CSSProperty[]
}

declare module '../messages' {
  interface ProtocolMethods {
    /**
     * Starts DOM mutation events for this client. Mutations are batched (about 100 ms) and
     * reported only for nodes the client has already been sent.
     */
    'DOM.enable': { params: Record<string, never>; result: Record<string, never> }
    /** Stops DOM events and forgets every node id handed out so far. */
    'DOM.disable': { params: Record<string, never>; result: Record<string, never> }
    /** Enables the CSS domain. It has no events; the methods work without it. */
    'CSS.enable': { params: Record<string, never>; result: Record<string, never> }
    /** Disables the CSS domain. */
    'CSS.disable': { params: Record<string, never>; result: Record<string, never> }
    /** Enables `Overlay.*` events (inspect mode picks). */
    'Overlay.enable': { params: Record<string, never>; result: Record<string, never> }
    /** Removes the highlight overlay and stops inspect mode. */
    'Overlay.disable': { params: Record<string, never>; result: Record<string, never> }
    /**
     * Returns the document node with `depth` levels of children (default 2).
     * Resets node tracking, so every previously returned node id becomes invalid.
     */
    'DOM.getDocument': { params: { depth?: number }; result: { root: DOMNode } }
    /**
     * Asks for a node's children. They arrive as a `DOM.setChildNodes` event, not in the
     * result. `depth` defaults to 1; `limit` raises the 150-children cap for this node.
     */
    'DOM.requestChildNodes': {
      params: { nodeId: NodeId; depth?: number; limit?: number }
      result: Record<string, never>
    }
    /**
     * Runs `querySelector` under a node. Returns `nodeId: 0` when nothing matches. The match's
     * ancestors are sent through `DOM.setChildNodes` first so the client can place it.
     */
    'DOM.querySelector': {
      params: { nodeId: NodeId; selector: string }
      result: { nodeId: NodeId }
    }
    /** Runs `querySelectorAll` under a node, returning at most 1000 matches. */
    'DOM.querySelectorAll': {
      params: { nodeId: NodeId; selector: string }
      result: { nodeIds: NodeId[] }
    }
    /**
     * Searches the document, case-insensitively, by CSS selector and by text in tag names,
     * attribute names and values, and text nodes. Keeps up to 1000 results in document order
     * under `searchId` until `DOM.discardSearchResults`.
     */
    'DOM.performSearch': {
      params: { query: string }
      result: { searchId: string; resultCount: number }
    }
    /**
     * Returns search results `fromIndex` (inclusive) to `toIndex` (exclusive), sending their
     * ancestors first. Nodes that left the document come back as `0`.
     */
    'DOM.getSearchResults': {
      params: { searchId: string; fromIndex: number; toIndex: number }
      result: { nodeIds: NodeId[] }
    }
    /** Frees a search started with `DOM.performSearch`. */
    'DOM.discardSearchResults': { params: { searchId: string }; result: Record<string, never> }
    /** Serializes a node. For the document node, includes the doctype. */
    'DOM.getOuterHTML': { params: { nodeId: NodeId }; result: { outerHTML: string } }
    /** Replaces an element with parsed HTML. Fails for non-element nodes. */
    'DOM.setOuterHTML': {
      params: { nodeId: NodeId; outerHTML: string }
      result: Record<string, never>
    }
    /** Sets one attribute on an element. */
    'DOM.setAttributeValue': {
      params: { nodeId: NodeId; name: string; value: string }
      result: Record<string, never>
    }
    /**
     * Parses `text` as attributes (`a="1" b`) and sets each one. When `name` is given and not
     * present in `text`, that attribute is removed, which supports renaming and deleting in
     * place.
     */
    'DOM.setAttributesAsText': {
      params: { nodeId: NodeId; text: string; name?: string }
      result: Record<string, never>
    }
    /** Removes an attribute from an element. */
    'DOM.removeAttribute': {
      params: { nodeId: NodeId; name: string }
      result: Record<string, never>
    }
    /** Sets the text of a text or comment node. */
    'DOM.setNodeValue': { params: { nodeId: NodeId; value: string }; result: Record<string, never> }
    /** Removes a node from its parent. The document node cannot be removed. */
    'DOM.removeNode': { params: { nodeId: NodeId }; result: Record<string, never> }
    /** Scrolls the node (or a text node's parent) to the center of the viewport. */
    'DOM.scrollIntoViewIfNeeded': { params: { nodeId: NodeId }; result: Record<string, never> }
    /** Measures a node. Fails for nodes that are not rendered, such as `display: none` or `display: contents`. */
    'DOM.getBoxModel': { params: { nodeId: NodeId }; result: { model: BoxModel } }
    /** Turns a node id into a {@link RemoteObject}, registered in `objectGroup` (default `'elements'`). */
    'DOM.resolveNode': {
      params: { nodeId: NodeId; objectGroup?: string }
      result: { object: RemoteObject }
    }
    /** Turns a remote object that is a node in the inspected document into a node id, sending its ancestors first. */
    'DOM.requestNode': { params: { objectId: RemoteObjectId }; result: { nodeId: NodeId } }
    /** Assigns a node to the next free `tempN` global and returns that name. */
    'DOM.storeAsGlobal': { params: { nodeId: NodeId }; result: { name: string } }
    /** Makes the node available as `$0` in the console, unless the page defines its own `$0`. */
    'DOM.setInspectedNode': { params: { nodeId: NodeId }; result: Record<string, never> }
    /** Every computed property of an element, sorted by name. */
    'CSS.getComputedStyleForNode': {
      params: { nodeId: NodeId }
      result: { computedStyle: CSSProperty[] }
    }
    /**
     * The element's `style` attribute declarations and the stylesheet rules that match it,
     * most specific first. Rules in cross-origin stylesheets and in non-matching `@media`
     * blocks are skipped.
     */
    'CSS.getMatchedStylesForNode': {
      params: { nodeId: NodeId }
      result: { inlineStyle?: CSSProperty[]; matchedCSSRules: CSSRuleMatch[] }
    }
    /** Replaces an element's whole `style` attribute with `text`. */
    'CSS.setInlineStyle': {
      params: { nodeId: NodeId; text: string }
      result: Record<string, never>
    }
    /** Draws the box-model highlight over a node on the page. */
    'Overlay.highlightNode': { params: { nodeId: NodeId }; result: Record<string, never> }
    /** Removes the highlight. */
    'Overlay.hideHighlight': { params: Record<string, never>; result: Record<string, never> }
    /**
     * `'searchForNode'` lets the user tap an element on the page, reported as
     * `Overlay.inspectNodeRequested`. `'none'` leaves inspect mode.
     */
    'Overlay.setInspectMode': {
      params: { mode: 'searchForNode' | 'none' }
      result: Record<string, never>
    }
  }

  interface ProtocolEvents {
    /** CDP's signal that the whole document changed. The built-in agent does not currently emit it. */
    'DOM.documentUpdated': Record<string, never>
    /** Children of `parentId`, sent in reply to `DOM.requestChildNodes` and when the agent reveals a node's ancestors. Replaces any children sent before. */
    'DOM.setChildNodes': { parentId: NodeId; nodes: DOMNode[] }
    /** A child was added. `previousNodeId` is the sibling before it, or `0` when it is first. */
    'DOM.childNodeInserted': { parentNodeId: NodeId; previousNodeId: NodeId; node: DOMNode }
    /** A child the client knew about was removed. Its id and its descendants' ids are no longer valid. */
    'DOM.childNodeRemoved': { parentNodeId: NodeId; nodeId: NodeId }
    /** The number of visible children of a known node changed. The only child event for nodes whose children were never requested. */
    'DOM.childNodeCountUpdated': { nodeId: NodeId; childNodeCount: number }
    /** An attribute was added or changed. */
    'DOM.attributeModified': { nodeId: NodeId; name: string; value: string }
    /** An attribute was removed. */
    'DOM.attributeRemoved': { nodeId: NodeId; name: string }
    /** The text of a text or comment node changed. */
    'DOM.characterDataModified': { nodeId: NodeId; characterData: string }
    /** The user picked an element in inspect mode. Its ancestors have already been sent. */
    'Overlay.inspectNodeRequested': { nodeId: NodeId }
    /** Inspect mode ended without a pick. */
    'Overlay.inspectModeCanceled': Record<string, never>
  }
}
