import fs from 'fs';
import path from 'path';

import { Temporal } from '@js-temporal/polyfill';
import YAML from 'yaml';
import { convertMarkdown } from "./text.ts";
import type { GroupData, SnapshotData, WebFeaturesData } from './types.ts';

import { BASELINE_LOW_TO_HIGH_DURATION, coreBrowserSet, getStatus, parseRangedDateString } from 'compute-baseline';
import { Compat } from 'compute-baseline/browser-compat-data';
import { assertAllowedOverlap, assertCompatSetConsistency, assertRequiredRemovalDateSet, assertValidFeatureReference, type OverlapAllowlist } from './assertions.ts';
import { parseAuthoring, type ParsedAuthoredData } from './parse.ts';
import { isMoved, isOrdinaryFeatureData, isSplit } from './type-guards.ts';

// The longest name allowed, to allow for compact display.
const nameMaxLength = 80;

// The longest description allowed, to avoid them growing into documentation.
const descriptionMaxLength = 300;

// Internal symbol to mark draft entries, so that using the draft field outside
// of a draft directory doesn't work.
const draft = Symbol('draft');

// This must match the definition in docs/guidelines.md
const identifierPattern = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

// All identifiers (including drafts) must be unique with respect to their
// siblings. These maps track them with respect to file names, for clearer error
// mesesages.
const uniqueIdMaps = {
    features: new Map<string, string>(),
    groups: new Map<string, string>(),
    snapshots: new Map<string, string>(),
}

const overlapAllowlist: OverlapAllowlist = (() => {
    const map = new Map<string, string[]>();
    const allowlist = YAML.parse(fs.readFileSync("./features/_overlap_allowlist.yml", { encoding: "utf-8" }));
    for (const {reason, keys, features} of allowlist) {
        if (typeof reason !== "string") {
            throw new Error(`Overlap allowlist entries require a reason! Missing for ${JSON.stringify(features)} entry.`);
        }
        for (const key of keys) {
            map.set(key, features);
        }
    }
    return map;
})()

function* yamlEntries(root: string): Generator<[id: string, data: any, authored: ParsedAuthoredData]> {
    const filePaths = fs.globSync(path.join(root, "**/*.yml"));

    for (const fp of filePaths) {
        // The feature identifier/key is the filename without extension.
        const { name: key } = path.parse(fp);

        if (key.startsWith("_")) {
            continue;
        }

        const pathParts = fp.split(path.sep);
        const isDraft = pathParts.includes('draft');
        const isSpec = isDraft && pathParts.includes('spec');
        const isProposed = isDraft && pathParts.includes('proposed');

        if (isProposed) {
            continue;
        }

        // Assert ID uniqueness
        for (const [pool, map] of Object.entries(uniqueIdMaps)) {
            if (!isSpec && pathParts.includes(pool)) {
                const otherFile: string | undefined = map.get(key);
                if (otherFile) {
                    throw new Error(`ID collision between ${fp} and ${otherFile}`);
                }
                map.set(key, fp);
            }
        }

        if (!identifierPattern.test(key)) {
            throw new Error(`${key} is not a valid identifier (see guidelines)`);
        }

        const data = YAML.parse(fs.readFileSync(fp, { encoding: 'utf-8' }));

        // FIXME: This is a bit duplicative of other work in this file.
        // To avoid a major refactor, the deduplication is not happening
        // in this PR. I'll remove this comment before merging, but I'm
        // making a note of it now before I forget.
        const authored = parseAuthoring(key, data);

        const distPath = `${fp}.dist`;
        if (fs.existsSync(distPath)) {
            const dist = YAML.parse(fs.readFileSync(distPath, { encoding: 'utf-8'}));
            Object.assign(data, dist);
        }

        if (isDraft) {
            data[draft] = true;
        }

        yield [key, data, authored];
    }
}

// Load groups and snapshots first so that those identifiers can be validated
// while loading features.

const groups: { [key: string]: GroupData } = Object.fromEntries(yamlEntries('groups'));

// Validate group name and parent fields.
for (const [key, data] of Object.entries(groups)) {
    if (typeof data.name !== 'string') {
        throw new Error(`group ${key} does not have a name`);
    }
    // Walk the parent chain to detect cycles. This is not the most efficient
    // way to detect cycles overall, but it is simple and will fail for some
    // group if there is a cycle.
    const chain = [key];
    let iter = data;
    while (iter.parent) {
        chain.push(iter.parent);
        if (chain.at(0) === chain.at(-1)) {
            throw new Error(`cycle in group parent chain: ${chain.join(' < ')}`);
        }
        iter = groups[iter.parent];
        if (!iter) {
            throw new Error(`group ${chain.at(-2)} refers to parent ${chain.at(-1)} which does not exist.`);
        }
    }
}

const snapshots: { [key: string]: SnapshotData } = Object.fromEntries(yamlEntries('snapshots'));
// TODO: validate the snapshot data.

// Helper to iterate an optional string-or-array-of-strings value.
function* identifiers(value: undefined | string | string[]) {
    if (value === undefined) {
        return;
    }
    if (Array.isArray(value)) {
        yield* value;
    } else {
        yield value;
    }
}


// Map from BCD keys/paths to web-features identifiers.
const bcdToFeatureId: Map<string, string[]> = new Map();

