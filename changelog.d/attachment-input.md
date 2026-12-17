feat(attachment-input): drop, paste or pick files

`AttachmentInput` takes files from its button, a drop or a pasted image, filtered by `accept` and capped by `max`, and leaves pasted text to the field. `useStagedAttachments(upload, { max, initial })` uploads each file at once with an `AbortController`, cancels it on remove and unmount, and reports `settled` once every upload has answered an id; `StagedAttachments` lists them as attachment cards with their size or the reason one was refused.
