fix(lib): submenus and swipes track the pointer

Moving the pointer back onto a sub-trigger no longer closes its submenu in dropdown menu, context menu and menubar. A toast or drawer pressed near its edge and released outside no longer follows the pointer when it comes back.