const features: WebFeaturesData["features"] = {};
for (const [key, data, authored] of yamlEntries('features')) {
    // Draft features reserve an identifier but aren't complete yet. Skip them.
    if (data[draft]) {
        if (!data.draft_date) {
            throw new Error(`The draft feature ${key} is missing the draft_date field. Set it to the current date.`);
        }
        continue;
    }

    // Attach `kind: feature` to ordinary features
    if (!isMoved(data) && !isSplit(data)) {
        data.kind = "feature";
    }

    // Upgrade authored strings to arrays of 1
    const optionalArrays = [
        "spec",
        "group",
        "snapshot",
        "caniuse",
        "foo"
    ];
    const stringToStringArray = (value: string | string[]) => typeof value === "string" ? [value] : value;
    for (const optionalArray of optionalArrays) {
        const value = data[optionalArray];
        if (value) {
            data[optionalArray] = stringToStringArray(value);
        }
    }
    if (data.discouraged) {
        const value = data.discouraged.according_to;
        if (value) {
            data.discouraged.according_to = stringToStringArray(value);
        }
    }

    if (isOrdinaryFeatureData(data)) {
        // Convert Markdown fields
        const description = data.description as unknown;
        if (typeof description !== "string" || description.trim().length === 0) {
            throw new Error(`${key}.yml is missing a description value!`);
        }
        const { text, html } = convertMarkdown(data.description);
        data.description = text;
        data.description_html = html;

        if ("discouraged" in data) {
            const reason = data.discouraged.reason as unknown;
            if (typeof reason !== "string" || reason.trim().length === 0) {
                throw new Error(`${key}.yml is missing a discouraged reason value!`);
            }
            const { text, html } = convertMarkdown(data.discouraged.reason);
            data.discouraged.reason = text;
            data.discouraged.reason_html = html;
        }
    }

    // Compute Baseline high date from low date.
    if (data.status?.baseline === 'high') {
        const [date, ranged] = parseRangedDateString(data.status.baseline_low_date);
        const lowDate = Temporal.PlainDate.from(date);
        const highDate = lowDate.add(BASELINE_LOW_TO_HIGH_DURATION);
        data.status.baseline_high_date = ranged ? `≤${highDate}` : String(highDate);
    }

    // Ensure name and description are not too long.
    if (data.name?.length > nameMaxLength) {
        throw new Error(`The name field in ${key}.yml is too long, ${data.name.length} characters. The maximum allowed length is ${nameMaxLength}.`);
    }
    if (data.description?.length > descriptionMaxLength) {
        throw new Error(`The description field in ${key}.yml is too long, ${data.description.length} characters. The maximum allowed length is ${descriptionMaxLength}.`);
    }

    // Ensure that only known group and snapshot identifiers are used.
    for (const group of identifiers(data.group)) {
        if (!Object.hasOwn(groups, group)) {
            throw new Error(`group ${group} used in ${key}.yml is not a valid group. Add it to groups/ if needed.`);
        }
    }
    for (const snapshot of identifiers(data.snapshot)) {
        if (!Object.hasOwn(snapshots, snapshot)) {
            throw new Error(`snapshot ${snapshot} used in ${key}.yml is not a valid snapshot. Add it to snapshots/ if needed.`);
        }
    }

    if (data.compat_features) {
        // Sort compat_features so that grouping and ordering in dist files has
        // no effect on what web-features users see.
        data.compat_features.sort();

        for (const bcdKey of data.compat_features) {
            bcdToFeatureId.set(bcdKey, [...(bcdToFeatureId.get(bcdKey) ?? []), key]);
            assertAllowedOverlap(bcdKey, key, bcdToFeatureId, overlapAllowlist);
        }

        // Generate by_compat_key data.
        if (data.status) {
            data.status.by_compat_key = {};
            for (const bcdKey of data.compat_features) {
                data.status.by_compat_key[bcdKey] = getStatus(key, bcdKey);
            }
            assertCompatSetConsistency(key, data.status, authored);
        }
    }

    assertRequiredRemovalDateSet(key, data);

    features[key] = data;
}

for (const [id, feature] of Object.entries(features)) {
    const { kind } = feature;
    switch (kind) {
        case "feature":
            for (const alternative of feature.discouraged?.alternatives ?? []) {
                assertValidFeatureReference(id, alternative, features)
            }
            break;
        case "moved":
            assertValidFeatureReference(id, feature.redirect_target, features);
            break;
        case "split":
            for (const target of feature.redirect_targets) {
                assertValidFeatureReference(id, target, features);
            }
            break;
        default:
            kind satisfies never;
            throw new Error(`Unhandled feature kind ${kind}}`);
    }
}

const compat = new Compat();
const browsers: Partial<WebFeaturesData["browsers"]> = {};
for (const browser of coreBrowserSet.map(identifier => compat.browser(identifier))) {
    const { id, name } = browser;
    const releases = browser.releases.filter(release => !release.isPrerelease()).map(release => ({
        version: release.version,
        date: String(release.date),
    }))
    browsers[id] = {
        name,
        releases,
    }
}

// Lets consumers that also use @mdn/browser-compat-data install the matching version.
const meta: WebFeaturesData["meta"] = {
    bcd: {
        package: "@mdn/browser-compat-data",
        version: compat.version,
    },
};

export { browsers, features, groups, meta, snapshots };
