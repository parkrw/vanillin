fix: kit buttons no longer submit their form

AlertDialogAction, AlertDialogCancel, CopyField's copy and reveal buttons, DataTable's sort, group, facet and pagination buttons, AttachmentAction, AttachmentTrigger and InputGroupButton render `type="button"`, so clicking one inside a `<form>` no longer submits it. Pass `type="submit"` to make one the form's submit button.
