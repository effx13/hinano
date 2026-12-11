import type { CSSProperty, CSSRuleMatch, NodeId } from '@hinano/protocol'

/** Stands for the place of a rule's declarations in its stylesheet. Pass it back unchanged. */
export interface StyleRange {
  startLine: number
  startColumn: number
  endLine: number
  endColumn: number
}

/** The declarations of a style rule, as reported by the CSS domain. */
export interface RuleStyle {
  styleSheetId: string
  range: StyleRange
  cssText: string
}

/** New text for the declarations of a style rule. */
export interface StyleEdit {
  /** `styleSheetId` of the {@link RuleStyle} to replace. */
  styleSheetId: string
  /** `range` of the {@link RuleStyle} to replace. */
  range: StyleRange
  /** Declarations. Ones inside comments are kept as `disabled` properties. */
  text: string
}

/** Styles that an ancestor may pass on to a node. */
export interface InheritedStyles {
  nodeId: NodeId
  inlineStyle?: CSSProperty[]
  matchedCSSRules: CSSRuleMatch[]
}

/** The result of `CSS.getMatchedStylesForNode`. */
export interface MatchedStyles extends Partial<InheritedStyles> {
  matchedCSSRules: CSSRuleMatch[]
  /** The node's ancestors, nearest first. */
  inherited?: InheritedStyles[]
}

declare module '@hinano/protocol' {
  interface CSSRuleMatch {
    /** The rule's declarations, for `CSS.setStyleTexts`. */
    style?: RuleStyle
    /** Pseudo-element the rule styles, such as `before`. */
    pseudoType?: string
    /** Enclosing at-rules and parent selectors, outermost first. */
    groups?: string[]
    /** Position of the rule's cascade layer, `0` for the one that wins. */
    layer?: number
  }

  interface ProtocolMethods {
    /**
     * Replaces the declarations of style rules through the CSSOM, so a stylesheet's source is
     * not changed.
     */
    'CSS.setStyleTexts': { params: { edits: StyleEdit[] }; result: { styles: RuleStyle[] } }
  }
}
