fix(lib): submenus and swipes track the pointer

Moving the pointer off a sub-trigger and back keeps its submenu open in dropdown menu, context menu and menubar. A toast or drawer pressed near its edge and released outside no longer follows the pointer when it comes back.
