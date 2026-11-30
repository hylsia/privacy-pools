# Hylsia initial challenge and independent review handoff

Status: awaiting independent circuit review and contributions. Zero contributions in the included keys. No audit or production approval.

Authenticate the archive digest through a separate trusted channel before installing or executing anything. Inspect the source snapshot and tools.
The original ceremony manifest SHA-256 is `a9d41a1c509d2753e7fbbef58e0b1585d964ff062da328068327f2d2722f5ce5`. The entire archive inventory is in handoff.json.

Use Node.js 24 and npm 11.6.2. Run `npm ci`, then:

```sh
npm run ceremony:participant -- --action verify \
  --ceremony ceremonies/challenge \
  --manifest-sha256 a9d41a1c509d2753e7fbbef58e0b1585d964ff062da328068327f2d2722f5ce5 \
  --withdraw-zkey ceremonies/challenge/withdraw/withdraw_0000.zkey \
  --withdraw-sha256 a9c95ec93fcda5a504d6922cbbb887b4a4f9cee90660be2262d194d12cabb626 \
  --commitment-zkey ceremonies/challenge/commitment/commitment_0000.zkey \
  --commitment-sha256 63053cca5d933893bdc9ee2918c3fee15666b1d7fc21f2590705115d335057ad \
  --out ceremonies/my-verification
```

This defaults to fresh full phase-1 verification, which can take tens of minutes. Do not use the repository-only cached-evidence flag here.
After reviewing both circuits, change the action to contribute, choose a new output directory and add `--name your-public-handle`.
The coordinator must provide the current authenticated keys for each successive round: parallel responses to the initial keys cannot be combined by concatenation.
Return only the two response zkeys, response.json and public verification logs. Keep entropy private; the worker generates it internally.
Public names do not establish independent identities, and tooling cannot prove entropy erasure. The coordinator must verify each response against the exact preceding keys.
Do not use initial or response keys as live proving assets. Final beacon, exact-release review, final-key testing and new pool deployment remain outstanding.
