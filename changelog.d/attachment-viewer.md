feat(attachment-viewer): preview images and text

`AttachmentViewer` opens image and text attachments in a dialog with Fit and 100% scales, previous and next across the set, and Download. It takes `attachments`, `start`, `load(attachment) => Promise<Blob>` and `onClose`.
