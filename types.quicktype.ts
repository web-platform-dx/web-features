/**
 * The top-level web-features data package
 */
export interface WebFeaturesData {
  /**
   * Browsers and browser release data
   */
  browsers: Browsers;
  /**
   * Feature identifiers and data
   */
  features: { [key: string]: FeatureData };
  /**
   * Group identifiers and data
   */
  groups: { [key: string]: GroupData };
  /**
   * Metadata about the web-features data
   */
  meta: Meta;
  /**
   * Snapshot identifiers and data
   */
  snapshots: { [key: string]: SnapshotData };
}

/**
 * Browsers and browser release data
 */
export interface Browsers {
  chrome: BrowserData;
  chrome_android: BrowserData;
  edge: BrowserData;
  firefox: BrowserData;
  firefox_android: BrowserData;
  safari: BrowserData;
  safari_ios: BrowserData;
}

/**
 * Browser information
 */
export interface BrowserData {
  /**
   * The name of the browser, as in "Edge" or "Safari on iOS"
   */
  name: string;
  releases: Release[];
}

/**
 * Browser release information
 */
export interface Release {
  /**
   * The release date, as in "2023-12-11"
   */
  date: string;
  /**
   * The version string, as in "10" or "17.1"
   */
  version: string;
}

/**
 * A feature data entry
 *
 * A feature has permanently moved to exactly one other ID
 *
 * A feature has split into two or more other features
 */
export interface FeatureData {
  /**
   * caniuse.com identifiers
   */
  caniuse?: [string, ...string[]];
  /**
   * Sources of support data for this feature
   */
  compat_features?: [string, ...string[]];
  /**
   * Short description of the feature, as a plain text string
   */
  description?: string;
  /**
   * Short description of the feature, as an HTML string
   */
  description_html?: string;
  /**
   * Whether developers are formally discouraged from using this feature
   */
  discouraged?: Discouraged;
  /**
   * Group identifiers
   */
  group?: [string, ...string[]];
  kind: Kind;
  /**
   * Short name
   */
  name?: string;
  /**
   * Snapshot identifiers
   */
  snapshot?: [string, ...string[]];
  /**
   * Specification URLs
   */
  spec?: [string, ...string[]];
  /**
   * Whether a feature is considered a "Baseline" web platform feature and when it achieved
   * that status
   */
  status?: StatusHeadline;
  /**
   * The new ID for this feature
   */
  redirect_target?: string;
  /**
   * The new IDs for this feature
   */
  redirect_targets?: [string, ...string[]];
}

/**
 * Whether developers are formally discouraged from using this feature
 */
export interface Discouraged {
  /**
   * Links to a formal discouragement notice, such as specification text, intent-to-unship,
   * etc.
   */
  according_to: [string, ...string[]];
  /**
   * IDs for features that substitute some or all of this feature's utility
   */
  alternatives?: [string, ...string[]];
  /**
   * A brief, developer-focused description of why the feature is discouraged
   */
  reason: string;
  /**
   * A brief, developer-focused description of why the feature is discouraged, as an HTML
   * string
   */
  reason_html: string;
  /**
   * An expected or actual removal date, as in "2029-12-31". Only set if there's an announced
   * plan by all currently-implementing vendors to unship the feature or the feature has
   * already been unshipped from all browsers.
   */
  removal_date?: string;
}

export type Kind = "feature" | "moved" | "split";

/**
 * Whether a feature is considered a "Baseline" web platform feature and when it achieved
 * that status
 */
export interface StatusHeadline {
  /**
   * Whether the feature is Baseline (low substatus), Baseline (high substatus), or not (false)
   */
  baseline: boolean | BaselineEnum;
  /**
   * Date the feature achieved Baseline high status
   */
  baseline_high_date?: string;
  /**
   * Date the feature achieved Baseline low status
   */
  baseline_low_date?: string;
  /**
   * Statuses for each key in the feature's compat_features list, if applicable.
   */
  by_compat_key?: { [key: string]: Status };
  /**
   * Browser versions that most-recently introduced the feature
   */
  support: Support;
}

export type BaselineEnum = "high" | "low";

export interface Status {
  /**
   * Whether the feature is Baseline (low substatus), Baseline (high substatus), or not (false)
   */
  baseline: boolean | BaselineEnum;
  /**
   * Date the feature achieved Baseline high status
   */
  baseline_high_date?: string;
  /**
   * Date the feature achieved Baseline low status
   */
  baseline_low_date?: string;
  /**
   * Browser versions that most-recently introduced the feature
   */
  support: Support;
  [property: string]: unknown;
}

/**
 * Browser versions that most-recently introduced the feature
 */
export interface Support {
  chrome?: string;
  chrome_android?: string;
  edge?: string;
  firefox?: string;
  firefox_android?: string;
  safari?: string;
  safari_ios?: string;
}

export interface GroupData {
  /**
   * Short name
   */
  name: string;
  /**
   * Identifier of parent group
   */
  parent?: string;
}

/**
 * Metadata about the web-features data
 */
export interface Meta {
  /**
   * The @mdn/browser-compat-data package that this data was built with
   */
  bcd: BCD;
}

/**
 * The @mdn/browser-compat-data package that this data was built with
 */
export interface BCD {
  /**
   * Package name
   */
  package: string;
  /**
   * Package version
   */
  version: string;
}

export interface SnapshotData {
  /**
   * Short name
   */
  name: string;
  /**
   * Specification
   */
  spec: string;
}
