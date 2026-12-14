fix: styled triggers no longer submit their form

A trigger or close button rendered through a component, such as `as={Button}` on DialogTrigger, DialogClose, PopoverTrigger, TooltipTrigger, DropdownMenuTrigger, MenubarTrigger, NavigationMenuTrigger, SelectTrigger, CollapsibleTrigger, AttachmentTrigger or the Sidebar buttons, renders `type="button"`, so clicking it inside a `<form>` no longer submits it. `as="a"` and other element names other than `button` get no `type`, and a `type` you pass still wins.
