# Repository review and English-language cleanup — 29 November 2026

This is a scoped repository review, not an independent security audit, a legal
compliance opinion, or a certification that the project is safe or legitimate.
Tests and public source verification are useful evidence, but do not establish
those conclusions by themselves.

## Work completed

- Translated remaining first-party documentation and historical report prose into
  English: security policy, flagship discovery/deposit-limit reports, Funds Origin
  design/implementation, shared-wallet/RPC report and Robinhood USDG beta report.
  Dates, technical identifiers, recorded counts, code examples, claim boundaries
  and historical-versus-current distinctions were preserved.
- Translated four deployment authorization archives with the owner's explicit
  approval after explaining that their bytes and hashes would change. Each now
  identifies itself as a translation and records its original Git blob, commit
  and SHA-256. No original quote is represented as a verbatim English statement.
- Removed redundant localized PXE image/SVG/preview variants. The editable figure
  renderer now defaults to English and accepts only English; its copy table is
  English. Existing English architecture/investor assets remain available.
- Replaced the raster Private Fund diagram with an English localization using the
  built-in imagegen tool. Its status now identifies it as historical architecture
  while Private Fund is disabled. Diagram topology and public-funds/privacy
  boundaries were retained. The full prompt is saved beside the image.
- Repaired translated heading anchors and the current link to deleted
  `readme.txt`; updated source comments to reference README/security documentation.
  The user's existing deletion of `readme.txt` was preserved.
- Extended third-party notices for locked monero-ts and noble packages. Existing
  MIT, Apache, GPL and OFL notices were retained; no upstream code was relicensed.

This cleanup covers the current first-party checkout, including tracked design
assets and new nonignored files. It does not rewrite Git history, vendored code,
installed dependencies, ignored local releases or private runtime files.

## Authorization integrity impact

See [the four-file digest/lineage record](security/authorization-language-translations-2026-11-29.json).
Original Git blob hashes and current translated-file hashes were checked separately.

**The translated files are not byte-identical to the historical authorization
files.** Historical deployment records and signing allowlists intentionally still
contain their original hashes; they were not rewritten to make a translation
look like the evidence available at deployment. The signing scripts' hash checks
were not bypassed. Reusing those four translated paths with the original signing
pins fails closed. Future deployment requires fresh explicit authorization and
a reviewed registry update, or original immutable evidence for historical
verification. This task authorized translation only, not another deployment.

The on-chain contracts, proving artifacts, deployment transaction receipts and
existing application release identities were not changed by this cleanup.

## Findings that prevent a security-clean assessment

1. Production npm audit still reports **86 affected package entries: 35 moderate,
   50 high and one critical**. These include inherited/transitive advisories and
   are not 86 demonstrated application exploits. The lockfile was not upgraded
   as part of a language cleanup. The [complete current npm response](security/repository-production-audit-2026-11-29.json) is retained.
2. The critical entry is `proxy-addr@2.0.7`. The reviewed
   [upstream advisory](https://github.com/advisories/GHSA-jqcg-44mw-7w3h) describes
   spoofing under particular misconfigured IPv4-mapped IPv6 trust subnets and
   identifies 2.0.8 as patched. A search found no application-configured
   `trust proxy` rule in `server`/`api`; this is not proof of exploitability or
   complete reachability analysis. Dependency remediation still needs review.
3. Mainnet uses the disclosed single-operator trusted setup, without an independent
   security audit or proof of toxic-waste destruction. Legacy v1 H-01 remains
   documented; application deposit restrictions do not change deployed contracts.
4. The local checkout contains uncommitted work. Current source/build results are
   not proof that the public GitHub default branch or production host contains
   these changes. No Git history, release dates, reviews or third-party scores
   were manufactured.
5. Third-party package metadata/notices were checked, but this is a focused
   provenance inventory, not a complete distribution compliance assessment.

## Validation

- Application and script TypeScript checks passed.
- Default suite: **1,160 passed**, eight opt-in tests skipped; no financial E2E
  was rerun for documentation-only changes.
- **17 tracked frozen protocol files retained identical SHA-256 hashes**.
- The local English PXE figure renderer completed and checked all text bounds.
- The current first-party text scan found no remaining Indonesian candidates.
  Local OCR/text extraction checked **33 raster assets and one PDF**, with no
  remaining language candidates after the sandbox-restricted OCR attempt was
  retried successfully. OCR and phrase searches are fallible; visual inspection
  also checked the translated Private Fund diagram.
- A limited scan for obvious PEM/GitHub/AWS/OpenAI credential patterns found no
  candidates in the considered current files. This is not a full secret audit;
  private environment/key/seed/vault files were not read.
- Production build passed. All 448 checked local Markdown links resolve, and
  `git diff --check` passed. See the [machine-readable report](security/repository-review-2026-11-29.json).

## Updated diagram

- [English Private Fund diagram](../output/diagrams/hylsia-private-fund-flowchart-v1.png)
- [Exact localization prompt](../output/diagrams/hylsia-private-fund-flowchart-v1.prompt.txt)
- Mode: built-in `image_gen.imagegen`, text localization; no API/CLI fallback.
- Editable English architecture source:
  [render_flowchart.py](../output/hylsia-pxe-adoption/render_flowchart.py).

No dependency upgrade, hosting deployment, on-chain transaction, wallet signature
or change to owner/publisher roles was performed by this cleanup.
