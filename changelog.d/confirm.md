feat(confirm): await a confirm or prompt answer

`useConfirm` and `usePrompt` return an ask function that resolves true or false, or the trimmed text or null, and `useDiscardGuard` asks before leaving an edited form. A `typed` confirmation holds its button until the text matches.
