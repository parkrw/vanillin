fix(site): order links leave passwords out

The order page's links, emails, JSON files and saved drafts leave out each machine's password and startup script, so a machine that signs in with a password asks for it again before the order deploys. A draft saved earlier is rewritten without them the next time it loads.

Opening a link saves nothing until the order changes, and once that change is saved the link leaves the URL, so a reload shows the edit. A link opened over the page loads without a reload, and one that cannot be read says so. An email leaves the link out when it would not fit whole.
